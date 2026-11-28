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

/** Prepare recipient-scoped Finance notices from saved mutation/calculation evidence and queue delivery after commit.
 * Invoice contacts, coverage diffs and saved payer rows select recipients; shared presenters/catalogues supply
 * signed amounts and complete messages. Explicit bulk requests retain revision and current method admission,
 * while required responsibility notices remain independent of optional calculation mail. SMTP is detached and
 * reported separately, so delivery failure cannot reverse or reinterpret a completed financial write. */

import type {SavedPoolNoticeReason, SavedInvoiceChangeAction, InvoiceEmailOptions, InvoiceTakeoverChanges, InvoiceSettlementNotice, InvoiceSettlementNotificationSelection, InvoicePoolCalculationCommit, InvoiceManagementContext, InvoiceNotificationCount, InvoiceRecipientMessages, InvoiceAdjustmentNotification} from '../../../../types/server/InvoicePoolTypes';

import {invoiceLabels, invoiceText} from '../wording';
import type {Request} from 'express';
import type {Event} from '../../database/entities/event/Event';
import type {EventInvoice} from '../../database/entities/event/EventInvoice';
import type {EventInvoicePool} from '../../database/entities/event/EventInvoicePool';
import {formatInvoiceMoney, presentInvoiceShare, invoiceSettledShareNotice} from '../reading/presentation';
import {buildInvoiceSettlementEmail, resolveActorLabel} from './settlementEmail';
import type {EventInvoiceShare} from '../../database/entities/event/EventInvoiceShare';
import type {Profile} from '../../database/entities/user/Profile';
import type {ParticipantRow} from '../../../../types/server/EventTypes';
import mailer, {resolveEmailRecipientName} from '../../email';
import type {EmailContent, EmailRecipient} from '../../../../types/server/EmailTypes';
import {resolveInvoiceAmount, toAmount} from '../../../../common/lib/invoiceCosts';
import {projectEventParticipants} from '../../lib/presentation/eventParticipants';
import settings from '../../settings';

import * as eventService from '../../database/services/event/EventService';
import {requireEventPool, withInvoiceManagementEvent} from '../operations/state';
import {assertPoolNotificationAllowed} from '../operations/poolOperations';
import {prepareCalculationOptions} from '../operations/requests';

/** Select saved calculation/contact data in the established order, then admit
 * explicit management dispatch before queuing any external delivery. */
export async function sendSavedPoolShareNotices(event: Event, poolId: string, expectedRevision: number | undefined,
    session?: Request['session'], reason: SavedPoolNoticeReason = 'requested',
    excludedRegistrationIds: readonly number[] = [], management?: InvoiceManagementContext): Promise<InvoiceNotificationCount> {

    // Contacts decorate saved shares only; this path never recalculates costs.
    const participants = new Map((await eventService.getEventParticipantRows(event.id).then(projectEventParticipants))
        .map((participant) => [Number(participant.id), participant]));
    const pool = await requireEventPool(event, poolId);
    assertPoolNotificationAllowed(pool, expectedRevision);

    // Automatic notices retain their post-commit path. Explicit requests take
    // the existing Event authority fence and release it before SMTP work.
    if (management) await withInvoiceManagementEvent(management);
    return notifyPoolShareSettlements(event, pool, participants, reason, session, {excludedRegistrationIds});
}

/** Resolve the canonical event URL used by invoice notification actions. */
function eventPageUrl(event: Event): string {
    return `${settings.value.rootUrl.replace(/\/$/, '')}/event/${encodeURIComponent(event.id)}`;
}

// Financial mutations must finish before this is called. Delivery never changes their outcome.

/** Queue notification delivery after commit without making SMTP part of mutation success. */
function queueInvoiceEmail(recipient: EmailRecipient, subject: string, content: EmailContent): void {

    // SMTP failures are reported after commit and cannot turn a saved financial change into a failure.

    /** Report a post-commit delivery or background failure without changing the saved financial result. */
    function reportFailure(error: unknown): void { console.error(invoiceText('notificationDeliveryFailed'), error); }
    try {
        void mailer.sendEmail(recipient, subject, content).catch(reportFailure);
    } catch (error) {
        reportFailure(error);
    }
}

