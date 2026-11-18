/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Shares the exact header-only settings comparison across Event, Activity, Packing and Drivers.
 * Prepared writes revalidate the original Session and current field authority before reading the
 * private reference. The held feature writer and response preparation complete before the existing
 * file owner retires the former image after commit.
 */
import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';
import type {PermissionAuthorityAction, SessionLike} from '../../types/server/PermissionTypes';
import type {EntityHeaderBaselineContract, MutationResultContract} from '../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../types/shared/ApiTypes';
import type {EntityType} from '../../types/shared/UtilityTypes';
import {uuidKey} from '../../common/lib/uuid';
import {ApiProblem} from './api/errors';
import {requireLockedApiSessionGeneration} from './api/session';
import {comparisonToken, requireFieldComparison} from './api/transport';
import * as activity from './database/services/ActivityService';
import * as drivers from './database/services/DriverService';
import * as event from './database/services/EventService';
import {getPreparedRootHeader} from './database/services/EntityLifecycleService';
import * as packing from './database/services/PackingService';
import {performImageSwap} from './lib/files/fileCommons';
import {captureFrontendSessionIdentity} from './lib/identity/frontendSession';
import {permissionAuthorityReadContext, withPermissionAuthority} from './permissions/management/administration';
import {permissionOperationAllowed} from './permissions/reading/reading';

const writers = {activity: activity.updateHeaderImage, drivers: drivers.updateHeaderImage,
    event: event.updateHeaderImage, packing: packing.updateHeaderImage};

/** Bind only the saved header field, with the existing settings domain and logical root identity. */
export function rootHeaderToken(type: EntityType, id: string, header: string | null | undefined, session: SessionLike): string {
    return comparisonToken(`${type}-settings`, uuidKey(id), session, {header: header ?? null});
}

/** Enter the existing Session-first authority transaction and qualify this finite header operation before reading its path. */
function withHeaderAuthority<Result>(type: keyof typeof writers, id: string, input: ApiSessionAdmissionEvidence,
    action: PermissionAuthorityAction<Result>): Promise<Result> {
    const evidence = {...input, identity: captureFrontendSessionIdentity(input.identity)};
    return withPermissionAuthority({resourceType: type, resourceId: id}, evidence.identity, [], async (manager, context) => {
        if (!permissionOperationAllowed(permissionAuthorityReadContext(context), 'resource.header.edit')) throw new ApiProblem('FORBIDDEN');
        return action(manager, context);
    }, {session: {id: evidence.sessionId, validate: validateSession}});

    /** Validate the captured generation through the configured store after the coordinator takes its existing Session lock. */
    function validateSession(_stored: unknown, manager: EntityManager): Promise<void> {
        return requireLockedApiSessionGeneration(manager, evidence);
    }
}

/** Provide a header-only comparison under the same current field authority as the write. */
export function readPermissionHeaderBaseline(type: keyof typeof writers, id: string,
    evidence: ApiSessionAdmissionEvidence): Promise<EntityHeaderBaselineContract> {
    return withHeaderAuthority(type, id, evidence, async (manager, context) => {
        const header = await getPreparedRootHeader(manager, {type, id: context.resource.resourceId});
        return {editToken: rootHeaderToken(type, context.resource.resourceId, header, context.session)};
    });
}

/** Compare and persist the selected reference, then let the existing image swap retire the actual old file after commit. */
export async function savePermissionHeader(type: keyof typeof writers, id: string, file: Express.Multer.File | undefined,
    editToken: string | undefined, input: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {

    /** Retain the exact saved path for comparison and cleanup on a successful original transaction. */
    function replace(rootId: string, path?: string | null) {
        return withHeaderAuthority(type, rootId, input, async (manager, context) => {

            // The manager holds the actual root. The old path remains private even when it becomes cleanup evidence.
            const resourceId = context.resource.resourceId;
            const previousImage = await getPreparedRootHeader(manager, {type, id: resourceId});
            requireFieldComparison(editToken, rootHeaderToken(type, resourceId, previousImage, context.session), ['header']);
            const changed = (path ?? null) !== previousImage;
            if (changed) await writers[type](resourceId, path, manager);

            // Preparation can still fail before commit. The swap removes a distinct old file only after success.
            prepare?.({changed});
            return {changed, previousImage: changed ? previousImage : null};
        });
    }

    // Return only the mutation receipt. The private prior reference belongs to the existing swap.
    const {changed} = await performImageSwap({id}, replace, file);
    return {changed};
}
