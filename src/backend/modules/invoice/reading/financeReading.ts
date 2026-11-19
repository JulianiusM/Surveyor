/** Admit and assemble separate organizer/participant Finance views from complete saved sources.
 * Current method/page/profile checks precede financial collection loading; a held read snapshot supplies pool,
 * roster and own-registration evidence. Shared presenters retain accounting and applied-versus-pending coverage
 * rules, while these adapters normalize wire scalars and restrict private contact/pool collections by audience.
 * Read assembly neither recalculates shares, consumes tokens nor changes proof/financial lifecycle state. */


import type {
    FinanceCoverageGroupContract,
    FinanceInvoiceContract,
    FinanceMetricContract,
    FinanceParticipantContract,
    FinancePoolContract,
    FinancePoolSettingsContract,
    FinanceShareContract,
    FinanceSummaryContract,
    FinanceViewContract,
} from '../../../../types/shared/ApiSchemas';
import type {EntityManager} from 'typeorm';

import type {SessionLike} from '../../../../types/server/PermissionTypes';
import type {ParticipantRow} from '../../../../types/server/EventTypes';
import type {InvoiceTextFormatter, InvoiceAppliedTakeover, InvoiceMoneyMetric} from '../../../../types/server/InvoicePoolTypes';
import type {MessageKey, MessageParameters} from '../../../../types/shared/LocalizationTypes';
import type {EventInvoicePool} from '../../database/entities/event/EventInvoicePool';
import type {EventInvoice} from '../../database/entities/event/EventInvoice';
import type {EventInvoiceShare} from '../../database/entities/event/EventInvoiceShare';
import * as invoiceService from '../../database/services/EventInvoiceService';
import * as eventService from '../../database/services/EventService';
import {APIError} from '../../lib/errors';
import {ApiProblem} from '../../api/errors';
import {requireApiProfileId} from '../../api/session';
import {projectEventParticipants} from '../../lib/util';
import {evaluateSubject} from '../../permissions/legacy/evaluation';
import {createTranslator} from '../../../../common/localization/translator';
import {isParticipantSubmissionPool} from '../operations/state';
import {invoiceText} from '../wording';
import {invoiceAppliedTakeovers, invoiceHasAppliedTakeoverEvidence, invoiceHasPendingTakeovers} from '../calculation/coverage';
import {
    invoiceSettledShareNotice, invoiceBalanceCaption, invoicePoolSummary, invoicePoolCalculationBreakdown,
    invoicePoolCalculation, isOrganizerInvoice, presentInvoiceShare, formatInvoiceMoney,
} from './presentation';

/** Bind the shared financial presentation to this request without changing the English default. */
export function financeFormatter(locale?: string): InvoiceTextFormatter {
    if (!locale) return invoiceText;
    const translator = createTranslator(locale);

    // The presenter selects catalog keys dynamically; the translator checks their exact runtime parameters.
    return (key, parameters = {}) => translator.t(`finance.${key}` as MessageKey, parameters as MessageParameters[MessageKey]);
}

/** Load the event and current method grants without admitting a private finance audience. */
export async function loadFinanceSubject(eventId: string, session: SessionLike, manager?: EntityManager) {
    const event = await eventService.getEventById(eventId, manager);
    if (!event) throw new ApiProblem('NOT_FOUND');

    // Management grants may include public audiences independently of profile or page admission.
    const permissions = await evaluateSubject({kind: 'entity', entity: {
            entityType: 'event', entityId: event.id, ownerId: event.ownerId, eventId: event.id,
        }}, session, undefined, manager);
    return {event, permissions};
}

/** Admit one finance audience before loading any invoice or settlement collections. */
export async function admitFinance(eventId: string, session: SessionLike, audience?: FinanceViewContract['audience'], manager?: EntityManager) {
    requireApiProfileId(session);
    const {event, permissions} = await loadFinanceSubject(eventId, session, manager);

    // Page admission does not grant access to organizer finance or someone else's proof.
    const registration = await eventService.getRegistrationFor(session.profile!.id, event.id, manager);
    if (audience === 'organizer' && (!permissions.has('ACCESS_ADMIN') || !permissions.has('MANAGE_ASSIGNMENTS'))) {
        throw new ApiProblem('FORBIDDEN');
    }
    if (audience === 'participant' && !registration) throw new ApiProblem('FORBIDDEN');
    return {event, permissions, registration};
}

