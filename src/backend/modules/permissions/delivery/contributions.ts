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
import type {NormalizedPermissionReviewContributionContentContract} from '../../../../types/shared/ApiSchemas';
import type {BaseEntity} from '../../database/entities/abstract/resources';
import type {ProfileContributionSources} from '../../../../types/server/UserTypes';
import type {PermissionOwnContributions} from '../../../../types/server/FinanceContributionTypes';
import type {
    PermissionOwnContribution, PermissionOwnContributionComponent, PermissionOwnContributionContext,
    PermissionRecipient, PermissionResourceReference, PreparedPermissionMask, SessionLike,
    PermissionContributionRootSource, PermissionContributionText, PermissionPair,
} from '../../../../types/server/PermissionTypes';

import {canonicalUuid, isUuidIdentity, sameUuid} from '../../../../common/lib/uuid';
import {getProfileContributionSources} from '../../database/services/UserService';
import {getActivityPlanTextFields} from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {withPermissionActorRead} from '../reading/reading';
import {getPreparedPermissionBatchOnManager} from '../evaluation/evaluator';
import {preparedPermissionsAllow} from '../evaluation/compilation';
import {readPermissionFinanceContributions} from '../../invoice/reading/contributions';
import {normalizePermissionResource} from '../../database/services/PermissionStorageService';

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
    source: ProfileContributionSources, recipient: PermissionRecipient): Promise<PermissionOwnContributionComponent> {
    const subject = canonicalUuid(subjectId);
    validatePermissionContributionSources(source, subject);
    const roots = new Map<string, PermissionContributionRootSource>();

    /** Reuse a resource key only for the same actual namespace, retaining one complete current mask per root. */
    function include(type: PermissionResourceReference['resourceType'], root: BaseEntity): void {
        const reference = {resourceType: type, resourceId: root.id};
        roots.set(`${type}:${root.id}`, {reference, root});
    }
    for (const row of source.packing) include('packing', row.entity);
    for (const row of source.drivers) include('drivers', row.entity);
    for (const row of source.activity) include('activity', row.entity);
    for (const row of source.registrations) include('event', row.event);
    const values = [...roots.values()];
    const prepared = await getPreparedPermissionBatchOnManager(manager, recipient, values.map(row => row.reference));
    if (prepared.status !== 'complete') throw new APIError('Contribution permission source unavailable', {}, 503);
    const masks = new Map(values.map((row, index) => [`${row.reference.resourceType}:${row.root.id}`, prepared.policies[index]!]));

    /** Require the already prepared matching mask; no point-cache fallback can authorize this component. */
    function mask(type: PermissionResourceReference['resourceType'], root: BaseEntity): PreparedPermissionMask {
        const value = masks.get(`${type}:${root.id}`);
        requireSource(value);
        return value;
    }

    /** Add only independent containing description/Open, preserving mandatory current title/owner identification. */
    function context(type: PermissionResourceReference['resourceType'], root: BaseEntity): PermissionOwnContributionContext {
        const current = mask(type, root);
        return {resource: {resourceType: type, resourceId: root.id}, title: root.title,
            owner: root.owner ? {name: root.owner.name} : null,
            mayOpen: preparedPermissionsAllow(current, [{capability: 'resource.read', responsibility: 'use'}]),
            ...(preparedPermissionsAllow(current, [{capability: 'description.read', responsibility: 'use'}])
                ? {description: root.description ?? null} : {})};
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
export function readPermissionOwnContributionComponent(session: SessionLike,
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
