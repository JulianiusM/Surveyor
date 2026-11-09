/** Share exact permission identities, recipient eligibility and precedence algebra across direct, compiled and SQL evaluation. */

import type {
    PermissionWinnerChoice, PermissionPairVisitor, PermissionAudience, PermissionPair,
    PermissionPairValidationOptions, PermissionPolicyTarget, PermissionRecipient, PermissionResourceType,
    PermissionSourcePosition, PermissionDecisionAlgebra, PermissionDecisionInput,
    PermissionEffectiveResolutionFacts, PermissionEventResolutionFacts, PermissionLocalResolutionFacts,
    PermissionResolutionInputs, PermissionResolutionSlot, PermissionSourceSelector, PermissionEventResolution,
} from '../../../types/PermissionTypes';

import {isUuidIdentity, sameUuid, uuidKey} from '../lib/util';
import {getPermissionPairs, isPermissionPairApplicable, PERMISSION_CATALOGUE} from './catalogue';
import {PERMISSION_AUDIENCES} from './values';

export const PERMISSION_SOURCE_POSITIONS: readonly PermissionSourcePosition[] = Object.freeze([
    'everyone', 'profile', 'accountBranch', 'participant', 'group', 'personal',
]);

/** Match one independent capability/responsibility tuple for drafts and effective decisions. */
export function samePermissionPair(left: PermissionPair, right: PermissionPair): boolean {
    return left.capability === right.capability && left.responsibility === right.responsibility;
}

/** Match local policy identities through the application UUID owner, preserving opaque draft text. */
export function samePermissionPolicyTarget(left: PermissionPolicyTarget, right: PermissionPolicyTarget): boolean {
    if (left.kind === 'audience') return right.kind === 'audience' && left.audience === right.audience;
    if (left.kind === 'personal') return right.kind === 'personal' && sameUuid(left.profileId, right.profileId);
    return right.kind === 'group' && sameUuid(left.groupId, right.groupId);
}

/** One audience-to-specificity mapping is shared by loaded evidence and direct/SQL consumers. */
export function permissionAudiencePosition(audience: PermissionAudience): PermissionSourcePosition {
    if (!PERMISSION_AUDIENCES.includes(audience)) throw new RangeError('Unknown permission audience');
    return audience === 'guest' || audience === 'fullAccount' ? 'accountBranch' : audience;
}

/** Fixed audience eligibility is independent of local settings and operation admission. */
export function permissionAudienceQualification(audience: PermissionAudience, recipient: PermissionRecipient): PermissionSourceSelector['qualification'] {
    if (audience === 'everyone') return 'always';
    if (recipient.profileId === null) return 'never';
    if (audience === 'participant') return 'participant';
    return audience === 'profile' || audience === recipient.accountKind ? 'always' : 'never';
}

/** Select exact same-recipient policy inputs once for direct and relational compilation.
 * Registration remains a live fact, never inferred from headers, assignment or ownership. */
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

/** Place broad Event winners at Participant while retaining the group and named specificity of narrower sources. */
export function permissionInheritedPosition(position: PermissionSourcePosition): PermissionSourcePosition {
    return position === 'personal' || position === 'group' ? position : 'participant';
}

/** The mandatory positive floor has exactly two Use identities; it is not management or content authority. */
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
    and: (left: boolean, right: boolean) => left && right,
    or: (left: boolean, right: boolean) => left || right,
    not: (value: boolean) => !value,
});

/** Resolve the final Allow with a linear bitwise fold over the same ordered inputs.
 * Provenance selection remains separate so SQL need not expand every winning-source
 * expression merely to decide whether a resource belongs in a result set. */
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

/** Select the winning source class without expanding one mask per losing source.
 * The caller retains that class's actual source identities; this is transient
 * provenance for Event source qualification and explanations, never a stored rank or authority hierarchy. */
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

