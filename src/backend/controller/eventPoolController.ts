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

/** Coordinate Event Finance reads and commands for direct/document and generated API callers.
 * Capture audience or method admission, normalize inputs through invoice owners, and delegate current locked
 * business transitions to feature operations. Read responses use shared financial presenters; proof uploads
 * retain durable ownership through the operation, and notifications follow confirmed commit. Organizer-page
 * visibility, public method grants and participant ownership remain independent boundaries. */


import type {
    FinanceBreakdownContract,
    FinanceNotificationResultContract,
    FinancePreviewContract,
    FinancePreviewTotalsContract,
    FinanceRollbackResultContract,
    FinanceViewContract,
    NormalizedPermissionOwnInvoiceProofReferenceContract,
} from '../../types/shared/ApiSchemas';
import type {FinanceActor, InvoiceReviewAction, SavedPoolNoticeReason, InvoiceSharesPdfData, InvoiceManagementContext,
    InvoiceParticipantContext, InvoicePoolAuthority} from '../../types/server/InvoicePoolTypes';

import type {DeferredDatabaseAction} from '../../types/server/UtilTypes';
import {readPermissionFinanceOrganizerEvent, withPermissionFinanceOrganizerRead, withPermissionFinanceParticipantRead} from '../modules/invoice/authority';
import {Request} from 'express';
import {isProofMimeType} from '../../common/lib/fileMedia';
import path from 'node:path';
import {Event} from '../modules/database/entities/event/Event';
import * as invoiceService from '../modules/database/services/EventInvoiceService';
import * as eventService from '../modules/database/services/EventService';

import {APIError} from '../modules/lib/errors';
import {resolveActorLabel, projectEventParticipants} from '../modules/lib/util';
import * as poolOperations from '../modules/invoice/operations/poolOperations';
import * as invoiceOperations from '../modules/invoice/operations/invoiceOperations';
import {savePoolTakeovers} from '../modules/invoice/operations/takeovers';
import {
    withInvoiceManagementEvent, getInvoiceActorRegistrationId, requireEventPool, assertPoolRegistrationAllowed,
} from '../modules/invoice/operations/state';
import type {EntityManager} from 'typeorm';
import {
    preparePoolCreation, preparePoolAssignments, prepareTakeoverRequest, preparePoolSettings,
    prepareSurchargeRequest, prepareSubmittedInvoice, prepareOrganizerInvoice, prepareInvoiceAcceptance,
    prepareInvoiceRejection, prepareConfirmedInvoiceChange, prepareCalculationOptions, prepareInvoiceRevision,
    prepareAcceptedInvoiceRejection, prepareSharesPdfOptions, preparePoolSubmissionState,
} from '../modules/invoice/operations/requests';
import {
    preparePoolCalculation as calculatePoolInputs, buildPoolCalculationPreview,
} from '../modules/invoice/calculation/calculation';
import {
    notifyTakeoverChanges, notifySavedInvoiceChange, notifyAcceptedInvoice, notifyClosedInvoice,
    notifyRejectedInvoice, notifyShareSettlement, notifySubmittedInvoice, notifyCommittedPoolCalculation,
    sendSavedPoolShareNotices,
} from '../modules/invoice/settlement/notifications';
import {getInvoiceProofPath, withInvoiceProofUpload} from '../modules/invoice/proofs/proofs';
import {assertInvoiceSharesExportable} from '../modules/invoice/validation';
import {invoiceText, invoiceRejectionCause} from '../modules/invoice/wording';
import {
    invoiceSettledShareNotice, invoiceShareComponents, invoicePayerCalculation, invoicePoolCalculationBreakdown,
    invoicePoolCalculation, presentInvoiceShare, formatInvoiceMoney, invoiceShareColumns,
} from '../modules/invoice/reading/presentation';

import {ApiProblem} from '../modules/api/errors';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';
import {contractValidator} from '../modules/api/contracts';
import {readPermissionOwnInvoiceProof} from '../modules/invoice/reading/reading';
import {declaredApiProblem} from '../modules/api/problem';
import {requireApiProfileId} from '../modules/api/session';



import type {PermBundle, SessionLike} from '../../types/server/PermissionTypes';

import {
    admitFinance, loadFinanceSubject, financeFormatter, financeShareValues, financeMetric, readAdmittedFinanceView,
} from '../modules/invoice/reading/financeReading';

/** Read saved finance on one held snapshot; the shared invoice owner retains audience and complete calculation inputs. */
export async function readEventFinance(eventId: string, session: SessionLike,
    audience: FinanceViewContract['audience'] = 'participant', locale?: string): Promise<FinanceViewContract> {
    requireApiProfileId(session);
    return eventService.withEventReadSnapshot(eventId, async (manager, event) => {

        // Preserve the DBAL's resolved stored identity on case-sensitive historical schemas.
        if (!event) throw new ApiProblem('NOT_FOUND');
        return readAdmittedFinanceView(manager, event.id, session, audience, locale);
    });
}

/** Load only the selected saved payer explanation after rechecking its audience and event/pool ownership. */
export async function readEventFinanceBreakdown(eventId: string, poolId: string, shareId: string,
    session: FinanceActor, audience: FinanceViewContract['audience'], locale?: string): Promise<FinanceBreakdownContract> {
    if ('admission' in session) {
        if (audience === 'participant') {
            return withPermissionFinanceParticipantRead(eventId, session.admission, (manager, event, registration) =>
                readFinanceBreakdown(event, poolId, shareId, audience, registration.id, locale, manager));
        }
        return withPermissionFinanceOrganizerRead(eventId, session.admission, (manager, event) =>
            readFinanceBreakdown(event, poolId, shareId, audience, undefined, locale, manager));
    }
    const {event, registration} = await admitFinance(eventId, session, audience);
    return readFinanceBreakdown(event, poolId, shareId, audience, registration?.id, locale);
}

