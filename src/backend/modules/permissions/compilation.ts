import {createHash} from 'node:crypto';
import type {CanonicalPolicyDocument, CompiledPermissionFrame, PermissionCompiledInputStorage,
    PermissionCompiledSourceStorage, PermissionSelectionMask, PreparedPermissionMask, PreparedPolicyRecord} from '../../../types/PermissionCompiledTypes';
import type {PermissionPair, PermissionPolicyTarget, PermissionRecipient, PermissionResourceType} from '../../../types/PermissionPolicyTypes';
import type {PermissionHistoricalDecision} from '../../../types/PermissionStorageTypes';
import type {PermissionDecisionAlgebra} from '../../../types/PermissionResolutionTypes';
import {ENTITIES, isEntityType, isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {getPermissionCapabilities, getPermissionCapability, PERMISSION_CATALOGUE, readStoredPermissionPairs} from './catalogue';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES, PERMISSION_RESPONSIBILITY_DEFINITIONS} from './values';
import {PERMISSION_POLICY_ENCODING} from '../database/utils/permissionPolicyEncoding';
import {assertPermissionPairs, assertPermissionRecipient, capturePermissionRecipient, isMandatoryPermissionPair, permissionAudiencePosition,
    permissionAudienceQualification, PERMISSION_RESOLUTION_SLOTS, PERMISSION_SOURCE_POSITIONS,
    resolvePermissionEvent, resolvePermissionInputs, resolvePermissionEffective, visitPermissionPairs} from './resolution';

/** Static bit meaning is shared by writers, read decoding and relational pair selectors. */
export const PERMISSION_COMPILED_PAIRS: readonly PermissionPair[] = Object.freeze(
    PERMISSION_CATALOGUE.pairs.map(({capability, responsibility}) => Object.freeze({capability, responsibility})));
export const PERMISSION_WORD_COUNT = Math.ceil(PERMISSION_CATALOGUE.bitLength / 32);
/** The feature supplies its current declared extent to DBAL before any compiled BLOB is materialized. */
export const PERMISSION_MAX_COMPILED_BYTES = PERMISSION_WORD_COUNT * 4;
// Stored encoding identity is independent of catalogue growth. Missing suffix bytes/words remain zero.
export const PERMISSION_COMPILED_LAYOUT = PERMISSION_POLICY_ENCODING;
// RAM results depend on the current catalogue meaning, unlike each persisted policy's format.
export const PERMISSION_RUNTIME_CATALOGUE_KEY = createHash('sha256').update(JSON.stringify({
    format: PERMISSION_COMPILED_LAYOUT, pairs: PERMISSION_CATALOGUE.pairs,
    owners: [...new Set(PERMISSION_CATALOGUE.pairs.map(pair => pair.capability))].map(key => [key, getPermissionCapability(key).owner]),
    responsibilities: [...PERMISSION_RESPONSIBILITIES].sort().map(id => ({id, ...PERMISSION_RESPONSIBILITY_DEFINITIONS[id]})),
    positions: PERMISSION_SOURCE_POSITIONS, slots: PERMISSION_RESOLUTION_SLOTS,
    mandatory: PERMISSION_COMPILED_PAIRS.filter(isMandatoryPermissionPair),
})).digest('hex');

/** Missing or incompatible writer-produced evidence is unavailable, never an empty policy. */
export class PermissionCompiledFrameError extends TypeError {
    constructor(message: string) {
        super(message);
        this.name = 'PermissionCompiledFrameError';
    }
}

/** Locate an exact finite pair; no UUID or stored JSON is involved in a requested-mask lookup. */
export function permissionPairIndex(pair: PermissionPair): number {
    const definition = PERMISSION_CATALOGUE.pair(pair.capability, pair.responsibility);
    if (!definition) throw new RangeError('Unknown permission pair');
    return definition.id;
}

function emptyWords(): number[] { return Array<number>(PERMISSION_WORD_COUNT).fill(0); }

/** Set one allocated unsigned bit without leaking JS's signed bitwise representation into stored words. */
function setIndex(words: number[], index: number): void {
    const word = Math.floor(index / 32);
    words[word] = ((words[word] ?? 0) | (1 << (index % 32))) >>> 0;
}

function setPair(words: number[], pair: PermissionPair): void {
    setIndex(words, permissionPairIndex(pair));
}

/** Omit an all-zero suffix while retaining every interior word's permanent position. */
function trimWords(words: number[]): readonly number[] {
    while (words.length && words[words.length - 1] === 0) words.pop();
    return Object.freeze(words);
}

