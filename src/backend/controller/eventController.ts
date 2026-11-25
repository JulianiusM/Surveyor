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

/** Coordinate Event creation inputs, attendance review, participant contributions and root or child lifecycle.
 * Guest Flow and versioned routes use the held authority entries. Feature owners apply the business rules and
 * prepare reviewed writes before commit. The deletion entry releases stored files after commit and preserves
 * an explicit uncertain outcome when a child command may already have made changes. */

import type {
    EventAutomaticArchivalInputContract,
    MutationResultContract,
    NormalizedEventCreateInputContract,
    NormalizedPermissionChangeReviewContract,
    NormalizedPermissionReviewAcknowledgementContract,
} from '../../types/shared/ApiSchemas';

import type {PermissionAuthorityAction, PermissionCleanupAdmission, SessionLike} from '../../types/server/PermissionTypes';
import type {EntityDetailView} from '../../types/server/GuestFlowTypes';
import type {EventChildType, EventRegistrationReviewCommand,
    EventSettingsContext} from '../../types/server/EventTypes';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';

import {
    registerAttendance as registerEventAttendance,
    reviewEventRegistration, saveReviewedEventRegistration,
} from '../modules/event/participation/registration';

import {hasAccountProfile} from './userController';
import {contractValidator} from '../modules/api/contracts';
import {readPermissionParticipantContributions} from '../modules/permissions/delivery/contributions';
import {permissionAuthorityOwner, permissionAuthorityReadContext, withPermissionOperationAuthority} from '../modules/permissions/management/administration';
import {permissionReadAllows, readPermissionSourceContext} from '../modules/permissions/reading/reading';
import {requirePermissionEventChildHost} from '../modules/event/reading/reading';
import {
    archivePermissionEntity, requireLockedArchiveRoot, restorePermissionEntity, setPermissionAutomaticArchival,
} from '../modules/entityArchival';

import path from 'node:path';

import Joi from 'joi';
import type {EntityManager} from 'typeorm';

import type {Event} from '../modules/database/entities/event/Event';

import * as eventService from '../modules/database/services/EventService';
import {deleteRootWithPermissionState} from '../modules/permissions/management/cleanup';
import * as activityController from './activityController';
import * as driversController from './driversController';
import {deleteEntity as deletePackingEntity} from './packingController';
import {ApiProblem} from '../modules/api/errors';
import {APIError} from '../modules/lib/errors';
import {ValidationError} from '../modules/lib/errors';
import {removeImage} from '../modules/lib/files/fileCommons';
import {rewriteISOToZone} from '../modules/lib/calendar';
import {sameUuid} from '../../common/lib/uuid';
import {requireSessionProfileId} from '../modules/lib/identity/session';


import type {ApiCommandPreparation} from '../../types/shared/ApiTypes';
import {WithRequired} from '../../types/shared/UtilityTypes';

// Template constant for create errors
const CREATE_TEMPLATE = 'event/event-create';

/** Validate the Event form fields and their lexical date range, then normalize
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

/** Insert the normalized Event with its route's own transaction by default or join the prepared creation manager. */
export async function createEntity(ownerId: string, eventData: WithRequired<Partial<Event>, "title" | "startDate" | "endDate">,
    manager?: EntityManager, id?: string) {
    return await eventService.createEventTx(ownerId, eventData, manager, id);
}

/** Parse the common typed Event fields through the existing cross-field validation and header-path representation. */
export function prepareEventCreationInput(body: Omit<NormalizedEventCreateInputContract, 'permissions'>,
    headerPath?: string): ReturnType<typeof preprocessCreate> {

    // JSON booleans and nullable controls select the native form values.
    const formBody = {...body, maxParticipants: body.maxParticipants ?? '',
        requireDietaryInfo: body.requireDietaryInfo ? 'on' : '', allowDietComment: body.allowDietComment ? 'on' : '',
        allowRegDateUpdatesAfterDeadline: body.allowRegDateUpdatesAfterDeadline ? 'on' : '',
        allowRegCancelationAfterDeadline: body.allowRegCancelationAfterDeadline ? 'on' : '',
        allowRegDietUpdateAfterDeadline: body.allowRegDietUpdateAfterDeadline ? 'on' : ''};
    return {...preprocessCreate(formBody), ...(headerPath === undefined ? {} : {headerImg: path.relative(process.cwd(), headerPath)})};
}

