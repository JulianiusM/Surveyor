/**
 * Composes saved nonfinancial own-contribution records independently of ordinary resource admission.
 * The existing actor snapshot owner rechecks current Profile control; actual assignment/offer/registration
 * relationships retain their full instructions even after ordinary Deny. Private DBAL graphs are checked
 * completely before projection. Fresh masks add only ordinary Open and independently permitted containing
 * description/shared text. This component performs no write, notice processing, finance calculation or
 * complete access-change assessment; coordinator/transfer receivers cannot borrow its own-reading basis.
 */

import type {EntityManager} from 'typeorm';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {NormalizedPermissionContributionRecordContract, NormalizedPermissionOwnContributionPageContract,
    NormalizedPermissionOwnContributionQueryContract, NormalizedPermissionParticipantContributionsContract,
    NormalizedPermissionReviewContributionContentContract} from '../../../../types/shared/ApiSchemas';
import type {BaseEntity} from '../../database/entities/abstract/resources';
import type {ProfileContributionSources} from '../../../../types/server/UserTypes';
import type {ContributionPagePosition, PermissionOwnContributionWindow, PermissionOwnContributions, SelectedFinanceContribution} from '../../../../types/server/FinanceContributionTypes';
import type {PermissionContributionReviewVisibility} from '../../../../types/server/PermissionReviewTypes';
import type {
    PermissionOwnContribution, PermissionOwnContributionComponent, PermissionOwnContributionContext,
    PermissionRecipient, PermissionResourceReference, PreparedPermissionMask, SessionLike,
    PermissionContributionText, PermissionPair, PermissionReadContext,
} from '../../../../types/server/PermissionTypes';

import {canonicalUuid, isUuidIdentity, sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {getProfileContributionResourceReferences, getProfileContributionSourceIds, getProfileContributionSources} from '../../database/services/UserService';
import {getEventContributionRegistration} from '../../database/services/EventService';
import {getActivityPlanTextFields} from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {
    permissionOperationAllowed, permissionReadAllows, readPermissionSourceContext,
    withPermissionActorRead, withPermissionOperationActorRead,
} from '../reading/reading';
import {getPreparedPermissionBatchOnManager} from '../evaluation/evaluator';
import {preparedPermissionsAllow} from '../evaluation/compilation';
import {readPermissionContributionInvoicePage, readPermissionContributionSettlementPage, readPermissionFinanceContributions} from '../../invoice/reading/contributions';
import {normalizePermissionResource} from '../../database/services/PermissionStorageService';
import {projectPermissionParticipants} from './information';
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
const contributionPageSize = 20;

/**
 * Read a bounded page of this stored Session's live own sources. Accepted cursor positions bind
 * the active Profile, account branch, Session and Event filter; each call rechecks current control.
 * Empty families are skipped, and each hydrated graph comes from only one selected family window.
 */
export function readPermissionOwnContributionPage(admission: ApiSessionAdmissionEvidence,
    input: NormalizedPermissionOwnContributionQueryContract, locale?: string): Promise<NormalizedPermissionOwnContributionPageContract> {
    const event = input.eventId === undefined ? undefined : canonicalUuid(input.eventId);
    const cursor = input.cursor;
    const sessionId = admission.sessionId;
    const generation = admission.identity.frontendContext;

    // Resolve any continuation only after checking current stored Session control on the same snapshot.
    return withPermissionActorRead(admission, async function read(manager, recipient) {
        if (!recipient.profileId) throw new ApiProblem('AUTH_REQUIRED');

        // Cache-independent identity and exact Event scope bind every private continuation.
        const scope = JSON.stringify(['own-contribution-v1', sessionId, generation, recipient.accountKind, recipient.profileId, event]);
        let position: ContributionPagePosition = {kind: 'packing'};
        if (cursor) {
            try { position = decodeEventCursor<ContributionPagePosition>(cursor, scope); }
            catch { throw new ApiProblem('VALIDATION_FAILED'); }
        }

        // Skip empty families without hydrating a second populated source window on this read.
        while (true) {
            const {records, next} = await readContributionWindow(manager, recipient, event, position, locale);
            const family = contributionFamilies[contributionFamilies.indexOf(position.kind) + 1];
            const continuation = next ?? (family ? {kind: family} as ContributionPagePosition : undefined);
            if (records.length || next || !continuation) {
                return {scope: 'own-current-sources', records: records.map(record => presentPermissionContributionRecord(record, true)),
                    nextCursor: continuation ? encodeEventCursor(continuation, scope) : null};
            }
            position = continuation;
        }
    }, 'snapshot');
}

/** Select a single exact family window on the admitted snapshot before composing its fields. */
async function readContributionWindow(manager: EntityManager, recipient: PermissionRecipient, event: string | undefined,
    position: ContributionPagePosition, locale?: string): Promise<PermissionOwnContributionWindow> {
    const subject = recipient.profileId!;
    if (position.kind === 'invoices') {
        const page = await readPermissionContributionInvoicePage(manager, subject, event, position.after ?? 0, contributionPageSize);
        return {records: await contextualizeFinancePage(manager, recipient, page.records),
            next: page.next === null ? undefined : {kind: 'invoices', after: page.next}};
    }
    if (position.kind === 'settlement') {
        const page = await readPermissionContributionSettlementPage(manager, subject, event, position.after, contributionPageSize, locale);
        return {records: await contextualizeFinancePage(manager, recipient, page.records),
            next: page.next === null ? undefined : {kind: 'settlement', after: page.next}};
    }

    // Seek by contribution identity before hydrating details; saved passenger rows need their own numeric page keys.
    const maximum = contributionPageSize;
    const ids = await getProfileContributionSourceIds(manager, subject, event, position, maximum + 1);
    const selected = ids.slice(0, maximum);
    if (!selected.length) return {records: []};
    const sources = await getProfileContributionSources(manager, subject, event, undefined, {kind: position.kind, ids: selected});
    const {records} = await preparePermissionContributionRecords(manager, subject, sources, recipient);
    const driverFamily = position.kind === 'drivers-offer' || position.kind === 'drivers-passenger';
    const drivers = driverFamily ? new Map(records.filter(record => record.kind === position.kind)
        .map(record => [position.kind === 'drivers-offer' ? uuidKey(String(record.sourceId)) : String(record.sourceId), record])) : undefined;
    const ordered = drivers ? selected.map(id => {
        const record = drivers.get(String(id));
        requireSource(record);
        return record;
    }) : records;
    const last = selected.at(-1);
    const next = ids.length <= maximum ? undefined : position.kind === 'drivers-offer' ? {kind: position.kind, after: String(last)} as const
        : {kind: position.kind, after: Number(last)} as const;
    return {records: ordered, next};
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
        endTime: record.endTime, roles: record.roles.map(role => ({...role})),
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