/** Apply one shared fixed-audience qualification to a logical bit/word/SQL value. */
function qualifiedSource<T>(value: T, qualification: PermissionSourceSelector['qualification'], participant: T,
    algebra: PermissionDecisionAlgebra<T>): T {
    if (qualification === 'never') return algebra.falseValue;
    return qualification === 'participant' ? algebra.and(participant, value) : value;
}

/** Resolve upstream values and winning classes before any child-inheritance qualification.
 * Source materialization selects the actual account branch; this shared owner applies live participation. */
export function resolvePermissionEvent<T, Winner>(recipient: PermissionRecipient, facts: PermissionEventResolutionFacts<T>,
    algebra: PermissionDecisionAlgebra<T>, chooseWinner: PermissionWinnerChoice<T, Winner>,
    empty: Winner): PermissionEventResolution<Winner, T> {
    const sources = permissionRecipientSources(recipient);
    const inputs = sources.map((source, position) => ({
        allow: qualifiedSource(facts.decisions[position]!.allow, source.qualification, facts.participant, algebra),
        deny: qualifiedSource(facts.decisions[position]!.deny, source.qualification, facts.participant, algebra),
    }));
    inputs.push({allow: algebra.and(facts.applicable, facts.owner), deny: algebra.falseValue});
    return {allow: resolvePermissionAllow(inputs, algebra), winner: resolvePermissionWinner(inputs, algebra, chooseWinner, empty)};
}

/** Compose the identical local/inherited classes for direct word evaluation and relational selection.
 * Only the winning Event class flows, local ties retain precedence, and the two positive floors stay separate. */
export function resolvePermissionInputs<T>(recipient: PermissionRecipient, facts: PermissionLocalResolutionFacts<T>,
    algebra: PermissionDecisionAlgebra<T>): PermissionResolutionInputs<T> {
    const sources = permissionRecipientSources(recipient);

    /** An accepted optional input is qualified by its actual upstream winner and genuine Event registration. */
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
    const floor = recipient.profileId !== null ? algebra.and(facts.mandatoryPairs, facts.eventAllowed) : algebra.falseValue;
    return {decisions, mandatory: floor};
}

/** Complete source evidence, protected actual ownership, ordinary precedence and mandatory floors meet here. */
export function resolvePermissionEffective<T>(facts: PermissionEffectiveResolutionFacts<T>, algebra: PermissionDecisionAlgebra<T>): T {
    const ordinary = resolvePermissionAllow(facts.decisions, algebra);
    return algebra.and(facts.complete, algebra.or(facts.owner, algebra.or(facts.mandatory, ordinary)));
}

/** Reject malformed structural recipients; callers still own actual current identity/control admission. */
export function assertPermissionRecipient(recipient: PermissionRecipient): void {
    if (!recipient || (recipient.accountKind === 'anonymous' ? recipient.profileId !== null
        : !['guest', 'fullAccount'].includes(recipient.accountKind) || !isUuidIdentity(recipient.profileId))) {
        throw new TypeError('A current admitted permission recipient is required');
    }
}

/** Capture only admitted identity scalars; structural callers may carry large/private unrelated properties. */
export function capturePermissionRecipient(recipient: PermissionRecipient): PermissionRecipient {
    const captured = {accountKind: recipient.accountKind, profileId: recipient.profileId} as PermissionRecipient;
    assertPermissionRecipient(captured);
    if (captured.accountKind === 'anonymous') return Object.freeze(captured);
    return Object.freeze({accountKind: captured.accountKind, profileId: uuidKey(captured.profileId)});
}

/** Validate a finite selection independently of current host-operation bindings. */
export function assertPermissionPairs(type: PermissionResourceType, pairs: readonly PermissionPair[],
    options: PermissionPairValidationOptions = {invalid: 'Invalid permission selection', repeated: 'Repeated permission selection'}): void {
    visitPermissionPairs(type, pairs, undefined, options);
}

/** Validate and synchronously consume each captured scalar pair once, without cloning a large request mask.
 * All consumers retain the same applicability, duplicate and runtime error rules. */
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
