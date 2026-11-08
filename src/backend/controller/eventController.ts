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

import type {SaveOpts} from '../../types/PermissionTypes';
import type {EntityDetailView} from '../../types/GuestFlowTypes';
import type {EventChildType} from '../../types/EventTypes';
import type {EventManagementAction} from '../../types/EventTypes';
import {
    readEntityDefaultsBaseline, updateEntityDefaults, readEntityAdministratorBaseline,
    updateEntityAdministrator, searchEntityProfiles, completeDefaults, defaultPermissionValues,
    getEntityPropertyPresentation, readEntitySettingsAccess, entityCreationPermissionContext, basicEntityPropertyRules,
} from './entityAdminController';

import {
    eventMethodPermission, mayPerformEventMethod, assertEditableEntityFields, can, evaluateSubject, isOwner,
    saveDefaultPermsFromBody,
} from '../modules/permissionEngine';
import {registerAttendance as registerEventAttendance, cancelRegistration, updateRegistrationDates,
    eventCapacityReached, listDeadlineBypassLinks,
    createDeadlineBypassLink, revokeDeadlineBypassLink} from '../modules/event/registration';
import {saveEventProperties} from '../modules/event/linkage';



// controllers/eventController.ts
import {hasAccountProfile} from './userController';import {Request} from 'express';
import {comparisonToken, requireFieldComparison} from '../modules/api/transport';
import {archiveEntity, classifyArchiveCommandError, getArchivePresentations, getArchiveView, restoreEntity, setAutomaticArchival} from '../modules/entityArchival';

import path from 'node:path';
import pdfmake, {type TCreatedPdf} from 'pdfmake';
import type {Content, Table, TableCell, TDocumentDefinitions} from 'pdfmake/interfaces';
import {PAGE_MARGINS, FONT_SIZE_BASE, FONT_SIZE_SMALL, FONT_SIZE_TITLE, FONT_SIZE_SECTION, formatDateTime, keyValueLine} from '../modules/lib/pdf';
import type {
    ParticipantRow, EventMethod, EventParticipantPdfColumn, EventParticipantPdfRow, EventParticipantsPdfProjection,
    PermissionEventPdfSource,
} from '../../types/EventTypes';
// Business logic for the Event routes
import Joi from 'joi';
import type {EntityManager} from 'typeorm';
import type {PermissionCleanupAdmission} from '../../types/PermissionStorageTypes';

import {Event} from '../modules/database/entities/event/Event';
import type {EventRegistration} from '../modules/database/entities/event/EventRegistration';
import {eventDietaryChoices} from '../../common/generated/domainChoices';
import * as invoiceService from '../modules/database/services/EventInvoiceService';
import {invoicePresentation} from '../modules/invoice/presentation';
import {isParticipantSubmissionPool} from '../modules/invoice/state';

import * as eventService from '../modules/database/services/EventService';
import {deleteRootWithPermissionState} from '../modules/permissions/cleanup';
import * as adminService from '../modules/database/services/EntityAdminService';

import * as lifecycleService from '../modules/database/services/EntityLifecycleService';
import * as activityController from './activityController';
import * as driversController from './driversController';
import {deletePackingList} from './packingController';
import * as activityService from '../modules/database/services/ActivityService';
import * as driverService from '../modules/database/services/DriverService';
import * as packingService from '../modules/database/services/PackingService';
import {archiveKey} from '../modules/archive/policy';
import {ApiProblem} from '../modules/api/problem';
import {APIError, ValidationError} from '../modules/lib/errors';
import {checkNewImage, performImageSwap, removeImage} from '../modules/lib/fileCommons';
import {
    projectEventParticipants, convertToSingleList, ENTITIES, getResource,
    getHeaderImageVersion, rewriteISOToZone, uuidKey, projectEntityCard, validateCalendarDate,
} from '../modules/lib/util';
import {summarizeEventParticipants} from '../modules/event/participants';
import {requireSessionProfileId} from '../modules/lib/session';
import type {PermBundle, PermView, SessionLike} from '../../types/PermissionTypes';
import type {components} from '../../types/api/v1';
import type {ApiResponsePreparer} from '../../types/ApiTransportTypes';
import type {EntityMutationOutcome} from '../../types/EntityPropertyTypes';
import type {EntityBase} from '../../types/UserTypes';
import {WithRequired} from '../../types/UtilTypes';
import type {EventSettingsContext, EventDietaryExportData, PdfTableNode} from '../../types/EventTypes';

// Template constant for create errors
const CREATE_TEMPLATE = 'event/event-create';


/** Related content requires own attendance or assignment-management authority.
 * Page/method admission and each child's lifecycle grants remain separate checks. */
function mayReadEventChildren(registration: EventRegistration | null, managesAssignments: boolean): boolean {
    return Boolean(registration || managesAssignments);
}

/** Identify only authored Event property rejections from the existing validator.
 * Controller prose, submitted values and validation rules stay with their owner;
 * versioned adapters receive a finite reason for an already rejected request. */
function eventPropertyRejectionCause(error: Joi.ValidationError): string | undefined {
    // Generated structural validation precedes this shared validation boundary, but
    // calendar semantics, trim checks and string lengths still apply here.
    const detail = error.details[0];
    switch (detail?.path[0]) {
        case 'title': return 'EVENT_TITLE_INVALID';
        case 'startDate':
        case 'endDate': return 'EVENT_CALENDAR_DATE_INVALID';
        case 'maxParticipants': return 'EVENT_PARTICIPANT_LIMIT_INVALID';
        case 'description': return detail.type === 'string.max' ? 'EVENT_DESCRIPTION_TOO_LONG' : undefined;
        case 'location': return detail.type === 'string.max' ? 'EVENT_LOCATION_TOO_LONG' : undefined;
        case 'deadlineTz': return 'EVENT_TIMEZONE_INVALID';
        default: return undefined;
    }
}

/** Validate the legacy creation form and its lexical date range, then normalize
 * deadline wall time, checkbox values and empty fields for the existing persistence contract. */
export function preprocessCreate(body: any): WithRequired<Partial<Event>, 'title' | 'startDate' | 'endDate'> {
    // Basic date validation as strings (YYYY-MM-DD) to match existing patterns
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;

    const schema = Joi.object({
        title: Joi.string().required(),
        description: Joi.string().max(16000).allow(''),
        startDate: Joi.string().pattern(datePattern).required(),
        endDate: Joi.string().pattern(datePattern).required(),
        location: Joi.string().max(255).allow(''),
        // HTML datetime-local comes as 'YYYY-MM-DDTHH:mm' (no seconds or TZ) — let backend parse/normalize
        bindingDeadline: Joi.string().allow(''),
        allowRegDateUpdatesAfterDeadline: Joi.string().allow('').allow('on'),
        allowRegCancelationAfterDeadline: Joi.string().allow('').allow('on'),
        requireDietaryInfo: Joi.allow('').allow('on'),
        allowDietComment: Joi.allow('').allow('on'),
        allowRegDietUpdateAfterDeadline: Joi.allow('').allow('on'),
        maxParticipants: Joi.number().positive().allow('').optional(),
        deadlineTz: Joi.string().allow(''),
    });

    const {error, value} = schema.validate(
        body,
        {abortEarly: false, allowUnknown: true}
    );

    if (error) {
        const msg = error.details.map((d: any) => d.message).join(', ');
        throw new ValidationError(CREATE_TEMPLATE, msg, {body});
    }

    // Compare the validated civil-date strings before converting a separately
    // zoned deadline; the form retains its original diagnostic and submitted body.
    if (value.startDate > value.endDate) {
        throw new ValidationError(CREATE_TEMPLATE, 'Start date must be before end date', {body});
    }

    // A supplied datetime-local value uses its selected zone. Omission/empty
    // input stays absent here and becomes the existing stored null below.
    const timedDeadline = value.bindingDeadline ? rewriteISOToZone(value.bindingDeadline, value.deadlineTz || 'UTC') : undefined;

    // Only the literal form checkbox value enables a switch. Empty optional
    // scalars keep their established null representation rather than a new default.
    return {
        title: value.title,
        description: value.description || null,
        startDate: value.startDate,
        endDate: value.endDate,
        location: value.location || null,
        bindingDeadline: timedDeadline || null,
        allowRegDateUpdatesAfterDeadline: value.allowRegDateUpdatesAfterDeadline === 'on',
        allowRegCancelationAfterDeadline: value.allowRegCancelationAfterDeadline === 'on',
        requireDietaryInfo: value.requireDietaryInfo === 'on',
        allowDietComment: value.allowDietComment === 'on',
        allowRegDietUpdateAfterDeadline: value.allowRegDietUpdateAfterDeadline === 'on',
        maxParticipants: value.maxParticipants || null,
        timezone: value.deadlineTz || null,
    };
}