const supported = new Map<PermissionResourceType, readonly number[]>();
const recognized = new Map<PermissionResourceType, readonly number[]>();
const retired = emptyWords();
for (const allocation of PERMISSION_CATALOGUE.allocatedPairs) {
    if (!allocation.retired) continue;
    setIndex(retired, allocation.id);
}
for (const type of Object.values(ENTITIES)) {
    const capabilities = new Set(getPermissionCapabilities(type));
    const words = emptyWords();
    for (const pair of PERMISSION_COMPILED_PAIRS) if (capabilities.has(pair.capability)) setPair(words, pair);
    supported.set(type, Object.freeze(words));
    recognized.set(type, Object.freeze(words.map((word, index) => (word | retired[index]!) >>> 0)));
}
const mandatory = emptyWords();
for (const pair of PERMISSION_COMPILED_PAIRS) if (isMandatoryPermissionPair(pair)) setPair(mandatory, pair);

/** Return immutable applicability bits without creating a private resource-type whitelist. */
export function supportedPermissionWords(type: PermissionResourceType): readonly number[] {
    const words = supported.get(type);
    if (!words) throw new RangeError('Unsupported permission resource');
    return words;
}

/** Historical retired slots remain decodable; only current applicable slots can influence a result. */
export function recognizedPermissionWords(type: PermissionResourceType): readonly number[] {
    const words = recognized.get(type);
    if (!words) throw new RangeError('Unsupported permission resource');
    return words;
}

/** Decode canonical editor/writer data. This validates cells but never constructs a persisted bit projection. */
export function readCanonicalPolicy(type: PermissionResourceType, value: unknown): CanonicalPolicyDocument {
    const document: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    if (!document || typeof document !== 'object' || !('version' in document) || document.version !== 1
        || !('cells' in document) || !Array.isArray(document.cells) || Object.keys(document).some(key => !['version', 'cells'].includes(key))) {
        throw new TypeError('Invalid canonical policy document');
    }
    const cells = document.cells as PermissionHistoricalDecision[];
    for (const cell of cells) {
        if (!cell || !['allow', 'deny'].includes(cell.value)
            || Object.keys(cell).some(key => !['capability', 'responsibility', 'value'].includes(key))) {
            throw new TypeError('Invalid canonical permission cell');
        }
    }
    readStoredPermissionPairs(type, cells);
    return Object.freeze({version: 1, cells: Object.freeze(cells.map(cell => Object.freeze({...cell})))});
}

/** Writer-only complete policy compilation; one row carries canonical cells and matching derived words.
 * Call after merging every submitted delta, inside the existing owning transaction. */
export function compilePermissionPolicy(type: PermissionResourceType, cells: readonly PermissionHistoricalDecision[]): PreparedPolicyRecord {
    const canonical = readCanonicalPolicy(type, {version: 1, cells});
    const ordered = [...canonical.cells].sort((left, right) => PERMISSION_CATALOGUE.allocation(left.capability, left.responsibility)!.id
        - PERMISSION_CATALOGUE.allocation(right.capability, right.responsibility)!.id);
    const allow = emptyWords(), deny = emptyWords();
    // Inherit is absent from canonical data; compilation never needs actor/member/owner facts.
    for (const cell of ordered) {
        // Actual writes preserve the complete recognized canonical value and its matching derived bits.
        // Active read masks ignore retired slots; an unrelated edit must not erase their retained evidence.
        setIndex(cell.value === 'allow' ? allow : deny, PERMISSION_CATALOGUE.allocation(cell.capability, cell.responsibility)!.id);
    }
    return Object.freeze({canonical: Object.freeze({version: 1, cells: Object.freeze(ordered)}),
        compiled: Object.freeze({layout: PERMISSION_COMPILED_LAYOUT,
            allow: trimWords(allow), deny: trimWords(deny)})});
}

/** Validate all persisted words, including unrequested and inactive-source bits, before any owner shortcut. */
export function validateCompiledPermissionFrame(type: PermissionResourceType, frame: CompiledPermissionFrame): void {
    const applicable = recognizedPermissionWords(type);
    if (!frame || frame.layout !== PERMISSION_COMPILED_LAYOUT || !Array.isArray(frame.allow) || !Array.isArray(frame.deny)
        || frame.allow.length > PERMISSION_WORD_COUNT || frame.deny.length > PERMISSION_WORD_COUNT) {
        throw new PermissionCompiledFrameError('Incomplete permission compilation');
    }
    for (let word = 0; word < Math.max(frame.allow.length, frame.deny.length); word++) {
        // A missing suffix is zero. A hole/undefined within a provided array is malformed evidence.
        const allow = word < frame.allow.length ? frame.allow[word]! : 0;
        const deny = word < frame.deny.length ? frame.deny[word]! : 0;
        if (!Number.isInteger(allow) || !Number.isInteger(deny) || allow < 0 || deny < 0 || allow > 0xffffffff || deny > 0xffffffff
            || (allow & deny) !== 0 || ((allow | deny) & ~applicable[word]!) !== 0) {
            throw new PermissionCompiledFrameError('Invalid compiled permission words');
        }
    }
}

