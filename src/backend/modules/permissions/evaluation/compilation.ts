/**
 * Owns normalized canonical policy compilation and complete unsigned-word permission resolution.
 * Writers validate/sort retained canonical cells and derive matching Allow/Deny vectors; read
 * paths validate every stored frame before resolving source classes through the shared algebra.
 * Permanent catalogue IDs and the physical encoding tag remain distinct from the RAM catalogue
 * fingerprint. Prepared masks contain complete recipient/resource results, while requested masks
 * describe only a consumer's finite subset. No read recompiles stored canonical policy, persists
 * actor authority or activates these prepared consumers over the legacy permission engine.
 */

import {PermissionCompiledFrameError} from '../errors';
import {createHash} from 'node:crypto';
import type {
    CanonicalPolicyDocument,
    CompiledPermissionFrame,
    PermissionCompiledInputStorage,
    PermissionCompiledSourceStorage,
    PermissionSelectionMask,
    PreparedPermissionMask,
    PreparedPolicyRecord,
    PermissionPair,
    PermissionPolicyTarget,
    PermissionRecipient,
    PermissionResourceType,
    PermissionHistoricalDecision,
    PermissionDecisionAlgebra
} from '../../../../types/server/PermissionTypes';

import {ENTITIES, isEntityType} from '../../../../common/lib/entityIdentity';
import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {
    getPermissionCapabilities, getPermissionCapability, PERMISSION_CATALOGUE, readStoredPermissionPairs,
} from '../catalogue/catalogue';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES, PERMISSION_RESPONSIBILITY_DEFINITIONS} from '../catalogue/values';
import {PERMISSION_POLICY_ENCODING, readPermissionCanonicalEnvelope} from '../../database/utils/permissionPolicyEncoding';
import {
    assertPermissionPairs,
    assertPermissionRecipient,
    capturePermissionRecipient,
    isMandatoryPermissionPair,
    permissionAudiencePosition,
    permissionAudienceQualification,
    PERMISSION_RESOLUTION_SLOTS,
    PERMISSION_SOURCE_POSITIONS,
    resolvePermissionEvent,
    resolvePermissionInputs,
    resolvePermissionEffective,
    visitPermissionPairs,
} from './resolution';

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

/**
 * Resolve the supplied exact active tuple to its permanent catalogue bit index.
 * Unknown or retired combinations throw RangeError rather than deriving a position from array
 * order or a capability/responsibility cross-product. This is static lookup for requested masks,
 * without UUID parsing, policy JSON decoding or an effective permission calculation.
 */
export function permissionPairIndex(pair: PermissionPair): number {
    const definition = PERMISSION_CATALOGUE.pair(pair.capability, pair.responsibility);
    if (!definition) throw new RangeError('Unknown permission pair');
    return definition.id;
}

/**
 * Allocate a fresh zero vector covering the current catalogue's retained permanent bit extent.
 * There are no arguments; PERMISSION_WORD_COUNT includes the highest allocated position rather
 * than only active pair count. Callers may mutate this private vector while building masks, and
 * the allocation neither changes persisted layout identity nor reads any resource policy.
 */
function emptyWords(): number[] { return Array<number>(PERMISSION_WORD_COUNT).fill(0); }

/**
 * Set the supplied permanent bit index in a mutable word vector.
 * Compute its word/bit coordinate, treating an absent word as zero, then normalize JavaScript's
 * signed bitwise result back to unsigned 32-bit form. Callers supply admitted indices and own
 * the vector's extent; this helper performs no catalogue or source validation itself.
 */
function setIndex(words: number[], index: number): void {
    const word = Math.floor(index / 32);
    words[word] = ((words[word] ?? 0) | (1 << (index % 32))) >>> 0;
}

/**
 * Set one supplied admitted pair in the caller's mutable unsigned-word vector.
 * Resolve its permanent index through the catalogue, then reuse the bit-setting owner. Unknown
 * pairs retain that lookup's RangeError. No policy value, identity scope or actor authorization
 * is inferred by constructing this static selection bit.
 */
function setPair(words: number[], pair: PermissionPair): void {
    setIndex(words, permissionPairIndex(pair));
}

/**
 * Remove an all-zero suffix from the supplied mutable vector, then freeze and return that same array.
 * Interior positions remain intact because their indices encode permanent pair identity. This
 * is a private mask-publication step without validation or cloning; physical byte trimming is
 * separately owned by the storage codec.
 */
function trimWords(words: number[]): readonly number[] {
    while (words.length && words[words.length - 1] === 0) words.pop();
    return Object.freeze(words);
}

const supported = new Map<PermissionResourceType, readonly number[]>();
const recognized = new Map<PermissionResourceType, readonly number[]>();