/*  ---- Transaction handled in service ---- */
export async function createEntity(ownerId: string, eventData: WithRequired<Partial<Event>, "title" | "startDate" | "endDate">) {
    return await eventService.createEventTx(ownerId, eventData);
}

// Direct and versioned creation both persist defaults after the Event commit.
export async function afterCreateItems(id: string, data: any, inputFormat?: NonNullable<SaveOpts['inputFormat']>) {
    await saveDefaultPermsFromBody(ENTITIES.EVENT, id, data._body, {inputFormat});
}

/**
 * Adapt generated multipart values to the existing Event creation owners. Direct calls
 * creation and defaults remain separate commits; entering those owners makes a
 * later failure uncertain, never proof that an Event or uploaded image is absent.
 */
export async function createEvent(body: components['schemas']['EventCreateInput'], file: Express.Multer.File | undefined,
    session: SessionLike): Promise<components['schemas']['EventCreated']> {
    requireEventCreation(session);
    let parsed: ReturnType<typeof preprocessCreate>;
    try {
        // JSON booleans and nullable controls select the same form values.
        // The form parser remains the single owner of cross-field validation.
        const formBody = {...body, maxParticipants: body.maxParticipants ?? '',
            requireDietaryInfo: body.requireDietaryInfo ? 'on' : '', allowDietComment: body.allowDietComment ? 'on' : '',
            allowRegDateUpdatesAfterDeadline: body.allowRegDateUpdatesAfterDeadline ? 'on' : '',
            allowRegCancelationAfterDeadline: body.allowRegCancelationAfterDeadline ? 'on' : '',
            allowRegDietUpdateAfterDeadline: body.allowRegDietUpdateAfterDeadline ? 'on' : ''};
        delete (formBody as Partial<typeof formBody>).defaultPermissions;
        checkNewImage(file);
        parsed = preprocessCreate(formBody);
    } catch (error) {
        // No creation has started. This upload cannot be referenced by an Event.
        if (file) removeImage(file.path);
        throw error;
    }

    const data = {...parsed, ...(file ? {headerImg: path.relative(process.cwd(), file.path)} : {}),
        _body: {defaultPerms: body.defaultPermissions}};
    try {
        // Preserve the inherited order and partial outcomes; no new encompassing
        // transaction or later session/roster read changes the business boundary.
        const id = await createEntity(session.profile!.id, data);
        await afterCreateItems(id, data, 'masks');
        return {id};
    } catch {
        // The client keeps its draft and must review before another deliberate
        // creation. Retain an image that an already committed Event may reference.
        throw new ApiProblem('WORKFLOW_OUTCOME_UNKNOWN');
    }
}

/**
 * Data for the view page.
 * Returns the event plus the current actor’s registration (if any).
 */
export async function fetchForView(event: Event, req: Request) {
    const session = req.session;
    let registration = await eventService.getRegistrationFor(session.profile!.id, event.id);

    // Associated plans/lists (will be empty until event_id exists in schema)
    // Only show lists/plans once the actor is registered (or is owner)
    const managesAssignments = await can({
        entity: {
            entityId: event.id,
            ownerId: event.ownerId,
            entityType: "event"
        },
        kind: "entity"
    }, req.session, eventMethodPermission('manageAssignments'));
    const shouldShowScoped = mayReadEventChildren(registration, managesAssignments);
    const [activityPlans, packingLists, driverLists] = shouldShowScoped ? await Promise.all([
        eventService.getActivityPlansForEvent(event.id),
        eventService.getPackingListsForEvent(event.id),
        eventService.getDriverListsForEvent(event.id),
    ]) : [[], [], []];
    const invoicePools = shouldShowScoped ? await invoiceService.listPools(event.id) : [];
    // Reuse the already admitted request-local pool rows for submission choices;
    // their business predicate is shared with the versioned Finance projection.
    const participantPools = registration
        ? invoicePools.filter(pool => isParticipantSubmissionPool(pool, registration.id)) : [];
    const participantInvoices = registration
        ? invoicePools.flatMap((p) => (p.invoices || []).filter((inv) => inv.registrationId === registration.id))
        : [];

    // Organizers also see participants list
    const participants = await eventService.getEventParticipantRows(event.id).then(projectEventParticipants);
    const isFull = eventCapacityReached(event.maxParticipants, participants.length);

    const relatedEntities = convertToSingleList({activityPlans, packingLists, driversLists: driverLists});
    // The event notice and its attached cards must share one archival snapshot. Children
    // inherit an event archive without copying timestamps, so decorating them independently
    // could otherwise show conflicting state during a concurrent archive/restore request.
    // Return this as page data for explicit mixin arguments, not optional request locals.
    const archiveView = await getArchiveView({type: 'event', id: event.id}, relatedEntities, req.session);

    return {
        event,
        registration,
        participants,
        activityPlans,
        packingLists,
        driverLists,
        invoicePools,
        invoiceUi: invoicePresentation,
        participantPools,
        participantInvoices,
        isFull,
        ...archiveView,
        regToken: getResource(req, 'regToken'),
    };
}

async function deleteEntity(event: Event, session: SessionLike) {
    return deleteRootWithPermissionState({type: 'event', id: event.id},
        async function removeStoredEvent(manager, current) {
            // The held row supplies both the physical DELETE key and the file
            // reference to retire only after this record transaction commits.
            const stored = requireEvent(await eventService.getEventById(current.id, manager));
            await eventService.deleteEvent(current.id, manager);
            return stored.headerImg ?? undefined;
        }, undefined, async function admitCurrentEvent(manager, current) {
            if (!isOwner(session, current.ownerId)) throw new ApiProblem('FORBIDDEN');
        });
}

/** Coordinate admitted attendance with its captured actor and explicit token context. */
export async function registerAttendance(event: Event, body: any, req: EventSettingsContext) {
    const regToken = body.regToken ?? req.resource?.regToken ?? null;
    return registerEventAttendance(event, body, req.session, regToken);
}

/* ----------------------- API: Organizer edit ----------------------- */

/** Normalize sparse Event properties under the existing field policy and locked current date/deadline context.
 * Direct calls retain their service-managed transaction; a versioned caller can supply its existing
 * transaction so reviewed comparison and final result preparation share that lock. */
