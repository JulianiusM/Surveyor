// Scalar storage and semantic vocabulary have one dependency-light runtime owner.
// Capability definitions, settings and database metadata must not be imported here.
export const PERMISSION_RESPONSIBILITIES = Object.freeze(['use', 'share', 'appoint', 'pass'] as const);
export const PERMISSION_AUDIENCES = Object.freeze(['everyone', 'profile', 'guest', 'fullAccount', 'participant'] as const);
export const PERMISSION_LOCAL_VALUES = Object.freeze(['inherit', 'allow', 'deny'] as const);
export const PERMISSION_EXPLICIT_VALUES = Object.freeze(PERMISSION_LOCAL_VALUES.filter(value => value !== 'inherit'));