/** Project the saved share through the admitted Event and existing participant ownership boundary. */
async function readFinanceBreakdown(event: Event, poolId: string, shareId: string, audience: FinanceViewContract['audience'],
    registrationId: number | undefined, locale?: string, manager?: EntityManager): Promise<FinanceBreakdownContract> {
    const text = financeFormatter(locale);
    const pool = await requireEventPool(event, poolId, manager);
    const share = pool.shares.find(row => String(row.id) === shareId);
    if (!share) throw new ApiProblem('NOT_FOUND');
    if (audience === 'participant' && share.registrationId !== registrationId) throw new ApiProblem('FORBIDDEN');

    // The existing pure presentation owner selects only this payer's frozen contributions and coverage.
    const participants = await eventService.getEventParticipantRows(event.id, manager).then(projectEventParticipants);
    const payerName = participants.find(row => row.id === share.registrationId)?.name;
    const snapshot = pool.calculationSnapshot;
    const values = financeShareValues(share);
    return {components: invoiceShareComponents(values, snapshot?.explanation, snapshot?.surcharges, text).map(financeMetric),
        calculation: invoicePayerCalculation(snapshot?.explanation, {...values, payerName}, snapshot?.surcharges, text),
        notes: (share.note ?? '').split(' • ').filter(Boolean), statusLabel: presentInvoiceShare(values, text).statusLabel,
        needsRecalculation: Boolean(pool.needsRecalculation), settledShareNotice: invoiceSettledShareNotice(pool, share, participants, 'organizer', text)};
}

/** Admit the participant before pool work or an upload, preserving the selected registration for the locked writer. */
export async function admitEventFinanceParticipant(eventId: string, input: FinanceActor) {
    if ('admission' in input) {
        return withPermissionFinanceParticipantRead(eventId, input.admission, async (_manager, event, registration) => ({
            event, registration, actor: input.actor,
            participation: {eventId: event.id, registrationId: registration.id, admission: input.admission} satisfies InvoiceParticipantContext,
        }));
    }
    const {event, registration} = await admitFinance(eventId, input, 'participant');
    return {event, registration: registration!, actor: input, participation: undefined};
}

/** Bound participant-only command adapters to an own saved invoice before entering its unchanged business operation. */
async function admitOwnFinanceInvoice(eventId: string, poolId: string, invoiceId: string, session: FinanceActor) {
    const scope = await admitEventFinanceParticipant(eventId, session);
    const pool = await requireEventPool(scope.event, poolId);

    // In particular, a terminal CLOSED row must not bypass this adapter's own-invoice boundary.
    const invoice = pool.invoices.find(row => String(row.id) === invoiceId);
    if (!invoice) throw new ApiProblem('NOT_FOUND');
    if (invoice.registrationId !== scope.registration.id) throw new ApiProblem('FORBIDDEN');
    return scope;
}

/** Adapt revision-checked retraction to the existing invoice owner without introducing another mutation. */
export async function retractEventInvoice(eventId: string, poolId: string, invoiceId: string, body: unknown, session: FinanceActor): Promise<void> {
    const {event, actor, participation} = await admitOwnFinanceInvoice(eventId, poolId, invoiceId, session);

    // The shared operation's explicit precommit conflict remains a definite rejection in the generated transport.
    try {
        await retractInvoice(event, poolId, invoiceId, body, actor as Request['session'], participation);
    } catch (error) {
        if (error instanceof APIError && error.status === 409) throw declaredApiProblem(error) ?? new ApiProblem('RESOURCE_CONFLICT');
        throw error;
    }
}

/** Retain participant close admission and explicitly disable the organizer override. */
export async function closeEventInvoice(eventId: string, poolId: string, invoiceId: string, session: FinanceActor): Promise<void> {
    const {event, actor, participation} = await admitOwnFinanceInvoice(eventId, poolId, invoiceId, session);
    await closeInvoice(event, poolId, invoiceId, actor as Request['session'], undefined, false, participation);
}

/** Reuse proof ownership independently from page audience, invoice status and proof retention. */
export async function readEventInvoiceProof(eventId: string, poolId: string, invoiceId: string, session: SessionLike): Promise<string> {
    const {event, permissions} = await admitFinance(eventId, session);

    // The proof policy admits an attributed participant or the independent manage-assignment method grant.
    return serveInvoiceProof(event, poolId, invoiceId, session as Request['session'], {entity: permissions} as PermBundle);
}

/**
 * Validate the pool and invoice references already delivered to the prepared retained-own host. Resolve the
 * protected file through the finance reader and the original stored Session. The caller delivers its bytes
 * through private binary transport and receives no containing Event or separate authorization from this adapter.
 */
export function readPreparedPermissionOwnInvoiceProof(reference: NormalizedPermissionOwnInvoiceProofReferenceContract,
    admission: ApiSessionAdmissionEvidence): Promise<string> {
    if (!contractValidator('NormalizedPermissionOwnInvoiceProofReference')(reference)) throw new ApiProblem('VALIDATION_FAILED');
    if (!admission.recognized) throw new ApiProblem('AUTH_REQUIRED');

    // The finance owner resolves the actual parent and verifies the current invoice-to-Profile relationship.
    return readPermissionOwnInvoiceProof(undefined, reference.poolId, Number(reference.invoiceId), admission);
}

