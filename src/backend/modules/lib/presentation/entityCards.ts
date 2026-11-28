/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Owns internal root/header projection and the shared public resource-card field whitelist.
 * Overview and Event attachment consumers reuse explicit root kinds, opaque header-reference versions,
 * canonical endpoints and caller-qualified lifecycle/action context. Internal entities retain owner/Event
 * evidence for later admission, while public cards copy only already disclosed content and parent context.
 * No ORM lookup, permission calculation or binary delivery occurs here; callers own sources and authority.
 */

import type {EntityCardContract} from '../../../../types/shared/ApiSchemas';
import type {Entity, EntityCardAppearance, EntityCardActions, EntityCardWithActions, EntityBase} from '../../../../types/server/UserTypes';
import type {DashboardEntities} from '../../../../types/server/OverviewTypes';
import {isEntityType, ENTITIES} from '../../../../common/lib/entityIdentity';
import type {EntityType} from '../../../../types/shared/UtilityTypes';
import crypto from 'node:crypto';

/**
 * Project an existing admitted card with its caller-qualified lifecycle and owner-collection actions.
 * ownsCard/ownerCollection jointly qualify duplicate/remove for supported or explicitly shared-lifecycle
 * cards, while archive/restore and automation use the supplied archive facts. Return the shared card
 * projection without deriving authority from a saved owner/parent ID or loading undisclosed parent content.
 */
export function projectEntityCard(card: Entity, ownsCard: boolean, ownerCollection = false,
    sharedLifecycle = false): EntityCardWithActions {
    const supportedType = isEntityType(card.type);
    const ownerActions = (supportedType || sharedLifecycle) && ownerCollection && ownsCard;

    // Existing callers explicitly supply their established archive and ownership context. No ordinary read
    // infers these capabilities, and automation disclosure retains its independent existing qualification.
    return presentEntityCard(card, {archived: Boolean(card.archive?.archived),
        inheritedArchived: Boolean(card.archive?.inheritedFromEventId),
        ...((sharedLifecycle || supportedType && card.archive?.canManageAutomation) && card.archive?.hasAutomaticSchedule
            ? {automation: {paused: card.archive.autoArchivePaused, canManage: card.archive.canManageAutomation}} : {})},
    {capabilities: {archive: (supportedType || sharedLifecycle) && Boolean(card.archive?.canArchive),
        restore: (supportedType || sharedLifecycle) && Boolean(card.archive?.canRestore),
        duplicate: ownerActions, remove: ownerActions}});
}

/**
 * Describe the action-bearing card overload when complete lifecycle booleans and actions are supplied.
 * card contains admitted content only; appearance provides explicit archived/inherited values and actions
 * carries already qualified capability flags. The result preserves those required fields for existing
 * action-aware callers without treating their presence as independently verified business authority.
 */
export function presentEntityCard(card: Omit<Entity, 'ownerId' | 'eventId' | 'headerImg' | 'archive'>,
    appearance: EntityCardAppearance & Required<Pick<EntityCardAppearance, 'archived' | 'inheritedArchived'>>,
    actions: EntityCardActions): EntityCardWithActions;

/**
 * Describe ordinary card presentation when lifecycle/action information is only partially disclosed.
 * card, appearance and optional actions come from the admitted output owner. Omit unknown lifecycle
 * booleans/capabilities instead of inventing false authority; return the common card contract so this
 * projection can be reused without exposing private owner relationships or mandatory management fields.
 */
export function presentEntityCard(card: Omit<Entity, 'ownerId' | 'eventId' | 'headerImg' | 'archive'>,
    appearance: EntityCardAppearance, actions?: EntityCardActions): EntityCardContract;

/**
 * Build one whitelisted card from admitted content and explicit appearance/action context.
 * Preserve omitted versus null description, use encoded canonical URLs for known kinds and retain
 * supplied unsupported-card destinations. Copy only already disclosed Event context, lifecycle,
 * automation, visibility and collection counts; no raw ORM spread, parent lookup or authority inference
 * occurs here. Unknown optional lifecycle/actions remain absent from the returned wire object.
 */
