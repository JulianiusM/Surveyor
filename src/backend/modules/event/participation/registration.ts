/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/** Own Event attendance, capacity/deadline/dietary rules and finite deadline-bypass link lifecycle.
 * Controllers supply admitted actors and Event context; registration rechecks current rows under DBAL-owned
 * root/pool/token locks before consuming a link and saving attendance on one transaction. Prepared registration
 * and removal also use the common access-change review, while cancellation and organizer date edits retain their
 * distinct admission rules. Preview spends no link use. The DBAL persists selected records. */

import Joi from 'joi';
import type {EntityManager} from 'typeorm';
import type {Event} from '../../database/entities/event/Event';
import type {EventRegistration} from '../../database/entities/event/EventRegistration';
import type {EventRegBypassLink} from '../../database/entities/event/EventRegBypassLink';
import type {DIETARY, EventAttendanceSavePlan, EventRegistrationReviewAction, EventRegistrationReviewCommand,
    RegistrationLinkUseResult} from '../../../../types/server/EventTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {SessionLike} from '../../../../types/server/PermissionTypes';
import type {PermissionEventRegistrationChange} from '../../../../types/server/PermissionReviewTypes';
import type {MutationResultContract, NormalizedPermissionChangeReviewContract} from '../../../../types/shared/ApiSchemas';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import {eventDietaryChoices, eventDietaryGroups} from '../../../../common/generated/domainChoices';
import {uuidKey} from '../../../../common/lib/uuid';
import * as eventService from '../../database/services/EventService';
import {lockEventPools} from '../../database/services/EventInvoiceService';
import {ApiProblem} from '../../api/errors';
import {requireLockedApiSessionGeneration} from '../../api/session';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {APIError} from '../../lib/errors';
import {isWithinWindow} from '../../lib/calendar';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {normalizeToArray} from '../../lib/util';
import {permissionAuthorityReadContext, withPermissionAuthority} from '../../permissions/management/administration';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {assessPermissionEventRegistration, getLockedPermissionReviewScope} from '../../permissions/review/assessment';
import {permissionReviewMaterial} from '../../permissions/review/commands';
import {projectPermissionControlChange, projectPermissionOrganizerRemoval} from '../../permissions/review/projection';

/** Qualify current-profile attendance on the supplied manager after the Event and pool locks.
 * Validation uses the existing latest attendance and capacity rules, then locks any needed deadline
 * link. The resulting plan carries only the normalized write values and locked facts for review. */
