/** Prepare retained-own invoice/proof reads and independently protected finance information on source-owned snapshots.
 * These staged adapters preserve finance admission/calculation ownership and do not activate ordinary permission cutover. */


import type {FinanceParticipantContract, FinanceViewContract} from '../../../../types/shared/ApiSchemas';
import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionOwnInvoiceContent, PermissionOwnInvoiceSource, PermissionRecipient, SessionLike} from '../../../../types/server/PermissionTypes';


import type {Event} from '../../database/entities/event/Event';
import type {EventInvoicePool} from '../../database/entities/event/EventInvoicePool';
import {
    getInvoiceWithRegistration, getPoolInformationReferences, getShareWithRegistration,
} from '../../database/services/event/EventInvoiceService';
import {getEventById, getRegistrationFor} from '../../database/services/event/EventService';
import {resolveRootIdentityIds} from '../../database/services/EntityLifecycleService';
import {loadPermissionEventInformationSource} from '../../event/reading/reading';
import {APIError} from '../../lib/errors';
import {isUuidIdentity, sameUuid} from '../../../../common/lib/uuid';
import {projectEventParticipants} from '../../lib/presentation/eventParticipants';
import {withPermissionActorRead, withPermissionOperationActorRead} from '../../permissions/reading/reading';
import {getInvoiceProofPath} from '../proofs/proofs';
import {readFinanceViewForAudience} from './financeReading';
import {requirePermissionEventFinanceOrganizer, requirePermissionEventFinanceParticipant} from '../authority';
import {requireApiProfileId} from '../../api/session';
import {ApiProblem} from '../../api/errors';

/** Read the selected Finance audience under current Event authority. */
export function readPermissionEventFinance(eventId: string, session: SessionLike,
    audience?: FinanceViewContract['audience'], locale?: string): Promise<FinanceViewContract>;

/** The prepared transport passes its originally captured stored Session and explicit audience. */
export function readPermissionEventFinance(eventId: string, session: ApiSessionAdmissionEvidence,
    audience: FinanceViewContract['audience'], locale?: string): Promise<FinanceViewContract>;

/** Keep audience, accounting and optional contact information on the same admitted snapshot. */
export function readPermissionEventFinance(eventId: string, session: SessionLike | ApiSessionAdmissionEvidence,
    audience: FinanceViewContract['audience'] = 'participant', locale?: string): Promise<FinanceViewContract> {
    const transported = 'sessionId' in session;
    if (audience === 'participant') requireApiProfileId(transported ? session.identity : session);

    /** Keep accounting and independently qualified contacts on the admitted Finance snapshot. */
    async function readFinance(manager: EntityManager, recipient: PermissionRecipient): Promise<FinanceViewContract> {

        // Resolve the physical Event and the independent audience gate before any finance data is read.
        if (audience === 'participant') {
            const registration = await requirePermissionEventFinanceParticipant(manager, eventId, recipient);
            const view = await readFinanceViewForAudience(manager, registration.eventId, registration.id, audience, locale);
            return projectPermissionInvoiceFinanceInformation(manager, registration.eventId, recipient, view);
        }
        const {resource: {resourceId: actualId}} = await requirePermissionEventFinanceOrganizer(manager, eventId, recipient);
        const registration = recipient.profileId === null ? null : await getRegistrationFor(recipient.profileId, actualId, manager);
        const view = await readFinanceViewForAudience(manager, actualId, registration?.id, audience, locale);
        return projectPermissionInvoiceFinanceInformation(manager, actualId, recipient, view);
    }
    return transported ? withPermissionOperationActorRead(session, readFinance)
        : withPermissionActorRead(session.profile ? session : {}, readFinance, 'snapshot');
}

/** Prove current financial ownership from the saved invoice, pool, Event and registration graph.
 * When the retained-own host supplies no Event identity, the saved pool determines it. Recorder attribution
 * and ordinary Event Read are distinct from the actual registration that owns this invoice. */
