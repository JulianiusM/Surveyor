/**
 * Owns bounded permission-label lookup for editors receiving server catalogue identities.
 * Only exact keys from the generated permission-message registry reach the caller's translator;
 * a loaded older client receives the common error label for an unknown newer key. This lookup
 * provides display text rather than validating a permission declaration or granting access.
 */

import {permissionMessageKeys} from './generated/permissions';
import type {PermissionOperationBlockedReasonContract} from '../../types/shared/ApiSchemas';
import type {Translator} from '../../types/shared/LocalizationTypes';

/**
 * Translate an exact permission registry key through the supplied caller-bound translator.
 * Own-key membership is required before looking up the generated message key. Unknown keys,
 * including keys newer than a loaded editor, return common.error rather than arbitrary server
 * text; the helper neither mutates the catalogue nor authorizes the represented capability.
 */
export function permissionLabel(key: string, translate: Translator): string {
    if (!Object.hasOwn(permissionMessageKeys, key)) return translate('common.error');
    return translate(permissionMessageKeys[key as keyof typeof permissionMessageKeys]);
}

/** Translate a reported actor prerequisite, with the current operation's more precise relationship wording when supplied. */
export function actorPrerequisiteLabel(reason: PermissionOperationBlockedReasonContract | undefined, translate: Translator,
    relationshipExplanation?: string): string | undefined {
    if (reason === 'relationship' && relationshipExplanation) return relationshipExplanation;
    return reason && translate(`common.actorPrerequisite.${reason}`);
}
