/**
 * Owns exact permission identity and the generic precedence algebra shared by detailed, word and SQL readers.
 * Fixed audiences, recipient qualifications and local/Event specificity feed one ordered decision
 * model, while explicit delegation metadata remains separate from that ordering. Generic algebra
 * operations let callers choose boolean, unsigned-word or SQL representations without copying
 * the resolution order. Structural capture validates identities/pairs but never proves current
 * Profile control, resource relationships, operation admission or persistent authority.
 */

import type {
    PermissionWinnerChoice,
    PermissionPairVisitor,
    PermissionAudience,
    PermissionPair,
    PermissionStoredPair,
    PermissionPairValidationOptions,
    PermissionPolicyTarget,
    PermissionRecipient,
    PermissionResourceType,
    PermissionSourcePosition,
    PermissionDecisionAlgebra,
    PermissionDecisionInput,
    PermissionEffectiveResolutionFacts,
    PermissionEventResolutionFacts,
    PermissionLocalResolutionFacts,
    PermissionResolutionInputs,
    PermissionResolutionSlot,
    PermissionSourceSelector,
    PermissionEventResolution
} from '../../../../types/server/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {getPermissionPairs, isPermissionPairApplicable, PERMISSION_CATALOGUE} from '../catalogue/catalogue';
import {PERMISSION_AUDIENCES} from '../catalogue/values';

export const PERMISSION_SOURCE_POSITIONS: readonly PermissionSourcePosition[] = Object.freeze([
    'everyone', 'profile', 'accountBranch', 'participant', 'group', 'personal',
]);

/**
 * Compare the supplied capability/responsibility tuples by exact symbolic identity.
 * Both components must match without case, whitespace or Unicode normalization. This lightweight
 * comparison also accepts retained historical symbolic identities; it performs no catalogue admission.
 * Applicability and an actor's effective result remain separate checks rather than consequences of equality.
 */
export function samePermissionPair(left: PermissionStoredPair, right: PermissionStoredPair): boolean {
    return left.capability === right.capability && left.responsibility === right.responsibility;
}

/**
 * Compare two selected local policy targets without crossing audience, personal or Group namespaces.
 * Audiences match exact fixed names; personal/Group identities use the application's UUID-aware
 * comparison, preserving exact opaque draft text where applicable. This selects the same draft
 * subject rather than loading an ORM row, validating control or granting policy-write authority.
 */
export function samePermissionPolicyTarget(left: PermissionPolicyTarget, right: PermissionPolicyTarget): boolean {
    if (left.kind === 'audience') return right.kind === 'audience' && left.audience === right.audience;
    if (left.kind === 'personal') return right.kind === 'personal' && sameUuid(left.profileId, right.profileId);
    return right.kind === 'group' && sameUuid(left.groupId, right.groupId);
}

/**
 * Map a declared fixed audience to its shared specificity position.
 * Guest/fullAccount share the accountBranch position; other audiences retain their named position.
 * Unknown audience values throw RangeError before they can acquire a rank. This mapping controls
 * source ordering and is independent of management/delegation responsibilities.
 */
export function permissionAudiencePosition(audience: PermissionAudience): PermissionSourcePosition {
    if (!PERMISSION_AUDIENCES.includes(audience)) throw new RangeError('Unknown permission audience');
    return audience === 'guest' || audience === 'fullAccount' ? 'accountBranch' : audience;
}

/**
 * Select how a fixed audience can apply to the supplied structurally admitted recipient.
 * Everyone is unconditional; anonymous recipients qualify for no other audience. Identified
 * recipients gain Profile/their actual account branch, while Participant remains a live-fact
 * condition for later resolution. No registration, ownership or policy value is inferred here.
 */
export function permissionAudienceQualification(audience: PermissionAudience, recipient: PermissionRecipient): PermissionSourceSelector['qualification'] {
    if (audience === 'everyone') return 'always';
    if (recipient.profileId === null) return 'never';
    if (audience === 'participant') return 'participant';
    return audience === 'profile' || audience === recipient.accountKind ? 'always' : 'never';
}

/**
 * Describe the ordered policy-input selectors for one structurally admitted recipient.
 * Audience selectors carry unconditional/never/participant qualification, and personal/direct-Group
 * selectors require an identified Profile. Return source descriptions only: loaders still supply
 * actual policy/membership rows and live registration facts rather than trusting a header or role.
 */