/** Delete the owned Event after independently admitting every cascading tool. */
async function deleteEntity(eventId: string, session: SessionLike, manager?: EntityManager) {
    const admitOwnership: PermissionCleanupAdmission = function requireOwnedDeletion(_manager, current) {
        if (!sameUuid(session.profile?.id, current.ownerId)) throw new ApiProblem('FORBIDDEN');
    };
    return deleteRootWithPermissionState({type: 'event', id: eventId},
        async function removeStoredEvent(manager, current) {

            // The held row supplies both the physical DELETE key and the file
            // reference to retire only after this record transaction commits.
            const stored = requireEvent(await eventService.getEventById(current.id, manager));
            await eventService.deleteEvent(current.id, manager);
            return stored.headerImg ?? undefined;
        }, manager, admitOwnership, admitOwnership);
}

/** Coordinate admitted attendance with its captured actor and explicit token context. */
export async function registerAttendance(event: Event, body: any, req: EventSettingsContext) {
    const regToken = body.regToken ?? req.resource?.regToken ?? null;
    return registerEventAttendance(event, body, req.session, regToken);
}

/* ----------------------- API: Organizer edit ----------------------- */

/** Delete only the selected Event's registration and return DBAL's effective-removal flag.
 * The caller owns organizer admission; self-cancellation follows a separate deadline policy. */
export async function deleteRegistration(event: Event, registrationId: string) {
    return await eventService.deleteRegistration(event.id, registrationId);
}

/** Interpret nullable persistence evidence without leaking ORM data or database errors. */
function requireEvent(event: Event | null): Event {
    if (!event) throw new ApiProblem('NOT_FOUND');
    return event;
}

/** Prepare the organizer's one-row contribution read for the selected Event and stored Session. */
export async function readPreparedEventParticipantContributions(eventId: string, registration: string,
    admission: ApiSessionAdmissionEvidence, locale?: string) {
    const registrationId = Number(registration);
    if (!contractValidator('Uuid')(eventId) || !contractValidator('DecimalId')(registration)
        || !Number.isSafeInteger(registrationId)) throw new ApiProblem('VALIDATION_FAILED');
    if (!admission.recognized) throw new ApiProblem('AUTH_REQUIRED');
    const result = await readPermissionParticipantContributions(admission, eventId, registrationId, locale);
    if (!contractValidator('NormalizedPermissionParticipantContributions')(result)) throw new Error('Invalid participant contributions response');
    return result;
}

/** Creation remains account-only even when an independently authorized duplicate supplied its draft. */
export function requireEventCreation(session: SessionLike): void {
    if (!session.profile) throw new ApiProblem('AUTH_REQUIRED');
    if (!hasAccountProfile(session)) throw new ApiProblem('FORBIDDEN');
}

/** Trim only the existing title field before generated length validation, retaining unknown-field rejection. */
export function normalizeEventMetadataPatch(body: unknown): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const patch = {...body as Record<string, unknown>};
    if (typeof patch.title === 'string') patch.title = patch.title.trim();
    return patch;
}

/** Admit the finite review command through the existing registration input and numeric ID grammars. */
function validateRegistrationReviewCommand(command: EventRegistrationReviewCommand): void {
    switch (command?.kind) {
        case 'save':
            if (contractValidator('EventRegistrationInput')(command.input)) return;
            break;
        case 'cancel':
            return;
        case 'remove':
            if (contractValidator('DecimalId')(command.registrationId)) return;
            break;
    }
    throw new ApiProblem('VALIDATION_FAILED');
}

/** Prepare the Event source transition and deliver only the common generated consequence report. */
export async function reviewPreparedEventRegistrationChange(id: string, admission: ApiSessionAdmissionEvidence,
    command: EventRegistrationReviewCommand, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    validateRegistrationReviewCommand(command);
    const report = await reviewEventRegistration(id, admission, command, locale);
    if (!contractValidator('NormalizedPermissionChangeReview')(report)) throw new Error('Invalid prepared registration review');
    return report;
}

/** Revalidate current review evidence, then prepare the checked receipt on the original registration transaction. */
export async function savePreparedEventRegistrationChange(id: string, admission: ApiSessionAdmissionEvidence,
    command: EventRegistrationReviewCommand, acknowledgement?: NormalizedPermissionReviewAcknowledgementContract,
    locale?: string, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    validateRegistrationReviewCommand(command);
    if (!acknowledgement?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(acknowledgement) || acknowledgement.prospectiveGroupIds.length) {
        throw new ApiProblem('PRECONDITION_FAILED');
    }
    return saveReviewedEventRegistration(id, admission, command, acknowledgement.reviewToken, locale, result => {
        if (!contractValidator('MutationResult')(result)) throw new Error('Invalid prepared registration response');
        prepare?.(result);
    });
}