// Retired positions stay physically recognized without becoming current applicable authority at any host.
const retired = emptyWords();
for (const allocation of PERMISSION_CATALOGUE.allocatedPairs) {
    if (!allocation.retired) continue;
    setIndex(retired, allocation.id);
}

// Build current applicability per host, then add the historical recognition suffix for complete-frame validation.
for (const type of Object.values(ENTITIES)) {
    const capabilities = new Set(getPermissionCapabilities(type));
    const words = emptyWords();
    for (const pair of PERMISSION_COMPILED_PAIRS) if (capabilities.has(pair.capability)) setPair(words, pair);
    supported.set(type, Object.freeze(words));
    recognized.set(type, Object.freeze(words.map((word, index) => (word | retired[index]!) >>> 0)));
}

// Mandatory floors select their exact pairs from the same permanent ledger, not from a capability-name cross-product.
const mandatory = emptyWords();
for (const pair of PERMISSION_COMPILED_PAIRS) if (isMandatoryPermissionPair(pair)) setPair(mandatory, pair);

/**
 * Return the immutable active applicability vector for the supplied known resource type.
 * Common and host-owned active pairs were selected from the one catalogue at module preparation.
 * Unknown hosts throw RangeError. The mask defines current eligible bits rather than a particular
 * recipient's rights or a complete stored-frame validity decision.
 */
export function supportedPermissionWords(type: PermissionResourceType): readonly number[] {
    const words = supported.get(type);
    if (!words) throw new RangeError('Unsupported permission resource');
    return words;
}

/**
 * Return the immutable decodable vector for the supplied known resource type.
 * It combines currently applicable bits with retained retired allocations so historical evidence
 * can survive unrelated writes without affecting current authority. Unknown hosts throw RangeError;
 * frame shape, overlap and unsigned word domains are checked separately.
 */
export function recognizedPermissionWords(type: PermissionResourceType): readonly number[] {
    const words = recognized.get(type);
    if (!words) throw new RangeError('Unsupported permission resource');
    return words;
}

/**
 * Read semantic canonical policy data for the supplied host from an object or JSON string.
 * Use the shared envelope grammar with this reader's existing diagnostic/array-object compatibility,
 * then validate cell keys/explicit values and the retained ledger's identities, duplicates and host
 * scope. Return detached frozen cells including recognized retired evidence. Native JSON parse
 * errors propagate; this read never derives or persists a compiled permission vector.
 */
export function readCanonicalPolicy(type: PermissionResourceType, value: unknown): CanonicalPolicyDocument {

    // Share the physical envelope grammar while preserving this semantic reader's existing diagnostic
    // and object compatibility. Its distinct cell/catalogue validation still belongs below.
    const cells = readPermissionCanonicalEnvelope(value, 'Invalid canonical policy document', false) as PermissionHistoricalDecision[];

    for (const cell of cells) {
        if (!cell || !['allow', 'deny'].includes(cell.value)
            || Object.keys(cell).some(key => !['capability', 'responsibility', 'value'].includes(key))) {
            throw new TypeError('Invalid canonical permission cell');
        }
    }

    // Envelope/cell spelling is separate from retained-ledger identity, duplicate and host-scope validation.
    readStoredPermissionPairs(type, cells);
    return Object.freeze({version: 1, cells: Object.freeze(cells.map(cell => Object.freeze({...cell})))});
}

/**
 * Prepare one complete writer-produced canonical/compiled record for a host and final merged cell set.
 * Validate canonical input, sort cells by permanent allocation and set exact Allow/Deny bits,
 * including retained retired evidence. Return frozen canonical data plus trimmed matching words
 * under the stable encoding tag. Callers merge deltas and own the transaction; this function
 * does not evaluate an actor, load membership or save the result.
 */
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

/**
 * Validate every supplied frame word for the host before requested-pair filtering or ownership shortcuts.
 * Require the stable layout, bounded arrays, unsigned integer words, no holes, no Allow/Deny
 * overlap and no unrecognized bits. Omitted suffix words mean zero; retired recognized slots
 * remain decodable. Invalid frames throw PermissionCompiledFrameError, while unknown hosts retain
 * catalogue rejection. No malformed source becomes an empty policy.
 */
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

    /**
     * Intersect the supplied logical word masks and normalize the result to unsigned 32-bit form.
     * This represents conjunction independently for every permission bit, avoiding signed JavaScript
     * bitwise results in prepared masks. Catalogue/source admission is performed outside this primitive.
     */
    and: (left: number, right: number) => (left & right) >>> 0,

    /**
     * Union the supplied logical word masks and normalize the result to unsigned 32-bit form.
     * The operation represents per-bit disjunction without changing permanent positions or deriving
     * new applicability. Shared resolution order determines how those represented facts contribute.
     */
    or: (left: number, right: number) => (left | right) >>> 0,

    /**
     * Complement all 32 bits of the supplied logical word and retain an unsigned result.
     * The generic resolver uses that representation for qualification/denial; host applicability
     * and complete-source masks are applied separately before any effective authority is returned.
     */
    not: (value: number) => (~value) >>> 0,
});

