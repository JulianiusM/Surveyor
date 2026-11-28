/**
 * Owns bounded permission-label lookup for editors receiving server catalogue identities.
 * Only exact keys from the generated permission-message registry reach the caller's translator;
 * a loaded older client receives the common error label for an unknown newer key. This lookup
 * provides display text rather than validating a permission declaration or granting access.
 */

import {normalizedPermissionWording} from './generated/permissions';
import type {NormalizedPermissionEditorPairContract, PermissionOperationBlockedReasonContract} from '../../types/shared/ApiSchemas';
import type {MessageKey, Translator} from '../../types/shared/LocalizationTypes';

/** Resolve normalized permission text. A host override applies only when the caller knows that resource type. */
export function permissionText(capability: string, translate: Translator, resourceType?: string):
    Pick<NormalizedPermissionEditorPairContract, 'label' | 'help'> {
    if (!Object.hasOwn(normalizedPermissionWording.defaults, capability)) return {label: translate('common.error'), help: ''};

    const name = capability as keyof typeof normalizedPermissionWording.defaults;
    const defaults = normalizedPermissionWording.defaults[name];
    const types = normalizedPermissionWording.overrides;
    const overrides = resourceType && Object.hasOwn(types, resourceType)
        ? types[resourceType as keyof typeof types] : undefined;
    const wording = overrides && Object.hasOwn(overrides, name)
        ? (overrides as Partial<Record<typeof name, Partial<Record<keyof typeof defaults, MessageKey>>>>)[name] : undefined;
    return {label: translate(wording?.label ?? defaults.label), help: translate(wording?.help ?? defaults.help)};
}

/** Select editor rows using the catalogue projection. Existing snapshots and saved pairs stay complete. */
export function isPermissionEditorChoiceVisible(resourceType: string, capability: string): boolean {
    const hidden = normalizedPermissionWording.hidden;
    return !Object.hasOwn(hidden, resourceType)
        || !hidden[resourceType as keyof typeof hidden].some(candidate => candidate === capability);
}

/** Preserve the current controls for a resource type with an explicitly deferred editor redesign. */
export function retainsFullPermissionEditor(resourceType: string): boolean {
    return normalizedPermissionWording.fullEditors.some(type => type === resourceType);
}

/** Translate a reported actor prerequisite, with the current operation's more precise relationship wording when supplied. */
export function actorPrerequisiteLabel(reason: PermissionOperationBlockedReasonContract | undefined, translate: Translator,
    relationshipExplanation?: string): string | undefined {
    if (reason === 'relationship' && relationshipExplanation) return relationshipExplanation;
    return reason && translate(`common.actorPrerequisite.${reason}`);
}