/** Reuse the Event card admission on the child's lifecycle transaction and enforce the actual saved relationship. */
function admitPreparedEventChild(eventId: string, view: EntityDetailView): PermissionAuthorityAction<void> {

    /** Qualify the current Event, requested view and selected child's independent Read under their held sources. */
    return async function admitHeldEventChild(manager, context) {
        const root = requireLockedArchiveRoot(context.write);
        if (!sameUuid(root.eventId, eventId)) throw new ApiProblem('NOT_FOUND');
        const host = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: root.eventId!}, context.recipient);
        requirePermissionEventChildHost(host, view === 'admin');

        // A child denied ordinary Read cannot be selected just by knowing its identifier.
        if (!permissionReadAllows(permissionAuthorityReadContext(context), {capability: 'resource.read', responsibility: 'use'})) {
            throw new ApiProblem('NOT_FOUND');
        }
    };
}

/** Run the child's existing permanent-delete writer after held host and actual ownership admission. */
export async function deletePreparedEventChild(eventId: string, entityType: EventChildType, entityId: string,
    input: ApiSessionAdmissionEvidence, view: EntityDetailView = 'detail'): Promise<void> {
    requireSessionProfileId(input.identity);
    const admitHost = admitPreparedEventChild(eventId, view);
    const removeChild = {activity: activityController.deleteEntity, drivers: driversController.deleteEntity, packing: deletePackingEntity};
    let deleting = false;

    try {
        const header = await withPermissionOperationAuthority({resourceType: entityType, resourceId: entityId}, input, [],
            async function deleteHeldEventChild(manager, context) {
                await admitHost(manager, context);
                const root = requireLockedArchiveRoot(context.write);
                if (!permissionAuthorityOwner(context.authority)) throw new ApiProblem('FORBIDDEN');

                // The native child writer retains its own deletion and file selection on this manager.
                deleting = true;
                return removeChild[entityType](root, context.session, manager);
            });

        // Release the stored file only after the child and its permission cleanup have committed.
        if (header) removeImage(header);
    } catch (error) {
        if (!deleting) {

            // The shared lock owner reports a relink before the child callback. Retain the Event command's context result.
            if (error instanceof APIError && !(error instanceof ApiProblem) && error.status === 409) {
                throw new ApiProblem('ENTITY_CONTEXT_CHANGED');
            }
            throw error;
        }
        throw new ApiProblem('WORKFLOW_OUTCOME_UNKNOWN');
    }
}

/** Apply the child's native direct archive/restore command after rechecking its actual Event host. */
export function setPreparedEventChildArchived(eventId: string, entityType: EventChildType, entityId: string,
    archived: boolean, input: ApiSessionAdmissionEvidence, view: EntityDetailView = 'detail',
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    const reference = {type: entityType, id: entityId};
    const admitHost = admitPreparedEventChild(eventId, view);
    return archived ? archivePermissionEntity(reference, input, prepare, undefined, admitHost)
        : restorePermissionEntity(reference, input, prepare, admitHost);
}

/** Route a hosted scheduling command through the shared source rules, including linked-child ineligibility. */
export function setPreparedEventChildAutomaticArchival(eventId: string, entityType: EventChildType, entityId: string,
    body: EventAutomaticArchivalInputContract, input: ApiSessionAdmissionEvidence, view: EntityDetailView = 'detail',
    prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    return setPermissionAutomaticArchival({type: entityType, id: entityId}, body, input, prepare, admitPreparedEventChild(eventId, view));
}

/** Admit permanent Event deletion on the original Session and reuse the same ownership and cascade owner. */
export async function removePreparedEvent(id: string, admission: ApiSessionAdmissionEvidence): Promise<void> {
    requireSessionProfileId(admission.identity);
    const header = await withPermissionOperationAuthority({resourceType: 'event', resourceId: id}, admission, [],
        async function deleteHeldEvent(manager, context) {
            if (!permissionAuthorityOwner(context.authority)) throw new ApiProblem('FORBIDDEN');
            return deleteEntity(context.resource.resourceId, context.session, manager);
        });

    // The existing file lifecycle starts only after the owning database transaction commits.
    if (header) removeImage(header);
}