export async function prepareEventAttendanceSave(manager: EntityManager, current: Event,
    profileId: string, body: any, regToken?: string | null): Promise<EventAttendanceSavePlan> {

    // An existing attendee may update at capacity. Only new admission compares the actual count.
    const registration = await eventService.getRegistrationFor(profileId, current.id, manager);
    const count = registration || current.maxParticipants == null
        ? 0 : await eventService.getEventRegistrationCount(current.id, manager);
    if (!registration && eventCapacityReached(current.maxParticipants, count)) {
        throw new APIError('Event is full', body, 403, {cause: 'EVENT_FULL'});
    }

    // Validate the admitted command shape. The caller supplies the captured actor independently of the form.
    const schema = Joi.object({
        arrivalDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
        departureDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
        dietary: Joi.alternatives().try(
            Joi.array().items(Joi.string().valid(...eventDietaryChoices).uppercase()),
            Joi.string().valid(...eventDietaryChoices).uppercase()
        ).optional(),
        allergyNotes: Joi.string().max(4000).allow(''),
        dietComment: Joi.string().max(4000).allow(''),
    });
    const {error, value} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) throw new APIError(error.details.map(detail => detail.message).join(', '), body, 400);
    const dietary: DIETARY[] = normalizeToArray(value.dietary);
    const allergyNotes: string = value.allergyNotes || '';
    const dietComment: string = value.dietComment || '';

    // Date, dietary and new-attendee deadline rules remain independent. A
    // bypass token supplies deadline eligibility only, never a capacity override.
    const bindingDeadline = current.bindingDeadline ? Date.parse(current.bindingDeadline) : null;
    const deadlinePassed = bindingDeadline !== null && bindingDeadline < Date.now();
    let bypass: RegistrationLinkUseResult = {ok: false};
    if (deadlinePassed) {
        if (registration) {
            if (!current.allowRegDateUpdatesAfterDeadline
                && (registration.arrivalDate !== value.arrivalDate || registration.departureDate !== value.departureDate)) {
                throw new APIError('Date updates not allowed after deadline has passed', {}, 403, {cause: 'EVENT_DATE_UPDATES_CLOSED'});
            }
            if (!current.allowRegDietUpdateAfterDeadline && !isDietaryEqual(registration, dietary, allergyNotes, dietComment)) {
                throw new APIError('Diet updates not allowed after deadline has passed', {}, 403, {cause: 'EVENT_DIET_UPDATES_CLOSED'});
            }
        } else {
            bypass = await canBypassDeadlineWithToken(current.id, regToken, manager);
            if (!bypass.ok) throw new APIError('Registration deadline has passed', {}, 403, {cause: 'EVENT_DEADLINE_PASSED'});
        }
    }
    if (!isWithinWindow(current.startDate, current.endDate, value.arrivalDate, value.departureDate)) {
        throw new APIError('Arrival/Departure must be within event dates', body, 400, {cause: 'EVENT_DATES_INVALID'});
    }
    checkMeals(dietary, allergyNotes, dietComment, body);

    // Retain the eligible deadline link after the root and pool locks. Preview can inspect its
    // use evidence without spending it, and commit prepares the plan again on its own transaction.
    let deadlineLink: EventAttendanceSavePlan['deadlineLink'] = null;
    if (bypass.ok && bypass.linkId) {
        const link = await eventService.lockDeadlineBypassLink(manager, current.id, bypass.linkId);
        if (!link || bypassStatus(link) !== 'active') {
            throw new APIError('This link has already been used', {}, 409, {cause: 'EVENT_TOKEN_USED'});
        }
        deadlineLink = Object.freeze({id: link.id, expiresAt: link.expiresAt?.getTime() ?? null,
            usedCount: link.usedCount, maxUses: link.maxUses});
    }

    // Copy mutable form values before a review callback can wait on other source reads.
    return Object.freeze({eventId: current.id, profileId, priorRegistrationId: registration?.id ?? null,
        arrivalDate: value.arrivalDate, departureDate: value.departureDate, dietary: Object.freeze([...dietary]),
        allergyNotes: normalizeDietaryNote(allergyNotes), dietComment: normalizeDietaryNote(dietComment),
        bindingDeadline, deadlinePassed, deadlineLink});
}

/** Apply the attendance plan on the same transaction that admitted it and locked any deadline link.
 * Consumption precedes attendance, dietary and pool writes so a failure rolls back every effect. */
export async function applyEventAttendanceSave(manager: EntityManager, plan: EventAttendanceSavePlan,
    reviewedRegistrationId?: number | null): Promise<void> {

    // The reviewed transaction can wait for evidence. Its row locks fence data changes but cannot
    // stop time from crossing a deadline or consuming eligibility while the review is prepared.
    if (reviewedRegistrationId !== undefined) {
        const now = Date.now();
        if (plan.bindingDeadline !== null && (plan.bindingDeadline < now) !== plan.deadlinePassed) throw new ApiProblem('PRECONDITION_FAILED');
        if (plan.deadlineLink?.expiresAt != null && plan.deadlineLink.expiresAt < now) {
            throw new APIError('This link has already been used', {}, 409, {cause: 'EVENT_TOKEN_USED'});
        }
    }
    if (plan.deadlineLink) await eventService.consumeDeadlineBypassToken(plan.deadlineLink.id, plan.profileId, manager);

    // Legacy updates retain the storage selection. Prepared commands can bind the exact row assessed on this manager.
    await eventService.register(plan.eventId, plan.arrivalDate, plan.departureDate, plan.profileId, [...plan.dietary],
        plan.allergyNotes, plan.dietComment, manager, reviewedRegistrationId);
}

