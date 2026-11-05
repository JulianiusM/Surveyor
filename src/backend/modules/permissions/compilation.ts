import {createHash} from 'node:crypto';
import type {CanonicalPolicyDocument, CompiledPermissionFrame, PermissionCompiledInputStorage,
    PermissionCompiledSourceStorage, PermissionSelectionMask, PreparedPermissionMask, PreparedPolicyRecord} from '../../../types/PermissionCompiledTypes';
import type {PermissionPair, PermissionPolicyTarget, PermissionRecipient, PermissionResourceType} from '../../../types/PermissionPolicyTypes';
import type {PermissionStoredDecision} from '../../../types/PermissionStorageTypes';
import type {PermissionDecisionAlgebra} from '../../../types/PermissionResolutionTypes';
import {ENTITIES, isEntityType, isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {getPermissionCapabilities, PERMISSION_CAPABILITIES} from './catalogue';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES} from './values';
import {assertPermissionPairs, assertPermissionRecipient, capturePermissionRecipient, isMandatoryPermissionPair, permissionAudiencePosition,
    permissionAudienceQualification, PERMISSION_RESOLUTION_SLOTS, PERMISSION_SOURCE_POSITIONS,
    resolvePermissionEvent, resolvePermissionInputs, resolvePermissionEffective, visitPermissionPairs} from './resolution';

/** Static bit meaning is shared by writers, read decoding and relational pair selectors. */
export const PERMISSION_COMPILED_PAIRS: readonly PermissionPair[] = Object.freeze(
    Object.keys(PERMISSION_CAPABILITIES).flatMap(capability => PERMISSION_RESPONSIBILITIES.map(responsibility =>
        Object.freeze({capability: capability as PermissionPair['capability'], responsibility}))));