/** Resolve a named mail recipient from saved profile and account attribution. */
function invoiceEmailRecipient(profile: Profile, address: string): EmailRecipient {
    return {name: resolveEmailRecipientName(profile.name, profile.user?.name, profile.user?.username, profile.guest?.username), address};
}

/** Select participant or organizer attribution without creating event membership. */
function invoiceContactProfile(invoice: EventInvoice): Profile | null | undefined {
    return invoice.registration?.profile ?? invoice.recordedByProfile;
}

// Send both payer and beneficiary emails when takeover mappings change, including the actor for traceability.

/** Describe a committed coverage diff once per payer and beneficiary recipient. */
export async function notifyTakeoverChanges(
    event: Event,
    pool: EventInvoicePool,
    changes: InvoiceTakeoverChanges,
    actorLabel: string,
    participants: ParticipantRow[],
) {

    // Empty diffs do not notify. Participant rows are supplied by the controller after commit.
    if ((!changes.added?.length) && (!changes.removed?.length)) return;
    const map = new Map(participants.map((p) => [Number(p.id), p]));
    const queue = new Map<number, InvoiceRecipientMessages>();

    // Aggregate all changes per recipient so a coverage edit sends one coherent notification.

    /** Accumulate each recipient’s coverage changes for one coherent notification. */
    function enqueue(participant: ParticipantRow | undefined, message: string): void {
        if (!participant?.email || participant.email === '—') return;
        const id = Number(participant.id);
        const existing = queue.get(id) || {recipient: {name: participant.name, address: participant.email}, messages: []};
        existing.messages.push(message);
        queue.set(id, existing);
    }

    // Explain coverage additions to both parties, using the same participant-name fallback.
    for (const add of changes.added || []) {
        const payer = map.get(add.payerId);
        const beneficiary = map.get(add.beneficiaryId);
        const beneficiaryName = beneficiary?.name || invoiceText('participant', {id: add.beneficiaryId});
        const payerName = payer?.name || invoiceText('participant', {id: add.payerId});
        enqueue(
            payer,
            invoiceText('youAreNowCovering', {beneficiaryName: beneficiaryName}),
        );
        enqueue(
            beneficiary,
            invoiceText('coverageAddedForBeneficiary', {payerName}),
        );
    }

    // Explain removals separately so a reassigned beneficiary can trace both payer changes.
    for (const remove of changes.removed || []) {
        const payer = map.get(remove.payerId);
        const beneficiary = map.get(remove.beneficiaryId);
        const beneficiaryName = beneficiary?.name || invoiceText('participant', {id: remove.beneficiaryId});
        const payerName = payer?.name || invoiceText('participant', {id: remove.payerId});
        enqueue(
            payer,
            invoiceText('youAreNoLongerCovering', {beneficiaryName: beneficiaryName}),
        );
        enqueue(
            beneficiary,
            invoiceText('coverageRemovedForBeneficiary', {payerName}),
        );
    }

    // Recipients are deduplicated; dispatch happens only after the takeover transaction committed.
    for (const {messages, recipient} of queue.values()) {
        queueInvoiceEmail(recipient, invoiceText('invoiceTakeoversUpdated'), {
            eyebrow: invoiceText('emailYourPool'),
            heading: invoiceText('paymentCoverageWasUpdated'),
            preheader: invoiceText('paymentCoverageChangedFor', {name: pool.name}),
            paragraphs: [invoiceText('thePaymentResponsibilitiesInAnInvoicePoolHaveChanged')],
            details: [
                {label: invoiceText('emailYourEvent'), value: event.title},
                {label: invoiceText('emailYourPool'), value: pool.name},
                {label: invoiceText('emailUpdatedBy'), value: actorLabel},
            ],
            sections: [{title: invoiceText('whatChanged'), items: messages}],
            action: {label: invoiceText('emailViewYourInvoicePool'), url: eventPageUrl(event)},
        });
    }
}