/**
 * Resolve a supplied policy target's source-class index for the admitted recipient.
 * Fixed audiences must be known; personal targets require the recipient's actual UUID, and
 * personal/Group policies require identified nonempty subjects. Invalid scope throws TypeError.
 * The source owner separately proves Group UUID/membership and physical identity, so this helper
 * does not discover or authorize a Group roster.
 */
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

/**
 * Validate a complete compiled input and fold selected policies into the recipient's source classes.
 * Check source scalars, accepted local/Event pairs, distinct policy targets and every complete
 * frame, including inactive policies. Account eligibility is selected here; Participant remains
 * a live fact for the shared resolver. Only active host-applicable bits enter class vectors;
 * source DBAL owns real membership selection and no canonical cells are recompiled at read time.
 */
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

/**
 * Validate one complete input/participant flag for a structurally admitted recipient without returning a result mask.
 * Reuse the same source-class preparation used by operational masks so frame/scope/acceptance
 * checks cannot drift for detailed projection. Invalid evidence propagates its existing errors;
 * this helper neither compiles raw cells nor claims an effective Allow.
 */
export function validateCompiledPermissionInput(input: PermissionCompiledInputStorage, recipient: PermissionRecipient,
    participant: boolean): void {
    assertPermissionRecipient(recipient);
    sourceInputs(input, recipient, participant);
}

/**
 * Resolve the supplied complete Event input into per-word Allow and winning-class masks for one recipient.
 * sourceInputs validates/folds its policies first; the shared Event resolver then applies live
 * participation and actual owner facts. Winning bits clear only their own earlier class bits,
 * retaining independent provenance positions. Return transient masks before optional child
 * inheritance qualification, without storing authority or importing another source.
 */
function eventInputs(input: PermissionCompiledInputStorage, recipient: PermissionRecipient, participant: boolean) {
    const classes = sourceInputs(input, recipient, participant);
    const owner = sameUuid(input.ownerProfileId, recipient.profileId);
    const allowed = emptyWords();
    const winners = Array.from({length: classes.length + 1}, emptyWords);

    // Resolve independent word bits against the same verified classes; provenance retains a winner mask per class.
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

/**
 * Prepare every supported bit from a coherent local/actual-Event source package and recipient.
 * Validate complete local evidence, require the matching nonrecursive Event relationship when
 * linked, and resolve accepted optional inputs plus independent mandatory floors through the
 * shared algebra. Protected local ownership still needs complete source evidence. Return frozen
 * resource/recipient, allowed and explicit-denial masks with the stable layout; no requested
 * subset, canonical recompilation or persistent actor result is manufactured.
 */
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

    // Only complete relationship/source evidence reaches final local/inherited resolution and denial diagnostics.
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

/**
 * Test supplied requested pairs against an already complete prepared policy result.
 * Construct the validated static selection through the shared mask owner, then compare only
 * that subset. Invalid pair/host errors propagate. This answers a finite ordinary check without
 * recompiling policy, changing the cached complete mask or supplying fresh command authority.
 */
export function preparedPermissionsAllow(policy: PreparedPermissionMask, pairs: readonly PermissionPair[]): boolean {
    return preparedSelectionAllows(policy, preparePermissionSelection(policy.resource.resourceType, pairs));
}

/**
 * Capture a consumer's exact required pairs as a frozen static mask for the supplied resource type.
 * The shared pair visitor validates host/applicability/duplicates while setting permanent bits
 * in a fresh vector. No await or stored policy is involved, so later mutation of the caller's
 * pair array cannot retarget the selection and no effective authority is calculated here.
 */
export function preparePermissionSelection(resourceType: PermissionResourceType, pairs: readonly PermissionPair[]): PermissionSelectionMask {
    const words = emptyWords();
    visitPermissionPairs(resourceType, pairs, (capability, responsibility) => {
        const index = PERMISSION_CATALOGUE.pair(capability, responsibility)!.id;
        setIndex(words, index);
    });
    return Object.freeze({resourceType, words: Object.freeze(words)});
}

/**
 * Compare an immutable captured selection with the same host's complete prepared allowed vector.
 * Host mismatch throws RangeError. Every requested word must be contained, with independently
 * omitted policy suffix words treated as zero; an empty selection succeeds for the matched host.
 * The check changes neither vector and performs no source read, expiry renewal or compilation.
 */
export function preparedSelectionAllows(policy: PreparedPermissionMask, selection: PermissionSelectionMask): boolean {
    if (policy.resource.resourceType !== selection.resourceType) throw new RangeError('Mismatched permission selection host');
    return selection.words.every((word, index) => (((policy.allowed[index] ?? 0) & word) >>> 0) === word);
}