/** Validate and persist current-profile attendance against one locked Event context.
 * Root and pool coordination precede deadline-token locking. All decisions and
 * dependent writes use the service-owned transaction and its current rows. */
export async function registerAttendance(event: Event, body: any, session: SessionLike, regToken?: string | null) {
    if (!event) throw new APIError('Event not found', body, 404);
    if (!session.profile) throw new APIError('Authentication required', body, 401);
    const profileId = session.profile.id;

    /** Apply exactly the values qualified from the current Event on the DBAL's transaction. */
    async function saveRegistration(manager: EntityManager, current: Event | null): Promise<void> {
        if (!current) throw new APIError('Event not found', body, 404);
        const plan = await prepareEventAttendanceSave(manager, current, profileId, body, regToken);
        await applyEventAttendanceSave(manager, plan);
    }
    await eventService.withLockedRegistration(event.id, saveRegistration);
    return 'Registration saved';
}

/** Keep comparison and persistence on the same absent/blank note representation.
 * This is the existing save normalization, not a new input-admission rule. */
function normalizeDietaryNote(value: string | null | undefined): string | null {
    return value?.trim() || null;
}

/** Compare saved dietary choices and authored notes without rewriting unchanged registration inputs. */
function isDietaryEqual(reg: EventRegistration, dietary: DIETARY[], allergyNotes: string, dietComment: string) {

    // Separate stored choices from special allergy/comment text before comparing the submitted set.
    const localDiets: Set<DIETARY> = new Set();
    let localAllergy;
    let localComment;

    for (const choice of reg.dietaryChoices) {
        localDiets.add(choice.choice);
        if (choice.choice === "ALLERGIES") {
            localAllergy = choice.additionalInfo;
        } else if (choice.choice === "COMMENT") {
            localComment = choice.additionalInfo;
        }
    }

    let ok = true;
    for (const choice of dietary) {
        if (!localDiets.delete(choice)) {
            ok = false;
            break;
        }
    }

    return ok && localDiets.size === 0
        && normalizeDietaryNote(allergyNotes) === normalizeDietaryNote(localAllergy)
        && normalizeDietaryNote(dietComment) === normalizeDietaryNote(localComment);
}

/** Keep the dietary combinations and note requirements under one business owner. */
function checkMeals(dietary: DIETARY[], allergyNotes: string, dietComment: string, body: any) {

    // A selected supplementary category needs its own note before meal-combination checks.
    if (dietary.includes("ALLERGIES") && !allergyNotes) {
        throw new APIError('Allergies require additional information', body, 400, {cause: 'EVENT_ALLERGY_INFO_REQUIRED'});
    }
    if (dietary.includes("COMMENT") && !dietComment) {
        throw new APIError('Comment requires additional information', body, 400, {cause: 'EVENT_COMMENT_REQUIRED'});
    }

    // Supplementary requirements do not substitute for a selected meal preference.
    const meals = dietary.filter(d =>
        eventDietaryGroups.meal.some(choice => choice === d)
    );

    if (dietary.length > 0 && meals.length === 0) {
        throw new APIError('At least one meal preference must be selected.', body, 400, {cause: 'EVENT_MEAL_REQUIRED'});
    }

    if (meals.includes('VEGETARIAN')) {
        if (meals.includes('MEAT') || meals.includes('FISH') || meals.includes('VEGAN')) {
            throw new APIError('Vegetarian cannot be combined with meat, fish or vegan.', body, 400, {cause: 'EVENT_VEGETARIAN_CONFLICT'});
        }
    }

    if (meals.includes('VEGAN')) {
        if (meals.includes('MEAT') || meals.includes('FISH') || meals.includes('VEGETARIAN')) {
            throw new APIError('Vegan cannot be combined with meat, fish or vegetarian.', body, 400, {cause: 'EVENT_VEGAN_CONFLICT'});
        }
    }
}