export async function updateEventSettings(event: Event, body: any, permData?: Pick<PermBundle, 'entity'>, manager?: EntityManager) {
    if (!event) throw new APIError('Event not found', {}, 404);
    const normalizedBody = {...body};
    // Retain the old date aliases at this request boundary only. The shared permission
    // policy and persistence see one canonical field name for each editable property.
    if (normalizedBody.startDate === undefined && normalizedBody.start !== undefined) normalizedBody.startDate = normalizedBody.start;
    if (normalizedBody.endDate === undefined && normalizedBody.end !== undefined) normalizedBody.endDate = normalizedBody.end;
    delete normalizedBody.start;
    delete normalizedBody.end;
    if (!permData) throw new APIError('Not allowed', {}, 403);
    assertEditableEntityFields('event', normalizedBody, permData.entity);

    const checkbox = Joi.boolean().truthy('on').falsy('off', '');
    const date = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom(validateCalendarDate);
    const schema = Joi.object({
        ...basicEntityPropertyRules(),
        startDate: date, endDate: date,
        location: Joi.string().max(255).allow('', null),
        bindingDeadline: Joi.string().allow('', null),
        allowRegDateUpdatesAfterDeadline: checkbox,
        allowRegCancelationAfterDeadline: checkbox,
        requireDietaryInfo: checkbox,
        allowDietComment: checkbox,
        allowRegDietUpdateAfterDeadline: checkbox,
        maxParticipants: Joi.number().integer().positive().allow('', null),
        deadlineTz: Joi.string().max(255).allow(''),
    }).min(1).unknown(false);
    const {error, value} = schema.validate(normalizedBody, {abortEarly: false});
    if (error) throw new APIError(error.message, {}, 400, {cause: eventPropertyRejectionCause(error)});
    const patch: Partial<Event> = {};
    for (const field of ['title', 'description', 'startDate', 'endDate', 'location',
        'allowRegDateUpdatesAfterDeadline', 'allowRegCancelationAfterDeadline',
        'requireDietaryInfo', 'allowDietComment', 'allowRegDietUpdateAfterDeadline'] as const) {
        if (value[field] !== undefined) Object.assign(patch, {[field]: value[field] === '' ? null : value[field]});
    }
    if (value.maxParticipants !== undefined) patch.maxParticipants = value.maxParticipants || null;
    if (value.deadlineTz !== undefined) {
        try { new Intl.DateTimeFormat('en', {timeZone: value.deadlineTz || 'UTC'}); }
        catch { throw new APIError('Invalid time zone.', {}, 400, {cause: 'EVENT_TIMEZONE_INVALID'}); }
        patch.timezone = value.deadlineTz || null;
    }
    // Domain date/deadline decisions retain the current locked context and the
    // supplied-or-standalone transaction choice in the shared feature owner.
    await saveEventProperties(event.id, patch, value, manager);
    return 'Event updated';
}

export async function updateSettings(id: string, body: any) {
    await saveDefaultPermsFromBody(ENTITIES.EVENT, id, body);
    return 'Settings saved';
}

export async function deleteRegistration(event: Event, registrationId: string) {
    return await eventService.deleteRegistration(event.id, registrationId);
}

/** Aggregate registered participants, dietary details and date totals for the existing export projection. */
export async function getParticipantsExtended(event: Event) {
    // The shared Event owner retains the complete-roster calculations for every transport.
    const participants = await eventService.getEventParticipantRows(event.id).then(projectEventParticipants);
    return summarizeEventParticipants(event, participants);
}

/** Interpret nullable persistence evidence without leaking ORM data or database errors. */
function requireEvent(event: Event | null): Event {
    if (!event) throw new ApiProblem('NOT_FOUND');
    return event;
}

/** Every Event method uses the same event participant audience as permission middleware. */
async function eventPermissions(event: Event, session: SessionLike, manager?: EntityManager): Promise<PermView> {
    return evaluateSubject({kind: 'entity', entity: {
            entityType: 'event', entityId: event.id, ownerId: event.ownerId, eventId: event.id,
        }}, session, undefined, manager);
}

/** Evaluate Event administration in the caller's existing read snapshot.
 * Common route composition asks only this named policy; it never reads roster
 * data or substitutes detail-page admission for the independent admin grant. */
export async function canAccessEventAdministration(event: Event, actor: SessionLike, manager: EntityManager): Promise<boolean> {
    // Preserve the same current method policy and connection used by prior entry admission.
    return mayPerformEventMethod(await eventPermissions(event, actor, manager), 'admin');
}

/** Creation remains account-only even when an independently authorized duplicate supplied its draft. */
export function requireEventCreation(session: SessionLike): void {
    if (!session.profile) throw new ApiProblem('AUTH_REQUIRED');
    if (!hasAccountProfile(session)) throw new ApiProblem('FORBIDDEN');
}

/** Form definitions reuse the shared maintained permission/preset catalog. */
export function eventFormContext(): components['schemas']['EventCreateContext'] {
    return entityCreationPermissionContext('event');
}

/** Account-only initial forms and public duplicate forms share the same static definitions. */
export function readEventCreateContext(session: SessionLike): components['schemas']['EventCreateContext'] {
    requireEventCreation(session);
    return eventFormContext();
}

/** Project only the current profile's attendance and its normalized dietary values. */
function projectRegistration(registration: EventRegistration | null): components['schemas']['EventRegistration'] | null {
    if (!registration) return null;
    const dietary = registration.dietaryChoices ?? [];
    return {id: String(registration.id), arrivalDate: registration.arrivalDate, departureDate: registration.departureDate,
        dietary: dietary.map(choice => choice.choice),
        allergyNotes: dietary.find(choice => choice.choice === 'ALLERGIES')?.additionalInfo ?? '',
        dietComment: dietary.find(choice => choice.choice === 'COMMENT')?.additionalInfo ?? ''};
}

/** Header storage references stay private; clients receive a route and opaque version only. */
function eventHeader(event: Event) {
    return {headerUrl: event.headerImg ? `/api/v1/events/${encodeURIComponent(event.id)}/header` : null,
        headerVersion: getHeaderImageVersion(event.headerImg)};
}

/** Convert shared archival presentation into the existing frontend lifecycle contract. */
async function eventArchive(event: Event, session: SessionLike, manager: EntityManager) {
    const reference = {type: 'event' as const, id: event.id};
    const snapshot = await lifecycleService.getArchiveSnapshot([reference], manager);
    const presentations = await getArchivePresentations([reference], session, snapshot, manager);
    return presentations.get(archiveKey(reference))!;
}

/** Event detail deliberately omits other registrations, invoice data and management baselines. */
export async function readEvent(id: string, session: SessionLike, view: EntityDetailView = 'detail'): Promise<components['schemas']['EventView']> {
    requireSessionProfileId(session);
    return eventService.withEventReadSnapshot(id, async function readDetail(manager, row) {
        const event = requireEvent(row);
        const permissions = await eventPermissions(event, session, manager);
        if (view === 'admin' && !mayPerformEventMethod(permissions, 'admin')) throw new ApiProblem('FORBIDDEN');
        // Select only own attendance and a cardinality; never load the full invoice/roster aggregate.
        const registration = await eventService.getRegistrationFor(session.profile!.id, id, manager);
        const registrationCount = await eventService.getEventRegistrationCount(id, manager);
        const archive = await eventArchive(event, session, manager);
        const properties = await getEntityPropertyPresentation('event', event, session, manager);
        return {id, title: event.title, description: event.description ?? null, ...eventHeader(event),
            startDate: event.startDate, endDate: event.endDate, location: event.location ?? null,
            bindingDeadline: event.bindingDeadline ? new Date(event.bindingDeadline).toISOString() : null,
            timezone: event.timezone || 'UTC', maxParticipants: event.maxParticipants ?? null,
            requireDietaryInfo: Boolean(event.requireDietaryInfo), allowDietComment: Boolean(event.allowDietComment),
            allowRegDateUpdatesAfterDeadline: Boolean(event.allowRegDateUpdatesAfterDeadline),
            allowRegCancelationAfterDeadline: Boolean(event.allowRegCancelationAfterDeadline),
            allowRegDietUpdateAfterDeadline: Boolean(event.allowRegDietUpdateAfterDeadline),
            registrationCount, isFull: eventCapacityReached(event.maxParticipants, registrationCount),
            hasInvoicePools: Boolean(registration && await invoiceService.hasEventPools(id, manager)),
            registration: projectRegistration(registration), capabilities: {
                register: mayPerformEventMethod(permissions, 'register'), admin: mayPerformEventMethod(permissions, 'admin'),
                participants: mayPerformEventMethod(permissions, 'participants'), manageRegistrations: mayPerformEventMethod(permissions, 'manageRegistrations'),
                manageAssignments: mayPerformEventMethod(permissions, 'manageAssignments'),
                items: mayPerformEventMethod(permissions, 'items'), settings: properties.canEditProperties || properties.canEditHeader
                    || properties.canManagePermissions || properties.canDuplicate || properties.canDelete || archive.canManage || Boolean(properties.exportUrl),
                exportParticipants: mayPerformEventMethod(permissions, 'exportParticipants'),
            }, archive: {direct: archive.directArchived, inherited: Boolean(archive.inheritedFromEventId),
                archivedAt: event.archivedAt?.toISOString() ?? null, autoArchivePaused: archive.autoArchivePaused, eventUrl: null}};
    });
}