export function permissionRecipientSources(recipient: PermissionRecipient): readonly PermissionSourceSelector[] {
    return PERMISSION_SOURCE_POSITIONS.map(position => {

        // Personal and direct-group queries select only this recipient's identity;
        // the source owner still reads their actual rows and membership relationships.
        if (position === 'personal' || position === 'group') {
            return {position, target: {kind: position}, qualification: recipient.profileId ? 'always' : 'never'};
        }
        const candidates = PERMISSION_AUDIENCES.filter(audience => permissionAudiencePosition(audience) === position);
        const audience = candidates.find(value => permissionAudienceQualification(value, recipient) !== 'never') ?? candidates[0]!;
        return {position, target: {kind: 'audience', audience}, qualification: permissionAudienceQualification(audience, recipient)};
    });
}

/**
 * Map an upstream Event winner's specificity to its child-inheritance destination.
 * Personal and Group sources retain their narrow positions; broad audience winners enter at
 * Participant. The mapping is shared by detailed and relational/word consumers, without changing
 * the upstream identity or declaring that its participation/acceptance conditions are satisfied.
 */
export function permissionInheritedPosition(position: PermissionSourcePosition): PermissionSourcePosition {
    return position === 'personal' || position === 'group' ? position : 'participant';
}

/**
 * Recognize exactly the connection Read/Manage Use pairs that can form independent positive floors.
 * The supplied pair is assumed structurally admitted; all other capabilities/responsibilities
 * return false. A match defines floor identity only, without granting content Read, delegation
 * or any action before actual complete Event source evidence is resolved.
 */
export function isMandatoryPermissionPair(pair: PermissionPair): boolean {
    return pair.responsibility === 'use' && (pair.capability === 'connections.read' || pair.capability === 'connections.manage');
}

// Low to high specificity. At an equivalent position local explicit values win
// over Event inputs. Both direct evaluation and SQL compile this exact order.
export const PERMISSION_RESOLUTION_SLOTS: readonly PermissionResolutionSlot[] = Object.freeze([
    ...PERMISSION_SOURCE_POSITIONS.flatMap(position => {

        // Derive inherited positions and local order from the shared Event specificity mapping.
        // Equivalent Event inputs are visited first so local explicit values win.
        const inherited = PERMISSION_SOURCE_POSITIONS.some(source => permissionInheritedPosition(source) === position);
        const local: PermissionResolutionSlot = {position, origin: 'local'};
        return inherited ? [{position, origin: 'event' as const}, local] : [local];
    }),
].map(slot => Object.freeze(slot)));

export const PERMISSION_BOOLEAN_ALGEBRA: PermissionDecisionAlgebra<boolean> = Object.freeze({
    falseValue: false,

    /**
     * Combine the supplied boolean facts by conjunction for the generic permission resolver.
     * Both facts must hold before the represented condition is true. Inputs come from the caller's
     * already validated logical facts; no policy source or recipient is loaded by this operation.
     */
    and: (left: boolean, right: boolean) => left && right,

    /**
     * Combine the supplied boolean facts by disjunction for the generic permission resolver.
     * Either fact can satisfy the represented condition. This primitive supplies representation
     * only; source ordering, completeness and authority remain with the shared resolver.
     */
    or: (left: boolean, right: boolean) => left || right,

    /**
     * Negate the supplied boolean fact for generic decision qualification.
     * Return its boolean complement without assigning a policy value or treating missing evidence
     * as Deny. The surrounding resolver still owns complete-source and precedence semantics.
     */
    not: (value: boolean) => !value,
});

/**
 * Fold supplied low-to-high decision inputs through the caller's boolean/word/SQL algebra.
 * Each explicit Allow can replace lower absence/denial, while Deny clears Allow within the same
 * class. Return the final represented Allow without selecting provenance, checking source
 * completeness or adding protected ownership/mandatory floors handled by the effective resolver.
 */
export function resolvePermissionAllow<T>(inputs: readonly PermissionDecisionInput<T>[], algebra: PermissionDecisionAlgebra<T>): T {
    let allowed = algebra.falseValue;

    // Each more-specific Allow sets its bit, and any Deny clears that bit afterwards.
    // This preserves the lower decision for absence and lets equal-origin Deny win,
    // without expanding a conditional's repeated inputs in the SQL algebra.
    for (const input of inputs) {
        allowed = algebra.and(algebra.or(allowed, input.allow), algebra.not(input.deny));
    }
    return allowed;
}

/**
 * Select the highest explicit source class from supplied ordered inputs without copying source identities.
 * algebra detects either Allow or Deny; chooseIndex combines that represented condition/current
 * index with the previous winner, starting at empty. Callers retain their own winner representation
 * and provenance, so absence preserves the prior class and no persistent authority rank is created.
 */
export function resolvePermissionWinner<T, Result>(inputs: readonly PermissionDecisionInput<T>[],
    algebra: PermissionDecisionAlgebra<T>, chooseIndex: PermissionWinnerChoice<T, Result>,
    empty: Result): Result {
    let winner = empty;

    // Higher explicit classes replace lower ones in the identical shared order
    // used by the Allow fold. Absence retains the previous source or empty marker.
    for (const [index, input] of inputs.entries()) {
        winner = chooseIndex(algebra.or(input.allow, input.deny), index, winner);
    }
    return winner;
}