/** Explain a committed correction, rejection, or retraction without changing its saved history. */
export function notifySavedInvoiceChange(event: Event, pool: EventInvoicePool, before: EventInvoice, saved: EventInvoice,
    action: SavedInvoiceChangeAction, session: Request['session']): void {

    // Resolve the saved submitter or organizer attribution; an absent address simply suppresses delivery.
    const contact = invoiceContactProfile(before);
    const email = contact?.user?.email || contact?.guest?.email;
    if (!contact || !email) return;

    // Status codes select whole messages, never English verbs inserted into translated sentences.
    const messages = {
        corrected: {subject: 'correctedInvoiceSubject', heading: 'correctedInvoiceHeading'},
        rejected: {subject: 'invoiceRejected', heading: 'rejectedInvoiceHeading'},
        retracted: {subject: 'retractedInvoiceSubject', heading: 'retractedInvoiceHeading'},
    } as const;
    queueInvoiceEmail(invoiceEmailRecipient(contact, email), invoiceText(messages[action].subject), {
        eyebrow: invoiceText('yourInvoiceHistory'),
        heading: invoiceText(messages[action].heading),
        paragraphs: [action === 'corrected'
            ? invoiceText('anOrganizerChangedTheAcceptedDetailsUsedForThe')
            : action === 'rejected'
                ? invoiceText('anOrganizerRemovedThisInvoiceFromTheCostsAnd')
                : invoiceText('yourInvoiceWasWithdrawnBeforeOrganizerReviewItRemains')],
        details: [
            {label: invoiceText('emailYourInvoice'), value: `#${saved.id}`},
            {label: invoiceText('emailYourEvent'), value: event.title},
            {label: invoiceText('emailYourPool'), value: pool.name},
            {label: invoiceText('emailYourOriginalAmount'), value: formatInvoiceMoney(toAmount(saved.amount))},
            ...(action === 'corrected' ? [
                {label: invoiceText('emailYourPreviousCountedAmount'), value: formatInvoiceMoney(resolveInvoiceAmount(before.amount, before.correctedAmount))},
                {label: invoiceText('emailYourUpdatedCountedAmount'), value: formatInvoiceMoney(resolveInvoiceAmount(saved.amount, saved.correctedAmount))},
                {label: invoiceText('emailYourUpdatedDescription'), value: saved.correctedDescription ?? saved.description ?? '—'},
            ] : []),
            ...(action === 'rejected' ? [{label: invoiceText('emailYourRejectionReason'), value: saved.rejectionReason || '—'}] : []),
            {label: invoiceText('emailUpdatedBy'), value: resolveActorLabel(session)},
        ],
        action: {label: invoiceText('emailViewYourInvoiceHistory'), url: eventPageUrl(event)},
        notice: action === 'retracted'
            ? invoiceText('thisInvoiceWasNeverCountedInSharesRetractionDoes')
            : invoiceText('savedSharesAndRecordedPaymentsStayUnchangedUntilThe'),
    });
}

/** Queue the accepted-invoice receipt to its saved participant or recorder contact after the winning review.
 * Show effective corrections alongside original evidence when supplied; absent email suppresses delivery. */
export function notifyAcceptedInvoice(event: Event, pool: EventInvoicePool, invoice: EventInvoice, correctedAmount: number | null, correctedDescription: string | null, session: Request['session']): void {

    // Resolve the saved submitter or organizer attribution; an absent address simply suppresses delivery.
    const contact = invoiceContactProfile(invoice);
    const email = contact?.user?.email || contact?.guest?.email;
    if (email && contact) {
        const actor = resolveActorLabel(session);

        // Show the effective accepted amount alongside submitted evidence only when corrections were supplied.
        const acceptedAmount = formatInvoiceMoney(resolveInvoiceAmount(invoice.amount, correctedAmount));
        const correctionDetails = [
            ...(correctedAmount !== null
                ? [{label: invoiceText('emailYourSubmittedAmount'), value: formatInvoiceMoney(Number(invoice.amount))}]
                : []),
            ...(correctedDescription
                ? [{label: invoiceText('emailYourOrganizerCorrection'), value: correctedDescription}]
                : []),
        ];

        // Queue the catalog-rendered message after commit; SMTP availability cannot roll back the saved change.
        queueInvoiceEmail(
            invoiceEmailRecipient(contact, email),
            invoiceText('invoiceAccepted'),
            {
                eyebrow: invoiceText('invoiceAccepted'),
                heading: invoiceText('yourInvoiceWasAccepted'),
                preheader: invoiceText('invoiceWasAcceptedFor', {id: invoice.id, acceptedAmount: acceptedAmount}),
                paragraphs: [invoiceText('anOrganizerReviewedAndAcceptedYourInvoiceItWill')],
                details: [
                    {label: invoiceText('emailYourInvoice'), value: `#${invoice.id}`},
                    {label: invoiceText('emailYourEvent'), value: event.title},
                    {label: invoiceText('emailYourPool'), value: pool.name},
                    {label: invoiceText('emailYourAcceptedAmount'), value: acceptedAmount},
                    {label: invoiceText('emailReviewedBy'), value: actor},
                    ...correctionDetails,
                ],
                action: {label: invoiceText('emailViewYourInvoiceHistory'), url: eventPageUrl(event)},
            },
        );
    }
}