const wordAlgebra: PermissionDecisionAlgebra<number> = Object.freeze({falseValue: 0,
    and: (left: number, right: number) => (left & right) >>> 0,
    or: (left: number, right: number) => (left | right) >>> 0,
    not: (value: number) => (~value) >>> 0,
});

/** Determine specificity and recipient scope for one selected policy; source admission owns Group UUID validation. */
function targetPosition(target: PermissionPolicyTarget, recipient: PermissionRecipient): number {
    if (target.kind === 'audience') {
        if (!PERMISSION_AUDIENCES.includes(target.audience)) throw new TypeError('Invalid audience');
        return PERMISSION_SOURCE_POSITIONS.indexOf(permissionAudiencePosition(target.audience));
    }
    const id = target.kind === 'personal' ? target.profileId : target.kind === 'group' ? target.groupId : undefined;
    if (recipient.profileId === null || typeof id !== 'string' || !id.length
        || target.kind === 'personal' && (!isUuidIdentity(id) || !sameUuid(id, recipient.profileId))) {
        throw new TypeError('Invalid recipient-scoped policy');
    }
    return PERMISSION_SOURCE_POSITIONS.indexOf(target.kind);
}

/** Validate one complete source and fold its actual selected policies into the shared source classes. */
function sourceInputs(input: PermissionCompiledInputStorage, recipient: PermissionRecipient, participant: boolean) {
    if (input?.exists !== true || !isEntityType(input.resource.resourceType) || typeof input.resource.resourceId !== 'string' || !input.resource.resourceId.length
        || input.ownerProfileId !== null && !isUuidIdentity(input.ownerProfileId)
        || input.eventId !== null && (typeof input.eventId !== 'string' || !input.eventId.length) || !Array.isArray(input.policies)
        || typeof participant !== 'boolean') throw new TypeError('Incomplete compiled source facts');
    // Acceptance is complete evidence even when its current relationship contributes no requested pair.
    const accepted = readStoredPermissionPairs(input.resource.resourceType, input.acceptedPairs);
    assertPermissionPairs('event', accepted);
    const classes = PERMISSION_SOURCE_POSITIONS.map(() => ({allow: emptyWords(), deny: emptyWords()}));
    const identities = new Set<string>();
    for (const policy of input.policies) {
        const position = targetPosition(policy.target, recipient);
        const identity = policy.target.kind === 'audience' ? 'audience:' + policy.target.audience
            : policy.target.kind + ':' + uuidKey(policy.target.kind === 'personal' ? policy.target.profileId : policy.target.groupId);
        if (identities.has(identity)) throw new TypeError('Repeated compiled policy source');
        identities.add(identity);
        validateCompiledPermissionFrame(input.resource.resourceType, policy.compiled);
        const qualification = policy.target.kind === 'audience' ? permissionAudienceQualification(policy.target.audience, recipient) : 'always';
        // Select the actual account branch, but leave Participant qualification to the shared resolution owner.
        if (qualification === 'never') continue;
        const values = classes[position]!;
        const applicable = supportedPermissionWords(input.resource.resourceType);
        // Membership selection belongs to the source DBAL. This fold never scans a Group roster per pair.
        for (let word = 0; word < PERMISSION_WORD_COUNT; word++) {
            values.allow[word] = (values.allow[word]! | ((policy.compiled.allow[word] ?? 0) & applicable[word]!)) >>> 0;
            values.deny[word] = (values.deny[word]! | ((policy.compiled.deny[word] ?? 0) & applicable[word]!)) >>> 0;
        }
    }
    return classes;
}

/** Validate complete source inputs before a detailed requested-pair projection, without compiling raw cells. */
export function validateCompiledPermissionInput(input: PermissionCompiledInputStorage, recipient: PermissionRecipient,
    participant: boolean): void {
    assertPermissionRecipient(recipient);
    sourceInputs(input, recipient, participant);
}