export function presentEntityCard(card: Omit<Entity, 'ownerId' | 'eventId' | 'headerImg' | 'archive'>, appearance: EntityCardAppearance,
    actions?: EntityCardActions): EntityCardContract {
    const supportedType = isEntityType(card.type);
    const resource = encodeURIComponent(card.id);

    // Whitelist content instead of spreading an ORM or discovery source. A private parent is never inferred
    // from a saved relationship; only its separately admitted context contributes a title and destination.
    return {id: card.id, type: card.type, title: card.title,
        ...(card.description !== undefined ? {description: card.description} : {}),
        url: supportedType ? `/${card.type}/${resource}` : card.url,
        headerUrl: card.imageUrl ? supportedType ? `/api/v1/${entityApiCollection(card.type)}/${resource}/header` : card.imageUrl : null,
        headerVersion: card.imageVersion ?? null,
        eventContext: card.eventContext ? {...card.eventContext} : null,
        visibility: card.visibility ?? 'default', overviewHidden: Boolean(card.overviewHidden),
        ...(appearance.archived !== undefined ? {archived: appearance.archived} : {}),
        ...(appearance.inheritedArchived !== undefined ? {inheritedArchived: appearance.inheritedArchived} : {}),
        ...(appearance.automation ? {automation: {paused: appearance.automation.paused, canManage: appearance.automation.canManage}} : {}),
        ...(actions ? {capabilities: {archive: actions.capabilities.archive, restore: actions.capabilities.restore,
            duplicate: actions.capabilities.duplicate, remove: actions.capabilities.remove,
            ...(actions.capabilities.duplicateRequiresAccount === true ? {duplicateRequiresAccount: true as const} : {})}} : {}),
        children: card.overview ? {total: card.overview.total, matching: card.overview.matching} : null};
}

/**
 * Flatten supplied optional feature collections into internal overview entities in the established order.
 * Project Surveys, Activity plans, Packing lists, Drivers lists and Events through convertEntity with
 * their explicit root kinds. Return a new list retaining each feature's source order; callers own source
 * admission, lifecycle/visibility facts and subsequent public card whitelisting.
 */
export function convertToSingleList(entities: Partial<DashboardEntities>) {

    // Feature-specific records enter the same card projector with an explicit root type.
    const list: Entity[] = [];
    for (const survey of entities.surveys ?? []) {
        list.push(convertEntity(survey, ENTITIES.SURVEY));
    }
    for (const activity of entities.activityPlans ?? []) {
        list.push(convertEntity(activity, ENTITIES.ACTIVITY));
    }
    for (const packing of entities.packingLists ?? []) {
        list.push(convertEntity(packing, ENTITIES.PACKING));
    }
    for (const driver of entities.driversLists ?? []) {
        list.push(convertEntity(driver, ENTITIES.DRIVERS));
    }
    for (const event of entities.events ?? []) {
        list.push(convertEntity(event, ENTITIES.EVENT));
    }
    return list;
}

/**
 * Derive an opaque stable header-image version from a supplied stored path reference.
 * Return SHA-256 base64url text for a nonempty path or null for absence, without reading file bytes or
 * exposing the path in the result. A changed reference changes identity; overwritten bytes at the same
 * path are not detected here. Source admission and whether a header exists remain caller-owned.
 */
export function getHeaderImageVersion(storagePath?: string | null): string | null {
    return storagePath ? crypto.createHash('sha256').update(storagePath).digest('base64url') : null;
}

/**
 * Select the existing versioned collection segment for an admitted finite entity kind.
 * Map Event, Drivers, Survey and Activity explicitly, with the declared remaining Packing kind taking
 * the final branch. Return address metadata only; this helper validates neither arbitrary runtime kinds
 * nor resource identity and cannot substitute for the operation's generated contract or access checks.
 */
export function entityApiCollection(type: EntityType): string {
    return type === 'event' ? 'events' : type === 'drivers' ? 'drivers-lists'
        : type === 'survey' ? 'surveys' : type === 'activity' ? 'activity-plans' : 'packing-lists';
}

/**
 * Project an admitted root's canonical header endpoint and opaque storage-reference version.
 * Use the selected entity collection and encoded root ID only when headerImg is present, otherwise
 * return null fields. Hashing does not inspect bytes or disclose the stored path; callers still own
 * current ordinary Read, binary delivery, file existence and admission of the supplied root kind.
 */
export function projectEntityHeader(type: EntityType, root: Pick<EntityBase, 'id' | 'headerImg'>) {
    return {headerUrl: root.headerImg ? `/api/v1/${entityApiCollection(type)}/${encodeURIComponent(root.id)}/header` : null,
        headerVersion: getHeaderImageVersion(root.headerImg)};
}

/**
 * Project one loaded root into the existing internal overview Entity representation for its explicit kind.
 * Keep content, source owner/Event IDs and ordinary URL, with optional header address and opaque image
 * version. This internal shape deliberately retains relationship evidence for later admitted presentation;
 * it is not a raw wire DTO or proof that owner/parent information may be disclosed to the current reader.
 */
export function convertEntity(entity: EntityBase, entityType: EntityType) {
    const entityUrl = `/${entityType}/${entity.id}`
    return {
        id: entity.id,
        title: entity.title,
        description: entity.description,
        imageUrl: entity.headerImg ? `${entityUrl}/header` : undefined,
        imageVersion: getHeaderImageVersion(entity.headerImg),
        type: entityType,
        ownerId: entity.ownerId,
        url: entityUrl,
        eventId: entity.eventId,
    } as Entity;
}