/** Admit only the management method, retaining explicit identity requirements for attributed invoice changes. */
async function admitFinanceManagement(eventId: string, input: FinanceActor, requireProfile = false) {
    if (requireProfile) requireApiProfileId('admission' in input ? input.admission.identity : input);
    if ('admission' in input) {
        const event = await readPermissionFinanceOrganizerEvent(eventId, input.admission);
        return {event, management: {eventId: event.id, ...input} satisfies InvoiceManagementContext};
    }
    const {event, permissions} = await loadFinanceSubject(eventId, input);

    // Commands follow MANAGE_ASSIGNMENTS alone; this does not admit any private organizer projection.
    if (!permissions.has('MANAGE_ASSIGNMENTS')) throw new ApiProblem('FORBIDDEN');
    return {event, management: {eventId: event.id, actor: input} satisfies InvoiceManagementContext};
}

/** Preserve the organizer method grant independently from organizer-page admission. */
export async function admitEventFinanceOrganizer(eventId: string, session: FinanceActor, requireProfile = false): Promise<Event> {
    const {event} = await admitFinanceManagement(eventId, session, requireProfile);
    return event;
}

/** Map only an existing precommit conflict, retaining its definite rejection across the versioned boundary. */
async function runFinanceOperation<T>(operation: DeferredDatabaseAction<T>): Promise<T> {
    try {
        return await operation();
    } catch (error) {

        // Controller prose stays private; no mutable admission or response preparation runs after a successful write.
        if (error instanceof APIError && error.status === 409) throw declaredApiProblem(error) ?? new ApiProblem('RESOURCE_CONFLICT');
        throw error;
    }
}

/** Create a pool through the existing validated controller owner after matching its shared method grant. */
export async function createEventFinancePool(eventId: string, body: unknown, session: FinanceActor): Promise<string> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    return runFinanceOperation(() => createInvoicePool(event, body, management));
}

/** Adapt settings transport without altering saved shares or existing recalculation behavior. */
export async function updateEventFinanceSettings(eventId: string, poolId: string, body: unknown, session: FinanceActor): Promise<void> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    await runFinanceOperation(() => updatePoolSettings(event, poolId, body, management));
}

/** Keep submission access separate from calculation, reusing the existing revision-checked operation. */
export async function changeEventFinanceSubmissionState(eventId: string, poolId: string, body: unknown, session: FinanceActor): Promise<void> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    await runFinanceOperation(() => changePoolSubmissionState(event, poolId, body, management));
}

/** Record optional proof only after the route has admitted the organizer before receiving upload bytes. */
export async function recordEventOrganizerInvoice(event: Event, poolId: string, body: unknown, session: FinanceActor,
    file?: Express.Multer.File): Promise<void> {

    // The existing owner validates attribution, locked pool membership, proof types and rejected-upload cleanup.
    const management = {eventId: event.id, ...('admission' in session ? session : {actor: session})};
    await runFinanceOperation(() => addOrganizerInvoice(event, poolId, body, management.actor as Request['session'], file, management));
}

/** Dispatch one admitted invoice review to its existing owner, preserving evidence and revision requirements. */
export async function reviewEventFinanceInvoice(eventId: string, poolId: string, invoiceId: string,
    action: InvoiceReviewAction, body: unknown, session: FinanceActor): Promise<void> {

    // Retroactive changes retain the actor requirement; initial review follows the independent method grant.
    const {event, management} = await admitFinanceManagement(eventId, session, action === 'revise' || action === 'reject');
    const actor = management.actor as Request['session'];

    // Every operation still validates event/pool ownership and lifecycle itself; this adapter supplies only method admission.
    await runFinanceOperation(async function reviewSavedInvoice() {
        switch (action) {
            case 'approve': return approveInvoice(event, poolId, invoiceId, body, actor, management);
            case 'decline': return declineInvoice(event, poolId, invoiceId, body, actor, management);
            case 'revise': return reviseInvoice(event, poolId, invoiceId, body, actor, management);
            case 'reject': return rejectAcceptedInvoice(event, poolId, invoiceId, body, actor, management);
            case 'close': {

                // Capture the already admitted method grant before the write instead of performing postcommit permission reads.
                return closeInvoice(event, poolId, invoiceId, actor, undefined, true, management);
            }
        }
    });
}

/** Save enrollment, exemptions and factors through the existing assignment owner without recalculating shares. */
export async function updateEventFinanceAssignments(eventId: string, poolId: string, body: unknown, session: FinanceActor): Promise<void> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    await runFinanceOperation(() => updatePoolAssignments(event, poolId, body, management));
}

/** Add a signed surcharge or rebate using the shared membership, precision and note checks. */
export async function addEventFinanceAdjustment(eventId: string, poolId: string, body: unknown, session: FinanceActor): Promise<void> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    await runFinanceOperation(() => addPoolSurcharge(event, poolId, body, management));
}

/** Remove an adjustment through the existing event-scoped controller, retaining its idempotent behavior. */
export async function removeEventFinanceAdjustment(eventId: string, poolId: string, surchargeId: string, session: FinanceActor): Promise<void> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    await runFinanceOperation(() => removePoolSurcharge(event, poolId, surchargeId, management));
}

