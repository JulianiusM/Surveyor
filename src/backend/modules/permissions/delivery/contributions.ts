/**
 * Composes saved nonfinancial own-contribution records independently of ordinary resource admission.
 * The existing actor snapshot owner rechecks current Profile control; actual assignment/offer/registration
 * relationships retain their full instructions even after ordinary Deny. Private DBAL graphs are checked
 * completely before projection. Fresh masks add only ordinary Open and independently permitted containing
 * description/shared text. This component performs no write, notice processing, finance calculation or
 * complete access-change assessment; coordinator/transfer receivers cannot borrow its own-reading basis.
 */

import type {EntityManager} from 'typeorm';
import {createHash} from 'node:crypto';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {NormalizedPermissionContributionRecordContract, NormalizedPermissionOwnContributionPageContract,
    NormalizedPermissionOwnContributionQueryContract, NormalizedPermissionParticipantContributionsContract,
    NormalizedPermissionReviewContributionContentContract} from '../../../../types/shared/ApiSchemas';
import type {BaseEntity} from '../../database/entities/abstract/resources';
import type {ProfileContributionEventCandidate, ProfileContributionPageFilter, ProfileContributionPosition, ProfileContributionSources, ProfileGroupedDriversPosition, ProfileScheduledContributionPosition,
    ProfileScheduledCommitmentPagePosition, ProfileScheduledContributionRow, ProfileScheduledContributionWindow} from '../../../../types/server/ContributionTypes';
import type {ContributionEventPagePosition, ContributionPagePosition, PermissionOwnContributionWindow, PermissionOwnContributions, PreparedCommitmentGroup,
    SelectedFinanceContribution} from '../../../../types/server/FinanceContributionTypes';
import type {PermissionContributionReviewVisibility} from '../../../../types/server/PermissionReviewTypes';
import type {
    PermissionOwnContribution, PermissionOwnContributionComponent, PermissionOwnContributionContext,
    PermissionRecipient, PermissionResourceReference, PreparedPermissionMask, SessionLike,
    PermissionContributionText, PermissionPair, PermissionReadContext,
} from '../../../../types/server/PermissionTypes';

