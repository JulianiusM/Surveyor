/** Project the existing API label fields from the canonical text in the API's fallback language. */

import type {PermissionPair, PermissionResourceType} from '../../../../types/server/PermissionTypes';
import {permissionText} from '../../../../common/localization/permissionLabels';
import {createTranslator} from '../../../../common/localization/translator';

const {t} = createTranslator('en');

/** Browser and SSR editors resolve the same text in their current locale from the wire identities. */
export function permissionPairPresentation(resourceType: PermissionResourceType, pair: PermissionPair) {
    return {...pair, ...permissionText(pair.capability, t, resourceType)};
}