/** Queue the saved invoice's closure notice to its attributed contact without changing costs or payment markers.
 * The controller supplies the confirmed transition; an absent email address produces no delivery. */
export function notifyClosedInvoice(event: Event, pool: EventInvoicePool, invoice: EventInvoice, session: Request['session']): void {

    // Resolve the saved submitter or organizer attribution; an absent address simply suppresses delivery.
    const contact = invoiceContactProfile(invoice);
    const email = contact?.user?.email || contact?.guest?.email;
    if (email) {
        const actor = resolveActorLabel(session);

        // Queue the catalog-rendered message after commit; SMTP availability cannot roll back the saved change.
        queueInvoiceEmail(
            invoiceEmailRecipient(contact!, email),
            invoiceText('invoiceClosed'),
            {
                eyebrow: invoiceText('invoiceUpdate'),
                heading: invoiceText('yourInvoiceWasClosed'),
                preheader: invoiceText('invoiceWasMarkedAsClosed', {id: invoice.id}),
                paragraphs: [invoiceText('yourAcceptedInvoiceHasBeenMarkedAsClosedIt')],
                details: [
                    {label: invoiceText('emailYourInvoice'), value: `#${invoice.id}`},
                    {label: invoiceText('emailYourEvent'), value: event.title},
                    {label: invoiceText('emailYourPool'), value: pool.name},
                    {label: invoiceText('emailUpdatedBy'), value: actor},
                ],
                action: {label: invoiceText('emailViewYourInvoiceHistory'), url: eventPageUrl(event)},
            },
        );
    }
}

/** Queue the confirmed initial rejection and its supplied reason to the invoice's attributed contact.
 * Preserve invoice/proof history and omit delivery when no saved contact address exists. */
export function notifyRejectedInvoice(event: Event, pool: EventInvoicePool, invoice: EventInvoice, rejectionReason: string, session: Request['session']): void {

    // Resolve the saved submitter or organizer attribution; an absent address simply suppresses delivery.
    const contact = invoiceContactProfile(invoice);
    const email = contact?.user?.email || contact?.guest?.email;
    if (email) {
        const actor = resolveActorLabel(session);

        // Queue the catalog-rendered message after commit; SMTP availability cannot roll back the saved change.
        queueInvoiceEmail(
            invoiceEmailRecipient(contact!, email),
            invoiceText('invoiceRejected'),
            {
                eyebrow: invoiceText('invoiceRejected'),
                heading: invoiceText('yourInvoiceNeedsAttention'),
                preheader: invoiceText('invoiceWasRejectedByAnOrganizer', {id: invoice.id}),
                paragraphs: [invoiceText('anOrganizerCouldNotAcceptThisInvoiceTheInvoice')],
                details: [
                    {label: invoiceText('emailYourInvoice'), value: `#${invoice.id}`},
                    {label: invoiceText('emailYourEvent'), value: event.title},
                    {label: invoiceText('emailYourPool'), value: pool.name},
                    {label: invoiceText('emailReviewedBy'), value: actor},
                    {label: invoiceText('emailYourRejectionReason'), value: rejectionReason},
                ],
                action: {label: invoiceText('emailViewYourInvoiceHistory'), url: eventPageUrl(event)},
                notice: invoiceText('ifYouNeedClarificationContactAnEventOrganizerBefore'),
            },
        );
    }
}

/** Queue a confirmed marker change to the share's actual payer using the shared signed-balance presenter.
 * Project isPaid for the notice without mutating the supplied saved row or treating mail as payment processing. */
