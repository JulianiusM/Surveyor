import type {PermissionAudience, PermissionPair, PermissionPairValidationOptions, PermissionPolicyTarget,
    PermissionRecipient, PermissionResourceType, PermissionSourcePosition} from '../../../types/PermissionPolicyTypes';
import type {PermissionDecisionAlgebra, PermissionDecisionInput, PermissionResolutionSlot, PermissionSourceSelector} from '../../../types/PermissionResolutionTypes';
import {isUuidIdentity, sameUuid} from '../lib/util';
import {isPermissionCapabilityApplicable} from './catalogue';
import {PERMISSION_AUDIENCES, PERMISSION_RESPONSIBILITIES} from './values';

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

/** IH05 places broad Event winners at Participant, retaining group/named equivalence. */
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
        // Derive inherited positions and local order from the same IH05 mapping.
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
    choose: (condition: boolean, whenTrue: boolean, whenFalse: boolean) => condition ? whenTrue : whenFalse,
});

/** Resolve the final Allow with a linear conditional fold over the same ordered inputs.
 * Provenance selection remains separate so SQL need not expand every winning-source
 * expression merely to decide whether a resource belongs in a result set. */
export function resolvePermissionAllow<T>(inputs: readonly PermissionDecisionInput<T>[], algebra: PermissionDecisionAlgebra<T>): T {
    let allowed = algebra.falseValue;
    // Each more-specific explicit input replaces the previous result. Equal-origin
    // conflicting groups still select Deny; absence preserves the lower decision.
    for (const input of inputs) {
        allowed = algebra.choose(algebra.or(input.allow, input.deny),
            algebra.and(input.allow, algebra.not(input.deny)), allowed);
    }
    return allowed;
}

/** Select the winning source class without expanding one mask per losing source.
 * The caller retains that class's actual source identities; this is transient
 * provenance for IH05 and explanations, never a stored rank or authority hierarchy. */
export function resolvePermissionWinner<T, Result>(inputs: readonly PermissionDecisionInput<T>[],
    algebra: PermissionDecisionAlgebra<T>, chooseIndex: (condition: T, index: number, otherwise: Result) => Result,
    empty: Result): Result {
    let winner = empty;
    // Higher explicit classes replace lower ones in the identical shared order
    // used by the Allow fold. Absence retains the previous source or empty marker.
    for (const [index, input] of inputs.entries()) {
        winner = chooseIndex(algebra.or(input.allow, input.deny), index, winner);
    }
    return winner;
}

/** Reject malformed structural recipients; callers still own actual current identity/control admission. */
export function assertPermissionRecipient(recipient: PermissionRecipient): void {
    if (!recipient || (recipient.accountKind === 'anonymous' ? recipient.profileId !== null
        : !['guest', 'fullAccount'].includes(recipient.accountKind) || !isUuidIdentity(recipient.profileId))) {
        throw new TypeError('A current admitted permission recipient is required');
    }
}

/** Validate a finite selection independently of current host-operation bindings. */
export function assertPermissionPairs(type: PermissionResourceType, pairs: readonly PermissionPair[],
    options: PermissionPairValidationOptions = {invalid: 'Invalid permission selection', repeated: 'Repeated permission selection'}): void {
    const seen = new Set<string>();
    // Empty selections remain scoped to a real application root as well.
    isPermissionCapabilityApplicable(type, 'resource.read');
    for (const pair of pairs) {
        // Reject missing runtime cells through the same guard while retaining each
        // caller's established error class, without copying the validation itself.
        if (!pair) {
            const ErrorType = pair === null || pair === undefined ? options.missingPairError ?? RangeError : RangeError;
            throw new ErrorType(options.invalid);
        }
        if (!isPermissionCapabilityApplicable(type, pair.capability)
            || !PERMISSION_RESPONSIBILITIES.includes(pair.responsibility)) {
            throw new RangeError(options.invalid);
        }
        const key = `${pair.capability}:${pair.responsibility}`;
        if (seen.has(key)) throw new RangeError(options.repeated);
        seen.add(key);
    }
}