/** Preserve participant self-coverage and the distinct organizer reassignment method in one transport adapter. */
export async function updateEventFinanceTakeovers(eventId: string, poolId: string, body: unknown, session: FinanceActor,
    organizer: boolean): Promise<void> {
    if (organizer) {
        const {event, management} = await admitFinanceManagement(eventId, session);
        await runFinanceOperation(() => updateTakeovers(event, poolId, body, management.actor as Request['session'], true, management));
        return;
    }
    const {event, actor, participation} = await admitEventFinanceParticipant(eventId, session);
    await runFinanceOperation(() => updateTakeovers(event, poolId, body, actor as Request['session'], false, participation));
}

/** Present the shared read-only calculation with decimal wire values and request-local explanations. */
export async function previewEventFinancePool(eventId: string, poolId: string, session: FinanceActor,
    locale?: string): Promise<FinancePreviewContract> {
    const text = financeFormatter(locale);

    // The same preview engine projects carried settlements and arithmetic for interactive review and committed calculations.
    const {pool, preview} = 'admission' in session
        ? await withPermissionFinanceOrganizerRead(eventId, session.admission, (manager, event) =>
            runFinanceOperation(() => loadPoolPreview(event, poolId, manager)))
        : await admitEventFinanceOrganizer(eventId, session).then(event => runFinanceOperation(() => loadPoolPreview(event, poolId)));

    // Re-present numeric provenance in the chosen interface language; saved notes retain their original authored content.
    const shares = preview.shares.map(share => {
        const presentation = presentInvoiceShare(share, text);
        return {registrationId: String(share.registrationId), payerName: share.payerName,
            baseShareAmount: formatInvoiceMoney(share.baseShareAmount), extraAmount: formatInvoiceMoney(share.extraAmount),
            invoiceCreditAmount: formatInvoiceMoney(share.invoiceCreditAmount), paymentCreditAmount: formatInvoiceMoney(share.paymentCreditAmount),
            shareAmount: formatInvoiceMoney(share.shareAmount), calculatedAmount: formatInvoiceMoney(share.calculatedAmount),
            isPaid: Boolean(share.isPaid), notes: (share.note ?? '').split(' • ').filter(Boolean), statusLabel: presentation.statusLabel};
    });
    const totals = Object.fromEntries(
        Object.entries(preview.totals).map(([key, amount]) => [key, formatInvoiceMoney(amount)]),
    ) as FinancePreviewTotalsContract;
    return {revision: preview.revision, roundUpShares: preview.roundUpShares, shares, columns: invoiceShareColumns(preview.shares, text),
        calculation: invoicePoolCalculationBreakdown(preview.explanation, pool.surcharges, text),
        exampleCalculation: invoicePoolCalculation(preview.explanation, preview.shares, pool.surcharges, text),
        totals};
}

/** Confirm the captured preview through the original close/recalculate owner, retaining its locked revision check. */
export async function calculateEventFinancePool(eventId: string, poolId: string, body: unknown,
    session: FinanceActor, recalculate: boolean): Promise<void> {
    const {event, management} = await admitFinanceManagement(eventId, session);

    // The adapter chooses the existing operation once; notifications and carried credits remain owned by that operation.
    const actor = management.actor as Request['session'];
    await runFinanceOperation(() => recalculate ? recalculatePool(event, poolId, body, actor, management)
        : closePool(event, poolId, body, actor, false, management));
}

/** Restore the saved local inputs without changing existing shares or recorded transfers. */
export async function rollbackEventFinancePool(eventId: string, poolId: string, body: unknown,
    session: FinanceActor): Promise<FinanceRollbackResultContract> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    return runFinanceOperation(() => rollbackPoolChanges(event, poolId, body, management));
}

/** Queue the existing reachable-payer notices from saved shares, independently of current browser filters. */
export async function notifyEventFinancePool(eventId: string, poolId: string, body: unknown,
    session: FinanceActor): Promise<FinanceNotificationResultContract> {
    const {event, management} = await admitFinanceManagement(eventId, session);
    return runFinanceOperation(() => notifyPoolShares(event, poolId, body, management.actor as Request['session'], 'requested', [], management));
}

/** Record or reverse the signed saved balance through the existing settlement owner, including stale calculations. */
export async function settleEventFinanceShare(eventId: string, poolId: string, shareId: string,
    isPaid: boolean, session: FinanceActor): Promise<void> {
    const {event, management} = await admitFinanceManagement(eventId, session);

    // Confirmation belongs to the frontend; this transport deliberately adds no new revision or comparison protocol.
    await runFinanceOperation(() => markSharePaid(event, poolId, shareId, isPaid, management.actor as Request['session'], management));
}

// Create a new invoice pool with optional default/assign-all behavior and explicit participant list.

/** Orchestrate validated pool creation using current event registrations and the existing DBAL. */
export async function createInvoicePool(event: Event, body: unknown, management?: InvoiceManagementContext) {

    // Load event membership once; the request module normalizes only registrations from that event.
    const registrations = await eventService.getRegistrationsForEvent(event.id);
    const value = preparePoolCreation(body, registrations);

    // Persist the validated creation plan through the existing DBAL entry point.

    /** Reuse the creation DBAL on the supplied Event-fenced connection when an
     * admitted management command requires fresh write-time authority. */
    function persistCreation(manager?: EntityManager) {
        return invoiceService.createPool(event.id, value.name, value.description, value.distribution,
            value.isDefault, value.assignAll, value.subtractPersonalInvoices, value.registrationIds,
            value.sendCalculationEmails, value.roundUpShares, value.status, manager);
    }
    return management ? withInvoiceManagementEvent(management, persistCreation) : persistCreation();
}