export function notifyShareSettlement(event: Event, pool: EventInvoicePool, share: EventInvoiceShare, isPaid: boolean, session: Request['session']): void {

    // Settlement notices address the actual payer, preserving the signed saved calculated balance.
    const email = share.registration.profile.user?.email || share.registration.profile.guest?.email;
    if (email) {

        // Project the confirmed status without mutating the saved entity passed by the controller.
        const settlement = presentInvoiceShare({...share, isPaid});
        const actor = resolveActorLabel(session);

        // Queue the catalog-rendered message after commit; SMTP availability cannot roll back the saved change.
        queueInvoiceEmail(
            invoiceEmailRecipient(share.registration.profile, email),
            invoiceText('shareStatusChanged'),
            {
                eyebrow: invoiceText('emailYourStatus'),
                heading: invoiceText('settlementHeading', {amount: formatInvoiceMoney(settlement.originalBalance), status: settlement.statusLabel}),
                preheader: invoiceText('thePaymentStatusForChanged', {name: pool.name}),
                paragraphs: [invoiceText('thePaymentStatusOfYourInvoicePoolShareHas')],
                details: [
                    {label: invoiceText('emailYourEvent'), value: event.title},
                    {label: invoiceText('emailYourPool'), value: pool.name},
                    {label: invoiceText('emailYourStatus'), value: settlement.statusLabel},
                    {label: invoiceText('emailYourCalculatedBalance'), value: formatInvoiceMoney(settlement.originalBalance)},
                    {label: invoiceText('emailYourRecordedSettlement'), value: formatInvoiceMoney(settlement.settledAmount)},
                    {label: invoiceText('emailYourUnsettledBalance'), value: formatInvoiceMoney(settlement.remainingAmount)},
                    {label: invoiceText('emailUpdatedBy'), value: actor},
                ],
                action: {label: invoiceText('emailViewYourInvoicePool'), url: eventPageUrl(event)},
            },
        );
    }
}

/** Queue the submitter receipt from the saved invoice without holding the upload response for SMTP. */
export function notifySubmittedInvoice(event: Event, pool: EventInvoicePool, invoice: EventInvoice | null, value: InvoiceAdjustmentNotification): void {

    // A missing hydrated record cannot produce a receipt; its successfully saved upload remains authoritative.
    if (!invoice) return;
    const invoiceId = invoice.id;
    const email = invoice?.registration?.profile.user?.email || invoice?.registration?.profile.guest?.email;
    if (email && invoice?.registration) {

        // Receipt delivery must not hold the successful upload response open for SMTP.
        // Queue the catalog-rendered message after commit; SMTP availability cannot roll back the saved change.
        queueInvoiceEmail(
            invoiceEmailRecipient(invoice.registration.profile, email),
            invoiceText('invoiceSubmitted'),
            {
                eyebrow: invoiceText('invoiceReceived'),
                heading: invoiceText('yourInvoiceWasSubmitted'),
                preheader: invoiceText('invoiceIsAwaitingOrganizerReview', {invoiceId: invoiceId}),
                paragraphs: [invoiceText('weReceivedYourInvoiceSuccessfullyAnOrganizerWillReview')],
                details: [
                    {label: invoiceText('emailYourInvoice'), value: `#${invoiceId}`},
                    {label: invoiceText('emailYourEvent'), value: event.title},
                    {label: invoiceText('emailYourPool'), value: pool.name},
                    {label: invoiceText('emailYourSubmittedAmount'), value: formatInvoiceMoney(Number(value.amount))},
                    {label: invoiceText('emailYourInvoiceStatus'), value: invoiceLabels.awaitingReview},
                    ...(value.description ? [{label: invoiceText('emailYourDescription'), value: String(value.description)}] : []),
                ],
                action: {label: invoiceText('emailViewYourInvoiceHistory'), url: eventPageUrl(event)},
                notice: invoiceText('youWillReceiveAnotherEmailWhenAnOrganizerAccepts'),
            },
        );
    }
}

