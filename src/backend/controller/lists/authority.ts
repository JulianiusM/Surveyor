/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns the current shared Packing/Drivers page, item-subject and Settings-admission adapters. Read callers supply
 * their already selected root and held manager; feature method tables continue to interpret actual command/fallback
 * permissions. These adapters preserve Profile/detail admission, actual item-parent subject facts and independent
 * Settings entry without merging policies, loading protected projections or retaining authority for a later write.
 * Source evaluation remains the active legacy owner and no normalized permission path is activated here.
 */

import type {ListType} from '../../../types/server/ListTypes';
import {listPermissions} from '../../modules/lists/metadata';
import type {EntityBase} from '../../../types/server/UserTypes';
import {ApiProblem} from '../../modules/api/errors';
import {requireApiProfileId} from '../../modules/api/session';
import {getEntityViewAdmission} from '../../modules/event/linkage';
import type {EntityManager} from 'typeorm';
import {entityMethodPermission, entityPropertyPermission} from '../../modules/permissions/legacy/declarations';
import {evaluateSubject, isOwner} from '../../modules/permissions/legacy/evaluation';
import type {
    PermView,
    SessionLike,
    AdministratorProfileReference,
} from '../../../types/server/PermissionTypes';

/**
 * Admit a Packing/Drivers detail-page read for an already selected root on the supplied manager. Require a Profile,
 * resolve current list permissions with optional shared caches, then require the existing linked-resource view
 * admission to return render. A denied view raises FORBIDDEN before the caller projects detail data. Return the
 * same permission view for that read; this helper loads no detail collection and reserves no future write
 * authority.
 */
export async function authorizeListRead(type: ListType, manager: EntityManager, list: EntityBase,
    session: SessionLike, caches?: import('../../../types/server/PermissionTypes').PermEngineCaches): Promise<PermView> {

    // Keep Profile admission before source evaluation and linked-resource detail-page admission.
    requireApiProfileId(session);
    const permissions = await listPermissions(type, manager, list, session, caches);
    if (await getEntityViewAdmission(type, list, session, manager, permissions) !== 'render') throw new ApiProblem('FORBIDDEN');
    return permissions;
}

/**
 * Evaluate the canonical legacy item subject for a selected Packing/Drivers item and its loaded root. Use item's
 * Profile attribution as item owner, list owner as parent owner and the persisted list Event on both descriptors.
 * Reuse the supplied session, manager and optional caches, returning the existing item/parent fallback permission
 * view. The caller must establish actual item/root scope and interpret its feature method table; this helper
 * neither admits a specific command nor substitutes a loaded relation for a physical parent check.
 */
export function listItemPermissions(type: ListType, manager: EntityManager, list: EntityBase,
    item: AdministratorProfileReference, session: SessionLike,
    caches?: import('../../../types/server/PermissionTypes').PermEngineCaches): Promise<PermView> {

    // Keep item attribution and actual root ownership separate in the existing item/parent subject.
    return evaluateSubject({kind: 'item', item: {entityType: `${type}Item`, entityId: item.id,
            ownerId: item.profileId, eventId: list.eventId}, parent: {entityType: type, entityId: list.id,
            ownerId: list.ownerId, eventId: list.eventId}}, session, caches, manager);
}

/**
 * Decide whether the current Packing/Drivers settings workspace has any available operation for this actor. Use the
 * supplied permission view for title/description and header/Event/ACL methods, plus root ownership or an
 * authenticated-account duplicate grant. Return a Boolean only; the enclosing settings reader retains Profile
 * admission and independently gates private ACL/parent/lifecycle regions. Workspace entry does not grant every
 * displayed command.
 */
export function mayOpenListSettings(type: ListType, list: EntityBase, permissions: PermView, session: SessionLike): boolean {

    // Any existing settings operation may admit the workspace; each protected region is checked separately.
    return permissions.has(entityPropertyPermission(type, 'title')!)
        || permissions.has(entityPropertyPermission(type, 'description')!)
        || permissions.allow(entityMethodPermission('editHeader'))
        || permissions.allow(entityMethodPermission('changeEvent'))
        || permissions.allow(entityMethodPermission('managePermissions'))
        || isOwner(session, list.ownerId)
        || Boolean(session.auth?.user && permissions.allow(entityMethodPermission('duplicate')));
}