async function ownInvoiceSource(manager: EntityManager, recipient: PermissionRecipient, eventId: string | undefined,
    poolId: string, invoiceId: number): Promise<PermissionOwnInvoiceSource> {
    if (!recipient.profileId) throw new APIError('An actual Profile is required', {}, 401);
    if ((eventId !== undefined && !isUuidIdentity(eventId)) || !isUuidIdentity(poolId)
        || !Number.isSafeInteger(invoiceId) || invoiceId < 1) {
        throw new APIError('Invalid invoice reference', {}, 400);
    }

    // Parent containment is established before loading the named invoice. It supplies no general Event entry.
    let event: Event | null;
    let pools: readonly Pick<EventInvoicePool, 'id' | 'eventId'>[];
    try {
        pools = await getPoolInformationReferences(poolId, manager);
        const parentId = eventId ?? pools[0]?.eventId;
        const eventIds = parentId ? await resolveRootIdentityIds(manager, 'event', [parentId]) : [];
        event = eventIds[0] ? await getEventById(eventIds[0], manager) : null;
    } catch (error) {
        throw new APIError('Invoice source identity unavailable', {}, 503, {cause: error});
    }
    if (pools.length > 1) throw new APIError('Invoice source identity unavailable', {}, 503);
    const pool = pools[0];
    if (!event || !pool || !sameUuid(pool.eventId, event.id)) throw new APIError('Invoice not found', {}, 404);
    const invoice = await getInvoiceWithRegistration(pool.id, invoiceId, manager);
    const registration = invoice?.registration;
    if (!invoice || !registration || invoice.registrationId !== registration.id
        || !sameUuid(invoice.poolId, pool.id) || !sameUuid(registration.eventId, event.id)
        || !sameUuid(registration.profile?.id, registration.profileId)) throw new APIError('Invoice not found', {}, 404);

    // Without independently named Event context, a foreign invoice and an absent reference are indistinguishable.
    if (!sameUuid(registration.profileId, recipient.profileId)) {
        if (eventId === undefined) throw new APIError('Invoice not found', {}, 404);
        throw new APIError('Own invoice access not allowed', {}, 403);
    }
    return {event, invoice, registration};
}

/** Read the approved surviving own-invoice fields, with email separately protected by the actual Event source.
 * Financial values remain saved values: no recalculation, roster filtering input or organizer authority is added. */
export function readPermissionOwnInvoice(eventId: string, poolId: string, invoiceId: number,
    session: SessionLike): Promise<PermissionOwnInvoiceContent> {
    return withPermissionActorRead(session, async (manager, recipient) => {
        const source = await ownInvoiceSource(manager, recipient, eventId, poolId, invoiceId);
        const information = await loadPermissionEventInformationSource(manager, source.event.id, recipient);
        const participant = projectEventParticipants([source.registration])[0]!;
        const invoice = source.invoice;

        // Whitelist the existing retained-own record. Neither raw proof path nor other pool/participant data is sent.
        return {id: invoice.id, amount: invoice.amount, description: invoice.description ?? null,
            correctedAmount: invoice.correctedAmount ?? null, correctedDescription: invoice.correctedDescription ?? null,
            status: invoice.status, rejectionReason: invoice.rejectionReason ?? null,
            recordedByName: invoice.recordedByName || invoice.recordedByProfile?.name || null,
            participant: {registrationId: source.registration.id, name: participant.name,
                ...(information.access.contacts ? {email: source.registration.profile.user?.email
                    || source.registration.profile.guest?.email || null} : {})}};
    });
}

/** Resolve the retained proof at a named Event using the existing finance ownership and file boundary. */
export function readPermissionOwnInvoiceProof(eventId: string, poolId: string, invoiceId: number,
    session: SessionLike): Promise<string>;

/** Resolve the retained proof from the pool and invoice references on a current stored Session. */
export function readPermissionOwnInvoiceProof(eventId: undefined, poolId: string, invoiceId: number,
    session: ApiSessionAdmissionEvidence): Promise<string>;