/** Render the saved shares and queue one localized notice for each reachable payer. */
export function notifyPoolShareSettlements(event: Event, pool: EventInvoicePool, participants: Map<number, ParticipantRow>,
    reason: InvoiceSettlementNotice['reason'], session?: Request['session'], selection: InvoiceSettlementNotificationSelection = {}): InvoiceNotificationCount {
    let count = 0;
    const included = selection.registrationIds ? new Set(selection.registrationIds) : null;
    const excluded = new Set(selection.excludedRegistrationIds || []);
    const participantRows = [...participants.values()];

    // Use saved rows and provenance only, even when newer pool inputs are awaiting recalculation.
    for (const share of pool.shares || []) {

        // Explicit responsibility notices select impacted payers; optional bulk mail excludes them to avoid duplicates.
        if (included && !included.has(share.registrationId) || excluded.has(share.registrationId)) continue;
        const participant = participants.get(share.registrationId);
        const email = participant?.email;
        if (!participant || !email || email === '—') continue;
        const content = buildInvoiceSettlementEmail({
            eventTitle: event.title,
            poolName: pool.name,
            eventUrl: eventPageUrl(event),
            actor: resolveActorLabel(session),
            reason,
            needsRecalculation: !!pool.needsRecalculation,
            explanation: pool.calculationSnapshot?.explanation,
            savedAdjustments: pool.calculationSnapshot?.surcharges,
            payerName: participant.name,
            settledShareNotice: invoiceSettledShareNotice(pool, share, participantRows, 'participant'),
            share,
        });

        // Queue delivery without making SMTP availability part of calculation success.
        const subject = reason === 'responsibility-changed' ? invoiceText('settledShareResponsibilityChanged')
            : reason === 'closed' ? invoiceText('invoicePoolClosed')
                : reason === 'recalculated' ? invoiceText('invoicePoolRecalculated') : invoiceText('invoicePoolSettlement');
        queueInvoiceEmail({name: participant.name, address: email}, subject, content);
        count++;
    }
    return {count};
}

/** Notify only the exact committed calculation: required responsibility notices
 * precede optional bulk mail, whose selection excludes those same payers.
 * Every delivery failure stays separate from the already completed transaction. */
export async function notifyCommittedPoolCalculation(event: Event, poolId: string, pool: EventInvoicePool,
    participants: ParticipantRow[], committed: InvoicePoolCalculationCommit, sendEmailsOption: InvoiceEmailOptions['sendEmails'],
    session?: Request['session'], recalculate = false): Promise<void> {

    // Capture this exact committed calculation for mandatory history notices, even if another request edits the pool afterward.
    const committedPool = {...pool, status: 'CLOSED' as const, needsRecalculation: false,
        shares: committed.shares, calculationSnapshot: committed.calculationSnapshot};
    const affectedRegistrationIds = committed.settledShareImpacts.map(impact => impact.registrationId);

    // Coverage notices describe the old-to-new applied snapshot, never the intermediate staged edits.
    // They remain independent of the calculation-email preference, matching immediate planning notices.
    try {
        await notifyTakeoverChanges(event, pool, committed.takeoverChanges, resolveActorLabel(session), participants);
    } catch (error) {
        console.error(invoiceText('takeoverNotificationFailed'), error);
    }

    // Historic payers must hear that exemption or coverage changed their saved responsibility, independently of bulk preferences.
    // Delivery is post-commit and cannot erase their retained payment/refund row or roll back the allocation.
    if (affectedRegistrationIds.length) {
        try {
            const contacts = new Map(participants.map(participant => [Number(participant.id), participant]));
            notifyPoolShareSettlements(event, committedPool, contacts, 'responsibility-changed', session,
                {registrationIds: affectedRegistrationIds});
        } catch (error) {
            console.error(invoiceText('settlementNotificationFailed'), error);
        }
    }

    // The settlement preference applies only after commit; delivery failures cannot undo calculation.
    const sendEmails = sendEmailsOption === undefined ? pool.sendCalculationEmails : sendEmailsOption === true || sendEmailsOption === 'on';
    if (sendEmails) {
        try {
            const options = prepareCalculationOptions({expectedRevision: pool.calculationRevision + 1});
            await sendSavedPoolShareNotices(event, poolId, options.expectedRevision, session,
                recalculate ? 'recalculated' : 'closed', affectedRegistrationIds);
        } catch (error) {
            console.error(invoiceText('settlementNotificationFailed'), error);
        }
    }
}
