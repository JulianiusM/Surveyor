/**
 * Owns prepared normalized-permission root metadata and dedicated description delivery.
 * The shared resource-read boundary admits current actor control and ordinary Read on one snapshot
 * before these adapters load their source-owned fields. General metadata omits an unreadable
 * description; dedicated description reads require that information permission before loading it.
 * These projections supply selectors/prefills without private Event relationships, action flags
 * or comparison tokens and do not activate a replacement for legacy routes.
 */

import type {PermissionDescriptionProjection, PermissionRootMetadata, PermissionResourceReadRequest} from '../../../../types/server/PermissionTypes';

import {getPreparedRootMetadata} from '../../database/services/EntityLifecycleService';
import {APIError} from '../../lib/errors';
import {projectPermissionDescription} from './information';
import {permissionReadAllows, withPermissionResourceRead} from '../reading/reading';

/**
 * Read the request's ordinary root metadata through the shared current resource-read boundary.
 * The admitted manager/context selects the actual stored root, then independent description Read
 * controls whether that field enters the returned resource/title projection. No parent relation,
 * action affordance or comparison baseline is inferred from general metadata visibility; source
 * and admission failures retain the shared read owner's rejection behavior.
 */
export function readPermissionRootMetadata(request: PermissionResourceReadRequest): Promise<PermissionRootMetadata> {
    return withPermissionResourceRead(request, async (manager, context) => {
        const root = await getPreparedRootMetadata(manager, {type: context.resource.resourceType, id: context.resource.resourceId});
        return {resource: context.resource, title: root.title, ...projectPermissionDescription(context, root.description)};
    });
}

/**
 * Read a dedicated description only after ordinary resource Read and independent information Use.
 * The request is captured/admitted by the shared snapshot owner. A denied description throws
 * APIError 403 before its value is loaded, even when the actor may edit a field. Return the
 * required description field, normalizing absence to null without producing an editor token
 * or using action authority to disclose a forbidden baseline.
 */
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