/**
 * Apply one selector qualification to a represented value using the supplied participant fact/algebra.
 * The never qualification produces the algebra's false value; participant qualification intersects the live fact;
 * unconditional qualification retains value. The helper does not load registration or infer it
 * from another relationship, allowing the same rule to serve boolean, word and SQL resolution.
 */
function qualifiedSource<T>(value: T, qualification: PermissionSourceSelector['qualification'], participant: T,
    algebra: PermissionDecisionAlgebra<T>): T {
    if (qualification === 'never') return algebra.falseValue;
    return qualification === 'participant' ? algebra.and(participant, value) : value;
}

/**
 * Resolve an upstream Event's Allow and winning class before child inheritance is considered.
 * The supplied recipient/facts select audience qualifications and actual ownership, with owner
 * input added after ordinary classes only for applicable bits. algebra and chooseWinner define
 * representation, while empty initializes provenance. Acceptance and child participation rules
 * remain a separate later step rather than changing which source actually won at Event.
 */
export function resolvePermissionEvent<T, Winner>(recipient: PermissionRecipient, facts: PermissionEventResolutionFacts<T>,
    algebra: PermissionDecisionAlgebra<T>, chooseWinner: PermissionWinnerChoice<T, Winner>,
    empty: Winner): PermissionEventResolution<Winner, T> {
    const sources = permissionRecipientSources(recipient);
    const inputs = sources.map((source, position) => ({
        allow: qualifiedSource(facts.decisions[position]!.allow, source.qualification, facts.participant, algebra),
        deny: qualifiedSource(facts.decisions[position]!.deny, source.qualification, facts.participant, algebra),
    }));

    // Actual Event ownership is its final upstream class; child inheritance qualification still happens later.
    inputs.push({allow: algebra.and(facts.applicable, facts.owner), deny: algebra.falseValue});
    return {allow: resolvePermissionAllow(inputs, algebra), winner: resolvePermissionWinner(inputs, algebra, chooseWinner, empty)};
}

/**
 * Build local and qualified inherited decision classes from supplied recipient/source facts.
 * Only the actual upstream winner can flow through accepted optional pairs. Broad Event winners
 * need Event participation; personal/Group winners retain their narrow eligibility, and local
 * explicit ties are visited later. Mandatory connection floors stay independent of optional
 * acceptance/ordinary denial. Return represented inputs/floor without applying final completeness
 * or protected local ownership, and give anonymous recipients no inherited authority.
 */
export function resolvePermissionInputs<T>(recipient: PermissionRecipient, facts: PermissionLocalResolutionFacts<T>,
    algebra: PermissionDecisionAlgebra<T>): PermissionResolutionInputs<T> {
    const sources = permissionRecipientSources(recipient);

    /**
     * Construct the supplied destination position's optional upstream Allow or Deny representation.
     * allow selects which upstream value is requested; the enclosing recipient/facts/algebra supply
     * winner classes, accepted pairs and live Event participation. Named Event ownership enters the
     * personal position, broad winners require registration, and mandatory pairs are excluded from
     * this optional path. No source identity or persistent policy is modified.
     */
    function inherited(position: PermissionSourcePosition, allow: boolean): T {
        if (recipient.profileId === null) return algebra.falseValue;
        let winner = algebra.falseValue;
        for (const [source, sourcePosition] of PERMISSION_SOURCE_POSITIONS.entries()) {
            if (permissionInheritedPosition(sourcePosition) === position) winner = algebra.or(winner, facts.eventWinner(source));
        }
        if (position === 'personal') winner = algebra.or(winner, facts.eventWinner(PERMISSION_SOURCE_POSITIONS.length));
        const value = allow ? facts.eventAllowed : algebra.not(facts.eventAllowed);
        const qualified = algebra.and(winner, value);
        const registered = position === 'participant' ? algebra.and(facts.eventParticipant, qualified) : qualified;
        return algebra.and(algebra.not(facts.mandatoryPairs), algebra.and(facts.accepted, registered));
    }

    const decisions = PERMISSION_RESOLUTION_SLOTS.map(slot => {
        const position = PERMISSION_SOURCE_POSITIONS.indexOf(slot.position);
        return slot.origin === 'event' ? {allow: inherited(slot.position, true), deny: inherited(slot.position, false)}
            : {allow: qualifiedSource(facts.decisions[position]!.allow, sources[position]!.qualification, facts.participant, algebra),
                deny: qualifiedSource(facts.decisions[position]!.deny, sources[position]!.qualification, facts.participant, algebra)};
    });

    // Positive connection floors require an identified recipient and upstream Allow, independently of optional acceptance.
    const floor = recipient.profileId !== null ? algebra.and(facts.mandatoryPairs, facts.eventAllowed) : algebra.falseValue;
    return {decisions, mandatory: floor};
}