/** Check the Event's independent cancellation deadline, including when the Profile has no saved row.
 * The cancellation flag alone governs this business decision, before any attendance removal. */
export function requireEventCancellationWindow(event: Event): void {
    if (event.bindingDeadline && new Date(Date.parse(event.bindingDeadline)) < new Date() && !event.allowRegCancelationAfterDeadline) {
        throw new APIError('Cancellation is not allowed after registration deadline has passed', {}, 403, {cause: 'EVENT_CANCELLATION_CLOSED'});
    }
}

/** Cancel the active profile's attendance under its independent post-deadline rule. */
export async function cancelRegistration(event: Event, session: SessionLike) {
    requireEventCancellationWindow(event);
    if (session.profile?.id) {
        await eventService.deleteRegistrationFor(event.id, session.profile.id);
    } else {
        throw new APIError('Authentication required', {}, 401);
    }
    return 'Registration cancelled';
}

/** Prepare the finite current attendance mutation and common consequence review on one coordinated transaction.
 * The original Session and shared Profile references precede Event and child locks. Pools precede validation
 * and any deadline link. Subject and finance discovery adds no identity locks or proposed reviewer authority. */
function withReviewedAttendance<Result>(eventId: string, input: ApiSessionAdmissionEvidence,
    command: EventRegistrationReviewCommand, locale: string | undefined, action: EventRegistrationReviewAction<Result>): Promise<Result> {
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    if (!evidence.recognized) throw new ApiProblem('AUTH_REQUIRED');

    // Capture the submitted operation before waiting for its current Session and Event locks.
    const resource = {resourceType: 'event' as const, resourceId: eventId};
    const captured = command.kind === 'save' ? {...command, input: {...command.input, dietary: command.input.dietary?.slice()}} : {...command};

    return withPermissionAuthority(resource, evidence.identity, [], async function assessAttendance(manager, context) {
        const read = permissionAuthorityReadContext(context);
        const profileId = context.recipient.profileId!;

        // Existing attendance cancellation follows its own guarded path. Ordinary registration and organizer removal
        // use their finite current operation mappings. An acknowledgement never grants any of these operations.
        if ((captured.kind === 'save' && !permissionOperationAllowed(read, 'event.registration.use'))
            || (captured.kind === 'remove' && !permissionOperationAllowed(read, 'event.registration.manage'))) {
            throw new ApiProblem('FORBIDDEN');
        }
        const event = await eventService.getEventById(context.resource.resourceId, manager);
        if (!event) throw new ApiProblem('NOT_FOUND');
        if (captured.kind === 'cancel') requireEventCancellationWindow(event);
        const scope = await getLockedPermissionReviewScope(manager, context.resource);
        await lockEventPools(manager, event.id);

        // Build the exact source effect only after locks. A numeric removal selects no new Profile FK,
        // and any selected registration owner is a read-only consequence subject on the same Event fence.
        let change: PermissionEventRegistrationChange;
        let organizerTargetProfileId: string | undefined;
        if (captured.kind === 'save') {
            const plan = await prepareEventAttendanceSave(manager, event, profileId, captured.input, captured.input.regToken);
            const target = await eventService.getEventRegistrationForWrite(manager, event.id, profileId);
            if ((plan.priorRegistrationId === null) !== (target === null)) throw new ApiProblem('PRECONDITION_FAILED');
            change = {kind: 'save', plan, registrationId: target?.id ?? null};
        } else {
            const removal = captured.kind === 'cancel' ? {profileId} : {registrationId: captured.registrationId};
            const rows = await eventService.getEventRegistrationsForRemoval(manager, event.id, removal);
            if (captured.kind === 'remove') {
                if (rows.length !== 1) throw new ApiProblem('NOT_FOUND');
                organizerTargetProfileId = uuidKey(rows[0]!.profileId);
            }
            change = {kind: 'remove', removal, registrationIds: rows.map(row => row.id)};
        }

        // Assess every actual dependency. Organizer removal always binds the exact selected Profile to the row;
        // when full finance visibility is absent, only qualified finance effects enter the comparison.
        const {assessment, pools} = await assessPermissionEventRegistration(manager, context, event, scope, change, locale);
        const organizer = organizerTargetProfileId === undefined ? undefined : await projectPermissionOrganizerRemoval(manager, context, assessment);
        const report = organizer?.report ?? await projectPermissionControlChange(manager, context, assessment);
        const limitedFinanceTargetProfileId = organizer?.financeVisible === false ? organizerTargetProfileId : undefined;

        // Other attendance flows keep their qualified plan and finance evidence, including a locked deadline
        // link's identity and budget when applicable. The raw bearer stays out of review and comparison.
        const material = permissionReviewMaterial({scope: 'event-registration', resource: context.resource, change,
            pools: limitedFinanceTargetProfileId === undefined ? pools : undefined, organizerTargetProfileId,
            sessionId: evidence.sessionId, generation: evidence.identity.frontendContext}, assessment, report,
            limitedFinanceTargetProfileId === undefined ? undefined : {limitedFinanceTargetProfileId});
        const review = {...report, reviewToken: comparisonToken('event-registration-review', event.id, context.session, {material}),
            prospectiveGroupIds: []};
        return action(manager, event, change, review);
    }, {session: {id: evidence.sessionId, validate: (_stored, manager) => requireLockedApiSessionGeneration(manager, evidence)}});
}

