/**
 * Owns the dependency-light scalar vocabulary of the prepared normalized permission model.
 * Independent Use/Share/Appoint/Pass meanings explicitly declare which responsibility manages a
 * cell change; no numeric hierarchy is inferred. Fixed audiences and Inherit/Allow/Deny values
 * share this runtime owner with compilers and storage consumers. Capability applicability,
 * feature operations and active legacy mask authorization are defined by their separate owners.
 */

import type {PermissionCatalogueResponsibility, PermissionResponsibility} from '../../../../types/server/PermissionTypes';
import {permissionAudiences, permissionLocalValues, permissionResponsibilities} from '../../../../common/generated/domainChoices';

// Scalar storage and semantic vocabulary have one dependency-light runtime owner.
// Capability definitions, settings and database metadata must not be imported here.
// Each independent responsibility declares the authority required to change its cells.
// Adding a role changes metadata and explicit supported pairs, never an evaluator branch.
export const PERMISSION_RESPONSIBILITY_DEFINITIONS = Object.freeze({
    use: Object.freeze({meaning: 'Exercise this capability in its independently admitted context.', management: 'share' as const}),
    share: Object.freeze({meaning: 'Change another subject\'s Use of this capability.', management: 'appoint' as const}),
    appoint: Object.freeze({meaning: 'Change another subject\'s Share of this capability.', management: 'pass' as const}),
    pass: Object.freeze({meaning: 'Change another subject\'s Appoint or Pass of this capability.', management: 'pass' as const}),
} satisfies Record<PermissionResponsibility, Omit<PermissionCatalogueResponsibility<PermissionResponsibility>, 'id'>>);
export const PERMISSION_RESPONSIBILITIES = permissionResponsibilities;

// Management qualification follows the declared cell-change relationships. A future independent
// responsibility does not become management merely because it is different from Use.
const managementResponsibilities: ReadonlySet<PermissionResponsibility> = new Set(
    Object.values(PERMISSION_RESPONSIBILITY_DEFINITIONS).map(definition => definition.management));

/**
 * Identify a responsibility explicitly used by the catalogue to manage another cell's value.
 * Inspection, maintenance and feature Settings entry share this semantic classification instead of
 * assuming that every non-Use responsibility grants management. This predicate selects vocabulary
 * only; a caller must still require the actual capability's current effective Allow.
 */
export function isPermissionManagementResponsibility(responsibility: PermissionResponsibility): boolean {
    return managementResponsibilities.has(responsibility);
}

export const PERMISSION_AUDIENCES = permissionAudiences;
export const PERMISSION_LOCAL_VALUES = permissionLocalValues;
export const PERMISSION_EXPLICIT_VALUES = Object.freeze(PERMISSION_LOCAL_VALUES.filter(value => value !== 'inherit'));