/** Trim only the existing title field before generated length validation, retaining unknown-field rejection. */
export function normalizeEventMetadataPatch(body: unknown): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const patch = {...body as Record<string, unknown>};
    if (typeof patch.title === 'string') patch.title = patch.title.trim();
    return patch;
}

/** Preserve public DATA_DUPLICATE admission while copying only the Event form surface. */
export async function readEventDuplicate(id: string, session: SessionLike): Promise<components['schemas']['EventDuplicate']> {
    return eventService.withEventReadSnapshot(id,
        /** Read only the granted Event form/defaults in this snapshot, retaining its
     * empty copied deadline and excluding source attendance, files and lifecycle state. */
        async function readDuplicate(manager, row) {
            const event = requireEvent(row);
            if (!mayPerformEventMethod(await eventPermissions(event, session, manager), 'duplicate')) throw new ApiProblem('FORBIDDEN');
            // Source attendance, invoices, images and archival state never become new-event input.
            return {values: {title: event.title, description: event.description ?? '',
                    startDate: event.startDate, endDate: event.endDate, location: event.location ?? '',
                    // Duplication inserts the persisted timestamp directly into datetime-local;
                    // the browser presents an empty control. Do not silently change that copied draft.
                    bindingDeadline: '', deadlineTz: event.timezone || 'UTC',
                    maxParticipants: event.maxParticipants || null, requireDietaryInfo: Boolean(event.requireDietaryInfo),
                    allowDietComment: Boolean(event.allowDietComment),
                    allowRegDateUpdatesAfterDeadline: Boolean(event.allowRegDateUpdatesAfterDeadline),
                    allowRegCancelationAfterDeadline: Boolean(event.allowRegCancelationAfterDeadline),
                    allowRegDietUpdateAfterDeadline: Boolean(event.allowRegDietUpdateAfterDeadline),
                    defaultPermissions: completeDefaults(await adminService.getDefaultPerms('event', id, manager))}, formContext: eventFormContext()};
        });
}

/** Obtain only fields admitted by the existing shared entity-property policy. */
async function eventMetadata(event: Event, session: SessionLike, manager: EntityManager): Promise<components['schemas']['EventMetadata']> {
    const properties = await getEntityPropertyPresentation('event', event, session, manager, 'method');
    if (!properties.editableFields.length) throw new ApiProblem('FORBIDDEN');
    const values = {...properties.values} as components['schemas']['EventMetadataValues'];
    // MariaDB tinyint columns can arrive as numeric flags. The machine wire
    // contract uses booleans while field omission still follows the shared policy.
    for (const field of ['requireDietaryInfo', 'allowDietComment', 'allowRegDateUpdatesAfterDeadline',
        'allowRegCancelationAfterDeadline', 'allowRegDietUpdateAfterDeadline'] as const) {
        if (Object.hasOwn(values, field)) values[field] = Boolean(values[field]);
    }
    return {id: event.id, values, editableFields: properties.editableFields as components['schemas']['EventMetadata']['editableFields'],
        editToken: comparisonToken('event-metadata', event.id, session, values)};
}

/** Event property methods are publicly grantable; disclose only their permitted field baseline. */
export async function readEventMetadata(id: string, session: SessionLike): Promise<components['schemas']['EventMetadata']> {
    return eventService.withEventReadSnapshot(id, async function readMetadata(manager, row) {
        return eventMetadata(requireEvent(row), session, manager);
    });
}

/** Direct controller callers receive the saved permitted metadata projection. */
export function patchEventMetadata(id: string, patch: components['schemas']['EventMetadataPatch'], token: string | undefined,
    session: SessionLike): Promise<components['schemas']['EventMetadata']>;
/** HTTP adapters prepare their exact generated receipt while the write can still roll back. */
export function patchEventMetadata<Result>(id: string, patch: components['schemas']['EventMetadataPatch'], token: string | undefined,
    session: SessionLike, prepareResult: ApiResponsePreparer<'updateEventMetadata', 200, Result>): Promise<Result>;
/** Recheck current grants and selected-field comparisons under the existing Event lock. */
export async function patchEventMetadata<Result>(id: string, patch: components['schemas']['EventMetadataPatch'], token: string | undefined,
    session: SessionLike, prepareResult?: ApiResponsePreparer<'updateEventMetadata', 200, Result>): Promise<components['schemas']['EventMetadata'] | Result> {
    return eventService.withEventTransaction(async function saveMetadata(manager, row) {
        const event = requireEvent(row);
        const permissions = await eventPermissions(event, session, manager);
        // Authorization precedes comparison, so revoked fields cannot leak their current hash/value.
        assertEditableEntityFields('event', patch, permissions);
        const baseline = await eventMetadata(event, session, manager);
        requireFieldComparison(token, baseline.editToken, Object.keys(patch));
        await updateEventSettings(event, patch, {entity: permissions}, manager);
        const saved = await eventMetadata(requireEvent(await eventService.getEventById(event.id, manager)), session, manager);
        // A malformed projection/serialization rejects before commit; only the
        // already prepared receipt leaves the actual HTTP adapter's transaction.
        return prepareResult ? prepareResult(saved) : saved;
    }, id);
}

/** Run only new adapter admission under the existing root lock; business operations retain their owners. */
async function withEventManagement<T>(id: string, session: SessionLike,
    operation: EventManagementAction<T>): Promise<T> {
    return eventService.withEventTransaction(async function manageEvent(manager, row) {
        const event = requireEvent(row);
        return operation(manager, event, await eventPermissions(event, session, manager));
    }, id);
}

/** Settings hashes contain only method-permitted shared fields, never hidden participant data. */
async function eventSettingsToken(event: Event, session: SessionLike, manager: EntityManager, access: boolean): Promise<string> {
    const defaults = access ? completeDefaults(await adminService.getDefaultPerms('event', event.id, manager)) : null;
    return comparisonToken('event-settings', uuidKey(event.id), session, {header: event.headerImg ?? null,
        ...(defaults ? defaultPermissionValues(defaults) : {}),
        ...(access ? {newAdmin: null} : {})});
}

/** Keep permission administration separate from ordinary metadata/settings visibility. */
export async function readEventSettings(id: string, session: SessionLike): Promise<components['schemas']['EventSettings']> {
    requireSessionProfileId(session);
    return eventService.withEventReadSnapshot(id,
        /** Compose admitted settings, protected access data and comparison tokens
     * from one snapshot, retaining export-only entry without broader editor authority. */
        async function readSettings(manager, row) {
            // Resolve current field and lifecycle capabilities before deciding which
            // settings surface this actor may open; no ACL matrix is read yet.
            const event = requireEvent(row);
            const properties = await getEntityPropertyPresentation('event', event, session, manager);
            const archive = await eventArchive(event, session, manager);
            // Export has its existing combined method grant, independent of admin
            // entry or edit rights. Admit that Actions-only dialog without disclosing
            // metadata, audience values or administrator comparison baselines.
            if (!(properties.canEditProperties || properties.canEditHeader || properties.canManagePermissions
                || properties.canDuplicate || properties.canDelete || archive.canManage || properties.exportUrl)) throw new ApiProblem('FORBIDDEN');
            // Ordinary editors never receive audience/admin values or their guessable comparison hashes.
            let access: components['schemas']['EntityAccess'] | null = null;
            if (properties.canManagePermissions) {
                access = await readEntitySettingsAccess('event', id, session, manager);
            }
            // Keep the existing projection/read order: permitted ACL rows/defaults
            // precede the settings token, while header/archive output uses this snapshot.
            return {id, title: event.title, ...eventHeader(event),
                settingsToken: await eventSettingsToken(event, session, manager, properties.canManagePermissions),
                editableFields: properties.editableFields as components['schemas']['EventSettings']['editableFields'],
                capabilities: {editHeader: properties.canEditHeader, managePermissions: properties.canManagePermissions,
                    duplicate: properties.canDuplicate, remove: properties.canDelete, manageArchive: archive.canManage,
                    archive: archive.canArchive, restore: archive.canRestore, manageAutomation: archive.canManageAutomation,
                    export: Boolean(properties.exportUrl)},
                archive: {direct: archive.directArchived, inherited: Boolean(archive.inheritedFromEventId),
                    archivedAt: event.archivedAt?.toISOString() ?? null, autoArchivePaused: archive.autoArchivePaused, eventUrl: null}, access};
        });
}