/** Read an Event attendance consequence report without spending a deadline use or modifying source records. */
export function reviewEventRegistration(eventId: string, admission: ApiSessionAdmissionEvidence,
    command: EventRegistrationReviewCommand, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    return withReviewedAttendance(eventId, admission, command, locale, async (_manager, _event, _change, review) => review);
}

/** Confirm fresh evidence then use the original writer and prepare its receipt on the same transaction. */
export function saveReviewedEventRegistration(eventId: string, admission: ApiSessionAdmissionEvidence, command: EventRegistrationReviewCommand,
    reviewToken: string, locale?: string, prepare?: ApiCommandPreparation<MutationResultContract>): Promise<MutationResultContract> {
    return withReviewedAttendance(eventId, admission, command, locale, async function commitAttendance(manager, event, change, review) {
        requireFieldComparison(reviewToken, review.reviewToken, ['material']);
        if (change.kind === 'save') await applyEventAttendanceSave(manager, change.plan, change.registrationId);
        else if ('profileId' in change.removal) {

            // Cancellation can be closed by the passage of time even though the Event's fields are held.
            requireEventCancellationWindow(event);
            await eventService.deleteRegistrationFor(event.id, change.removal.profileId, manager);
        } else if (!await eventService.deleteRegistration(event.id, change.removal.registrationId, manager)) {
            throw new ApiProblem('NOT_FOUND');
        }

        // Keep the current desired-state success form, including an absent own cancellation.
        const result = {changed: true};
        prepare?.(result);
        return result;
    });
}

/** One capacity policy serves presentation and registration admission.
 * Missing limits remain unlimited, while a persisted zero still closes admission.
 * Callers supply their existing count so this rule introduces no read or lock. */
export function eventCapacityReached(limit: number | null | undefined, registrationCount: number): boolean {
    return limit != null && registrationCount >= limit;
}

