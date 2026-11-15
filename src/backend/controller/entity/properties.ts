/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns shared resource scalar normalization and individually admitted legacy property presentation. Feature
 * adapters reuse current basic-field Joi rules, sparse transport cleanup, Event deadline formatting and the
 * existing property-write admission rather than copying field vocabularies or interpreting visible controls as
 * grants. The projector keeps current parent identity separate from independently admitted labels/navigation and
 * retains each feature's actor, ownership, export/header/link rules. Existing controllers and DBAL keep actual
 * writes and lifetimes.
 */

import type {
    EntityPropertyFieldScope,
    BasicEntityPropertyPatch,
    EntityPropertyField,
    EntityPropertyPresentation,
} from '../../../types/server/EntityTypes';
import Joi from 'joi';
import type {EntityBase} from '../../../types/server/UserTypes';
import {projectCurrentEntityEvent} from '../../modules/event/linkage';
import type {EntityManager} from 'typeorm';
import * as eventService from '../../modules/database/services/EventService';
import {APIError} from '../../modules/lib/errors';
import {requireSessionProfileId} from '../../modules/lib/identity/session';
import {
    assertEditableEntityFields,
    entityMethodPermission,
    entityPropertyFields,
} from '../../modules/permissions/legacy/declarations';
import {evaluateSubject, isOwner} from '../../modules/permissions/legacy/evaluation';
import type {SessionLike} from '../../../types/server/PermissionTypes';
import type {EntityType} from '../../../types/shared/UtilityTypes';

/**
 * Prepare a possible JSON list metadata patch for the generated validator without deciding its field vocabulary.
 * Return nullish/nonobject/array input unchanged so validation can reject its original shape. For an object, copy
 * entries, remove explicit undefined values, trim a string title and convert an empty description to null for an
 * explicit clear. Unknown keys remain for downstream validation; this preprocessing performs no grant check,
 * persistence or whole-form validation.
 */
export function normalizeListMetadataPatch(body: unknown): unknown {

    // Copy only object input; invalid transport shapes must reach the generated validator unchanged.
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const fields = {...body} as Record<string, unknown>;

    // JSON cannot carry undefined, so v1 treats these keys as omitted. The separate
    // direct adapter retains its original own-key validation.
    for (const [key, value] of Object.entries(fields)) if (value === undefined) delete fields[key];

    // Keep the existing form semantics: trim titles and interpret an empty description as an explicit clear.
    if (typeof fields.title === 'string') fields.title = fields.title.trim();
    if (fields.description === '') fields.description = null;
    return fields;
}

/**
 * Format a possibly stored deadline instant as the seconds-bearing datetime-local value expected by the edit
 * parser. Falsy or invalid value yields null. For a valid Date/string conversion, use the supplied timezone when
 * Intl accepts it, otherwise format in UTC, including the existing fallback for absent zones. Assemble named
 * year/month/day/time parts without locale punctuation; this is a display conversion only and neither validates an
 * edit nor changes saved deadlines.
 */