/** The shared guard supplies a private path to binary transport only after current ownership and containment checks. */
export function readPermissionOwnInvoiceProof(eventId: string | undefined, poolId: string, invoiceId: number,
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<string> {
    return withPermissionActorRead(session, async (manager, recipient) => {
        const source = await ownInvoiceSource(manager, recipient, eventId, poolId, invoiceId);

        // The source owner still enforces the existing readable-file confinement and actual submitter relationship.
        return getInvoiceProofPath(source.invoice, source.registration.id, false);
    });
}

/** Serve proof to its participant or an authorized organizer. A Profile outside both paths receives the missing-proof response. */
export function readPermissionEventInvoiceProof(eventId: string, poolId: string, invoiceId: number,
    admission: ApiSessionAdmissionEvidence): Promise<string> {
    if (!isUuidIdentity(eventId) || !isUuidIdentity(poolId) || !Number.isSafeInteger(invoiceId) || invoiceId < 1) {
        throw new ApiProblem('NOT_FOUND');
    }
    return withPermissionOperationActorRead(admission, async (manager, recipient) => {
        const [actualId] = await resolveRootIdentityIds(manager, 'event', [eventId]);
        if (!actualId) throw new ApiProblem('NOT_FOUND');

        // Without a selected Profile only the organizer route applies. Qualify it before inspecting proof existence.
        if (recipient.profileId === null) await requirePermissionEventFinanceOrganizer(manager, actualId, recipient);
        const [pool, duplicate] = await getPoolInformationReferences(poolId, manager);
        if (!pool || duplicate || !sameUuid(pool.eventId, actualId)) throw new ApiProblem('NOT_FOUND');
        const invoice = await getInvoiceWithRegistration(pool.id, invoiceId, manager);
        if (!invoice?.proofPath || invoice.registration && !sameUuid(invoice.registration.eventId, actualId)) throw new ApiProblem('NOT_FOUND');

        // The recorded payer can still open their own proof after ordinary Event Read changes.
        if (recipient.profileId !== null) {
            const registration = await getRegistrationFor(recipient.profileId, actualId, manager);
            if (registration && invoice.registrationId === registration.id) return getInvoiceProofPath(invoice, registration.id, false);

            // Hide foreign proof existence on explicit Event Read or Configure denial. Let source failures propagate.
            try {
                await requirePermissionEventFinanceOrganizer(manager, actualId, recipient);
            } catch (error) {
                if (error instanceof APIError && error.status === 403) {
                    throw new ApiProblem('NOT_FOUND');
                }
                throw error;
            }
        }
        return getInvoiceProofPath(invoice, undefined, true);
    });
}

/** Omit denied contact values from one already admitted finance participant projection. */
function financeContact(participant: FinanceParticipantContract, mayReadContacts: boolean): FinanceParticipantContract {
    const {email, ...identity} = participant;
    return {...identity, ...(mayReadContacts && Object.hasOwn(participant, 'email') ? {email} : {})};
}

/** Apply actual Event contact authority to an already admitted finance output on the same held source snapshot.
 * The finance owner must have loaded/calculated this view on this manager after its own audience admission;
 * this internal projection neither admits an organizer nor bridges a view from another snapshot. Financial
 * action authority, notification delivery, calculation inputs and saved accounting values remain finance-owned. */
export async function projectPermissionInvoiceFinanceInformation(manager: EntityManager, eventId: string,
    recipient: PermissionRecipient, view: FinanceViewContract): Promise<FinanceViewContract> {
    const information = await loadPermissionEventInformationSource(manager, eventId, recipient);
    const registrations = new Set(information.registrations.map(registration => String(registration.id)));
    const poolKeys = new Map<string, string>();

    // Confirm every represented live pool/invoice/share belongs to this actual Event before projecting anything.
    // Frozen calculation/coverage evidence is deliberately not reinterpreted as current registration membership.
    for (const poolId of new Set([...view.pools.map(pool => pool.id), ...view.invoices.map(invoice => invoice.poolId),
        ...view.shares.map(share => share.poolId)])) {
        if (!isUuidIdentity(poolId)) throw new APIError('Finance source unavailable', {}, 503);
        const pools = await getPoolInformationReferences(poolId, manager);
        if (pools.length !== 1 || !sameUuid(pools[0]!.eventId, information.event.id)) throw new APIError('Finance source unavailable', {}, 503);
        poolKeys.set(poolId.toLowerCase(), pools[0]!.id);
    }
    for (const invoice of view.invoices) {
        const id = Number(invoice.id);
        const actual = Number.isSafeInteger(id) && id > 0
            ? await getInvoiceWithRegistration(poolKeys.get(invoice.poolId.toLowerCase())!, id, manager) : null;
        if (!actual || actual.registration && !sameUuid(actual.registration.eventId, information.event.id)) {
            throw new APIError('Finance source unavailable', {}, 503);
        }
    }
    for (const share of view.shares) {
        const id = Number(share.id);
        const actual = Number.isSafeInteger(id) && id > 0
            ? await getShareWithRegistration(poolKeys.get(share.poolId.toLowerCase())!, id, manager) : null;
        if (!actual || !actual.registration || !sameUuid(actual.registration.eventId, information.event.id)) {
            throw new APIError('Finance source unavailable', {}, 503);
        }
    }
    const liveParticipants = [...(view.participants ?? []), ...view.pools.flatMap(pool => pool.coverageChoices ?? [])];
    if (view.registrationId !== null && !registrations.has(view.registrationId)
        || liveParticipants.some(participant => !registrations.has(participant.id))) {
        throw new APIError('Finance participant source unavailable', {}, 503);
    }

    // Contact denial removes every supported family before browser/search/document delivery. Preserve admitted
    // nulls and untouched complete financial output; no filtered roster is reused for accounting calculations.
    const mayReadContacts = information.access.contacts;
    return {...view,
        ...(Object.hasOwn(view, 'participants') ? {participants: view.participants?.map(participant => financeContact(participant, mayReadContacts))} : {}),
        invoices: view.invoices.map(invoice => {
            const {participantEmail, ...values} = invoice;
            return {...values, ...(mayReadContacts && Object.hasOwn(invoice, 'participantEmail') ? {participantEmail} : {})};
        }),
        pools: view.pools.map(pool => ({...pool, ...(Object.hasOwn(pool, 'coverageChoices')
            ? {coverageChoices: pool.coverageChoices?.map(participant => financeContact(participant, mayReadContacts))} : {})}))};
}