/** Normalize pool settings and delegate the locked input update. */
export async function updatePoolSettings(event: Event, poolId: string, body: any, management?: InvoiceManagementContext) {
    await requireEventPool(event, poolId);

    const value = preparePoolSettings(body);

    await poolOperations.saveInvoicePoolSettings(poolId, value.distribution, value.description,
        value.sendCalculationEmails === undefined ? undefined : value.sendCalculationEmails === true || value.sendCalculationEmails === 'on',
        value.roundUpShares === undefined ? undefined : value.roundUpShares === true || value.roundUpShares === 'on', management);
}

/** Orchestrate an explicit change between the two uncalculated pool states within the requested event. */
export async function changePoolSubmissionState(event: Event, poolId: string, body: unknown, management?: InvoiceManagementContext): Promise<void> {

    // Resolve event ownership before delegating any lifecycle write; UI confirmation is not an authorization boundary.
    await requireEventPool(event, poolId);
    const value = preparePoolSubmissionState(body);

    // The operation repeats lifecycle and revision checks under the same pool lock used by submissions and calculation.
    await poolOperations.savePoolSubmissionState(poolId, value.status, value.expectedRevision, management);
}

// Save calculation inputs independently; closed pools keep their shares until recalculation.

/** Normalize current event membership and delegate assignment, factor, and exemption changes. */
export async function updatePoolAssignments(event: Event, poolId: string, body: any, management?: InvoiceManagementContext) {

    // Confirm event ownership before using current registration data to interpret assignment fields.
    const pool = await requireEventPool(event, poolId);
    const registrations = await eventService.getRegistrationsForEvent(event.id);
    const value = preparePoolAssignments(pool, body, registrations);

    // Membership-dependent checks repeat under the root lock inside the domain operation.
    await poolOperations.saveInvoicePoolAssignments(poolId, value.isDefault, value.assignAll,
        value.subtractPersonalInvoices, value.registrationIds, value.exemptIds, value.participantFactors, management);
}

// Signed adjustments are applied after the weighted base split.

/** Validate a signed adjustment and delegate its locked persistence. */
export async function addPoolSurcharge(event: Event, poolId: string, body: any, management?: InvoiceManagementContext) {
    const pool = await requireEventPool(event, poolId);
    const value = prepareSurchargeRequest(body);

    const registrationId = Number(value.registrationId);
    const cleanedNote = (value.note as string).trim();
    if (!cleanedNote) throw new APIError(invoiceText('noteIsRequired'), body, 400, {cause: invoiceRejectionCause('noteIsRequired')});
    await assertPoolRegistrationAllowed(pool, registrationId);
    const subtractFromPool = value.subtractFromPool === true || value.subtractFromPool === 'on';
    await poolOperations.savePoolSurcharge(poolId, registrationId, Number(value.amount), cleanedNote, subtractFromPool, management);
}

// Remove an adjustment, invalidating previously calculated shares when necessary.

/** Check event ownership before delegating an idempotent adjustment deletion. */
async function removePoolSurcharge(event: Event, poolId: string, surchargeId: string, management?: InvoiceManagementContext) {
    await requireEventPool(event, poolId);
    await poolOperations.deletePoolSurcharge(poolId, Number(surchargeId), management);
}

// Update takeover mappings from either participants or administrators, respecting the "covered participants cannot cover others" rule.

/** Save authorized coverage inputs, notifying immediately only while no calculation has been saved. */
export async function updateTakeovers(event: Event, poolId: string, body: any, session: Request['session'], allowReassign: boolean,
    authority?: InvoicePoolAuthority) {

    // Request authorization and membership are explicit inputs to the takeover business module.
    const pool = await requireEventPool(event, poolId);
    const registrations = await eventService.getRegistrationsForEvent(event.id);
    const actorId = authority && 'registrationId' in authority ? authority.registrationId : await getInvoiceActorRegistrationId(event, session);
    const value = prepareTakeoverRequest(pool, body, registrations, actorId, allowReassign);

    // Commit the input diff first. The locked result distinguishes applied planning changes from
    // closed-pool edits, which leave the saved shares and applied coverage pending recalculation.
    const changes = await savePoolTakeovers(poolId, value.payerId, value.beneficiaryIds, allowReassign, authority);
    if (!changes.applied || (!changes.added.length && !changes.removed.length)) return;

    // Notify only applied changes after commit; mail failures cannot undo their persisted inputs.
    try {
        const participants = await eventService.getEventParticipantRows(event.id).then(projectEventParticipants);
        await notifyTakeoverChanges(event, pool, changes, resolveActorLabel(session), participants);
    } catch (error) {
        console.error(invoiceText('takeoverNotificationFailed'), error);
    }
}

// Validate and submit a new invoice with its proof file attached.