/** Resolve upstream values and winning classes before testing inheritance qualification. */
function eventInputs(input: PermissionCompiledInputStorage, recipient: PermissionRecipient, participant: boolean) {
    const classes = sourceInputs(input, recipient, participant);
    const owner = sameUuid(input.ownerProfileId, recipient.profileId);
    const allowed = emptyWords();
    const winners = Array.from({length: classes.length + 1}, emptyWords);
    for (let word = 0; word < PERMISSION_WORD_COUNT; word++) {
        const cells = classes.map(value => ({allow: value.allow[word]!, deny: value.deny[word]!}));
        const resolved = resolvePermissionEvent(recipient, {decisions: cells,
            owner: owner ? supportedPermissionWords('event')[word]! : 0,
            participant: participant ? 0xffffffff : 0, applicable: supportedPermissionWords('event')[word]!},
        wordAlgebra, (condition, position, previous) => {
            // A more-specific winning bit clears only that bit from earlier source classes.
            for (let index = 0; index < previous.length; index++) previous[index] = (previous[index]! & ~condition) >>> 0;
            previous[position] = (previous[position]! | condition) >>> 0;
            return previous;
        }, Array<number>(classes.length + 1).fill(0));
        allowed[word] = resolved.allow;
        for (let position = 0; position < winners.length; position++) winners[position]![word] = resolved.winner[position]!;
    }
    return {allowed, winners};
}

/** Resolve every supported bit once from a coherent local/Event package, without storing actor authority.
 * Detailed provenance retains its separate fresh evaluator; both paths call the same precedence algebra. */
export function prepareCompiledPermissionMask(source: PermissionCompiledSourceStorage, recipient: PermissionRecipient): PreparedPermissionMask {
    assertPermissionRecipient(recipient);
    const local = source.input;
    const classes = sourceInputs(local, recipient, source.participant);
    const owner = sameUuid(local.ownerProfileId, recipient.profileId);
    const accepted = emptyWords();
    let upstream: ReturnType<typeof eventInputs> | null = null;
    if (source.eventSource !== null) {
        const event = source.eventSource.input;
        if (!local.eventId || event.resource.resourceType !== 'event' || !sameUuid(event.resource.resourceId, local.eventId)
            || event.eventId !== null) throw new TypeError('Incomplete actual Event source');
        const selected = readStoredPermissionPairs(local.resource.resourceType, local.acceptedPairs);
        assertPermissionPairs('event', selected);
        for (const pair of selected) setPair(accepted, pair);
        upstream = eventInputs(event, recipient, source.eventSource.participant);
    } else if (local.eventId !== null) throw new TypeError('Missing actual Event source');
    const allowed = emptyWords(), explicitDeny = emptyWords();
    const applicable = supportedPermissionWords(local.resource.resourceType);
    for (let word = 0; word < PERMISSION_WORD_COUNT; word++) {
        const resolved = resolvePermissionInputs(recipient, {
            decisions: classes.map(value => ({allow: value.allow[word]!, deny: value.deny[word]!})),
            participant: source.participant ? 0xffffffff : 0, accepted: accepted[word]!,
            eventAllowed: upstream?.allowed[word] ?? 0,
            eventParticipant: source.eventSource?.participant ? 0xffffffff : 0,
            mandatoryPairs: source.eventSource ? mandatory[word]! : 0,
            eventWinner: position => upstream?.winners[position]?.[word] ?? 0,
        }, wordAlgebra);
        const present = resolved.decisions.reduce((value, cell) => (value | cell.allow | cell.deny) >>> 0, 0);
        allowed[word] = resolvePermissionEffective({...resolved, complete: applicable[word]!,
            owner: owner ? applicable[word]! : 0}, wordAlgebra);
        explicitDeny[word] = (present & ~allowed[word]! & applicable[word]!) >>> 0;
    }
    return Object.freeze({resource: Object.freeze({resourceType: local.resource.resourceType, resourceId: local.resource.resourceId}),
        recipient: capturePermissionRecipient(recipient),
        layout: PERMISSION_COMPILED_LAYOUT, allowed: trimWords(allowed), explicitDeny: trimWords(explicitDeny), protectedOwner: owner});
}

/** Test a requested subset against an already complete result; request-mask construction is not policy compilation. */
export function preparedPermissionsAllow(policy: PreparedPermissionMask, pairs: readonly PermissionPair[]): boolean {
    return preparedSelectionAllows(policy, preparePermissionSelection(policy.resource.resourceType, pairs));
}

/** Capture a requested subset before any await. This is not compilation of stored policy or authority. */
export function preparePermissionSelection(resourceType: PermissionResourceType, pairs: readonly PermissionPair[]): PermissionSelectionMask {
    const words = emptyWords();
    visitPermissionPairs(resourceType, pairs, (capability, responsibility) => {
        const index = PERMISSION_CATALOGUE.pair(capability, responsibility)!.id;
        setIndex(words, index);
    });
    return Object.freeze({resourceType, words: Object.freeze(words)});
}

/** Compare the captured mask with independent zero suffixes, without a fixed catalogue extent. */
export function preparedSelectionAllows(policy: PreparedPermissionMask, selection: PermissionSelectionMask): boolean {
    if (policy.resource.resourceType !== selection.resourceType) throw new RangeError('Mismatched permission selection host');
    return selection.words.every((word, index) => (((policy.allowed[index] ?? 0) & word) >>> 0) === word);
}