/**
 * Combine the supplied complete-evidence, actual-owner, mandatory-floor and ordinary decision facts.
 * The caller's algebra represents the result; completeness intersects every possible Allow,
 * including ownership, so malformed/missing sources cannot be bypassed by a shortcut. The helper
 * does not impose operation prerequisites, authenticate the recipient or save effective authority.
 */
export function resolvePermissionEffective<T>(facts: PermissionEffectiveResolutionFacts<T>, algebra: PermissionDecisionAlgebra<T>): T {
    const ordinary = resolvePermissionAllow(facts.decisions, algebra);
    return algebra.and(facts.complete, algebra.or(facts.owner, algebra.or(facts.mandatory, ordinary)));
}

/**
 * Validate one structural recipient as anonymous-with-null-Profile or identified-with-valid-Profile UUID.
 * Unsupported account branches and incomplete/malformed identity throw TypeError. No input is
 * copied or normalized. Current account/Profile control and authentication remain the caller's
 * separate source-owned admission responsibility.
 */
export function assertPermissionRecipient(recipient: PermissionRecipient): void {
    if (!recipient || (recipient.accountKind === 'anonymous' ? recipient.profileId !== null
        : !['guest', 'fullAccount'].includes(recipient.accountKind) || !isUuidIdentity(recipient.profileId))) {
        throw new TypeError('A current admitted permission recipient is required');
    }
}

/**
 * Detach the supplied recipient's accountKind/Profile scalars, validate them and freeze the result.
 * Anonymous identity retains null; identified Profile UUIDs use the canonical logical key so
 * equivalent casing shares lookup/cache identity. Unrelated/private caller properties are not
 * retained, and structural capture does not establish current control of that Profile.
 */
export function capturePermissionRecipient(recipient: PermissionRecipient): PermissionRecipient {
    const captured = {accountKind: recipient.accountKind, profileId: recipient.profileId} as PermissionRecipient;
    assertPermissionRecipient(captured);
    if (captured.accountKind === 'anonymous') return Object.freeze(captured);
    return Object.freeze({accountKind: captured.accountKind, profileId: uuidKey(captured.profileId)});
}

/**
 * Validate the supplied finite pair selection for one known resource type without consuming it.
 * Delegate to the single synchronous pair visitor so applicability, duplicate detection and
 * caller-supplied diagnostic/missing-value options remain consistent. Catalogue errors propagate;
 * validity does not require an adopted operation or establish an actor's effective grant.
 */
export function assertPermissionPairs(type: PermissionResourceType, pairs: readonly PermissionPair[],
    options: PermissionPairValidationOptions = {invalid: 'Invalid permission selection', repeated: 'Repeated permission selection'}): void {
    visitPermissionPairs(type, pairs, undefined, options);
}

/**
 * Validate and synchronously consume supplied exact pairs for a known resource type.
 * The catalogue admits even an empty selection's host; each pair must be applicable and unique
 * by permanent ID. options retains invalid/duplicate diagnostics and optional nullish-cell error
 * class, while catalogue errors propagate. consume receives each validated scalar pair once;
 * a later failure may follow earlier callbacks, so consumers own any provisional state they build.
 */
export function visitPermissionPairs(type: PermissionResourceType, pairs: readonly PermissionPair[],
    consume?: PermissionPairVisitor,
    options: PermissionPairValidationOptions = {invalid: 'Invalid permission selection', repeated: 'Repeated permission selection'}): void {
    const seen = new Set<number>();

    // Empty selections remain scoped to a real application root as well.
    getPermissionPairs(type);
    for (const pair of pairs) {

        // Reject missing runtime cells through the same guard while retaining each
        // caller's established error class, without copying the validation itself.
        if (!pair) {
            const ErrorType = pair === null || pair === undefined ? options.missingPairError ?? RangeError : RangeError;
            throw new ErrorType(options.invalid);
        }
        const capability = pair.capability, responsibility = pair.responsibility;
        if (!isPermissionPairApplicable(type, {capability, responsibility})) {
            throw new RangeError(options.invalid);
        }

        // Applicability already proved this exact pair exists in the immutable catalogue.
        // Its permanent identity avoids allocating a tuple string for every requested cell.
        const key = PERMISSION_CATALOGUE.pair(capability, responsibility)!.id;
        if (seen.has(key)) throw new RangeError(options.repeated);
        seen.add(key);
        consume?.(capability, responsibility);
    }
}