/** Coordinate participant eligibility, proof attribution, locked submission, and a post-commit receipt. */
export async function submitInvoice(event: Event, poolId: string, body: any, session: SessionLike, file?: Express.Multer.File,
    participation?: InvoiceParticipantContext) {

    /** Retain upload ownership through all admission, persistence and receipt work. */
    return withInvoiceProofUpload(file, async function persistOwnedProof() {

        // Resolve authenticated membership before normalizing invoice fields and checking this pool's eligibility.
        const regId = participation?.registrationId ?? await getInvoiceActorRegistrationId(event, session);
        if (!regId) throw new APIError(invoiceText('mustBeRegisteredToSubmit'), body, 401);
        const value = prepareSubmittedInvoice(body);

        const pool = await requireEventPool(event, poolId);
        invoiceOperations.assertParticipantInvoiceSubmission(pool, regId, body, file);

        // Give the locked operation a portable proof descriptor; only a successful save can produce a receipt.
        const proofPath = path.relative(process.cwd(), file.path);
        const invoiceId = await invoiceOperations.persistSubmittedInvoice(poolId, regId, value.amount, value.description || null, {
            path: proofPath,
            originalName: file.originalname,
            mimeType: file.mimetype,
        }, participation);

        // Load persisted attribution after commit and prepare the receipt independently of SMTP delivery.
        try {
            const invoice = await invoiceService.getInvoiceWithRegistration(poolId, invoiceId);
            notifySubmittedInvoice(event, pool, invoice, value);
        } catch (error) {
            console.error(invoiceText('receiptPreparationFailed'), error);
        }
    });
}

// Organizers can enter a shared pool cost without becoming an event participant.

/** Coordinate an accepted organizer expense and clean a rejected request’s optional upload. */
export async function addOrganizerInvoice(event: Event, poolId: string, body: any, session: Request['session'], file?: Express.Multer.File, management?: InvoiceManagementContext) {

    /** Retain upload ownership through all admission, persistence and receipt work. */
    return withInvoiceProofUpload(file, async function persistOwnedProof() {

        // Organizers may record an accepted pool cost without registering, using optional bounded proof input.
        if (!session.profile?.id) throw new APIError(invoiceText('logInToRecordAPoolCost'), {}, 401);
        await requireEventPool(event, poolId);
        const value = prepareOrganizerInvoice(body);
        if (file && !isProofMimeType(file.mimetype)) {
            throw new APIError(invoiceText('unsupportedProofType'), {}, 400, {cause: invoiceRejectionCause('unsupportedProofType')});
        }

        // Preserve the organizer recorder separately from optional paid-by attribution. The existing domain operation
        // repeats participant eligibility under the pool lock; absent attribution retains the shared-cost behavior.
        return await invoiceOperations.persistOrganizerInvoice(poolId, session.profile.id, value.amount, value.description, file ? {
            path: path.relative(process.cwd(), file.path), originalName: file.originalname, mimeType: file.mimetype,
        } : null, value.registrationId, management);
    });
}

// Accept an invoice, preserve optional organizer corrections, and notify the submitter.

/** Normalize organizer corrections and notify only a successfully committed acceptance. */
export async function approveInvoice(
    event: Event,
    poolId: string,
    invoiceId: string,
    body: any,
    session: Request['session'],
    management?: InvoiceManagementContext,
) {
    const pool = await requireEventPool(event, poolId);

    // Load the pool-scoped record for ownership checks and the post-commit notification context.
    const invoice = invoiceOperations.requireInvoiceForReview(
        await invoiceService.getInvoiceWithRegistration(poolId, Number(invoiceId)), 'accept', body);
    const {correctedAmount, correctedDescription} = prepareInvoiceAcceptance(body);

    // Repeat the review decision under the root lock; notify only the request that wins the transition.
    const accepted = await invoiceOperations.acceptSavedInvoice(poolId, Number(invoiceId), {correctedAmount, correctedDescription}, management);
    if (!accepted) throw new APIError(invoiceText('invoiceWasAlreadyReviewedReloadToSeeTheSaved'), {}, 409, {cause: invoiceRejectionCause('invoiceWasAlreadyReviewedReloadToSeeTheSaved', 409)});
    notifyAcceptedInvoice(event, pool, invoice, correctedAmount, correctedDescription, session);
}

// Close an approved invoice and inform the creator who performed the action.

/** Authorize invoice closure by its submitter or an organizer and notify after the locked transition. */
export async function closeInvoice(
    event: Event,
    poolId: string,
    invoiceId: string,
    session: Request['session'],
    permData?: PermBundle,
    allowManageOverride = true,
    authority?: InvoicePoolAuthority,
) {
    const pool = await requireEventPool(event, poolId);

    // Load the pool-scoped record for ownership checks and the post-commit notification context.
    const invoice = invoiceOperations.requireInvoiceForClosure(
        await invoiceService.getInvoiceWithRegistration(poolId, Number(invoiceId)));
    if (!invoice) return;

    // Closing may be performed by the submitter or an authorized organizer; self-close forbids the override.
    const actorRegId = authority && 'registrationId' in authority ? authority.registrationId : await getInvoiceActorRegistrationId(event, session);
    const hasManagementContext = authority && !('registrationId' in authority);
    const canManage = allowManageOverride && (Boolean(hasManagementContext) || (permData?.entity?.has('MANAGE_ASSIGNMENTS') ?? false));
    invoiceOperations.assertInvoiceClosureActor(invoice, actorRegId, canManage);

    // The domain retains the accepted cost and treats an already closed row idempotently.
    const closed = await invoiceOperations.closeSavedInvoice(poolId, Number(invoiceId), authority);
    if (!closed) return;
    notifyClosedInvoice(event, pool, invoice, session);
}

// Reject an invoice without deleting its audit history or proof.