/** Keep recorder and participant attribution distinct, with contact details restricted to the organizer audience. */
export function projectFinanceInvoice(eventId: string, pool: EventInvoicePool, invoice: EventInvoice,
    participants: readonly Pick<ParticipantRow, 'id' | 'name' | 'email'>[], audience: FinanceViewContract['audience'],
    registrationId?: number): FinanceInvoiceContract {
    const participant = participants.find(row => row.id === invoice.registrationId);
    const ownsInvoice = registrationId !== undefined && invoice.registrationId === registrationId;

    // A proof link retains exactly the invoice's existing ownership, independently of its review state.
    return {id: String(invoice.id), poolId: pool.id, poolName: pool.name, revision: pool.calculationRevision,
        status: invoice.status, amount: formatInvoiceMoney(invoice.amount), description: invoice.description ?? null,
        correctedAmount: invoice.correctedAmount == null ? null : formatInvoiceMoney(invoice.correctedAmount),
        correctedDescription: invoice.correctedDescription ?? null, rejectionReason: invoice.rejectionReason ?? null,
        createdAt: invoice.track?.createdAt?.toISOString() ?? null, organizerRecorded: isOrganizerInvoice(invoice),
        recordedByName: invoice.recordedByName || invoice.recordedByProfile?.name || null,
        participantName: participant?.name ?? null, participantEmail: audience === 'organizer' ? participant?.email ?? null : null,
        proofOriginalName: invoice.proofOriginalName ?? null,
        proofUrl: invoice.proofPath ? `/event/${encodeURIComponent(eventId)}/invoice-pools/${encodeURIComponent(pool.id)}/invoices/${invoice.id}/proof` : null,
        canRetract: ownsInvoice && invoice.status === 'NEW', canClose: ownsInvoice && invoice.status === 'APPROVED'};
}

/** Project saved payer rows using the shared settlement and applied-coverage presentation owners. */
export function projectFinanceShare(pool: EventInvoicePool, share: EventInvoiceShare,
    participants: readonly Pick<ParticipantRow, 'id' | 'name'>[], audience: FinanceViewContract['audience'],
    text: InvoiceTextFormatter): FinanceShareContract {
    const payerName = participants.find(row => row.id === share.registrationId)?.name
        || text('participant', {id: share.registrationId});

    // Decimal persistence values are normalized before the shared pure presenter receives this saved row.
    const values = financeShareValues(share);
    const presentation = presentInvoiceShare(values, text);
    const coveredNames = invoiceAppliedTakeovers(pool).filter(row => row.payerRegistrationId === share.registrationId)
        .map(row => participants.find(person => person.id === row.beneficiaryRegistrationId)?.name
            || text('participant', {id: row.beneficiaryRegistrationId}));
    return {id: String(share.id), poolId: pool.id, poolName: pool.name, payerName,
        notes: (share.note ?? '').split(' • ').filter(Boolean), needsRecalculation: Boolean(pool.needsRecalculation),
        amount: formatInvoiceMoney(share.shareAmount), status: presentation.status, statusLabel: presentation.statusLabel, isPaid: Boolean(share.isPaid),
        caption: invoiceBalanceCaption(values, audience, text),
        settledShareNotice: invoiceSettledShareNotice(pool, share, participants, 'organizer', text),
        coveredNames, coverageKnown: invoiceHasAppliedTakeoverEvidence(pool)};
}

/** Normalize persisted decimal columns once for every read-only financial presenter. */
export function financeShareValues(share: EventInvoiceShare) {
    return {registrationId: share.registrationId, baseShareAmount: Number(share.baseShareAmount),
        extraAmount: Number(share.extraAmount), invoiceCreditAmount: Number(share.invoiceCreditAmount),
        paymentCreditAmount: Number(share.paymentCreditAmount), shareAmount: Number(share.shareAmount), isPaid: Boolean(share.isPaid)};
}