/** Capacity is policy over persisted event limits and registration counts. */
export async function isEventFull(eventId: string): Promise<boolean> {
    const event = await eventService.getEventById(eventId);
    if (!event) throw new APIError('Event not found', {}, 404);

    // Presentation is a read-only snapshot. Admission separately retains the root
    // lock while this same capacity policy decides whether a new row may be saved.
    const registrationCount = event.maxParticipants == null ? 0 : await eventService.getEventRegistrationCount(eventId);
    return eventCapacityReached(event.maxParticipants, registrationCount);
}

/** Keep display, preview and locked consumption aligned on the same eligibility rule. */
function bypassStatus(link: EventRegBypassLink) {
    if (link.revokedAt) return 'revoked';
    if (link.expiresAt && link.expiresAt < new Date()) return 'expired';
    if (link.usedCount >= link.maxUses) return 'consumed';
    return 'active';
}

/** Eligibility and display share this feature rule; the service only returns rows. */
export async function canBypassDeadlineWithToken(eventId: string, token?: string | null, manager?: EntityManager): Promise<RegistrationLinkUseResult> {
    if (!token) return {ok: false};
    const link = await eventService.getDeadlineBypassToken(eventId, token, manager);
    return link && bypassStatus(link) === 'active' ? {ok: true, linkId: link.id} : {ok: false};
}

/** Present existing registration links with the shared lifecycle status, without changing token state. */
export async function listDeadlineBypassLinks(event: Event) {

    // Load only this event links, then project existing usage/revocation/expiry evidence.
    const links = await eventService.listDeadlineBypassLinks(event.id);
    return links.map(function presentLink(link) {
        return {id: link.id, token: link.token, createdAt: link.track.createdAt, expiresAt: link.expiresAt,
            revokedAt: link.revokedAt, used: link.usedCount > 0 || !!link.usedAt, profileId: link.profileId, status: bypassStatus(link)};
    });
}

/** Issue a bounded-use deadline link for an admitted full-account organizer. */
export async function createDeadlineBypassLink(event: Event, body: any, session: SessionLike) {
    if (!event) throw new APIError('Event not found', body, 404);
    if (!session.auth?.user) throw new APIError('Must be logged in', body, 401, {cause: 'EVENT_LINK_ACCOUNT_REQUIRED'});

    // Account-only issuance is an action rejection for a valid guest, never session expiry.
    // Validate the requested whole-number Uses count before allocating a link.
    const maxUses = body.maxUses === undefined ? 1 : body.maxUses;
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 32767) {
        throw new APIError('Uses must be a whole number between 1 and 32767', {}, 400);
    }
    const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    return await eventService.createDeadlineBypassLink(
        event.id,
        session.auth.user.id,
        {expiresAt, maxUses}
    );
}

/** Revoke the supplied link only within the caller's admitted Event; existing use/expiry evidence is retained.
 * Management authority is checked by the coordinating caller, and this operation cannot cancel attendance. */
export async function revokeDeadlineBypassLink(event: Event, linkId: string) {
    await eventService.revokeDeadlineBypassLink(event.id, linkId);
}

/** Update one event-scoped registration within the Event's inclusive date window.
 * The coordinating controller enforces MANAGE_REGISTRATIONS before calling this
 * shared attendance validation/persistence owner. */
export async function updateRegistrationDates(event: Event, registrationId: string, body: any) {
    const schema = Joi.object({
        arrivalDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
        departureDate: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
    });
    const {error, value} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) {
        const msg = error.details.map((d) => d.message).join(', ');
        throw new APIError(msg, body, 400);
    }

    // Organizer edits retain the same date-window policy as self-registration,
    // while removal and cancellation have their own separately admitted operations.
    if (!isWithinWindow(event.startDate, event.endDate, value.arrivalDate, value.departureDate)) {
        throw new APIError('Arrival/Departure must be within event dates', body, 400, {cause: 'EVENT_DATES_INVALID'});
    }

    const updated = await eventService.updateRegistrationDates(event.id, Number(registrationId), value.arrivalDate, value.departureDate);
    if (!updated) throw new APIError('Registration not found', {}, 404);
    return 'Registration updated';
}

