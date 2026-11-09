/** Assemble shared entity cards from admitted content and explicit lifecycle/action context.
 * Overview and Event attachments reuse this owner; the caller alone admits the source and its private parent. */

import type {Entity, EntityCardAppearance, EntityCardActions, EntityCardWithActions} from '../../../types/UserTypes';
import type {components} from '../../../types/api/v1';
import {entityApiCollection, isEntityType} from './util';

/** Preserve current ownership/lifecycle command presentation for existing callers before sharing ordinary assembly. */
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

/** Select the actual card wire fields; unknown archival/action context stays omitted rather than becoming false. */
export function presentEntityCard(card: Omit<Entity, 'ownerId' | 'eventId' | 'headerImg' | 'archive'>,
    appearance: EntityCardAppearance & Required<Pick<EntityCardAppearance, 'archived' | 'inheritedArchived'>>,
    actions: EntityCardActions): EntityCardWithActions;
export function presentEntityCard(card: Omit<Entity, 'ownerId' | 'eventId' | 'headerImg' | 'archive'>,
    appearance: EntityCardAppearance, actions?: EntityCardActions): components['schemas']['EntityCard'];
export function presentEntityCard(card: Omit<Entity, 'ownerId' | 'eventId' | 'headerImg' | 'archive'>, appearance: EntityCardAppearance,
    actions?: EntityCardActions): components['schemas']['EntityCard'] {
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
            duplicate: actions.capabilities.duplicate, remove: actions.capabilities.remove}} : {}),
        children: card.overview ? {total: card.overview.total, matching: card.overview.matching} : null};
}