/** Registration retains its capacity/deadline/dietary checks and transactional token consumption. */
export async function saveEventRegistration(id: string, body: components['schemas']['EventRegistrationInput'], session: SessionLike) {
    requireSessionProfileId(session);
    const event = requireEvent(await eventService.getEventById(id));
    if (!mayPerformEventMethod(await eventPermissions(event, session), 'register')) throw new ApiProblem('FORBIDDEN');
    // The captured actor is passed explicitly; no mutable Express session is consulted after admission.
    await registerAttendance(event, body, {session});
    return {changed: true};
}

/** Cancellation retains profile admission, deadline policy and an absent-attendance no-op. */
export async function cancelEventRegistration(id: string, session: SessionLike) {
    requireSessionProfileId(session);
    const event = requireEvent(await eventService.getEventById(id));
    // The Event root has no parent eventId, so its participant middleware
    // adds no attendance requirement. Repeated own-profile cancellation succeeds;
    // the shared operation still rejects a closed deadline before its scoped delete.
    await cancelRegistration(event, session);
    return {changed: true};
}

/** Authorize a named Event method without disclosing its protected operation data first. */
async function requireEventMethod(id: string, session: SessionLike, method: EventMethod): Promise<Event> {
    const event = requireEvent(await eventService.getEventById(id));
    if (!mayPerformEventMethod(await eventPermissions(event, session), method)) throw new ApiProblem('FORBIDDEN');
    return event;
}

/** Roster/totals reuse the existing export/participant owner and explicitly project each private field. */
export async function readEventParticipants(id: string, session: SessionLike): Promise<components['schemas']['EventParticipants']> {
    const event = await requireEventMethod(id, session, 'participants');
    const data = await getParticipantsExtended(event);
    return {participants: data.participants.map(participant => ({id: String(participant.id), profileId: participant.profileId,
            name: participant.name, email: participant.email ?? null, arrivalDate: participant.arrivalDate, departureDate: participant.departureDate,
            dietary: (participant.dietaryChoices ?? []).map(choice => ({choice: choice.choice, additionalInfo: choice.additionalInfo ?? null}))})),
        totals: Object.entries(data.totals).map(([key, count]) => ({key, count})),
        dateTotals: Object.entries(data.dateTotals).map(([date, count]) => ({date, count})),
        allergies: data.allergies, comments: data.comments, generatedAt: data.generatedAt};
}

/** Organizer edits retain date validation and event-scoped persistence. */
export async function editEventRegistration(id: string, registrationId: string,
    body: components['schemas']['EventRegistrationDates'], session: SessionLike) {
    const event = await requireEventMethod(id, session, 'manageRegistrations');
    await updateRegistrationDates(event, registrationId, body);
    return {changed: true};
}

/** Organizer removal remains distinct from self-cancellation and its deadline policy. */
export async function removeEventRegistration(id: string, registrationId: string, session: SessionLike) {
    const event = await requireEventMethod(id, session, 'manageRegistrations');
    const changed = await deleteRegistration(event, registrationId);
    if (!changed) throw new ApiProblem('NOT_FOUND');
    return {changed};
}

/** Coordinate manager-only bearer-link reads with the shared registration lifecycle projection. */
export async function readEventRegistrationLinks(id: string, session: SessionLike): Promise<components['schemas']['EventRegistrationLinks']> {
    const event = await requireEventMethod(id, session, 'manageRegistrations');
    const links = await listDeadlineBypassLinks(event);
    return {items: links.map(link => ({...link, createdAt: link.createdAt.toISOString(),
            expiresAt: link.expiresAt?.toISOString() ?? null, revokedAt: link.revokedAt?.toISOString() ?? null,
            profileId: link.profileId ?? null, status: link.status as components['schemas']['EventRegistrationLink']['status']}))};
}

/** Coordinate account-only link issuance with the requested bounded Uses count. */
export async function addEventRegistrationLink(id: string, body: components['schemas']['EventRegistrationLinkInput'], session: SessionLike) {
    const event = await requireEventMethod(id, session, 'manageRegistrations');
    return createDeadlineBypassLink(event, body, session);
}

/** Revocation uses the existing event-scoped write and never grants roster or registration authority. */
export async function revokeEventRegistrationLink(id: string, linkId: string, session: SessionLike) {
    const event = await requireEventMethod(id, session, 'manageRegistrations');
    await revokeDeadlineBypassLink(event, linkId);
    return {changed: true};
}

/** Event cards share membership and archival decoration, without private Overview placement. */
export async function readEventThingsToDo(id: string, session: SessionLike, view: EntityDetailView = 'detail'): Promise<components['schemas']['EventThingsToDo']> {
    const event = await requireEventMethod(id, session, view === 'admin' ? 'admin' : 'items');
    const profileId = requireSessionProfileId(session);
    const registration = await eventService.getRegistrationFor(profileId, event.id);
    const manages = mayPerformEventMethod(await eventPermissions(event, session), 'manageAssignments');
    // The detail projection reveals children only after registration or assignment-management admission.
    if (!mayReadEventChildren(registration, manages)) return {items: []};
    const [activityPlans, packingLists, driversLists] = await Promise.all([
        eventService.getActivityPlansForEvent(event.id), eventService.getPackingListsForEvent(event.id), eventService.getDriverListsForEvent(event.id),
    ]);
    const related = convertToSingleList({activityPlans, packingLists, driversLists});
    const decorated = await getArchiveView({type: 'event', id: event.id}, related, session);
    return {items: decorated.relatedEntities.map(card =>
        projectEntityCard(card, isOwner(session, card.ownerId), view === 'admin', true))};
}

/**
 * Delete an owned child selected from the admitted Event host. Discovery scopes
 * the command; the feature's existing deletion owner retains persistence/cascades.
 * This does not route permanent deletion through archival or promise a new relink lock.
 */
export async function deleteEventChild(id: string, entityType: EventChildType, entityId: string,
    session: SessionLike, view: EntityDetailView = 'detail'): Promise<components['schemas']['MutationResult']> {
    const permitted = await readEventThingsToDo(id, session, view);
    if (!permitted.items.some(card => archiveKey(card) === archiveKey({type: entityType, id: entityId}))) throw new ApiProblem('NOT_FOUND');

    // A displayed child is neither deletion authority nor an enduring parent
    // relationship. Resolve its current row and require actual profile ownership.
    let child: EntityBase | null;
    if (entityType === 'activity') child = await activityService.getActivityPlanById(entityId);
    else if (entityType === 'drivers') child = await driverService.getDriversListById(entityId);
    else child = await packingService.getPackingListById(entityId);
    if (!child?.eventId || archiveKey({type: 'event', id: child.eventId}) !== archiveKey({type: 'event', id})) throw new ApiProblem('NOT_FOUND');
    if (!isOwner(session, child.ownerId)) throw new ApiProblem('FORBIDDEN');

    let deletionAdmitted = false;
    /** Reuse the admitted URL/parent policy against the held child before any deletion begins. */
    const admitChildScope: PermissionCleanupAdmission = async (manager, root) => {
        await requireEventChildScope(id, {root, changed: false}, session, manager, view);
        deletionAdmitted = true;
    };
    try {
        // Packing already owns its versioned deletion/file completion. The other
        // existing hooks use only this admitted profile and their feature row;
        // no Express lifecycle object is read or mutated by those deletion hooks.
        // Packing performs these ordinary parent reads on its held RC manager;
        // it keeps child-only locking and acquires no late Event lock.
        if (entityType === 'packing') return await deletePackingList(entityId, session, child.eventId, admitChildScope);
        const header = entityType === 'activity'
            ? await activityController.deleteEntity(child as import('../modules/database/entities/activity/ActivityPlan').ActivityPlan, session, admitChildScope)
            : await driversController.deleteEntity(child as import('../modules/database/entities/drivers/DriversList').DriversList, session, undefined, admitChildScope);
        if (header) removeImage(header);
        return {changed: true};
    } catch (error) {
        // Mandatory owner/context admission marks its end before any domain or
        // cleanup DML. Only controlled rejections from that stage retain their
        // business status; errors after it keep the existing uncertain outcome.
        if (!deletionAdmitted && error instanceof APIError && error.status >= 400 && error.status < 500) throw error;
        // Neither an interrupted database completion nor failed delivery proves
        // rollback. The SPA must not automatically repeat an irreversible command.
        throw new ApiProblem('WORKFLOW_OUTCOME_UNKNOWN');
    }
}