import {canonicalUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {parseCivilDate} from '../../../../common/lib/civilDate';
import {getProfileContributionEventCandidates, getProfileContributionResourceReferences, getProfileContributionSourceKeys, getProfileContributionSources,
    getProfileScheduledContributionRows, hasProfileContributionEventContinuation} from '../../database/services/overview/contributions';
import {profileContributionEventPlacement} from '../../database/services/overview/OverviewService';
import {getEventContributionRegistration} from '../../database/services/event/EventService';
import {getFinanceContributionEventCandidates} from '../../database/services/event/EventInvoiceService';
import {getActivityPlanTextFields} from '../../database/services/activity/ActivityService';
import {APIError} from '../../lib/errors';
import {
    permissionOperationAllowed, permissionReadAllows, readPermissionSourceContext,
    withPermissionActorRead, withPermissionOperationActorRead,
} from '../reading/reading';
import {getPreparedPermissionBatchOnManager} from '../evaluation/evaluator';
import {preparedPermissionsAllow} from '../evaluation/compilation';
import {readPermissionContributionInvoicePage, readPermissionContributionSettlementPage, readPermissionFinanceContributions,
    readPermissionGroupedFinancePage} from '../../invoice/reading/contributions';
import {normalizePermissionResource} from '../../database/services/permissions/PermissionStorageService';
import {projectPermissionParticipants} from './information';
import {overviewParticipationEventRead, overviewParticipationPlacement} from './discovery';
import {permissionDriversCounterparts} from '../../lists/reading';
import {getPermissionPairs} from '../catalogue/catalogue';
import {permissionEventFinanceOrganizerAllowed} from '../../invoice/authority';
import {ApiProblem} from '../../api/errors';
import {decodeEventCursor, encodeEventCursor} from '../../event/linkage';
import {eventInformationAccess, hasCompleteEventPeopleAccess} from '../../event/reading/presentation';

/** Reject malformed/dangling current source relationships without converting them to omitted contributions. */
function requireSource(valid: unknown): asserts valid {
    if (!valid) throw new APIError('Contribution source unavailable', {}, 503);
}

/** Compare actual root/item attribution before any title, instruction or related person enters the component. */
function validateRoot(root: BaseEntity | undefined, expectedId: string): void {
    requireSource(root && isUuidIdentity(root.id) && sameUuid(root.id, expectedId) && typeof root.title === 'string');
    if (root.ownerId != null) requireSource(isUuidIdentity(root.ownerId) && root.owner
        && sameUuid(root.owner.id, root.ownerId) && typeof root.owner.name === 'string');
}

/** Expose the required own root context with independently current Open and description permissions. */
function contributionContext(type: PermissionResourceReference['resourceType'], root: BaseEntity,
    mask: PreparedPermissionMask): PermissionOwnContributionContext {
    return {resource: {resourceType: type, resourceId: root.id}, title: root.title,
        owner: root.owner ? {name: root.owner.name} : null,
        mayOpen: preparedPermissionsAllow(mask, [{capability: 'resource.read', responsibility: 'use'}]),
        ...(preparedPermissionsAllow(mask, [{capability: 'description.read', responsibility: 'use'}])
            ? {description: root.description ?? null} : {})};
}

/** Identify one physical resource without losing its kind or logical UUID identity. */
function contributionResourceKey(type: PermissionResourceReference['resourceType'], id: string): string {
    return type + ':' + uuidKey(id);
}

/** Prepare one fresh held mask per selected resource for this actual viewer. */
async function contributionMasks(manager: EntityManager, recipient: PermissionRecipient, resources: readonly PermissionResourceReference[]):
    Promise<ReadonlyMap<string, PreparedPermissionMask>> {
    const batch = await getPreparedPermissionBatchOnManager(manager, recipient, resources);
    if (batch.status !== 'complete') throw new APIError('Contribution permission source unavailable', {}, 503);
    return new Map(resources.map((resource, index) => [contributionResourceKey(resource.resourceType, resource.resourceId), batch.policies[index]!]));
}

/**
 * Validate every fetched actual relationship, including inactive-role evidence, before preparing any output.
 * A saved role need not remain offered by the slot, but it must still belong to this plan/assignment.
 * Optional resource owners remain absent rather than becoming invented fallback people. Passenger-only
 * graphs must contain no peer rows even internally; owner graphs may contain their actual passengers.
 */
export function validatePermissionContributionSources(source: ProfileContributionSources, subject: string): void {
    for (const row of source.packing) {
        validateRoot(row.entity, row.entityId);
        requireSource(Number.isSafeInteger(row.id) && sameUuid(row.profileId, subject)
            && row.item && isUuidIdentity(row.item.id) && sameUuid(row.itemId, row.item.id)
            && sameUuid(row.item.entityId, row.entityId));
    }
    for (const item of source.drivers) {
        validateRoot(item.entity, item.entityId);
        requireSource(isUuidIdentity(item.id) && Array.isArray(item.assignments));
        if (item.profileId != null) requireSource(isUuidIdentity(item.profileId) && item.profile
            && sameUuid(item.profile.id, item.profileId) && typeof item.profile.name === 'string');
        const owned = sameUuid(item.profileId, subject);
        requireSource(owned || item.assignments.some(row => sameUuid(row.profileId, subject)));
        for (const row of item.assignments) {
            requireSource(Number.isSafeInteger(row.id) && sameUuid(row.itemId, item.id)
                && sameUuid(row.entityId, item.entityId) && isUuidIdentity(row.profileId)
                && row.profile && sameUuid(row.profile.id, row.profileId) && typeof row.profile.name === 'string'
                && (owned || sameUuid(row.profileId, subject)));
        }
    }
    for (const row of source.activity) {
        validateRoot(row.entity, row.entityId);
        requireSource(Number.isSafeInteger(row.id) && sameUuid(row.profileId, subject)
            && row.item && isUuidIdentity(row.item.id) && sameUuid(row.itemId, row.item.id)
            && sameUuid(row.item.entityId, row.entityId) && Array.isArray(row.activityAssignmentRoles)
            && (row.item.profileId == null || isUuidIdentity(row.item.profileId)));
        for (const mapping of row.activityAssignmentRoles) {
            requireSource(mapping.assignmentId === row.id && mapping.role && mapping.roleId === mapping.role.id
                && sameUuid(mapping.role.entityId, row.entityId));
        }
    }
    for (const row of source.registrations) {
        validateRoot(row.event, row.eventId);
        requireSource(Number.isSafeInteger(row.id) && sameUuid(row.profileId, subject) && Array.isArray(row.dietaryChoices));
        for (const choice of row.dietaryChoices) requireSource(choice.registrationId === row.id);
    }
}

/**
 * Materialize nonfinancial records on one controlled actor snapshot and complete fresh permission package.
 * Source rows establish retained-own reading; masks never supply missing relationships. Preserve raw source
 * identity per record while selecting only current owner names and scoped counterpart names for projection.
 * Conditional extra descriptions/shared text use independent information grants without ordinary page Read.
 */
export async function preparePermissionContributionRecords(manager: EntityManager, subjectId: string,
    source: ProfileContributionSources, recipient: PermissionRecipient,
    prepared?: ReadonlyMap<string, PreparedPermissionMask>): Promise<PermissionOwnContributionComponent> {
    const subject = canonicalUuid(subjectId);
    validatePermissionContributionSources(source, subject);
    const roots = new Map<string, PermissionResourceReference>();

    /** Reuse a resource key only for the same actual namespace, retaining one complete current mask per root. */
    function include(type: PermissionResourceReference['resourceType'], root: BaseEntity): void {
        const reference = {resourceType: type, resourceId: root.id};
        roots.set(contributionResourceKey(type, root.id), reference);
    }
    for (const row of source.packing) include('packing', row.entity);
    for (const row of source.drivers) include('drivers', row.entity);
    for (const row of source.activity) include('activity', row.entity);
    for (const row of source.registrations) include('event', row.event);
    const masks = prepared ?? await contributionMasks(manager, recipient, [...roots.values()]);

    /** Require the already prepared matching mask; no point-cache fallback can authorize this component. */
    function mask(type: PermissionResourceReference['resourceType'], root: BaseEntity): PreparedPermissionMask {
        const value = masks.get(contributionResourceKey(type, root.id));
        requireSource(value);
        return value;
    }

    /** Add only independent containing description/Open, preserving mandatory current title/owner identification. */
    function context(type: PermissionResourceReference['resourceType'], root: BaseEntity): PermissionOwnContributionContext {
        return contributionContext(type, root, mask(type, root));
    }
    const records: PermissionOwnContribution[] = [];
    for (const row of source.packing) records.push({...context('packing', row.entity), kind: 'packing-assignment',
        sourceId: row.id, itemId: row.item.id, itemTitle: row.item.title ?? null, itemDescription: row.item.description ?? null});
    for (const item of source.drivers) {
        const common = context('drivers', item.entity);
        if (sameUuid(item.profileId, subject)) records.push({...common, kind: 'drivers-offer', sourceId: item.id,
            itemTitle: item.title ?? null, itemDescription: item.description ?? null, capacity: item.maxAssignees ?? null,
            passengers: item.assignments.map(row => row.profile.name)});
        for (const row of item.assignments) if (sameUuid(row.profileId, subject)) records.push({...common, kind: 'drivers-passenger',
            sourceId: row.id, itemId: item.id, itemTitle: item.title ?? null, itemDescription: item.description ?? null,
            driver: item.profile?.name ?? null});
    }

    // Load optional text once per actual plan, only after its independent retained-context grant is complete.
    const shared = new Map<string, readonly PermissionContributionText[]>();
    for (const row of source.activity) {
        const current = mask('activity', row.entity);
        if (preparedPermissionsAllow(current, [{capability: 'activity.sharedText.read', responsibility: 'use'}]) && !shared.has(row.entity.id)) {
            const fields = await getActivityPlanTextFields(row.entity.id, manager);
            for (const field of fields) requireSource(isUuidIdentity(field.id) && sameUuid(field.entityId, row.entity.id));
            shared.set(row.entity.id, fields.map(field => ({title: field.title, text: field.text ?? null})));
        }
        records.push({...context('activity', row.entity), kind: 'activity-assignment', sourceId: row.id, itemId: row.item.id,
            itemTitle: row.item.title ?? null, itemDescription: row.item.description ?? null,
            day: row.item.day, startTime: row.item.startTime ?? null, endTime: row.item.endTime ?? null,
            roles: row.activityAssignmentRoles.map(mapping => ({title: mapping.role.title ?? null, description: mapping.role.description ?? null})),
            ...(shared.has(row.entity.id) ? {sharedText: shared.get(row.entity.id)!} : {})});
    }
    for (const row of source.registrations) records.push({...context('event', row.event), kind: 'event-registration', sourceId: row.id,
        startDate: row.event.startDate, endDate: row.event.endDate, location: row.event.location ?? null,
        arrivalDate: row.arrivalDate, departureDate: row.departureDate,
        dietary: row.dietaryChoices.map(choice => ({choice: choice.choice, additionalInfo: choice.additionalInfo ?? null}))});
    return {scope: 'nonfinancial', records};
}

/**
 * Read the actual current Profile's nonfinancial contribution component, optionally narrowed to a known Event or exact roots.
 * Capture both filters before waiting, then use the shared actor-control snapshot rather than ordinary page
 * entry. Return no finance/assessment completeness claim and create no notice/interaction record.
 */
export function readPermissionOwnContributionComponent(session: SessionLike | ApiSessionAdmissionEvidence,
    eventId?: string, references?: readonly PermissionResourceReference[]): Promise<PermissionOwnContributionComponent> {
    const event = eventId === undefined ? undefined : canonicalUuid(eventId);
    const scope = references?.map(normalizePermissionResource);
    return withPermissionActorRead(session, async (manager, recipient) => {

        // Source discovery and both component families stay inside this controlled actor's one held snapshot.
        if (recipient.profileId === null) throw new APIError('A controlled Profile is required', {}, 401);
        return preparePermissionContributionRecords(manager, recipient.profileId,
            await getProfileContributionSources(manager, recipient.profileId, event, scope), recipient);
    });
}

/**
 * Compose every approved current own-source family on the same controlled-actor snapshot.
 * Financial discovery follows each actual registration, including closed/organizer-only pools, rather
 * than ordinary page/card visibility. Context comes from the same separately masked Event component.
 * This complete own reading basis does not admit coordinator/transfer viewers or assess proposed changes.
 */
export function readPermissionOwnContributions(session: SessionLike | ApiSessionAdmissionEvidence,
    eventId?: string, locale?: string): Promise<PermissionOwnContributions> {
    const event = eventId === undefined ? undefined : canonicalUuid(eventId);
    return withPermissionActorRead(session, async (manager, recipient) => {

        // Discover actual relationships once; source-owned finance joins the same validated retained context below.
        if (recipient.profileId === null) throw new APIError('A controlled Profile is required', {}, 401);
        const sources = await getProfileContributionSources(manager, recipient.profileId, event);
        return preparePermissionSubjectContributionSet(manager, recipient, sources, locale);
    });
}

const contributionFamilies = ['packing', 'drivers-offer', 'drivers-passenger', 'activity', 'registrations', 'invoices', 'settlement'] as const;
const groupedContributionFamilies = ['packing', 'drivers', 'activity', 'registrations', 'finance'] as const;
const contributionPageSize = 20;
const contributionFamilyTypes = {
    packing: 'packing', 'drivers-offer': 'drivers', 'drivers-passenger': 'drivers', activity: 'activity',
    registrations: 'event', invoices: 'finance', settlement: 'finance', drivers: 'drivers', finance: 'finance',
} as const;

/**
 * Read a bounded page of this stored Session's live own sources. Accepted cursor positions bind
 * the active Profile, account branch, Session and Event filter; each call rechecks current control.
 * Empty families are skipped, and each hydrated graph comes from only one selected family window.
 */
export function readPermissionOwnContributionPage(admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionOwnContributionQueryContract, locale?: string): Promise<NormalizedPermissionOwnContributionPageContract> {
    const event = input.eventId === undefined ? undefined : canonicalUuid(input.eventId);
    const cursor = input.cursor;
    const scheduledFrom = input.scheduledFrom;
    const q = input.q?.trim() || undefined;
    const filter: ProfileContributionPageFilter = {q, groupBy: scheduledFrom === undefined && input.groupBy ? 'entity' : undefined,
        archived: input.archived, time: input.time};
    const families: ContributionPagePosition['kind'][] = (filter.groupBy ? groupedContributionFamilies : contributionFamilies)
        .filter(family => !input.type || contributionFamilyTypes[family] === input.type);
    if (scheduledFrom !== undefined && !parseCivilDate(scheduledFrom)) throw new ApiProblem('VALIDATION_FAILED');
    if (scheduledFrom === undefined && input.time) throw new ApiProblem('VALIDATION_FAILED');
    const sessionId = admission.sessionId;
    const generation = admission.identity.frontendContext;

    // Resolve any continuation only after checking current stored Session control on the same snapshot.
    return withPermissionActorRead(admission, async function read(manager, recipient) {
        if (!recipient.profileId) throw new ApiProblem('AUTH_REQUIRED');

        // Cache-independent identity and exact Event scope bind every private continuation.
        const eventOrder = input.archived ? 'event-commitment-first' : 'event-start-first';
        const groupedOrder = input.groupBy === 'event' ? eventOrder : 'entity-root-first';
        const criteria = q || input.type || input.groupBy || input.archived || input.time ? [q && createHash('sha256').update(q).digest('base64url'),
            input.type, filter.groupBy ? groupedOrder : input.groupBy] : undefined;
        const scope = JSON.stringify(['own-contribution-v1', sessionId, generation, recipient.accountKind, recipient.profileId, event, ...(criteria ?? [])]);
        const filteredScope = input.archived || input.time ? JSON.stringify([scope, input.archived, input.time,
            ...(input.archived ? ['overview-placement'] : [])]) : scope;
        if (scheduledFrom === undefined && input.groupBy === 'event')
            return readEventGroupedCommitmentPage(manager, recipient, event, families, filter, filteredScope, cursor, locale);
        const pageFilter = filter.archived === 'exclude' && input.type !== 'finance' && input.type !== 'event'
            ? {...filter, archiveEventRead: await overviewParticipationEventRead(manager, recipient)} : filter;
        if (scheduledFrom !== undefined)
            return readScheduledOwnContributionPage(manager, recipient, event, scheduledFrom, filteredScope, cursor, {...pageFilter, type: input.type}, locale);

        let position: ContributionPagePosition = {kind: families[0]!};
        if (cursor) {
            try { position = decodeEventCursor<ContributionPagePosition>(cursor, filteredScope); }
            catch { throw new ApiProblem('VALIDATION_FAILED'); }
            if (!families.includes(position.kind)) throw new ApiProblem('VALIDATION_FAILED');
        }

        if (filter.groupBy) {
            const {records, next} = await groupedCommitmentWindow(manager, recipient, event, position, families, pageFilter, contributionPageSize, locale);
            return presentCommitmentGroups(records, next ? encodeEventCursor(next, filteredScope) : null);
        }

        // Skip empty families without hydrating a second populated source window on this read.
        while (true) {
            const {records, next} = await readContributionWindow(manager, recipient, event, position, pageFilter, locale);
            const family = families[families.indexOf(position.kind) + 1];
            const continuation = next ?? (family ? {kind: family} as ContributionPagePosition : undefined);
            if (records.length || next || !continuation) {
                const nextCursor = continuation ? encodeEventCursor(continuation, filteredScope) : null;
                return {scope: 'own-current-sources', records: records.map(record => presentPermissionContributionRecord(record, true)), nextCursor};
            }
            position = continuation;
        }
    }, 'snapshot');
}

/** Fill one bounded grouped window, looking ahead for an actual next record when crossing a family boundary. */
async function groupedCommitmentWindow(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    first: ContributionPagePosition, families: readonly ContributionPagePosition['kind'][], filter: ProfileContributionPageFilter,
    limit: number, locale?: string): Promise<PermissionOwnContributionWindow> {
    const records: PermissionOwnContributions['records'][number][] = [];
    let current: ContributionPagePosition | undefined = first;
    while (current) {
        const remaining = limit - records.length;
        const window = await readContributionWindow(manager, recipient, event, current, filter, locale, Math.max(remaining, 1));
        if (!remaining && window.records.length) break;
        records.push(...window.records);
        const nextFamily: ContributionPagePosition['kind'] | undefined = families[families.indexOf(current.kind) + 1];
        current = window.next ?? (nextFamily ? {kind: nextFamily} as ContributionPagePosition : undefined);
        if (window.next && records.length === limit) break;
    }
    return {records, next: current};
}

/** Order the admitted Events before paging and retain other commitments under their own entities. */
async function readEventGroupedCommitmentPage(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    families: readonly ContributionPagePosition['kind'][], filter: ProfileContributionPageFilter, scope: string,
    cursor: string | undefined, locale?: string): Promise<NormalizedPermissionOwnContributionPageContract> {
    let initial: ContributionEventPagePosition | undefined;
    if (cursor) {
        try { initial = decodeEventCursor<ContributionEventPagePosition>(cursor, scope); }
        catch { throw new ApiProblem('VALIDATION_FAILED'); }
        if (!families.includes(initial.position.kind) || initial.event !== null
            && (!isUuidIdentity(initial.event.id) || !parseCivilDate(initial.event.startDate)))
            throw new ApiProblem('VALIDATION_FAILED');
    }
    const subject = recipient.profileId!;
    const eventLegs = contributionFamilies.filter((kind): kind is ProfileContributionPosition['kind'] =>
        kind !== 'invoices' && kind !== 'settlement' && families.includes(groupedFamily(kind)));
    const participationTypes = eventLegs.map(kind => contributionFamilyTypes[kind]);
    const includesFinance = !!filter.archived && families.includes('finance');
    const relations = eventLegs.length || includesFinance ? await overviewParticipationPlacement(manager, recipient, participationTypes) : undefined;
    const placement = relations && profileContributionEventPlacement(manager, subject, relations);

    if (initial?.event && placement) {
        const position = initial.position;
        const kind = position.kind === 'drivers' ? position.after?.kind : position.kind;
        const root = position.kind === 'drivers' ? position.after?.rootId
            : position.kind === 'finance' ? position.after?.poolId : 'root' in position ? position.root : undefined;
        if (root && kind && kind !== 'invoices' && kind !== 'settlement'
            && !await hasProfileContributionEventContinuation(manager, placement, kind, root, initial.event)) {

            // The former root can now be in Other commitments, whose fresh seek would replay rows already presented.
            throw new ApiProblem('PRECONDITION_FAILED');
        }
    }

    // Reserve space for the resumed Event, which can have lost its remaining rows, and one actual successor.
    const candidates: ProfileContributionEventCandidate[] = [];
    if (initial?.event !== null && placement) {
        const limit = contributionPageSize + 2;
        const at = initial?.event ?? undefined;
        candidates.push(...await getProfileContributionEventCandidates(manager, subject, event, eventLegs, limit, filter, placement, at));
        if (includesFinance) candidates.push(...await getFinanceContributionEventCandidates(manager, subject, event, limit, filter, placement, at));
    }
    const sections: NonNullable<NormalizedPermissionOwnContributionPageContract['sections']> = [];
    const groups: NonNullable<NormalizedPermissionOwnContributionPageContract['groups']> = [];
    const records: NormalizedPermissionOwnContributionPageContract['records'] = [];

    /** Append one presentation partition so identical titles cannot merge distinct actual Events. */
    function append(window: PermissionOwnContributionWindow, event?: ProfileContributionEventCandidate): void {
        if (!window.records.length) return;
        const presented = presentCommitmentGroups(window.records, null);
        const selected = presented.groups!;
        sections.push({count: selected.length, ...(event ? {title: event.title, startDate: event.startDate} : {})});
        groups.push(...selected);
        records.push(...presented.records);
    }

    /** Seal only the exact next position after all retained and admitted sections have been composed. */
    function page(next?: ContributionEventPagePosition): NormalizedPermissionOwnContributionPageContract {
        return {scope: 'own-current-sources', sections, groups, records, nextCursor: next ? encodeEventCursor(next, scope) : null};
    }

    if (placement) {
        const byEvent = new Map<string, ProfileContributionEventCandidate[]>();
        for (const candidate of candidates) {
            requireSource(isUuidIdentity(candidate.id) && typeof candidate.title === 'string' && parseCivilDate(candidate.startDate));
            const id = uuidKey(candidate.id);
            const existing = byEvent.get(id);
            if (existing) existing.push(candidate);
            else byEvent.set(id, [candidate]);
        }
        const ordered = [...byEvent].sort(([leftId, [left]], [rightId, [right]]) =>
            left!.startDate.localeCompare(right!.startDate) || leftId.localeCompare(rightId));
        for (const [id, matches] of ordered) {
            const exactFamilies = families.filter(kind => matches.some(candidate =>
                (candidate.kind === 'finance' ? candidate.kind : groupedFamily(candidate.kind)) === kind));
            const continuing = sameUuid(initial?.event?.id, id) ? initial?.position : undefined;
            const remainingFamilies = continuing ? exactFamilies.filter(kind => families.indexOf(kind) >= families.indexOf(continuing.kind)) : exactFamilies;
            if (!remainingFamilies.length) continue;
            const position = continuing && remainingFamilies.includes(continuing.kind) ? continuing : {kind: remainingFamilies[0]!};
            const selected = matches[0]!;
            const anchor = {id, startDate: selected.startDate};
            if (records.length === contributionPageSize) return page({event: anchor, position});
            const window = await groupedCommitmentWindow(manager, recipient, event, position, remainingFamilies,
                {...filter, eventPlacement: {source: placement, eventId: id}}, contributionPageSize - records.length, locale);
            append(window, selected);
            if (window.next) return page({event: anchor, position: window.next});
        }
    }
    const fallback = await groupedCommitmentWindow(manager, recipient, event, initial?.event === null ? initial.position : {kind: families[0]!},
        families, placement ? {...filter, eventPlacement: {source: placement, eventId: null}} : filter,
        contributionPageSize - records.length, locale);
    append(fallback);
    return page(fallback.next ? {event: null, position: fallback.next} : undefined);
}

/** Merge offer and passenger source keys into their existing Drivers entity family. */
function groupedFamily(kind: ProfileContributionPosition['kind']): ContributionPagePosition['kind'] {
    return kind === 'drivers-offer' || kind === 'drivers-passenger' ? 'drivers' : kind;
}

/** Group by an actual containing entity before redacting its protected navigation and owner context. */
function presentCommitmentGroups(records: PermissionOwnContributions['records'], nextCursor: string | null): NormalizedPermissionOwnContributionPageContract {
    const groups = new Map<string, PreparedCommitmentGroup>();
    for (const record of records) {
        const finance = 'pool' in record;
        const type = finance ? 'finance' : contributionFamilyTypes[record.kind === 'event-registration' ? 'registrations'
            : record.kind === 'activity-assignment' ? 'activity' : record.kind === 'packing-assignment' ? 'packing' : record.kind];
        const key = finance ? `finance:${uuidKey(record.pool.id)}` : contributionResourceKey(record.resource.resourceType, record.resource.resourceId);
        let collection = groups.get(key);
        if (!collection) {
            collection = {group: {title: finance ? record.pool.name : record.title, type, count: 0,
                ...(finance ? {eventTitle: record.title} : {})}, records: []};
            groups.set(key, collection);
        }
        const retained = presentPermissionContributionRecord(record, true);
        const {description: _description, ...context} = retained.context;
        collection.records.push({...retained, context: {...context, ownerName: null}});
        collection.group.count++;
    }
    const collections = [...groups.values()];
    return {scope: 'own-current-sources', groups: collections.map(row => row.group), records: collections.flatMap(row => row.records), nextCursor};
}

/** Continue from real dated commitments into bounded unscheduled entity groups on the same private Schedule. */
async function readScheduledOwnContributionPage(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    scheduledFrom: string, allRecordsScope: string, cursor: string | undefined,
    filter: ProfileContributionPageFilter & Pick<NormalizedPermissionOwnContributionQueryContract, 'type'>,
    locale?: string): Promise<NormalizedPermissionOwnContributionPageContract> {
    const scope = JSON.stringify(['scheduled-own-contributions', allRecordsScope, scheduledFrom]);
    const undatedFamilies = (['packing', 'drivers', 'finance'] as const).filter(kind => !filter.type || kind === filter.type);
    const includeUndated = filter.archived !== undefined && filter.time !== 'timed' && undatedFamilies.length > 0;
    let current: ProfileScheduledCommitmentPagePosition | undefined;
    if (cursor) {
        try {
            current = filter.archived ? decodeEventCursor<ProfileScheduledCommitmentPagePosition>(cursor, scope)
                : {phase: 'dated', after: decodeEventCursor<ProfileScheduledContributionPosition>(cursor, scope)};
        }
        catch { throw new ApiProblem('VALIDATION_FAILED'); }
        if (current.phase === 'undated') {
            const source = current.position.kind;
            if (!includeUndated || !undatedFamilies.some(kind => kind === source)) throw new ApiProblem('VALIDATION_FAILED');
        }
    }

    // Fill the page with valid dates first. Do not seek undated sources while a later dated record remains.
    const dated: ProfileScheduledContributionWindow = current?.phase === 'undated' ? {records: []}
        : await readDatedOwnCommitments(manager, recipient, event, scheduledFrom, current?.after, filter);
    const result: NormalizedPermissionOwnContributionPageContract = {scope: 'own-current-sources', records: dated.records, nextCursor: null};
    if (dated.next) {
        result.nextCursor = encodeEventCursor(filter.archived ? {phase: 'dated', after: dated.next} : dated.next, scope);
        return result;
    }
    if (!includeUndated) return result;

    // Ask for only the unfilled page capacity. At an exact dated boundary the grouped seek probes one actual successor.
    const first = current?.phase === 'undated' ? current.position : {kind: undatedFamilies[0]!};
    const window = await groupedCommitmentWindow(manager, recipient, event, first, undatedFamilies,
        {...filter, groupBy: 'entity'}, contributionPageSize - dated.records.length, locale);
    const undated = presentCommitmentGroups(window.records, null);
    return {...result, records: [...result.records, ...undated.records], unscheduledGroups: undated.groups,
        nextCursor: window.next ? encodeEventCursor({phase: 'undated', position: window.next}, scope) : null};
}

/** Merge the bounded chronological keys and hydrate only their exact records on the same actor snapshot. */
async function readDatedOwnCommitments(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    scheduledFrom: string, after: ProfileScheduledContributionPosition | undefined,
    filter: ProfileContributionPageFilter & Pick<NormalizedPermissionOwnContributionQueryContract, 'type'>): Promise<ProfileScheduledContributionWindow> {
    const subject = recipient.profileId!;

    // Read at most one page plus a lookahead from each family before hydrating any details.
    const registrations = !filter.type || filter.type === 'event' ? await getProfileScheduledContributionRows(manager, subject, event, 'registrations',
        scheduledFrom, after, contributionPageSize + 1, filter) : [];
    const activity = !filter.type || filter.type === 'activity' ? await getProfileScheduledContributionRows(manager, subject, event, 'activity',
        scheduledFrom, after, contributionPageSize + 1, filter) : [];
    const candidates = [...scheduledPositions(registrations, 'registrations'), ...scheduledPositions(activity, 'activity')]
        .sort(compareScheduledPositions);
    const selected = candidates.slice(0, contributionPageSize);

    // Reuse the existing precise graph reads and qualification on just the merged page's identities.
    const activitySources = await getProfileContributionSources(manager, subject, event, undefined,
        {kind: 'activity', ids: selected.filter(row => row.kind === 'activity').map(row => row.id)});
    const registrationSources = await getProfileContributionSources(manager, subject, event, undefined,
        {kind: 'registrations', ids: selected.filter(row => row.kind === 'registrations').map(row => row.id)});
    const {records} = await preparePermissionContributionRecords(manager, subject,
        {...activitySources, registrations: registrationSources.registrations}, recipient);
    const lookup = new Map(records.map(record => [record.kind + ':' + record.sourceId, record]));

    /** Return the actual qualified record in the original bounded schedule order. */
    function presentSelected(row: ProfileScheduledContributionPosition): NormalizedPermissionContributionRecordContract {
        const kind = row.kind === 'activity' ? 'activity-assignment' : 'event-registration';
        const record = lookup.get(kind + ':' + row.id);
        requireSource(record);
        return presentPermissionContributionRecord(record, true);
    }

    return {records: selected.map(presentSelected), next: candidates.length > contributionPageSize ? selected.at(-1) : undefined};
}

/** Refuse unusable source facts before producing a filtered window or cursor. */
function scheduledPositions(rows: readonly ProfileScheduledContributionRow[], kind: ProfileScheduledContributionPosition['kind']):
    ProfileScheduledContributionPosition[] {
    return rows.map(function position(row) {
        const id = Number(row.id);
        const timeOrder = Number(row.timeOrder);
        requireSource(row.day && parseCivilDate(row.day) && Number.isSafeInteger(id) && id > 0 && Number.isSafeInteger(timeOrder));
        return {kind, day: row.day, timeOrder, id};
    });
}

/** Match both SQL seeks: by day, attendance before Activity, then time and exact source. */
function compareScheduledPositions(first: ProfileScheduledContributionPosition, second: ProfileScheduledContributionPosition): number {
    return first.day.localeCompare(second.day) || Number(first.kind === 'activity') - Number(second.kind === 'activity')
        || first.timeOrder - second.timeOrder || first.id - second.id;
}

/** Select a single exact family window on the admitted snapshot before composing its fields. */
async function readContributionWindow(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    position: ContributionPagePosition, filter: ProfileContributionPageFilter, locale?: string,
    maximum = contributionPageSize): Promise<PermissionOwnContributionWindow> {
    const subject = recipient.profileId!;
    if (position.kind === 'drivers') return readGroupedDriversWindow(manager, recipient, event, position.after, maximum, filter);
    if (position.kind === 'finance') {
        const page = await readPermissionGroupedFinancePage(manager, subject, event, position.after, maximum, filter, locale);
        return {records: await contextualizeFinancePage(manager, recipient, page.records),
            next: page.next ? {kind: 'finance', after: page.next} : undefined};
    }
    if (position.kind === 'invoices') {
        const page = await readPermissionContributionInvoicePage(manager, subject, event, position.after ?? 0, maximum, filter, position.root);
        return {records: await contextualizeFinancePage(manager, recipient, page.records),
            next: page.next === null ? undefined : {kind: 'invoices', after: page.next, root: filter.groupBy ? page.records.at(-1)?.record.pool.id : undefined}};
    }
    if (position.kind === 'settlement') {
        const page = await readPermissionContributionSettlementPage(manager, subject, event, position.after, maximum, filter, locale);
        return {records: await contextualizeFinancePage(manager, recipient, page.records),
            next: page.next === null ? undefined : {kind: 'settlement', after: page.next}};
    }

    // Seek by contribution identity before hydrating details; saved passenger rows need their own numeric page keys.
    const keys = await getProfileContributionSourceKeys(manager, subject, event, position, maximum + 1, filter);
    const selected = keys.slice(0, maximum).map(key => key.id);
    const records = await hydrateContributionFamily(manager, recipient, event, position.kind, selected);
    const last = selected.at(-1);
    const root = filter.groupBy ? keys[maximum - 1]?.rootId : undefined;
    const next = keys.length <= maximum ? undefined : position.kind === 'drivers-offer' ? {kind: position.kind, after: String(last), root} as const
        : {kind: position.kind, after: Number(last), root} as const;
    return {records, next};
}

/** Hydrate only the merged page's exact keys, preserving the selected source order. */
async function hydrateContributionFamily(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    family: ProfileContributionPosition['kind'], selected: readonly (string | number)[]): Promise<PermissionOwnContributionComponent['records']> {
    if (!selected.length) return [];
    const subject = recipient.profileId!;
    const sources = await getProfileContributionSources(manager, subject, event, undefined, {kind: family, ids: selected});
    const {records} = await preparePermissionContributionRecords(manager, subject, sources, recipient);
    const kind = family === 'registrations' ? 'event-registration' : family === 'activity' ? 'activity-assignment'
        : family === 'packing' ? 'packing-assignment' : family;
    const byId = new Map(records.filter(record => record.kind === kind)
        .map(record => [contributionSourceKey(record.kind, record.sourceId), record]));
    return selected.map(id => {
        const record = byId.get(contributionSourceKey(kind, id));
        requireSource(record);
        return record;
    });
}

/** Join the two Drivers source streams by exact list before hydrating the bounded page. */
async function readGroupedDriversWindow(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    after: ProfileGroupedDriversPosition | undefined, maximum: number, filter: ProfileContributionPageFilter): Promise<PermissionOwnContributionWindow> {
    const subject = recipient.profileId!;
    const offers = await getProfileContributionSourceKeys(manager, subject, event, {kind: 'drivers-offer',
        ...(after?.kind === 'drivers-offer' ? {root: after.rootId, after: after.id} : {})}, maximum + 1, filter,
    after?.kind === 'drivers-passenger' ? {rootId: after.rootId, inclusive: false} : undefined);
    const places = await getProfileContributionSourceKeys(manager, subject, event, {kind: 'drivers-passenger',
        ...(after?.kind === 'drivers-passenger' ? {root: after.rootId, after: after.id} : {})}, maximum + 1, filter,
    after?.kind === 'drivers-offer' ? {rootId: after.rootId, inclusive: true} : undefined);
    const candidates: ProfileGroupedDriversPosition[] = [
        ...offers.map(row => ({kind: 'drivers-offer' as const, rootId: uuidKey(row.rootId!), id: String(row.id)})),
        ...places.map(row => ({kind: 'drivers-passenger' as const, rootId: uuidKey(row.rootId!), id: Number(row.id)})),
    ];
    candidates.sort(compareDriversPositions);
    const selected = candidates.slice(0, maximum);
    const offered = await hydrateContributionFamily(manager, recipient, event, 'drivers-offer',
        selected.filter(row => row.kind === 'drivers-offer').map(row => row.id));
    const joined = await hydrateContributionFamily(manager, recipient, event, 'drivers-passenger',
        selected.filter(row => row.kind === 'drivers-passenger').map(row => row.id));
    const records = new Map([...offered, ...joined].map(record => [contributionSourceKey(record.kind, record.sourceId), record]));
    return {records: selected.map(row => {
        const record = records.get(contributionSourceKey(row.kind, row.id));
        requireSource(record && sameUuid(record.resource.resourceId, row.rootId));
        return record;
    }), next: candidates.length > maximum ? {kind: 'drivers', after: selected.at(-1)!} : undefined};
}

/** Compare Drivers offer UUID aliases by their logical identity and numeric row keys exactly. */
function contributionSourceKey(kind: PermissionOwnContribution['kind'], id: string | number): string {
    return `${kind}:${kind === 'drivers-offer' ? uuidKey(String(id)) : id}`;
}

/** Preserve the two SQL seek orders within the combined containing Drivers list order. */
function compareDriversPositions(first: ProfileGroupedDriversPosition, second: ProfileGroupedDriversPosition): number {
    const root = first.rootId.localeCompare(second.rootId);
    if (root) return root;
    if (first.kind === 'drivers-offer' && second.kind === 'drivers-offer') return first.id.localeCompare(second.id);
    if (first.kind === 'drivers-passenger' && second.kind === 'drivers-passenger') return first.id - second.id;
    return first.kind === 'drivers-offer' ? -1 : 1;
}

/** Attach the selected finance records to the same independent Event context used by the own reader. */
async function contextualizeFinancePage(manager: EntityManager, recipient: PermissionRecipient, selected: readonly SelectedFinanceContribution[]):
    Promise<PermissionOwnContributions['records']> {
    if (!selected.length) return [];
    const roots = [...new Map(selected.map(row => [uuidKey(row.event.id), row.event])).values()];
    const prepared = await getPreparedPermissionBatchOnManager(manager, recipient,
        roots.map(resource => ({resourceType: 'event', resourceId: resource.id})));
    if (prepared.status !== 'complete') throw new APIError('Contribution permission source unavailable', {}, 503);
    const masks = new Map(roots.map((resource, index) => [uuidKey(resource.id), prepared.policies[index]]));
    return selected.map(({event, record}) => {
        validateRoot(event, event.id);
        const mask = masks.get(uuidKey(event.id));
        requireSource(mask);
        return {...contributionContext('event', event, mask), ...record};
    });
}

/**
 * Select display fields from one already admitted contribution for self views and consequence review.
 * The caller owns its viewer/subject admission. Other reviewers supply independently authorized information
 * pairs and counterpart limits. Private contribution and proof handles never enter this display shape.
 */
export function presentPermissionContributionContent(record: PermissionOwnContributions['records'][number], own: boolean,
    allowedPairs: readonly PermissionPair[] = [], passengers?: readonly string[]): NormalizedPermissionReviewContributionContentContract {
    if (record.kind === 'packing-assignment') return {kind: record.kind,
        item: {itemTitle: record.itemTitle, itemDescription: record.itemDescription}};
    if (record.kind === 'drivers-offer') return {kind: record.kind,
        item: {itemTitle: record.itemTitle, itemDescription: record.itemDescription}, capacity: record.capacity, passengers: [...(passengers ?? record.passengers)]};
    if (record.kind === 'drivers-passenger') return {kind: record.kind,
        item: {itemTitle: record.itemTitle, itemDescription: record.itemDescription}, driver: record.driver};
    if (record.kind === 'activity-assignment') return {kind: record.kind,
        item: {itemTitle: record.itemTitle, itemDescription: record.itemDescription}, day: record.day, startTime: record.startTime,
        endTime: record.endTime, roles: record.roles.filter(({title}) => title !== 'default').map(role => ({...role})),
        ...(record.sharedText ? {sharedText: record.sharedText.map(field => ({...field}))} : {})};

    // A registration's retained own details survive independently denied attendance or dietary information.
    if (record.kind === 'event-registration') return {kind: record.kind, startDate: record.startDate,
        endDate: record.endDate, location: record.location,
        ...(own || allowedPairs.some(pair => pair.capability === 'event.attendance.read' && pair.responsibility === 'use')
            ? {arrivalDate: record.arrivalDate, departureDate: record.departureDate} : {}),
        ...(own || allowedPairs.some(pair => pair.capability === 'event.dietary.read' && pair.responsibility === 'use')
            ? {dietary: record.dietary.map(choice => ({...choice}))} : {})};

    // Only the existing finance presentation and proof availability leave this projection.
    if (record.kind === 'own-invoice') {
        const {proof, ...invoice} = record.invoice;
        return {kind: record.kind, pool: {...record.pool}, invoice: {...invoice, hasProof: proof !== null}};
    }
    return {kind: record.kind, pool: {...record.pool}, membership: record.membership ? {...record.membership} : null,
        allocation: record.allocation ? {...record.allocation} : null, adjustments: record.adjustments.map(row => ({...row})),
        coverageKnown: record.coverageKnown, settledShareNotice: record.settledShareNotice ? {...record.settledShareNotice} : null,
        coveredBy: record.coveredBy ? {...record.coveredBy} : null,
        payer: record.payer ? {share: {...record.payer.share}, components: record.payer.components.map(row => ({...row}))} : null};
}

/** Project only an actual participant, slot-owner or Driver counterpart that the current viewer may identify. */
export function permissionContributionVisibility(record: PermissionOwnContributions['records'][number], subjectId: string,
    sources: ProfileContributionSources, read: PermissionReadContext, visibleParticipant: boolean): PermissionContributionReviewVisibility {
    const viewer = read.recipient.profileId;
    const roster = read.allowedPairs.some(pair => pair.capability === 'participants.read' && pair.responsibility === 'use');
    let all = roster;
    let additional: readonly string[] = [];
    let passengers: readonly string[] | undefined;
    if (record.kind === 'packing-assignment') {
        const assignment = sources.packing.find(row => row.id === record.sourceId);
        requireSource(assignment);
        if (assignment.item.requiredByAll) return {visible: false};
    } else if (record.kind === 'event-registration') return {visible: visibleParticipant};
    else if (record.kind === 'activity-assignment') {
        const assignment = sources.activity.find(row => row.id === record.sourceId);
        requireSource(assignment);
        all ||= sameUuid(assignment.item.profileId, viewer);
    } else if (record.kind === 'drivers-offer' || record.kind === 'drivers-passenger') {
        const itemId = record.kind === 'drivers-offer' ? record.sourceId : record.itemId;
        const item = sources.drivers.find(row => sameUuid(row.id, itemId));
        requireSource(item);
        additional = permissionDriversCounterparts(viewer, item.profileId, item.assignments.map(row => row.profileId));
        if (record.kind === 'drivers-offer') passengers = projectPermissionParticipants(item.assignments.map(row => ({
            profileId: row.profileId, value: row.profile.name})), viewer, roster, additional).rows;
    }
    const visible = projectPermissionParticipants([{profileId: subjectId, value: true}], viewer, all, additional).rows.length > 0;
    return {visible, ...(passengers ? {passengers} : {})};
}

/** Deliver admitted context and source details while keeping ordinary navigation and proof separate. */
export function presentPermissionContributionRecord(record: PermissionOwnContributions['records'][number], own: boolean,
    pairs: readonly PermissionPair[] = [], passengers?: readonly string[]): NormalizedPermissionContributionRecordContract {
    const content = presentPermissionContributionContent(record, own, pairs, passengers);
    if (!own && content.kind === 'own-invoice') {
        content.invoice = {...content.invoice, proofOriginalName: null, hasProof: false};
    }
    return {context: {title: record.title, ownerName: record.owner?.name ?? null, mayOpen: record.mayOpen,
        ...(record.mayOpen ? {resource: {...record.resource}} : {}),
        ...(Object.hasOwn(record, 'description') ? {description: record.description} : {})}, content};
}

/**
 * Inspect a selected current Event registration and its disclosable saved commitments. The held
 * actor snapshot rechecks ordinary Event Read, coordinator Use and the Event's contextual identity
 * rule before selecting one actual row. The supplied registration selects the subject. The current
 * coordinator remains the viewer for every source projection and independent Finance admission.
 */
export function readPermissionParticipantContributions(admission: ApiSessionAdmissionEvidence, eventId: string,
    registrationId: number, locale?: string): Promise<NormalizedPermissionParticipantContributionsContract> {
    const event = canonicalUuid(eventId);
    return withPermissionOperationActorRead(admission, async function inspect(manager, recipient) {
        const parent = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: event}, recipient);
        const access = eventInformationAccess(capability => permissionReadAllows(parent, {capability, responsibility: 'use'}));
        if (!permissionOperationAllowed(parent, 'assignments.others.manage') || !hasCompleteEventPeopleAccess(access)) {
            throw new ApiProblem('FORBIDDEN');
        }

        // Missing and foreign rows share the exact rejection before any subject projection.
        const registration = await getEventContributionRegistration(manager, parent.resource.resourceId, registrationId);
        if (!registration) throw new ApiProblem('NOT_FOUND');
        requireSource(isUuidIdentity(registration.profileId) && sameUuid(registration.profile?.id, registration.profileId));
        const references = await getProfileContributionResourceReferences(manager, registration.profileId, parent.resource.resourceId);
        const masks = await contributionMasks(manager, recipient, references);
        const allowed = references.filter(reference => {
            const mask = masks.get(contributionResourceKey(reference.resourceType, reference.resourceId));
            requireSource(mask);
            return preparedPermissionsAllow(mask, [{capability: 'resource.read', responsibility: 'use'}]);
        });
        const sources = await getProfileContributionSources(manager, registration.profileId, parent.resource.resourceId, allowed,
            {kind: 'participant', registrationId});
        const selected = sources.registrations[0];
        requireSource(selected?.id === registrationId && sources.registrations.length === 1);
        const {records: facts} = await preparePermissionContributionRecords(manager, registration.profileId, sources, recipient, masks);
        const records = projectParticipantSources(recipient, registration.profileId, sources, facts, masks);

        // The organizer's own current Event rights qualify Finance independently of the inspected Profile.
        if (!permissionEventFinanceOrganizerAllowed(parent)) {
            return {scope: 'event-participant', coverage: 'limited', records};
        }
        const eventContext = facts.find(record => record.kind === 'event-registration' && record.sourceId === registrationId);
        requireSource(eventContext);
        const finance = await readPermissionFinanceContributions(manager, selected, locale);
        records.push(...finance.map(record => presentPermissionContributionRecord({...eventContext, ...record}, false)));
        return {scope: 'event-participant', coverage: 'limited', records};
    }, 'snapshot');
}

