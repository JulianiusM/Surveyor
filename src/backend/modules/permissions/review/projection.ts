/**
 * Projects private consequences for the actual current viewer, independently of each summarized subject.
 * Business, roster, own-record and finance contexts remain distinct. Coverage reflects the scope the
 * viewer can inspect. Internal winning sources never cross this boundary.
 */
import type {EntityManager} from 'typeorm';
import type {
    NormalizedPermissionReviewContextContract,
    NormalizedPermissionReviewPairContract,
    NormalizedPermissionReviewValueContract,
    NormalizedPermissionReviewRemedyContract, NormalizedPermissionReviewContributionContentContract,
    NormalizedPermissionReviewContributionActionContract,
} from '../../../../types/shared/ApiSchemas';
import type {
    PermissionAdministrationContext, PermissionAuthorityContext, PermissionPairResult, PermissionReadContext,
    PermissionResourceReference, PreparedPermissionMask,
    PermissionHistoricalDecision, PermissionPair, PermissionOwnContributionContext,
    PermissionSourceReference,
} from '../../../../types/server/PermissionTypes';
import type {PermissionOwnContributions, PermissionFinanceContribution, PermissionOwnInvoice} from '../../../../types/server/FinanceContributionTypes';
import type {
    PermissionLocalChangeAssessment, PermissionPreparedLocalSave, PermissionSubjectResourceChange,
    PermissionReviewRootHeader,
    PermissionProjectedLocalChange, PermissionReviewViewer, PermissionRegistrationContributionEffect,
    PermissionDirectedReviewEvidence, PermissionOrganizerRemovalProjection, PermissionReviewProjectionOptions,
} from '../../../../types/server/PermissionReviewTypes';
import type {ProfileContributionSources} from '../../../../types/server/ContributionTypes';
import {sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import {APIError} from '../../lib/errors';
import {getPermissionReviewRootHeaders} from '../../database/services/EntityLifecycleService';
import {getProfilesByIds} from '../../database/services/UserService';
import {getEventRegistrationForWrite} from '../../database/services/event/EventService';
import {readPermissionGroupPolicyOnManager} from '../../database/services/permissions/PermissionStorageService';
import {getPreparedPermissionBatchOnManager} from '../evaluation/evaluator';
import {preparedPermissionsAllow} from '../evaluation/compilation';
import {getPermissionPairs} from '../catalogue/catalogue';
import {explainPermissionResult} from '../evaluation/evaluation';
import {samePermissionPair} from '../evaluation/resolution';
import {qualifiesPermissionInspection, qualifiesPermissionMaintenance, loadPermissionAuthority, permissionAuthorityAllows} from '../management/administration';
import {PERMISSION_MAX_COMPILED_BYTES} from '../evaluation/compilation';
import {readCurrentPermissionDecisions} from '../management/policies';
import {permissionContributionVisibility, preparePermissionContributionRecords, presentPermissionContributionContent} from '../delivery/contributions';
import {permissionEventFinanceOrganizerAllowed, permissionEventFinanceParticipantRegistration} from '../../invoice/authority';
import {preparePermissionPackingContent, preparePermissionDriversContent} from '../../lists/reading';
import {preparePermissionActivityContent} from '../../activity/reading/reading';
import {loadPermissionEventInformationSource, projectEventInformation} from '../../event/reading/reading';
import {permissionOperationAllowed, readPermissionSourceContext} from '../reading/reading';
import {permissionListItemCapabilities} from '../../lists/management/actions';
import {maySetPermissionActivitySelfAssignment} from '../../activity/management/actions';
import {eventRegistrationDetailsAvailable, mayCancelEventRegistration} from '../../event/participation/registrationDeadline';

/** Keep typed root identity separate from any delivered identifier or referral. */
function key(reference: PermissionResourceReference): string { return `${reference.resourceType}:${uuidKey(reference.resourceId)}`; }

/** Surviving sources matter even when an effective Allow remains Allow after this intended edit. */
export function permissionReviewPairChanged(before: PermissionPairResult | null, proposed: PermissionPairResult): boolean {
    if (!before) return proposed.effectiveValue === 'allow';

    const previous = new Set(before.winners.map(sourceIdentity));
    const next = new Set(proposed.winners.map(sourceIdentity));
    return before.effectiveValue !== proposed.effectiveValue || before.protectedOwner !== proposed.protectedOwner
        || previous.size !== next.size || [...previous].some(source => !next.has(source));
}

/** Compare logical source identities as a set; query/proposed-package ordering conveys no permission change. */
function sourceIdentity(source: PermissionSourceReference): string {
    const policy = source.policy;
    return JSON.stringify([source.origin, source.resource.resourceType, uuidKey(source.resource.resourceId), source.position,
        source.inheritance, policy.kind, policy.kind === 'personal' ? uuidKey(policy.profileId)
            : policy.kind === 'group' ? uuidKey(policy.groupId) : policy.kind === 'audience' ? policy.audience : null]);
}

/** Represent a winning Deny only when it comes from the exact Personal setting already in this review. */
function reviewedPersonalDenial(result: PermissionPairResult, resource?: PermissionResourceReference, profileId?: string): boolean {
    return resource !== undefined && profileId !== undefined && result.winningValue === 'deny'
        && result.winners.some(source => source.origin === 'local' && source.policy.kind === 'personal'
            && sameUuid(source.policy.profileId, profileId) && key(source.resource) === key(resource));
}

/** Use the limited explanation for unidentified sources and distinguish only independently admitted evidence. */
function value(result: PermissionPairResult, discloseOwner: boolean, resource?: PermissionResourceReference,
    editedProfileId?: string): NormalizedPermissionReviewValueContract {
    const explanation = explainPermissionResult(result);
    return {value: explanation.effectiveValue, attribution: 'limited',
        ...(reviewedPersonalDenial(result, resource, editedProfileId) ? {explicitDeny: true as const} : {}),
        ...(discloseOwner ? {protectedOwner: result.protectedOwner} : {})};
}

/** Select changed tuples and explicitly edited named pairs without exposing internal winning sources. */
function changes(change: PermissionSubjectResourceChange, discloseOwner: boolean,
    edited?: ReadonlySet<string>, separatelyReviewed?: ReadonlySet<string>, editedProfileId?: string): NormalizedPermissionReviewPairContract[] {
    if (!change.proposed) {

        // Detachment ends the subject's controlled access without inventing an anonymous Profile.
        return (change.before ?? []).filter(before => before.effectiveValue === 'allow').map(before => ({
            pair: {capability: before.capability, responsibility: before.responsibility},
            before: value(before, discloseOwner), proposed: {value: 'unavailable', attribution: 'limited'},
        }));
    }
    if (!change.before) {

        // A previously detached Profile had no controlled outcome. Present pairs with newly effective access.
        return change.proposed.filter(proposed => permissionReviewPairChanged(null, proposed)).map(proposed => ({
            pair: {capability: proposed.capability, responsibility: proposed.responsibility},
            before: {value: 'unavailable', attribution: 'limited'}, proposed: value(proposed, discloseOwner),
        }));
    }
    const proposedPairs = change.proposed;
    return change.before.flatMap((before, index) => {

        // Both arrays came from the same complete requested tuple list; never pair unrelated positional results.
        const proposed = proposedPairs[index];
        if (!proposed || before.capability !== proposed.capability || before.responsibility !== proposed.responsibility) {
            throw new APIError('Contribution comparison source unavailable', {}, 503);
        }
        const pairKey = permissionPairKey(before.capability, before.responsibility);
        const named = edited?.has(pairKey) ? editedProfileId : undefined;
        return named !== undefined || separatelyReviewed?.has(pairKey) || permissionReviewPairChanged(before, proposed)
            ? [{pair: {capability: before.capability, responsibility: before.responsibility},
            before: value(before, discloseOwner, change.resource, named), proposed: value(proposed, discloseOwner, change.resource, named)}] : [];
    });
}

/** A permission edit changes whether the person can open the page only when ordinary Use changes. */
function changesOrdinaryEntry({pair, before, proposed}: NormalizedPermissionReviewPairContract): boolean {
    return pair.capability === 'resource.read' && pair.responsibility === 'use' && before.value !== proposed.value;
}

/** Group-policy effects can identify roster membership even when their cause label is omitted. */
function mayDiscloseGroupEffects(context: PermissionAdministrationContext, plan: PermissionPreparedLocalSave): boolean {
    const carried: PermissionPair[] = [];
    const include = (cells: readonly PermissionHistoricalDecision[]) => carried.push(...readCurrentPermissionDecisions(context.resource.resourceType, cells));
    for (const effect of plan.policies) if (effect.target.kind === 'group') {
        const id = effect.target.groupId;
        include(context.access.groups.find(group => sameUuid(group.id, id))?.decisions ?? []);
        if (effect.operation === 'store') include(effect.prepared.canonical.cells);
    }
    for (const effect of plan.groups) {
        include(effect.group.decisions);
        if (effect.operation === 'create') include(effect.prepared.canonical.cells);
        else if (effect.operation === 'update' && effect.policy?.operation === 'store') include(effect.policy.prepared.canonical.cells);
    }
    return !plan.groups.length && !plan.policies.some(effect => effect.target.kind === 'group')
        || qualifiesPermissionMaintenance(context.authority, carried);
}

/** Check real self-service operations on this subject's already validated retained record. */
function availableRecordActions(record: PermissionOwnContributions['records'][number], sources: ProfileContributionSources,
    read: PermissionReadContext, now: number, registrationToEdit?: number): NormalizedPermissionReviewContributionActionContract['action'][] {
    if (record.kind === 'packing-assignment' || record.kind === 'drivers-passenger') {
        return permissionOperationAllowed(read, 'self.contribute')
            ? [record.kind === 'packing-assignment' ? 'packing-unassign' : 'drivers-leave'] : [];
    }
    if (record.kind === 'drivers-offer') {
        const item = sources.drivers.find(row => sameUuid(row.id, record.sourceId));
        if (!item) throw new APIError('Review offer source unavailable', {}, 503);
        return sameUuid(item.profileId, read.recipient.profileId) && permissionListItemCapabilities('drivers', read, item).removeItem
            ? ['drivers-remove-offer'] : [];
    }
    if (record.kind === 'activity-assignment') {
        const plan = sources.activity.find(row => row.id === record.sourceId)?.entity;
        if (!plan || !sameUuid(plan.id, record.resource.resourceId)) throw new APIError('Review Activity source unavailable', {}, 503);
        return maySetPermissionActivitySelfAssignment(plan, read, now) ? ['activity-leave'] : [];
    }
    if (record.kind === 'event-registration') {
        const event = sources.registrations.find(row => row.id === record.sourceId)?.event;
        if (!event || !sameUuid(event.id, record.resource.resourceId)) throw new APIError('Review Event source unavailable', {}, 503);

        // The writer selects the exact row independently of the latest attendance display. Cancellation covers the saved registrations.
        const actions: NormalizedPermissionReviewContributionActionContract['action'][] = [];
        if (record.sourceId === registrationToEdit && permissionOperationAllowed(read, 'self.contribute')) {
            const details = eventRegistrationDetailsAvailable(event, Boolean(event.bindingDeadline && Date.parse(event.bindingDeadline) < now));
            if (details.dates) actions.push('registration-dates');
            if (details.dietary) actions.push('registration-diet');
        }
        if (mayCancelEventRegistration(event, now)) actions.push('event-cancel-registration');
        return actions;
    }
    return [];
}

/** Compare each record's actual actions without treating a management or unrelated permission as a source change. */
function recordActionChanges(record: PermissionOwnContributions['records'][number], sources: ProfileContributionSources,
    before: PermissionReadContext, proposed: PermissionReadContext, now: number, registrationToEdit?: number):
    NormalizedPermissionReviewContributionActionContract[] {
    const current = availableRecordActions(record, sources, before, now, registrationToEdit);
    const future = availableRecordActions(record, sources, proposed, now, registrationToEdit);
    const changed = [...new Set([...current, ...future])].filter(action => current.includes(action) !== future.includes(action));
    if (record.kind === 'event-registration' && changed.some(action => action !== 'event-cancel-registration')
        && !changed.includes('event-cancel-registration')) changed.push('event-cancel-registration');
    return changed.map(action => ({action, before: current.includes(action), proposed: future.includes(action)}));
}

/** Offer only the current viewer's independently guarded source commands as remedies. */
function remedies(record: PermissionOwnContributions['records'][number], sources: ProfileContributionSources,
    read: PermissionReadContext, own: boolean, now: number): NormalizedPermissionReviewRemedyContract[] {
    if (!own) return [];
    const actions = availableRecordActions(record, sources, read, now);
    const resource = record.resource;
    if (record.kind === 'event-registration' && actions.includes('event-cancel-registration')) return [{operation: 'event-cancel-registration', resource}];
    if (record.kind === 'packing-assignment' && actions.includes('packing-unassign')) return [{operation: 'packing-unassign', resource, itemId: record.itemId}];
    if (record.kind === 'drivers-passenger' && actions.includes('drivers-leave')) return [{operation: 'drivers-leave', resource, itemId: record.itemId}];
    if (record.kind === 'drivers-offer' && actions.includes('drivers-remove-offer')) return [{operation: 'drivers-remove-offer', resource, itemId: record.sourceId}];
    if (record.kind === 'activity-assignment' && actions.includes('activity-leave')) return [{operation: 'activity-leave', resource, itemId: record.itemId}];
    return [];
}

/** Use the subject's evaluated ordinary grants without supplying any of those grants to the viewer. */
function subjectRead(resource: PermissionResourceReference, recipient: PermissionReadContext['recipient'],
    results: readonly PermissionPairResult[]): PermissionReadContext {
    return {resource, recipient, allowedPairs: results.filter(result => result.effectiveValue === 'allow')
        .map(({capability, responsibility}) => ({capability, responsibility}))};
}

/** Qualify finance projection with the actual Event context already held by the current review. */
function financialRecord(record: PermissionFinanceContribution, header: PermissionReviewRootHeader,
    displayed: NormalizedPermissionReviewContextContract): PermissionOwnContributionContext & PermissionFinanceContribution {
    return {...record, resource: header.resource, title: displayed.title,
        owner: header.ownerName === null ? null : {name: header.ownerName},
        mayOpen: displayed.mayOpen, ...(Object.hasOwn(displayed, 'description') ? {description: displayed.description} : {})};
}

/** Keep actual source IDs internal when a changed record would otherwise also appear as a surviving row. */
function replacesRecord(effect: PermissionRegistrationContributionEffect, record: PermissionOwnContributions['records'][number]): boolean {
    const source = effect.before;
    if (!source || source.kind !== record.kind || source.sourceId !== record.sourceId) return false;
    return !('pool' in source) || 'pool' in record && sameUuid(source.pool.id, record.pool.id);
}

/**
 * Present an exact source change after current-record visibility has qualified it. Proposed self-attendance
 * contains this actor's own submitted facts. The current registration presenter still owns attendance and diet filtering.
 */
function registrationEffectContent(value: NonNullable<PermissionRegistrationContributionEffect['before'] | PermissionRegistrationContributionEffect['proposed']>,
    header: PermissionReviewRootHeader, displayed: NormalizedPermissionReviewContextContract,
    read: PermissionReadContext, own: boolean): NormalizedPermissionReviewContributionContentContract {
    if ('pool' in value) return presentPermissionContributionContent(financialRecord(value, header, displayed), own, read.allowedPairs);
    if ('sourceId' in value) return presentPermissionContributionContent(value, own, read.allowedPairs);
    if (!own) throw new TypeError('New registration details require their current submitting Profile');
    return value;
}

/** Metadata-only Group updates do not change access or participation. */
export function hasGroupMutationReviewEffects(plan: PermissionPreparedLocalSave): boolean {
    return plan.groups.some(group => group.operation !== 'update' || group.members !== undefined || group.policy !== undefined);
}

/** Prove coverage from the admitted operation and current authority before consulting assessment results. */
function hasCompleteLocalCoverage(context: PermissionAuthorityContext, plan: PermissionPreparedLocalSave): boolean {
    if (plan.association) return false;

    // Metadata-only Group updates and empty Saves cannot change access. Inspect the prepared writes, not the discovered subjects.
    if (!plan.policies.length && !hasGroupMutationReviewEffects(plan)) {
        return true;
    }

    // A readable non-Event root and a solely self-directed policy edit bound every possible changed row to the viewer.
    // Staff access to a root does not establish coverage for other subjects, private cohorts or possible Event children.
    return plan.resource.resourceType !== 'event' && !plan.groups.length
        && plan.policies.every(effect => effect.target.kind === 'personal' && sameUuid(effect.target.profileId, context.recipient.profileId))
        && permissionAuthorityAllows(context.authority, {capability: 'resource.read', responsibility: 'use'});
}

/**
 * Prepare only current-viewer-admitted details after complete private assessment, never a filtered completeness claim.
 * Financial organizer qualification stays with its actual source owner; a subject's own basis is usable only by
 * the same currently controlled viewer. Receiver-only claims need no Access corpus for other people's names.
 * Optional directed evidence collects already-admitted material internally for this invocation only.
 */
export async function projectPermissionLocalChange(manager: EntityManager,
    context: PermissionAuthorityContext & Partial<Pick<PermissionAdministrationContext, 'access'>>,
    plan: PermissionPreparedLocalSave, assessment: PermissionLocalChangeAssessment,
    standaloneAssociation = false, directed?: PermissionDirectedReviewEvidence): Promise<PermissionProjectedLocalChange> {
    const access = context.access;

    // Only the qualified relationship workflow can review other subjects without a full Access context.
    if (standaloneAssociation && (access || !plan.association || plan.policies.length || plan.groups.length)) {
        throw new TypeError('Standalone association review requires an association-only plan');
    }
    if (!access && !standaloneAssociation && assessment.subjects.some(subject => !sameUuid(subject.profileId, context.recipient.profileId))) {
        throw new TypeError('Receiver-only review cannot project another Profile');
    }
    const local = access ? {context: {...context, access}, groupsVisible: mayDiscloseGroupEffects({...context, access}, plan)} : undefined;
    return projectPermissionChange(manager, context, assessment, {local, independentGroups: standaloneAssociation, directed,
        complete: hasCompleteLocalCoverage(context, plan)});
}

/**
 * Review a transfer or registration using only the viewer's current independent authority. No local Access
 * corpus or prospective control grants subject data. This operation's possible scope cannot be proven fully visible.
 */
export function projectPermissionControlChange(manager: EntityManager, viewer: PermissionReviewViewer,
    assessment: PermissionLocalChangeAssessment): Promise<PermissionProjectedLocalChange> {
    return projectPermissionChange(manager, viewer, assessment, {independentGroups: true});
}

/**
 * Review organizer removal on the current Event and qualify Finance once regardless of actual dependency rows.
 * The private authorization result also governs which finance evidence may require reconfirmation. Retained-own
 * records still follow their existing per-row qualification. This projection issues no mutation or new lock.
 */
export async function projectPermissionOrganizerRemoval(manager: EntityManager, context: PermissionAuthorityContext,
    assessment: PermissionLocalChangeAssessment): Promise<PermissionOrganizerRemovalProjection> {
    if (context.resource.resourceType !== 'event') throw new TypeError('Organizer removal review requires an Event');
    const eventId = uuidKey(context.resource.resourceId);
    const financeVisible = await mayDiscloseOrganizerFinance(manager, eventId, context);
    const report = await projectPermissionChange(manager, context, assessment, {independentGroups: true,
        organizerRemoval: {eventId, financeVisible}});
    return {report, financeVisible};
}

/** Check the same normalized organizer Finance authority used by its prepared view and exact contribution inspection. */
async function mayDiscloseOrganizerFinance(manager: EntityManager, eventId: string, viewer: PermissionReviewViewer): Promise<boolean> {
    try {
        const current = await readPermissionSourceContext(manager, {resourceType: 'event', resourceId: eventId}, viewer.recipient);
        return permissionEventFinanceOrganizerAllowed(current);
    } catch (error) {
        if (!(error instanceof APIError) || error.status !== 403) throw error;
        return false;
    }
}

/** Apply one shared current-viewer projection to actual admitted subject evidence. */
async function projectPermissionChange(manager: EntityManager, context: PermissionReviewViewer,
    assessment: PermissionLocalChangeAssessment, options: PermissionReviewProjectionOptions): Promise<PermissionProjectedLocalChange> {
    const {complete, directed, local, independentGroups, organizerRemoval} = options;
    const now = Date.now();
    const headers = new Map((await getPermissionReviewRootHeaders(manager, assessment.scope)).map(row => [key(row.resource), row]));
    const current = await getPreparedPermissionBatchOnManager(manager, context.recipient, assessment.scope);
    if (current.status !== 'complete') throw new APIError('Review viewer source unavailable', {}, 503);
    const masks = new Map(assessment.scope.map((reference, index) => [key(reference), current.policies[index]!]));
    const names = new Map((await getProfilesByIds(assessment.subjects.map(subject => subject.profileId), manager))
        .map(profile => [uuidKey(profile.id), profile.name]));
    const result: PermissionProjectedLocalChange = {status: complete ? 'no-affected-contributions' : 'limited',
        disclosure: complete ? 'complete' : 'limited', accessChanges: [], contributions: [],
        warnings: complete ? [] : ['disclosure-limited']};
    const groupsVisible = local?.groupsVisible ?? independentGroups;
    const finance = new Map<string, boolean>();
    const ownFinance = new Map<string, number | null>();
    const canonicalGroupCells = new Map<string, readonly PermissionPair[]>();
    const groupDisclosure = new Map<string, boolean>();

    // This action warning and cached Finance basis depend only on the admitted organizer action and its current authority.
    if (organizerRemoval) {
        finance.set(organizerRemoval.eventId, organizerRemoval.financeVisible);
        if (!organizerRemoval.financeVisible) result.warnings.push('registration-removal-finance');
    }

    /** Read only the matching complete current mask; a missing root cannot become a denied/empty report. */
    function mask(reference: PermissionResourceReference): PreparedPermissionMask {
        const selected = masks.get(key(reference));
        if (!selected) throw new APIError('Review viewer source unavailable', {}, 503);
        return selected;
    }

    /** Project the viewer's complete current grants for a held resource without evaluating a second snapshot. */
    function viewerRead(reference: PermissionResourceReference): PermissionReadContext {
        const selected = mask(reference);
        return {resource: reference, recipient: context.recipient,
            allowedPairs: getPermissionPairs(reference.resourceType).filter(pair => preparedPermissionsAllow(selected, [pair]))};
    }

    const visiblePeople = new Map<string, ReadonlySet<string>>();

    /** Names follow actual current source rows, never an information bit applied to private discovery's larger population. */
    async function visibleParticipants(reference: PermissionResourceReference): Promise<ReadonlySet<string>> {
        const scope = key(reference);
        const cached = visiblePeople.get(scope);
        if (cached) return cached;
        const read = viewerRead(reference);
        const ids = new Set<string>();
        if (reference.resourceType === 'packing' || reference.resourceType === 'drivers') {
            const {content} = await (reference.resourceType === 'packing' ? preparePermissionPackingContent : preparePermissionDriversContent)(manager, read);
            for (const item of content.items) for (const person of item.participants?.rows ?? []) ids.add(uuidKey(person.profileId));
        } else if (reference.resourceType === 'activity') {
            const {content} = await preparePermissionActivityContent(manager, read);
            for (const person of content.participants.rows) ids.add(uuidKey(person.profileId));
            for (const slot of content.slots) for (const person of slot.participants.rows) ids.add(uuidKey(person.profileId));
        } else if (reference.resourceType === 'event') {
            const information = projectEventInformation(await loadPermissionEventInformationSource(manager, reference.resourceId, context.recipient));
            for (const person of information.participants.rows) ids.add(uuidKey(person.profileId));
        }
        visiblePeople.set(scope, ids);
        return ids;
    }

    /** Existing finance admission owns organizer context; forbidden is nondisclosure, while source failures still refuse. */
    async function organizer(reference: PermissionResourceReference): Promise<boolean> {
        const id = uuidKey(reference.resourceId);
        if (finance.has(id)) return finance.get(id)!;
        const admitted = await mayDiscloseOrganizerFinance(manager, id, context);
        finance.set(id, admitted);
        return admitted;
    }

    /** Offer a finance action only for the same current participation row admitted by its original owner. */
    async function ownInvoiceRemedies(record: PermissionOwnInvoice):
        Promise<NormalizedPermissionReviewRemedyContract[]> {
        if (!record.canRetract && !record.canClose) return [];
        const eventId = uuidKey(record.resource.resourceId);

        // Cache only the admitted registration inside this held view. Ordinary denial removes the control.
        if (!ownFinance.has(eventId)) {
            const registration = await permissionEventFinanceParticipantRegistration(manager, viewerRead(record.resource));
            ownFinance.set(eventId, registration?.id ?? null);
        }
        if (ownFinance.get(eventId) !== record.registrationId) return [];
        return [{operation: record.canRetract ? 'invoice-retract' : 'invoice-close', resource: record.resource,
            poolId: record.pool.id, invoiceId: String(record.sourceId)}];
    }

    /** A Group winner can reveal membership through an access delta even with source labels omitted. */
    async function sourceGroupsVisible(change: PermissionSubjectResourceChange,
        visiblePairs?: readonly NormalizedPermissionReviewPairContract[], validateOtherWinners = false): Promise<boolean> {
        const compared = [...(change.before ?? []), ...(change.proposed ?? [])];
        let admitted = true;
        for (const pair of compared) {
            const reported = !visiblePairs || visiblePairs.some(row => samePermissionPair(pair, row.pair));
            if (!reported && !validateOtherWinners) continue;
            for (const source of pair.winners) {
                if (source.policy.kind !== 'group' || local && key(source.resource) === key(local.context.resource)) continue;
                const id = source.policy.groupId;
                const scope = `${key(source.resource)}:${uuidKey(id)}`;
                if (!canonicalGroupCells.has(scope)) {
                    try {
                        const group = await readPermissionGroupPolicyOnManager(manager, source.resource, id, PERMISSION_MAX_COMPILED_BYTES);
                        canonicalGroupCells.set(scope, readCurrentPermissionDecisions(source.resource.resourceType, group.canonical.cells));
                    }
                    catch (error) { throw new APIError('Review Group source unavailable', {}, 503, {cause: error}); }
                }

                // A named review validates upstream winners while qualifying disclosure only for the reported pairs.
                if (!reported) continue;
                if (!groupDisclosure.has(scope)) {
                    const authority = await loadPermissionAuthority(manager, source.resource, context.recipient);
                    groupDisclosure.set(scope, qualifiesPermissionMaintenance(authority, canonicalGroupCells.get(scope)!));
                }
                if (!groupDisclosure.get(scope)) {
                    if (!validateOtherWinners) return false;
                    admitted = false;
                }
            }
        }
        return admitted;
    }

    /** Identifying context is called only after this record/subject's actual context has been admitted. */
    function identifying(header: PermissionReviewRootHeader): NormalizedPermissionReviewContextContract {
        const selected = mask(header.resource);
        const mayOpen = preparedPermissionsAllow(selected, [{capability: 'resource.read', responsibility: 'use'}]);
        return {title: header.title, ownerName: header.ownerName, mayOpen, ...(mayOpen ? {resource: {...header.resource}} : {}),
            ...(preparedPermissionsAllow(selected, [{capability: 'description.read', responsibility: 'use'}]) ? {description: header.description} : {})};
    }

    for (const subject of assessment.subjects) {
        const own = sameUuid(subject.profileId, context.recipient.profileId);
        const profileId = uuidKey(subject.profileId);
        const name = names.get(profileId);
        const directedTarget = directed?.targets.get(profileId);
        if (name === undefined) throw new APIError('Review identity source unavailable', {}, 503);
        const evidence = subject.access.map(change => {
            const changed = changes(change, own);
            const localEdit = directedTarget && local && key(change.resource) === key(local.context.resource);
            const pairs = localEdit || change.reviewPairs?.size
                ? changes(change, own, localEdit ? directedTarget : undefined, change.reviewPairs, localEdit ? profileId : undefined) : changed;
            return {change, changed, pairs};
        });
        if (!evidence.some(row => row.pairs.length) && !subject.controllerChanged && !subject.registrationEffects?.length) continue;
        const records = await preparePermissionContributionRecords(manager, subject.profileId, subject.sources, context.recipient);
        const all: PermissionOwnContributions['records'][number][] = [...records.records,
            ...(subject.contributions?.records.filter(row => row.kind === 'own-invoice' || row.kind === 'financial-participation') ?? [])];

        // Detached source facts remain actual saved finance. Reuse this Event's independently qualified context.
        if (subject.controllerChanged) for (const source of subject.uncontrolledFinance) {
            const header = headers.get(key(source.resource));
            if (!header) throw new APIError('Review context source unavailable', {}, 503);
            const displayed = identifying(header);
            for (const record of source.records) all.push(financialRecord(record, header, displayed));
        }
        for (const {change, changed, pairs} of evidence) {
            const effects = subject.registrationEffects?.filter(effect => key(effect.resource) === key(change.resource)) ?? [];
            const retainedRecords = all.filter(row => key(row.resource) === key(change.resource)
                && !effects.some(effect => replacesRecord(effect, row)));
            if (!pairs.length && !effects.length && (!subject.controllerChanged || !retainedRecords.length)) continue;
            const selected = mask(change.resource);
            const business = preparedPermissionsAllow(selected, [{capability: 'resource.read', responsibility: 'use'}]);
            const access = local?.context;
            const scope = access && key(change.resource) === key(access.resource) ? access : undefined;
            const namedEntry = scope && qualifiesPermissionInspection(scope.authority)
                && scope.access.personal.some(policy => policy.target.kind === 'personal' && sameUuid(policy.target.profileId, subject.profileId));
            const accountCandidate = scope && qualifiesPermissionInspection(scope.authority)
                && scope.write.profileReferences.some(profile => profile.userId !== null && sameUuid(profile.id, subject.profileId));
            const groupMember = scope?.access.groups.some(group => group.memberProfileIds.some(id => sameUuid(id, subject.profileId))
                && qualifiesPermissionMaintenance(scope.authority, readCurrentPermissionDecisions(scope.resource.resourceType, group.decisions)));
            const retained = own && retainedRecords.length > 0;
            const groupsAdmitted = !pairs.length || own || groupsVisible && await sourceGroupsVisible(change,
                subject.controllerChanged || directedTarget ? pairs : undefined, directedTarget !== undefined);
            const header = headers.get(key(change.resource));
            if (!header) throw new APIError('Review context source unavailable', {}, 503);
            const participant = business && (await visibleParticipants(change.resource)).has(uuidKey(subject.profileId));
            const read = viewerRead(change.resource);

            // Compare both effective values for an edited pair, even when a surviving grant preserves access.
            const directedPairs = directedTarget && pairs.filter(({pair}) =>
                directedTarget.has(permissionPairKey(pair.capability, pair.responsibility)));
            const directedRead = directedPairs?.filter(changesOrdinaryEntry);
            const fullContext = groupsAdmitted && (business && (own || participant || namedEntry || groupMember) || retained);
            const namedPolicyPairs = namedEntry || accountCandidate ? directedPairs : undefined;
            const visiblePairs = fullContext ? pairs : namedPolicyPairs;
            if (visiblePairs?.length) {

                // A known local entry or admitted account candidate can have a limited review despite absent
                // full context. It carries only explicitly edited pairs, with no winning Group or owner details.
                const displayed = fullContext ? identifying(header) : {title: header.title, ownerName: null, mayOpen: false};
                const admitted = {context: displayed, subjectName: name, pairs: visiblePairs};
                result.accessChanges.push(admitted);
                if (directedPairs?.length) directed?.accessChanges.push({profileId, change: {...admitted, pairs: directedPairs}});
            }

            // Sources the initiating operation changes get their exact effect, not a generic surviving label or remedy.
            for (const effect of effects) {
                const current = effect.proposed ?? effect.before;
                if (!current) throw new APIError('Review registration source unavailable', {}, 503);
                const financial = 'pool' in current;
                const visible = financial ? own && effect.before !== null || await organizer(change.resource) : own || participant;
                if (!visible) continue;
                const displayed = identifying(header);
                const sourceEffect = effect.before === null ? 'added' : effect.proposed === null ? 'removed' : 'changed';
                result.contributions.push({context: displayed, subjectName: name, pairs: [], sourceEffect, warnings: [], remedies: [],
                    content: registrationEffectContent(current, header, displayed, read, own),
                    ...(sourceEffect === 'changed' && effect.before ? {previousContent: registrationEffectContent(effect.before, header, displayed, read, own)} : {})});
            }

            // A scoped Personal edit can affect ordinary entry or an existing record's self-service actions.
            // Compare the subject's actual grants and rules there; other commands keep their own material scope.
            const retainedChanges = directed?.onlyNamed ? changed.filter(changesOrdinaryEntry) : changed;
            const before = directed?.onlyNamed && subject.recipient && change.before
                ? subjectRead(change.resource, subject.recipient, change.before) : undefined;
            const proposed = before && change.proposed ? subjectRead(change.resource, before.recipient, change.proposed) : undefined;
            const registrationEditChanged = before && proposed && change.resource.resourceType === 'event'
                && retainedRecords.some(record => record.kind === 'event-registration')
                && permissionOperationAllowed(before, 'self.contribute') !== permissionOperationAllowed(proposed, 'self.contribute');
            const registrationToEdit = registrationEditChanged
                ? (await getEventRegistrationForWrite(manager, change.resource.resourceId, profileId))?.id : undefined;
            if (registrationEditChanged && !retainedRecords.some(record => record.kind === 'event-registration' && record.sourceId === registrationToEdit)) {
                throw new APIError('Review registration edit source unavailable', {}, 503);
            }
            for (const record of retainedChanges.length || subject.controllerChanged || proposed ? retainedRecords : []) {
                const actions = before && proposed ? recordActionChanges(record, subject.sources, before, proposed, now, registrationToEdit) : [];
                if (!actions.length && !retainedChanges.length && !subject.controllerChanged) continue;
                const financial = record.kind === 'own-invoice' || record.kind === 'financial-participation';
                const visibility = permissionContributionVisibility(record, subject.profileId, subject.sources, read, participant);
                const recordContext = financial ? own || await organizer(change.resource) : own || business && visibility.visible;
                if (!recordContext || !groupsAdmitted && !subject.controllerChanged) continue;
                const admitted: PermissionProjectedLocalChange['contributions'][number] = {context: identifying(header), subjectName: name,
                    content: presentPermissionContributionContent(record, own, read.allowedPairs, visibility.passengers),
                    pairs: groupsAdmitted ? retainedChanges : [],
                    ...(actions.length ? {actions} : {}),
                    warnings: subject.controllerChanged && !subject.recipient ? ['remaining-contributions', 'no-current-controller'] : ['remaining-contributions'],
                    remedies: own && record.kind === 'own-invoice' ? await ownInvoiceRemedies(record)
                        : remedies(record, subject.sources, read, own, now)};
                result.contributions.push(admitted);

                // Compare only admitted material for the exact edited Profile in mixed requests.
                if (groupsAdmitted && (directedRead?.length || actions.length && directedPairs?.length)) {
                    directed?.contributions.push({profileId, change: {...admitted, pairs: directedRead ?? []}});
                }
            }
        }
    }
    if (result.accessChanges.length || result.contributions.length) result.status = 'review';
    if (result.contributions.some(row => row.warnings.includes('remaining-contributions'))) result.warnings.push('remaining-contributions');
    return result;
}