/** Scoped child lifecycle commands keep relationship admission outside the shared archive policy. */
export async function setEventChildArchived(id: string, entityType: EventChildType, entityId: string,
    archived: boolean, session: SessionLike, view: EntityDetailView = 'detail') {
    const permitted = await readEventThingsToDo(id, session, view);
    // A URL cannot supply a foreign child. The shared lifecycle owner independently
    // rechecks current child ownership/grants and preserves inherited archive rules.
    if (!permitted.items.some(card => archiveKey(card) === archiveKey({type: entityType, id: entityId}))) throw new ApiProblem('NOT_FOUND');
    /** Recheck the locked relationship and parent admission before its lifecycle write commits. */
    async function prepareArchive(manager: EntityManager, outcome: EntityMutationOutcome) {
        await requireEventChildScope(id, outcome, session, manager, view);
        return {changed: true};
    }
    try {
        if (archived) return await archiveEntity({type: entityType, id: entityId}, {}, session, undefined, {prepare: prepareArchive});
        return await restoreEntity({type: entityType, id: entityId}, {}, session, {prepare: prepareArchive});
    } catch (error) {
        throw classifyArchiveCommandError(error, archived);
    }
}

/** A preflight may become obsolete while waiting for the shared lifecycle lock. */
async function requireEventChildScope(id: string, outcome: EntityMutationOutcome, session: SessionLike,
    manager: EntityManager, view: EntityDetailView): Promise<void> {
    if (!outcome.root.eventId || archiveKey({type: 'event', id: outcome.root.eventId}) !== archiveKey({type: 'event', id})) throw new ApiProblem('ENTITY_CONTEXT_CHANGED');
    const event = requireEvent(await eventService.getEventById(id, manager));
    const permissions = await eventPermissions(event, session, manager);
    if (!mayPerformEventMethod(permissions, view === 'admin' ? 'admin' : 'items')) throw new ApiProblem('FORBIDDEN');
    // Child discovery requires own attendance or assignment management,
    // independently of the child's archive authority already checked by its owner.
    const registration = await eventService.getRegistrationFor(requireSessionProfileId(session), event.id, manager);
    if (!mayReadEventChildren(registration, mayPerformEventMethod(permissions, 'manageAssignments'))) throw new ApiProblem('FORBIDDEN');
}

/** Scheduling remains the existing lifecycle owner's decision, separate from archive/restore. */
export async function setEventAutomaticArchival(id: string, body: components['schemas']['EventAutomaticArchivalInput'], session: SessionLike) {
    // The existing completion hook prepares the fixed acknowledgement before commit.
    function prepareAutomatic() { return {changed: true}; }
    return setAutomaticArchival({type: 'event', id}, body, session, {prepare: prepareAutomatic});
}

/** A scoped child URL never substitutes for shared scheduling ownership or current membership. */
export async function setEventChildAutomaticArchival(id: string, entityType: EventChildType, entityId: string,
    body: components['schemas']['EventAutomaticArchivalInput'], session: SessionLike, view: EntityDetailView = 'detail') {
    const permitted = await readEventThingsToDo(id, session, view);
    if (!permitted.items.some(card => archiveKey(card) === archiveKey({type: entityType, id: entityId}))) throw new ApiProblem('NOT_FOUND');
    /** Reject a relinked child inside the existing lifecycle transaction. */
    async function prepareAutomatic(manager: EntityManager, outcome: EntityMutationOutcome) {
        await requireEventChildScope(id, outcome, session, manager, view);
        return {changed: true};
    }
    return setAutomaticArchival({type: entityType, id: entityId}, body, session, {prepare: prepareAutomatic});
}

/** Publicly granted access management receives only its own current audience baselines. */
export async function readEventDefaultsBaseline(id: string, session: SessionLike): Promise<components['schemas']['EntityPermissionDefaultsBaseline']> {
    return eventService.withEventReadSnapshot(id, /** Read an admitted Event audience baseline with its original full settings comparison scope. */
        async function readDefaults(manager, row) {
            // Check current method authority on this snapshot before reading masks or constructing comparison evidence.
            const event = requireEvent(row);
            if (!mayPerformEventMethod(await eventPermissions(event, session, manager), 'managePermissions')) throw new ApiProblem('FORBIDDEN');
            return readEntityDefaultsBaseline('event', id, session, manager, {prepareToken: () => eventSettingsToken(event, session, manager, true)});
        });
}

/** Shared permission persistence keeps sparse audience updates and current locked authorization. */
export async function updateEventDefaults(id: string, body: components['schemas']['PermissionDefaultsPatch'], session: SessionLike, token?: string) {
    return withEventManagement(id, session, /** Apply admitted sparse Event audience changes on the existing management transaction. */
        async function saveDefaults(manager, event, permissions) {
            // Recheck the Event method grant before the shared reviewed-default operation reads or writes masks.
            if (!mayPerformEventMethod(permissions, 'managePermissions')) throw new ApiProblem('FORBIDDEN');
            return updateEntityDefaults('event', event.id, body, session, token, manager, {prepareToken: () => eventSettingsToken(event, session, manager, true)});
        });
}

/** Disclose one administrator mask only after the method grant, independently of page admission. */
export async function readEventAdminBaseline(id: string, profileId: string, session: SessionLike): Promise<components['schemas']['EntityAdministratorBaseline']> {
    return eventService.withEventReadSnapshot(id, async function readAdministrator(manager, row) {
        const event = requireEvent(row);
        if (!mayPerformEventMethod(await eventPermissions(event, session, manager), 'managePermissions')) throw new ApiProblem('FORBIDDEN');
        return readEntityAdministratorBaseline('event', id, profileId, session, manager);
    });
}

/** Delegate administrator semantics to the existing shared owner after reviewing its current mask. */
export async function setEventAdmin(id: string, profileId: string, mask: number | null, session: SessionLike, token?: string) {
    return withEventManagement(id, session, async function saveAdministrator(manager, event, permissions) {
        if (!mayPerformEventMethod(permissions, 'managePermissions')) throw new ApiProblem('FORBIDDEN');
        return updateEntityAdministrator('event', event.id, profileId, mask, session, token, manager);
    });
}

/** Reuse secure account-profile search; no guest credentials or raw addresses enter options. */
export async function searchEventProfiles(id: string, query: string, session: SessionLike): Promise<components['schemas']['EntityAdministratorProfileOptions']> {
    await requireEventMethod(id, session, 'managePermissions');
    return searchEntityProfiles(query);
}

/** Method-only image writers receive a reference hash without protected image bytes. */
export async function readEventHeaderBaseline(id: string, session: SessionLike): Promise<components['schemas']['EntityHeaderBaseline']> {
    const event = await requireEventMethod(id, session, 'editHeader');
    return {editToken: comparisonToken('event-settings', uuidKey(event.id), session, {header: event.headerImg ?? null})};
}

/** Shared image replacement owns validation and cleanup; the adapter owns grants/comparison under its lock. */
export async function setEventHeader(id: string, file: Express.Multer.File | undefined, session: SessionLike, token?: string) {
    /** Persist the selected reference before the shared owner retires the confirmed previous file. */
    async function persistHeader(eventId: string, path?: string | null) {
        return withEventManagement(eventId, session, async function saveHeader(manager, event, permissions) {
            if (!mayPerformEventMethod(permissions, 'editHeader')) throw new ApiProblem('FORBIDDEN');
            requireFieldComparison(token, comparisonToken('event-settings', uuidKey(event.id), session, {header: event.headerImg ?? null}), ['header']);
            await eventService.updateHeaderImage(event.id, path, manager);
            return {previousImage: event.headerImg, changed: Boolean(file || event.headerImg)};
        });
    }
    const receipt = await performImageSwap({id}, persistHeader, file);
    return {changed: receipt.changed};
}

