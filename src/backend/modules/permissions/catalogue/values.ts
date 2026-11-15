/**
 * Owns the dependency-light scalar vocabulary of the prepared normalized permission model.
 * Independent Use/Share/Appoint/Pass meanings explicitly declare which responsibility manages a
 * cell change; no numeric hierarchy is inferred. Fixed audiences and Inherit/Allow/Deny values
 * share this runtime owner with compilers and storage consumers. Capability applicability,
 * feature operations and active legacy mask authorization are defined by their separate owners.
 */

// Scalar storage and semantic vocabulary have one dependency-light runtime owner.
// Capability definitions, settings and database metadata must not be imported here.
// Each independent responsibility declares the authority required to change its cells.
// Adding a role changes metadata and explicit supported pairs, never an evaluator branch.
export const PERMISSION_RESPONSIBILITY_DEFINITIONS = Object.freeze({
    use: Object.freeze({meaning: 'Exercise this capability in its independently admitted context.', management: 'share' as const}),
    share: Object.freeze({meaning: 'Change another subject\'s Use of this capability.', management: 'appoint' as const}),
    appoint: Object.freeze({meaning: 'Change another subject\'s Share of this capability.', management: 'pass' as const}),
    pass: Object.freeze({meaning: 'Change another subject\'s Appoint or Pass of this capability.', management: 'pass' as const}),
});
export const PERMISSION_RESPONSIBILITIES = Object.freeze(
    Object.keys(PERMISSION_RESPONSIBILITY_DEFINITIONS) as (keyof typeof PERMISSION_RESPONSIBILITY_DEFINITIONS)[]);
export const PERMISSION_AUDIENCES = Object.freeze(['everyone', 'profile', 'guest', 'fullAccount', 'participant'] as const);
export const PERMISSION_LOCAL_VALUES = Object.freeze(['inherit', 'allow', 'deny'] as const);
export const PERMISSION_EXPLICIT_VALUES = Object.freeze(PERMISSION_LOCAL_VALUES.filter(value => value !== 'inherit'));