/** Apply current independent viewer masks and source relationships to the selected person's actual records. */
function projectParticipantSources(recipient: PermissionRecipient, subjectId: string, sources: ProfileContributionSources,
    facts: readonly PermissionOwnContribution[], masks: ReadonlyMap<string, PreparedPermissionMask>): NormalizedPermissionContributionRecordContract[] {

    // Ordinary Open admits the root, then the actual viewer's roster and field gates select the row content.
    return facts.flatMap(record => {
        if (!record.mayOpen) return [];

        // Reuse this same viewer's held masks by source root without consulting the selected subject's rights.
        const mask = masks.get(contributionResourceKey(record.resource.resourceType, record.resource.resourceId));
        requireSource(mask);
        const allowedPairs = getPermissionPairs(record.resource.resourceType).filter(pair => preparedPermissionsAllow(mask, [pair]));
        const visibility = permissionContributionVisibility(record, subjectId, sources,
            {resource: record.resource, recipient, allowedPairs}, true);
        return visibility.visible ? [presentPermissionContributionRecord(record, false, allowedPairs, visibility.passengers)] : [];
    });
}

/**
 * Prepare private subject records on the caller's held manager from actual validated source relationships.
 * The current own-reader calls this after control admission; review uses separately discovered subject
 * facts and must independently limit its actual viewer's projection. This function supplies no viewer
 * authority, controller impersonation, Session, notice side effect or ordinary page admission.
 */
export async function preparePermissionSubjectContributionSet(manager: EntityManager, recipient: PermissionRecipient,
    sources: ProfileContributionSources, locale?: string): Promise<PermissionOwnContributions> {
    if (recipient.profileId === null) throw new APIError('A controlled Profile is required', {}, 401);
    const component = await preparePermissionContributionRecords(manager, recipient.profileId, sources, recipient);
    const records: PermissionOwnContributions['records'][number][] = [...component.records];
    for (const registration of sources.registrations) {
        const context = component.records.find(row => row.kind === 'event-registration' && row.sourceId === registration.id);
        requireSource(context);
        const {resource, title, owner, mayOpen, description} = context;
        const financial = await readPermissionFinanceContributions(manager, registration, locale);
        records.push(...financial.map(row => ({resource, title, owner, mayOpen,
        ...(Object.hasOwn(context, 'description') ? {description} : {}), ...row})));
    }
    return {scope: 'own-current-sources', records};
}