/** Event image reads precede page admission; storage paths remain internal to the binary adapter. */
export async function readEventHeaderPath(id: string, _session: SessionLike): Promise<string> {
    const event = requireEvent(await eventService.getEventById(id));
    if (!event.headerImg) throw new ApiProblem('NOT_FOUND');
    return event.headerImg;
}

/** Archival reuses its authoritative shared operation and preserves children and financial records. */
export async function setEventArchived(id: string, archived: boolean, session: SessionLike) {
    requireSessionProfileId(session);
    // Prepare an invariant result through the existing transaction completion hook.
    function prepareArchive() { return {changed: true}; }
    try {
        if (archived) return await archiveEntity({type: 'event', id}, {}, session, undefined, {prepare: prepareArchive});
        return await restoreEntity({type: 'event', id}, {}, session, {prepare: prepareArchive});
    } catch (error) {
        throw classifyArchiveCommandError(error, archived);
    }
}

/** Permanent deletion preserves shared owner admission and existing record/file operation ordering. */
export async function removeEvent(id: string, session: SessionLike) {
    requireSessionProfileId(session);
    const event = requireEvent(await eventService.getEventById(id));
    if (!isOwner(session, event.ownerId)) throw new ApiProblem('FORBIDDEN');
    // Reuse the original deletion operation after this adapter's owner check;
    // header cleanup retains its established position after record deletion.
    const header = await deleteEntity(event, session);
    if (header) removeImage(header);
    return {changed: true};
}

const FONT_SIZE_SUBSECTION = 9;

const CHIP_MAX_PER_ROW = 7;

function asText(value: string | number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    const text = String(value).trim();
    return text.length ? text : '—';
}

/** Divide admitted chip values into ordered rows without changing the source. */
function chunk<T>(values: T[], size: number): T[][] {
    // Each slice owns only this display row; caller order remains unchanged.
    const chunks: T[][] = [];
    for (let i = 0; i < values.length; i += size) chunks.push(values.slice(i, i + size));
    return chunks;
}

/** Describe one text-only badge with the export's shared typography and padding. */
function chip(text: string): Content {
    // A borderless one-cell table keeps the badge together across PDF layout.
    return {
        table: {
            widths: ['auto'],
            body: [[{
                text,
                bold: true,
                fontSize: FONT_SIZE_SMALL,
                color: '#111827',
                fillColor: '#e5e7eb',
                margin: [0, 0, 0, 0]
            }]],
        },
        layout: {
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            hLineColor: () => '#e5e7eb',
            vLineColor: () => '#e5e7eb',
            paddingLeft: () => 6,
            paddingRight: () => 6,
            paddingTop: () => 2,
            paddingBottom: () => 2,
        },
        margin: [0, 0, 4, 4],
    } as Content;
}

/** Render nonempty values as bounded badge rows, retaining the empty marker. */
function chipGrid(values: Array<string | number | null | undefined>, maxPerRow = CHIP_MAX_PER_ROW): Content {
    // Normalize before grouping so absent values consume no visual column.
    const items = values.map(asText).filter((value) => value !== '—');
    if (!items.length) return {text: '—', color: '#6b7280'};

    return {
        stack: chunk(items, maxPerRow).map((row) => ({
            columns: row.map((value) => ({width: 'auto', ...(chip(String(value)) as object)})),
            columnGap: 4,
            margin: [0, 0, 0, 4],
        })),
    } as Content;
}

function participantDates(participant: EventParticipantPdfRow): string {
    return `${participant.arrivalDate} -> ${participant.departureDate}`;
}

/** Select only supported saved dietary choices for this participant's export. */
function participantDietaryChoices(participant: EventParticipantPdfRow): Array<string> {
    // Unknown persisted labels never become a new dietary badge.
    return (participant.dietaryChoices || [])
        .map((choice) => choice.choice)
        .filter((choice): choice is (typeof eventDietaryChoices)[number] => eventDietaryChoices.includes(choice as (typeof eventDietaryChoices)[number]));
}

/** Return the first saved allergy note or the shared absent-value marker. */
function participantAllergyText(participant: EventParticipantPdfRow): string {
    // Keep the note paired with its dietary choice rather than another free text.
    const allergyChoice = participant.dietaryChoices?.find((choice) => choice.choice === 'ALLERGIES');
    return asText(allergyChoice?.additionalInfo);
}

/** Return the first saved participant comment or the shared absence marker. */
function participantCommentText(participant: EventParticipantPdfRow): string {
    // Comments remain separate from medical/dietary notes in the export.
    const commentChoice = participant.dietaryChoices?.find((choice) => choice.choice === 'COMMENT');
    return asText(commentChoice?.additionalInfo);
}

/** Compose this participant's accepted dietary badges in their saved order. */
function participantDietaryContent(participant: EventParticipantPdfRow): Content {
    // Empty dietary evidence uses one marker rather than an empty nested stack.
    const choices = participantDietaryChoices(participant);
    if (!choices.length) return {text: '—', color: '#6b7280'};

    return {
        stack: choices.map((choice) => chip(choice)),
        margin: [0, 0, 0, 0],
    };
}

/** Project one already-authorized participant into only the supplied information columns. */
function buildParticipantRow(participant: EventParticipantPdfRow, columns: readonly EventParticipantPdfColumn[],
    legacy: boolean): TableCell[] {
    // Normalize contact/notes independently; neither note substitutes for the other.
    const email = participant.email ?? '—';
    const allergy = participantAllergyText(participant);
    const comment = participantCommentText(participant);
    const infoStack: Content[] = [];
    if (allergy !== '—') {
        infoStack.push({text: 'Allergies:', color: '#aa0000', fontSize: FONT_SIZE_SUBSECTION},
            {text: allergy, fontSize: FONT_SIZE_BASE, marginBottom: 4});
    }
    if (comment !== '—') {
        infoStack.push({text: 'Comment:', color: '#cc9911', fontSize: FONT_SIZE_SUBSECTION},
            {text: comment, fontSize: FONT_SIZE_BASE});
    }
    if (infoStack.length === 0) {
        infoStack.push({text: '—', fontSize: FONT_SIZE_BASE});
    }

    // Missing fields in a mixed own/contextual roster have no empty-value marker or inferred dates.
    const cells: Record<EventParticipantPdfColumn, TableCell> = {
        name: {text: participant.name, fontSize: FONT_SIZE_BASE},
        email: !legacy && participant.email === undefined ? {text: ''} : email === '—'
            ? {text: '—', color: '#6b7280', fontSize: FONT_SIZE_BASE}
            : {text: email, link: `mailto:${email}`, fontSize: FONT_SIZE_BASE},
        dates: !legacy && participant.arrivalDate === undefined && participant.departureDate === undefined
            ? {text: ''} : {text: participantDates(participant), fontSize: FONT_SIZE_SMALL},
        dietary: !legacy && participant.dietaryChoices === undefined ? {text: ''} : participantDietaryContent(participant),
        information: !legacy && participant.dietaryChoices === undefined ? {text: ''} : {stack: infoStack},
    };
    return columns.map(column => cells[column]);
}

const participantPdfColumns: readonly EventParticipantPdfColumn[] = ['name', 'email', 'dates', 'dietary', 'information'];

/** Build a repeatable-header participant table, including its five-column empty row. */
export function buildParticipantsTable(participants: ParticipantRow[]): Table {
    return participantsTable(participants, participantPdfColumns, true, true);
}