/** Group an already selected applied or pending roster, retaining only admitted display names and registration identities. */
function projectFinanceCoverage(takeovers: readonly InvoiceAppliedTakeover[], participants: readonly ParticipantRow[],
    text: InvoiceTextFormatter): FinanceCoverageGroupContract[] {
    const names = new Map(participants.map(participant => [participant.id, participant.name]));
    const groups = new Map<number, FinanceCoverageGroupContract>();

    // Selection of applied versus pending responsibility stays with the existing coverage owner and its caller.
    for (const takeover of takeovers) {
        const payerId = takeover.payerRegistrationId;
        let group = groups.get(payerId);
        if (!group) {
            group = {payerId: String(payerId), payerName: names.get(payerId) || text('participant', {id: payerId}), beneficiaries: []};
            groups.set(payerId, group);
        }
        const id = takeover.beneficiaryRegistrationId;
        group.beneficiaries.push({id: String(id), name: names.get(id) || text('participant', {id})});
    }

    // Coverage projections complete payer groups sorted by their visible names; presentation does not alter responsibility.
    const result = [...groups.values()].sort((left, right) => left.payerName.localeCompare(right.payerName));
    for (const group of result) group.beneficiaries.sort((left, right) => left.name.localeCompare(right.name));
    return result;
}

/** Project only the participant contact fields already shown by the organizer and eligible coverage choosers. */
function projectFinanceParticipant(participant: ParticipantRow): FinanceParticipantContract {
    return {id: String(participant.id), name: participant.name, email: participant.email ?? null};
}

/** Project accounting totals and distinct saved/future coverage only for the admitted pool audience. */
function projectFinancePool(pool: EventInvoicePool, participants: readonly ParticipantRow[],
    audience: FinanceViewContract['audience'], canSubmit: boolean,
    text: InvoiceTextFormatter): FinancePoolContract {
    const organizer = audience === 'organizer';
    const showCoverage = organizer || canSubmit;
    const coverageKnown = showCoverage && invoiceHasAppliedTakeoverEvidence(pool);
    const hasPendingTakeovers = organizer && invoiceHasPendingTakeovers(pool);
    const hasSavedShares = organizer && pool.status === 'CLOSED' && pool.shares.length > 0;
    const assignedCount = pool.assignAll ? participants.length : pool.assignments.length;
    const assignedIds = new Set(pool.assignAll ? participants.map(row => Number(row.id)) : pool.assignments.map(row => row.registrationId));
    const snapshot = pool.calculationSnapshot;

    // Personal coverage receives only eligible OPEN pools. History/share-only pool metadata cannot widen its roster.
    const coverageGroups = showCoverage ? projectFinanceCoverage(invoiceAppliedTakeovers(pool), participants, text) : [];
    const pendingCoverageGroups = organizer && pool.status === 'CLOSED' && (!coverageKnown || hasPendingTakeovers)
        ? projectFinanceCoverage(pool.takeovers, participants, text) : [];
    return {id: pool.id, name: pool.name, description: pool.description ?? null, status: pool.status,
        isDefault: Boolean(pool.isDefault), needsRecalculation: Boolean(pool.needsRecalculation),
        hasPendingTakeovers, coverageKnown, coverageGroups, pendingCoverageGroups,
        assignedCount: showCoverage ? assignedCount : 0,
        assignAll: showCoverage && Boolean(pool.assignAll), revision: pool.calculationRevision, canSubmit,
        settings: organizer ? {distribution: pool.distributionMethod as FinancePoolSettingsContract['distribution'],
            subtractPersonalInvoices: Boolean(pool.subtractPersonalInvoices),
            sendCalculationEmails: Boolean(pool.sendCalculationEmails), roundUpShares: Boolean(pool.roundUpShares)} : null,
        ...(organizer ? {canRollback: Boolean(pool.calculationSnapshot)} : {}),
        registrationIds: organizer ? [...assignedIds].map(String) : [],
        assignments: organizer ? pool.assignments.map(row => ({registrationId: String(row.registrationId),
            factor: Number(row.factor).toFixed(4), isExempt: Boolean(row.isExempt)})) : [],
        surcharges: organizer ? pool.surcharges.map(row => ({id: String(row.id), registrationId: String(row.registrationId),
            amount: formatInvoiceMoney(row.amount), note: row.note, subtractFromPool: Boolean(row.subtractFromPool)})) : [],

        // Participant contacts belong only to assigned choices in an eligible OPEN pool, never history-only pool metadata.
        coverageChoices: showCoverage ? participants.filter(row => assignedIds.has(Number(row.id))).map(projectFinanceParticipant) : [],
        currentCoverageGroups: showCoverage ? projectFinanceCoverage(pool.takeovers, participants, text) : [],

        // Personal rows never expose pool-wide accounting or another payer's calculation example.
        summary: organizer ? financeSummary(pool, text) : null,
        calculation: hasSavedShares ? invoicePoolCalculationBreakdown(snapshot?.explanation, snapshot?.surcharges, text) : null,
        exampleCalculation: hasSavedShares ? invoicePoolCalculation(snapshot?.explanation, pool.shares, snapshot?.surcharges, text) : null};
}