/** Normalize a rejection reason and notify only a successfully committed review decision. */
export async function declineInvoice(
    event: Event,
    poolId: string,
    invoiceId: string,
    body: any,
    session: Request['session'],
    management?: InvoiceManagementContext,
) {
    const pool = await requireEventPool(event, poolId);

    // Load the pool-scoped record for ownership checks and the post-commit notification context.
    const invoice = invoiceOperations.requireInvoiceForReview(
        await invoiceService.getInvoiceWithRegistration(poolId, Number(invoiceId)), 'reject', body);
    const value = prepareInvoiceRejection(body);

    // The locked decision retains invoice evidence and excludes this cost; notification follows successful commit.
    const declined = await invoiceOperations.rejectSavedInvoice(poolId, Number(invoiceId), value.rejectionReason, management);
    if (!declined) throw new APIError(invoiceText('invoiceWasAlreadyReviewedReloadToSeeTheSaved'), {}, 409, {cause: invoiceRejectionCause('invoiceWasAlreadyReviewedReloadToSeeTheSaved', 409)});
    notifyRejectedInvoice(event, pool, invoice, value.rejectionReason, session);
}

/** Coordinate a revision-checked correction while retaining submitted invoice evidence. */
export async function reviseInvoice(event: Event, poolId: string, invoiceId: string, body: any, session: Request['session'], management?: InvoiceManagementContext) {
    const value = prepareInvoiceRevision(body);
    const pool = await requireEventPool(event, poolId);

    // Load the pool-scoped record for ownership checks and the post-commit notification context.
    const invoice = await invoiceService.getInvoiceWithRegistration(poolId, Number(invoiceId));
    if (!invoice) throw new APIError(invoiceText('invoiceNotFound'), {}, 404);

    // Delegate the revision-checked mutation, then describe its committed result to the saved contact.
    const saved = await invoiceOperations.reviseSavedInvoice(poolId, Number(invoiceId), {
        correctedAmount: value.correctedAmount, correctedDescription: value.correctedDescription || null,
    }, value, management);
    notifySavedInvoiceChange(event, pool, invoice, saved, 'corrected', session);
}

/** Coordinate a revision-checked removal from calculated costs without deleting history. */
export async function rejectAcceptedInvoice(event: Event, poolId: string, invoiceId: string, body: any, session: Request['session'], management?: InvoiceManagementContext) {
    const value = prepareAcceptedInvoiceRejection(body);
    const pool = await requireEventPool(event, poolId);

    // Load the pool-scoped record for ownership checks and the post-commit notification context.
    const invoice = await invoiceService.getInvoiceWithRegistration(poolId, Number(invoiceId));
    if (!invoice) throw new APIError(invoiceText('invoiceNotFound'), {}, 404);

    // Delegate the revision-checked mutation, then describe its committed result to the saved contact.
    const saved = await invoiceOperations.rejectAcceptedSavedInvoice(poolId, Number(invoiceId), value.rejectionReason, value, management);
    notifySavedInvoiceChange(event, pool, invoice, saved, 'rejected', session);
}

/** Coordinate an authenticated submitter’s revision-checked withdrawal before review. */
export async function retractInvoice(event: Event, poolId: string, invoiceId: string, body: any, session: Request['session'],
    participation?: InvoiceParticipantContext) {
    if (!session.profile?.id) throw new APIError(invoiceText('logInToRetractYourInvoice'), {}, 401);
    const value = prepareConfirmedInvoiceChange(body);
    const pool = await requireEventPool(event, poolId);

    // Load the pool-scoped record for ownership checks and the post-commit notification context.
    const invoice = await invoiceService.getInvoiceWithRegistration(poolId, Number(invoiceId));
    if (!invoice) throw new APIError(invoiceText('invoiceNotFound'), {}, 404);

    // Delegate the revision-checked mutation, then describe its committed result to the saved contact.
    const saved = await invoiceOperations.retractSavedInvoice(poolId, Number(invoiceId), session.profile.id, value, participation);
    notifySavedInvoiceChange(event, pool, invoice, saved, 'retracted', session);
}

/** Hydrate common preview inputs and retain their pool context for both transports' presentation. */
async function loadPoolPreview(event: Event, poolId: string, manager?: EntityManager) {

    // Hydrate one authorized pool and its event participants, then return the domain's read-only DTO.
    const pool = await requireEventPool(event, poolId, manager);
    const participants = await eventService.getEventParticipantRows(event.id, manager).then(projectEventParticipants);
    const registrations = await eventService.getRegistrationsForEvent(event.id, manager);
    return {pool, preview: buildPoolCalculationPreview(pool, participants, registrations)};
}

/** Return the shared preview shape through the shared calculation-input owner. */
export async function previewPool(event: Event, poolId: string) {
    return (await loadPoolPreview(event, poolId)).preview;
}

/** Apply allocation inputs atomically, then notify applied coverage and optional settlement results. */
export async function closePool(event: Event, poolId: string, body: any = {}, session?: Request['session'], recalculate = false, management?: InvoiceManagementContext) {
    const options = prepareCalculationOptions(body);

    // Fetch authorized source data once, then let the calculation module build allocations and provenance.
    const pool = await requireEventPool(event, poolId);
    const participants = await eventService.getEventParticipantRows(event.id).then(projectEventParticipants);
    const registrations = await eventService.getRegistrationsForEvent(event.id);
    const {sharePayloads, approvedInvoiceIds, explanation} = calculatePoolInputs(pool, participants, registrations);

    // A preview must still match its input revision; the commit repeats the comparison under its lock.
    poolOperations.assertPoolPreviewRevision(pool, options.expectedRevision);

    // Persist shares, cumulative settlement credits, and saved calculation inputs in one locked transaction.
    const committed = await poolOperations.commitPoolCalculation(poolId, approvedInvoiceIds, sharePayloads, recalculate, pool.calculationRevision, explanation, management);
    await notifyCommittedPoolCalculation(event, poolId, pool, participants, committed, options.sendEmails, session, recalculate);
}