/** Share actual PDF table layout while omitting denied whole columns and hidden-only empty claims. */
function participantsTable(participants: readonly EventParticipantPdfRow[], columns: readonly EventParticipantPdfColumn[],
    mayShowEmpty: boolean, legacy: boolean): Table {
    const labels = {name: 'Name', email: 'Email', dates: 'Dates', dietary: 'Dietary', information: 'Information'};
    const widths = {name: 70, email: 115, dates: 45, dietary: 55, information: 200};
    const body: TableCell[][] = [columns.map(column => ({text: labels[column], bold: true, fillColor: '#e5e7eb'}))];

    if (!participants.length && mayShowEmpty) {
        body.push([{text: 'No registrations yet.', colSpan: columns.length, italics: true, color: '#6b7280', margin: [0, 6, 0, 6]},
            ...columns.slice(1).map(() => ({}))]);
    } else {
        for (const participant of participants) body.push(buildParticipantRow(participant, columns, legacy));
    }

    return {
        headerRows: 1,
        widths: columns.map(column => widths[column]),
        body,
        dontBreakRows: true,
    };
}

/** Compose available event metadata with separators only between real values. */
function buildEventInfoInline(event: EventParticipantsPdfProjection['event']): Content {
    // The local accumulator omits absent fields without leaving stray bullets.
    const fragments: Content[] = [];
    const push = (label: string, value?: string | null) => {
        if (!value) return;
        if (fragments.length) fragments.push({text: ' • ', color: '#9ca3af'});
        fragments.push({text: [{text: `${label}: `, bold: true}, {text: value}]});
    };

    if (event.location) push('Location', asText(event.location) === '—' ? null : asText(event.location));
    if (event.startDate !== undefined || event.endDate !== undefined) push('Dates', `${asText(event.startDate)} -> ${asText(event.endDate)}`);
    if (event.bindingDeadline) {
        push('Binding deadline', formatDateTime(event.bindingDeadline, event.timezone));
        push('Timezone', asText(event.timezone));
    }

    return {
        text: fragments,
        fontSize: FONT_SIZE_BASE,
        lineHeight: 1.12,
        margin: [0, 0, 0, 4],
    };
}

/** Display only positive totals through the existing common badge layout. */
function buildTotalsStack(values: Readonly<Record<string, number>>): Content {
    // Zero categories remain omitted; grouping never changes the supplied totals.
    const items = Object.entries(values)
        .filter(([, count]) => count > 0)
        .map(([key, count]) => `${key}: ${count}`);

    return chipGrid(items, 8);
}

/** Assemble the authorized participant document with existing sections, table
 * and pagination. The caller-owned date totals receive the established Total row. */
export function buildParticipantsPdfDefinition(
    data: EventDietaryExportData,
): TDocumentDefinitions {
    // Retain the existing full-output input update and layout for legacy callers.
    data.dateTotals['Total'] = data.participants.length;
    return composeParticipantsPdf(data, participantPdfColumns, true);
}

/** Feed normalized, already-admitted information into the actual participant PDF renderer.
 * This pure adapter does not authorize a request, load raw Event facts or activate a route. */
export function buildPermissionParticipantsPdfDefinition(data: PermissionEventPdfSource): TDocumentDefinitions {
    const projection: EventParticipantsPdfProjection = {
        event: {title: data.title, ...(data.description !== undefined ? {description: data.description} : {}),
            ...(data.startDate !== undefined ? {startDate: data.startDate} : {}),
            ...(data.endDate !== undefined ? {endDate: data.endDate} : {}),
            ...(data.location !== undefined ? {location: data.location} : {}),
            ...(data.bindingDeadline !== undefined ? {bindingDeadline: data.bindingDeadline} : {}),
            ...(data.timezone !== undefined ? {timezone: data.timezone} : {})},
        participants: data.participants.rows.map(participant => ({name: participant.name,
            ...(participant.email !== undefined ? {email: participant.email} : {}),
            ...(participant.attendance !== undefined ? {arrivalDate: participant.attendance.arrivalDate ?? '—',
                departureDate: participant.attendance.departureDate ?? '—'} : {}),
            ...(participant.dietaryChoices !== undefined ? {dietaryChoices: participant.dietaryChoices} : {})})),
        ...(data.dateTotals !== undefined ? {dateTotals: {...data.dateTotals,
            ...(data.participants.hiddenCount === 0 ? {Total: data.participants.rows.length} : {})}} : {}),
        ...(data.dietary !== undefined ? {totals: data.dietary.totals} : {}),
        hiddenParticipantCount: data.participants.hiddenCount, generatedAt: new Date().toISOString(),
    };
    const columns = participantPdfColumns.filter(column => column === 'name'
        || column === 'email' && projection.participants.some(row => row.email !== undefined)
        || column === 'dates' && projection.participants.some(row => row.arrivalDate !== undefined || row.departureDate !== undefined)
        || (column === 'dietary' || column === 'information') && projection.participants.some(row => row.dietaryChoices !== undefined));
    return composeParticipantsPdf(projection, columns, false);
}

/** Compose only supplied output families through the existing document sections, styles and pagination. */
function composeParticipantsPdf(data: EventParticipantsPdfProjection,
    columns: readonly EventParticipantPdfColumn[], legacy: boolean): TDocumentDefinitions {
    const hasEventInfo = data.event.startDate !== undefined || data.event.endDate !== undefined || data.event.location
        || data.event.bindingDeadline || data.event.description;
    const content: Content[] = [
        {text: data.event.title, style: 'title', margin: [0, 0, 0, 8]},
        ...(hasEventInfo ? [{text: 'Event info', style: 'sectionTitle', margin: [0, 0, 0, 4]} as Content,
            buildEventInfoInline(data.event), data.event.description ? keyValueLine('Description', data.event.description) : ''] : []),
        {text: 'Participants', style: 'sectionTitle', margin: [0, 8, 0, 4]},
        ...(data.dateTotals !== undefined ? [buildTotalsStack(data.dateTotals)] : []),
        ...(data.totals !== undefined ? [{text: 'Dietary totals', style: 'subsectionTitle', margin: [0, 4, 0, 4]} as Content,
            buildTotalsStack(data.totals)] : []),
        ...(data.hiddenParticipantCount ? [{text: `+${data.hiddenParticipantCount} participants you don't have the permission to view`,
            fontSize: FONT_SIZE_SMALL, color: '#6b7280'} as Content] : []),
        {
            table: participantsTable(data.participants, columns, !data.hiddenParticipantCount, legacy),
            layout: {
                hLineWidth: (i: number, node: PdfTableNode) => (i === 0 || i === 1 || i === (node.table?.body?.length || 0) ? 1 : 0.5),
                vLineWidth: () => 0.5,
                hLineColor: () => '#d1d5db',
                vLineColor: () => '#d1d5db',
                paddingLeft: () => 6,
                paddingRight: () => 6,
                paddingTop: () => 4,
                paddingBottom: () => 4,
            },
            margin: [0, 0, 0, 8],
        },
    ];

    // Document-wide styles and footer apply after feature content is prepared.
    return {
        pageSize: 'A4',
        pageOrientation: 'portrait',
        pageMargins: PAGE_MARGINS,
        content,
        defaultStyle: {fontSize: FONT_SIZE_BASE},
        styles: {
            title: {fontSize: FONT_SIZE_TITLE, bold: true},
            sectionTitle: {fontSize: FONT_SIZE_SECTION, bold: true},
            subsectionTitle: {fontSize: FONT_SIZE_SUBSECTION, bold: true},
        },
        footer: (currentPage, pageCount) => ({
            columns: [
                {
                    text: `Generated: ${formatDateTime(data.generatedAt)} UTC`,
                    fontSize: FONT_SIZE_SMALL,
                    color: '#6b7280'
                },
                {
                    text: `Page ${currentPage} / ${pageCount}`,
                    alignment: 'right',
                    fontSize: FONT_SIZE_SMALL,
                    color: '#6b7280'
                },
            ],
            margin: [28, 0, 28, 16],
        }),
    };
}

export function createParticipantsPdf(
    data: EventDietaryExportData,
): TCreatedPdf {
    return pdfmake.createPdf(buildParticipantsPdfDefinition(data));
}

/** Use the existing PDF/file owner after the caller obtains the normalized export projection. */
export function createPermissionParticipantsPdf(data: PermissionEventPdfSource): TCreatedPdf {
    return pdfmake.createPdf(buildPermissionParticipantsPdfDefinition(data));
}