/** Adapt the existing saved summary once; its shared presenter remains the sole accounting owner. */
function financeSummary(pool: EventInvoicePool, text: InvoiceTextFormatter): FinanceSummaryContract {
    const summary = invoicePoolSummary(pool, text);

    // Only the wire scalar changes. Labels, ordering and all accounting decisions
    // remain those of the presenter also used by documents, email and exports.
    return {primary: summary.primary.map(financeMetric), details: summary.details.map(financeMetric), saved: summary.saved.map(financeMetric)};
}

/** Serialize a presenter metric without introducing another calculation or rounding rule. */
export function financeMetric(metric: InvoiceMoneyMetric): FinanceMetricContract {
    return {...metric, amount: formatInvoiceMoney(metric.amount)};
}

/** Read saved finance only, with separate organizer and personal disclosure boundaries and no maintenance writes. */
export async function readAdmittedFinanceView(manager: EntityManager, eventId: string, session: SessionLike,
    audience: FinanceViewContract['audience'] = 'participant', locale?: string): Promise<FinanceViewContract> {

    // All audience, roster and financial values belong to this held read snapshot.
    if (!manager.queryRunner?.isTransactionActive) throw new APIError('Finance read snapshot unavailable', {}, 503);
    const {event, registration} = await admitFinance(eventId, session, audience, manager);
    return readFinanceViewForAudience(manager, event.id, registration?.id, audience, locale);
}

/** Assemble saved Finance information for the independently admitted audience on its original snapshot. */
export async function readFinanceViewForAudience(manager: EntityManager, eventId: string, registrationId: number | undefined,
    audience: FinanceViewContract['audience'], locale?: string): Promise<FinanceViewContract> {
    if (!manager.queryRunner?.isTransactionActive) throw new APIError('Finance read snapshot unavailable', {}, 503);
    if (audience === 'participant' && registrationId === undefined) throw new ApiProblem('FORBIDDEN');
    const text = financeFormatter(locale);
    const [pools, participants] = await Promise.all([
        invoiceService.listPools(eventId, manager), eventService.getEventParticipantRows(eventId, manager).then(projectEventParticipants),
    ]);

    // Eligibility and displayed pool values use this request's same hydrated
    // snapshot. Keep only eligible IDs, without copying or loading another graph.
    const eligiblePoolIds = new Set<string>();
    if (registrationId !== undefined) {
        for (const pool of pools) {
            if (isParticipantSubmissionPool(pool, registrationId)) eligiblePoolIds.add(pool.id);
        }
    }

    // Organizers receive the existing accounting view; participants receive own invoices and own payer rows only.
    const invoices = pools.flatMap(pool => pool.invoices.filter(invoice => audience === 'organizer'
        || invoice.registrationId === registrationId).map(invoice => projectFinanceInvoice(eventId, pool, invoice, participants, audience, registrationId)));
    const shares = pools.flatMap(pool => pool.shares.filter(share => audience === 'organizer'
        || share.registrationId === registrationId).map(share => projectFinanceShare(pool, share, participants, audience, text)));
    invoices.sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? '') || Number(right.id) - Number(left.id));

    // The participant projection uses other pool metadata only to name an own invoice/share; unrelated pools stay private.
    const visiblePools = audience === 'organizer' ? pools : pools.filter(pool => eligiblePoolIds.has(pool.id)
        || invoices.some(invoice => invoice.poolId === pool.id) || shares.some(share => share.poolId === pool.id));
    return {audience, registrationId: registrationId === undefined ? null : String(registrationId), invoices, shares,
        participants: audience === 'organizer' ? participants.map(projectFinanceParticipant) : [],
        pools: visiblePools.map(pool => projectFinancePool(pool, participants, audience, eligiblePoolIds.has(pool.id), text))};
}