/** Delegate restoration of saved pool inputs while retaining shares and settlements. */
export async function rollbackPoolChanges(event: Event, poolId: string, body: any = {}, management?: InvoiceManagementContext) {
    await requireEventPool(event, poolId);
    const options = prepareCalculationOptions(body);
    return poolOperations.restorePoolCalculationInputs(poolId, options.expectedRevision, management);
}

/** Resolve saved share and contact data before requesting settlement notices. */
export async function notifyPoolShares(event: Event, poolId: string, body: any = {}, session?: Request['session'],
    reason: SavedPoolNoticeReason = 'requested', excludedRegistrationIds: readonly number[] = [], management?: InvoiceManagementContext) {
    const options = prepareCalculationOptions(body);
    return sendSavedPoolShareNotices(event, poolId, options.expectedRevision, session, reason, excludedRegistrationIds, management);
}

// Toggle payment state of a share and inform the participant with actor attribution.

/** Delegate a settlement-status change and describe the signed saved balance to its payer. */
export async function markSharePaid(event: Event, poolId: string, shareId: string, isPaid: boolean, session: Request['session'], management?: InvoiceManagementContext) {
    const pool = await requireEventPool(event, poolId);
    const share = await invoiceService.getShareWithRegistration(poolId, Number(shareId));
    if (!share) throw new APIError(invoiceText('shareNotFound'), {}, 404);

    // The domain updates status and date only, retaining the original signed calculated balance.
    await poolOperations.recordShareSettlement(poolId, Number(shareId), isPaid, management);
    notifyShareSettlement(event, pool, share, isPaid, session);
}

// Serve invoice proof files securely with authentication and permission checks

/** Resolve authenticated request context before delegating proof ownership and filesystem checks. */
export async function serveInvoiceProof(event: Event, poolId: string, invoiceId: string, session: Request['session'], permData?: PermBundle) {
    if (!session.profile) throw new APIError(invoiceText('logInToViewInvoiceProofs'), {}, 401);
    await requireEventPool(event, poolId);

    // Load the pool-scoped record for ownership checks and the post-commit notification context.
    const invoice = await invoiceService.getInvoiceWithRegistration(poolId, Number(invoiceId));

    // Delegate ownership and file-boundary policy after collecting the authenticated request context.
    const actorRegId = await getInvoiceActorRegistrationId(event, session);
    return getInvoiceProofPath(invoice, actorRegId, permData?.entity?.has('MANAGE_ASSIGNMENTS') ?? false);
}

/** Load a saved share export through DBAL and the invoice feature's export policy. */
export async function getInvoiceSharesPdfData(event: Event, poolId: string, query: unknown = {},
    manager?: EntityManager): Promise<InvoiceSharesPdfData> {

    // Normalize layout preferences in the existing request module before loading the authorized saved data.
    const pdfOptions = prepareSharesPdfOptions(query);

    // Validate the event boundary and frozen calculation before loading any participant names.
    const pool = await invoiceService.getPoolWithInvoices(poolId, manager);
    assertInvoiceSharesExportable(pool, event.id);

    // Current names decorate saved rows only; every amount and calculation input stays frozen.
    const participants = await eventService.getEventParticipantRows(event.id, manager).then(projectEventParticipants);
    const names = new Map(participants.map(participant => [participant.id, participant.name]));
    const shares = pool.shares.map(share => ({
        ...share, name: names.get(share.registrationId) ?? invoiceText('participant', {id: share.registrationId}),

        // Preserve the same frozen responsibility/history notice shown in both in-app share ledgers.
        settledShareNotice: invoiceSettledShareNotice(pool, share, participants),
    })).sort((left, right) => left.name.localeCompare(right.name) || left.registrationId - right.registrationId);

    // Pass the saved explanation explicitly, retaining the missing-input fallback for historical snapshots.
    // The exporter receives frozen adjustment modes alongside the saved explanation, including older snapshots.
    return {event, pool, shares, explanation: pool.calculationSnapshot?.explanation,
        savedAdjustments: pool.calculationSnapshot?.surcharges, generatedAt: new Date().toISOString(), pdfOptions};
}

/** Read the existing saved share PDF data with the same held admission as the organizer's browser view. */
export function readPreparedInvoiceSharesPdfData(eventId: string, poolId: string, query: unknown,
    admission: ApiSessionAdmissionEvidence): Promise<InvoiceSharesPdfData> {
    return withPermissionFinanceOrganizerRead(eventId, admission, (manager, event) => getInvoiceSharesPdfData(event, poolId, query, manager));
}

// Replace the saved calculation atomically while the pool remains closed to new uploads.

/** Coordinate replacement of a closed pool’s saved calculation through the shared commit flow. */
export async function recalculatePool(event: Event, poolId: string, body: any = {}, session?: Request['session'], management?: InvoiceManagementContext) {
    const pool = await requireEventPool(event, poolId);
    poolOperations.assertPoolRecalculationAllowed(pool);

    await closePool(event, poolId, body, session, true, management);
}