export function deadlineInputValue(value: unknown, timezone: unknown): string | null {

    // Missing/invalid instants have no edit value. Formatting never turns them
    // into a default date or rewrites the persisted deadline.
    if (!value) return null;
    const date = new Date(value as string | Date);
    if (!Number.isFinite(date.getTime())) return null;

    // Use the selected zone when Intl accepts it; the existing UTC fallback
    // keeps a valid instant editable even if its stored zone is unsupported.
    let formatter: Intl.DateTimeFormat;
    try {
        formatter = new Intl.DateTimeFormat('en-CA', {timeZone: String(timezone || 'UTC'), hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    } catch {
        formatter = new Intl.DateTimeFormat('en-CA', {timeZone: 'UTC', hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    }

    // Build the datetime-local wall value from named parts, independent of
    // locale punctuation or the server's own display zone.
    const parts = new Map(formatter.formatToParts(date).map(

        /**
         * Index one Intl date/time part by its semantic type for punctuation-independent wall-time assembly. Retain
         * the formatter's value exactly; timezone selection and invalid-instant handling occur before this
         * conversion.
         */
        part => [part.type, part.value]));
    return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}T${parts.get('hour')}:${parts.get('minute')}:${parts.get('second')}`;
}

/**
 * Build fresh shared Joi field rules for resource title and description validation. Titles trim and require 1..255
 * characters when supplied; descriptions permit empty/null and are bounded at 16000 characters. Return only the
 * scalar rules so each feature can compose its own required keys, unknown-key policy and dated fields. This helper
 * validates no object and makes no permission or persistence decision.
 */
export function basicEntityPropertyRules() {

    // Create fresh scalar schemas so feature-specific whole-object composition remains independent.
    return {title: Joi.string().trim().min(1).max(255), description: Joi.string().max(16000).allow('', null)};
}

/**
 * Validate and normalize a title/description patch for the otherwise undated root features. Require at least one
 * recognized field and reject unknown keys using the shared scalar rules. Preserve aggregated Joi failure text
 * while attaching only the first applicable value-free title/description cause to the existing 400 APIError. On
 * success, convert empty description to null and return the validated patch; actor admission and saving occur
 * elsewhere.
 */
export function normalizeBasicProperties(body: unknown): BasicEntityPropertyPatch {

    // Require a nonempty recognized patch before mapping any authored-field validation cause.
    const schema = Joi.object(basicEntityPropertyRules())
        .min(1).unknown(false).required();
    const {value, error} = schema.validate(body, {abortEarly: false});
    if (error) {

        // Preserve shared validation while identifying only the authored field
        // and rule for an actionable, value-free versioned explanation.
        const detail = error.details[0];
        let cause: string | undefined;
        if (detail?.path[0] === 'title') cause = 'ENTITY_TITLE_INVALID';
        else if (detail?.path[0] === 'description' && detail.type === 'string.max') cause = 'ENTITY_DESCRIPTION_TOO_LONG';
        throw new APIError(error.message, {}, 400, {cause});
    }

    // An admitted empty description is an explicit clear; omission keeps the stored field unchanged at the writer.
    if (value.description === '') value.description = null;
    return value;
}

/**
 * Require the current Profile and each supplied basic-property grant before a direct feature update. Build the
 * legacy entity subject from type and the persisted entity's owner/current Event, never a proposed relationship.
 * Evaluate that subject with the captured session and let the canonical field policy enforce supplied body keys,
 * including Survey's ownership rule. The caller already supplied the resource; this adapter neither validates
 * values nor performs a write.
 */
export async function requireEntityPropertyUpdate(type: EntityType, entity: EntityBase, body: unknown, session: SessionLike) {

    // Require the current Profile before evaluating the saved resource/parent subject and supplied keys.
    requireSessionProfileId(session);
    const permissions = await evaluateSubject({kind: 'entity', entity: {
            entityType: type, entityId: entity.id, ownerId: entity.ownerId,
            eventId: type === 'event' ? entity.id : entity.eventId,
        }}, session);
    assertEditableEntityFields(type, body, permissions, isOwner(session, entity.ownerId));
}

/**
 * Project the individually editable property values and related controls for one loaded resource. Evaluate
 * type/entity/session on the optional manager. Page scope requires a Profile for property controls, while method
 * scope permits independently granted field baselines; Survey remains owner-only. Map dates/deadline zone through
 * the shared formatting rules and expose only permitted fields. A saved parent identity can be retained, but its
 * labels/link require the parent's own permission view. Return distinct header/link/export/duplicate/delete/ACL
 * capabilities with their existing actor/method conditions; these controls confer neither command authority nor an
 * atomic snapshot.
 */
export async function getEntityPropertyPresentation(type: EntityType, entity: EntityBase, session: SessionLike,
    manager?: EntityManager, fieldScope: EntityPropertyFieldScope = 'page'): Promise<EntityPropertyPresentation> {

    // Resolve current permissions and owner facts before selecting any editable field or control.
    const permissions = await evaluateSubject({kind: 'entity', entity: {
            entityType: type, entityId: entity.id, ownerId: entity.ownerId,
            eventId: type === 'event' ? entity.id : entity.eventId,
        }}, session, undefined, manager);
    const owner = isOwner(session, entity.ownerId);
    const editableFields: EntityPropertyField[] = [];
    const values: EntityPropertyPresentation['values'] = {};

    // Project each individually admitted field, preserving Survey ownership and
    // the distinction between page controls and independently granted method baselines.
    const source = entity as EntityBase & Record<string, unknown>;
    for (const [field, permission] of entityPropertyFields(type)) {
        if (fieldScope === 'page' && !session.profile || !(type === 'survey' ? owner : permissions.has(permission))) continue;
        const key = field as EntityPropertyField;
        editableFields.push(key);
        const value = source[key === 'deadlineTz' ? 'timezone' : key];
        values[key] = value instanceof Date ? value.toISOString() : value as string | number | boolean | null ?? null;
        if (key === 'bindingDeadline') values[key] = deadlineInputValue(value, source.timezone);
        if (key === 'deadlineTz') values[key] = (value as string) || 'UTC';
    }

    // The saved relationship supplies identity only. Parent labels/navigation
    // require the parent's own permission view on this same optional manager.
    const canLinkEvent = !!session.profile && ['activity', 'packing', 'drivers'].includes(type) && permissions.has(entityMethodPermission('changeEvent'));
    let currentEvent: EntityPropertyPresentation['currentEvent'] = null;
    if (session.profile && entity.eventId) {
        currentEvent = {id: entity.eventId};
        const event = await eventService.getEventById(entity.eventId, manager);
        if (event) {
            const parentPermissions = await evaluateSubject({kind: 'entity', entity: {
                    entityType: 'event', entityId: event.id, ownerId: event.ownerId, eventId: event.id,
                }}, session, undefined, manager);
            currentEvent = projectCurrentEntityEvent(event, parentPermissions);
        }
    }

    // Export links use the feature's independent grants rather than the parent's navigation or property controls.
    let exportUrl: string | undefined;
    if (type === 'activity' && permissions.has('DATA_EXPORT')) exportUrl = `/activity/${entity.id}/export/schedule`;
    else if (type === 'event' && permissions.has('DATA_EXPORT') && permissions.has('ACCESS_PARTICIPANTS')) {
        exportUrl = `/event/${entity.id}/export/participants`;
    }

    // Capabilities retain their distinct actor/method requirements; having one
    // editable value does not imply export, deletion, duplication or ACL authority.
    return {
        entityType: type, id: entity.id, updateUrl: `/api/${type}/${entity.id}/update`,
        eventUrl: canLinkEvent ? `/api/${type}/${entity.id}/event` : undefined,
        exportUrl,
        exportLabel: type === 'activity' ? 'Export schedule' : 'Export participants',
        values, editableFields, canEditProperties: editableFields.length > 0, canLinkEvent,
        canEditHeader: !!session.profile && permissions.has(entityMethodPermission('editHeader')),
        canDuplicate: !!session.auth?.user && permissions.has(entityMethodPermission('duplicate')),
        canDelete: owner, canManagePermissions: type !== 'survey' && !!session.profile && permissions.has(entityMethodPermission('managePermissions')), currentEvent,
    };
}
