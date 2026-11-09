/** Deliver independently readable root metadata and description values before selectors, prefills or browser snapshots. */

import type {
    PermissionDescriptionProjection, PermissionRootMetadata, PermissionResourceReadRequest,
} from '../../../types/PermissionTypes';

import {getPreparedRootMetadata} from '../database/services/EntityLifecycleService';
import {APIError} from '../lib/apiError';
import {projectPermissionDescription} from './information';
import {permissionReadAllows, withPermissionResourceRead} from './reading';

/** Supply ordinary, information-limited source metadata before selector or form-prefill construction.
 * No private Event relationship, action flag or token is constructed from denied information. */
export function readPermissionRootMetadata(request: PermissionResourceReadRequest): Promise<PermissionRootMetadata> {
    return withPermissionResourceRead(request, async (manager, context) => {
        const root = await getPreparedRootMetadata(manager, {type: context.resource.resourceType, id: context.resource.resourceId});
        return {resource: context.resource, title: root.title, ...projectPermissionDescription(context, root.description)};
    });
}

/** Dedicated description delivery requires both ordinary entry and this information Read.
 * Edit authority cannot supply denied field values or comparison baselines. */
export function readPermissionDescription(request: PermissionResourceReadRequest): Promise<Required<PermissionDescriptionProjection>> {
    return withPermissionResourceRead(request, async (manager, context) => {

        // A field-specific request must reject before loading any denied value, even when an editor has action Use.
        if (!permissionReadAllows(context, {capability: 'description.read', responsibility: 'use'})) {
            throw new APIError('Description Read not allowed', {}, 403);
        }
        const root = await getPreparedRootMetadata(manager, {type: context.resource.resourceType, id: context.resource.resourceId});
        return {description: root.description ?? null};
    });
}