export const PERMISSION_WORD_COUNT = Math.ceil(PERMISSION_COMPILED_PAIRS.length / 32);
const pairIndexes = new Map(PERMISSION_COMPILED_PAIRS.map((pair, index) => [pair.capability + ':' + pair.responsibility, index]));
// Host operation bindings and the current root inventory do not change stored bit meaning. Adding a host must
// not require rewriting every policy or changing the schema. Semantic catalogue/layout changes require rebuild.
export const PERMISSION_COMPILED_LAYOUT = createHash('sha256').update(JSON.stringify({
    format: 'surveyor-policy-words/1', pairs: PERMISSION_COMPILED_PAIRS,
    owners: Object.entries(PERMISSION_CAPABILITIES).map(([key, value]) => [key, value.owner]),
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
    const index = pairIndexes.get(pair.capability + ':' + pair.responsibility);
    if (index === undefined) throw new RangeError('Unknown permission pair');
    return index;
}

function emptyWords(): number[] { return Array<number>(PERMISSION_WORD_COUNT).fill(0); }

/** Set one unsigned bit without leaking JS's signed bitwise representation into stored words. */
function setPair(words: number[], pair: PermissionPair): void {
    const index = permissionPairIndex(pair);
    words[index >>> 5] = (words[index >>> 5]! | (1 << (index & 31))) >>> 0;
}

const supported = new Map<PermissionResourceType, readonly number[]>();
for (const type of Object.values(ENTITIES)) {
    const capabilities = new Set(getPermissionCapabilities(type));
    const words = emptyWords();
    for (const pair of PERMISSION_COMPILED_PAIRS) if (capabilities.has(pair.capability)) setPair(words, pair);
    supported.set(type, Object.freeze(words));
}
const mandatory = emptyWords();
for (const pair of PERMISSION_COMPILED_PAIRS) if (isMandatoryPermissionPair(pair)) setPair(mandatory, pair);

/** Return immutable applicability bits without creating a private resource-type whitelist. */
export function supportedPermissionWords(type: PermissionResourceType): readonly number[] {
    const words = supported.get(type);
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
    const cells = document.cells as PermissionStoredDecision[];
    assertPermissionPairs(type, cells);
    for (const cell of cells) {
        if (!cell || !['allow', 'deny'].includes(cell.value)
            || Object.keys(cell).some(key => !['capability', 'responsibility', 'value'].includes(key))) {
            throw new TypeError('Invalid canonical permission cell');
        }
    }
    return Object.freeze({version: 1, cells: Object.freeze(cells.map(cell => Object.freeze({...cell})))});
}

/** Writer-only complete policy compilation; one row carries canonical cells and matching derived words.
 * Call after merging every submitted delta, inside the existing owning transaction. */
export function compilePermissionPolicy(type: PermissionResourceType, cells: readonly PermissionStoredDecision[]): PreparedPolicyRecord {
    const canonical = readCanonicalPolicy(type, {version: 1, cells});
    const ordered = [...canonical.cells].sort((left, right) => permissionPairIndex(left) - permissionPairIndex(right));
    const allow = emptyWords(), deny = emptyWords();
    // Inherit is absent from canonical data; compilation never needs actor/member/owner facts.
    for (const cell of ordered) setPair(cell.value === 'allow' ? allow : deny, cell);
    return Object.freeze({canonical: Object.freeze({version: 1, cells: Object.freeze(ordered)}),
        compiled: Object.freeze({layout: PERMISSION_COMPILED_LAYOUT,
            allow: Object.freeze(allow), deny: Object.freeze(deny)})});
}

/** Validate all persisted words, including unrequested and inactive-source bits, before any owner shortcut. */
export function validateCompiledPermissionFrame(type: PermissionResourceType, frame: CompiledPermissionFrame): void {
    const applicable = supportedPermissionWords(type);
    if (!frame || frame.layout !== PERMISSION_COMPILED_LAYOUT || !Array.isArray(frame.allow) || !Array.isArray(frame.deny)
        || frame.allow.length !== PERMISSION_WORD_COUNT || frame.deny.length !== PERMISSION_WORD_COUNT) {
        throw new PermissionCompiledFrameError('Incomplete permission compilation');
    }
    for (let word = 0; word < PERMISSION_WORD_COUNT; word++) {
        const allow = frame.allow[word]!, deny = frame.deny[word]!;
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
    choose: (condition: number, yes: number, no: number) => ((condition & yes) | (~condition & no)) >>> 0,
});

/** Determine target specificity and identity once; Group IDs preserve the common owner's opaque text rule. */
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
    assertPermissionPairs(input.resource.resourceType, input.acceptedPairs);
    assertPermissionPairs('event', input.acceptedPairs);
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
        // Membership selection belongs to the source DBAL. This fold never scans a Group roster per pair.
        for (let word = 0; word < PERMISSION_WORD_COUNT; word++) {
            values.allow[word] = (values.allow[word]! | policy.compiled.allow[word]!) >>> 0;
            values.deny[word] = (values.deny[word]! | policy.compiled.deny[word]!) >>> 0;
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
        assertPermissionPairs(local.resource.resourceType, local.acceptedPairs);
        assertPermissionPairs('event', local.acceptedPairs);
        for (const pair of local.acceptedPairs) setPair(accepted, pair);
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
        layout: PERMISSION_COMPILED_LAYOUT, allowed: Object.freeze(allowed), explicitDeny: Object.freeze(explicitDeny), protectedOwner: owner});
}

/** Test a requested subset against an already complete result; request-mask construction is not policy compilation. */
export function preparedPermissionsAllow(policy: PreparedPermissionMask, pairs: readonly PermissionPair[]): boolean {
    return preparedSelectionAllows(policy, preparePermissionSelection(policy.resource.resourceType, pairs));
}

/** Capture a requested subset before any await. This is not compilation of stored policy or authority. */
export function preparePermissionSelection(resourceType: PermissionResourceType, pairs: readonly PermissionPair[]): PermissionSelectionMask {
    const words = emptyWords();
    visitPermissionPairs(resourceType, pairs, (capability, responsibility) => {
        const index = pairIndexes.get(capability + ':' + responsibility)!;
        words[index >>> 5] = (words[index >>> 5]! | (1 << (index & 31))) >>> 0;
    });
    return Object.freeze({resourceType, words: Object.freeze(words)});
}

/** Six word comparisons consume a validated captured selection, independent of its original pair count. */
export function preparedSelectionAllows(policy: PreparedPermissionMask, selection: PermissionSelectionMask): boolean {
    if (policy.resource.resourceType !== selection.resourceType) throw new RangeError('Mismatched permission selection host');
    return selection.words.every((word, index) => ((policy.allowed[index]! & word) >>> 0) === word);
}
