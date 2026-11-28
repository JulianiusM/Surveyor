/**
 * Prepares private current/proposed consequences from actual source packages and the qualified Save plan.
 * This owner writes no preview data, creates no recipient Session and changes no evaluator precedence.
 * Event scope comes from actual root metadata; assessment-only subjects add no identity/FK locks.
 * Complete results remain internal until a separate current-viewer projection admits each output.
 */
import type {EntityManager} from 'typeorm';
import type {ProfileMigrationReview} from '../../../../types/server/IdentityTypes';
import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';
import type {ProfileContributionSources} from '../../../../types/server/ContributionTypes';
import type {
    CompiledPermissionFrame, PermissionAuthorityContext, PermissionCompiledInputStorage,
    PermissionCompiledPolicySource, PermissionCompiledSourceStorage, PermissionPair, PermissionPairResult,
    PermissionPolicyTarget, PermissionRecipient, PermissionResourceReference,
} from '../../../../types/server/PermissionTypes';
import type {
    PermissionDirectedReviewEvidence, PermissionLocalChangeAssessment, PermissionPreparedLocalSave, PermissionPreparedPolicyEffect,
    PermissionSubjectAssessment, PermissionSubjectResourceChange,
    PermissionAssessmentFinancialSources, PermissionEventRegistrationChange, PermissionRegistrationContributionEffect,
} from '../../../../types/server/PermissionReviewTypes';
import {sameUuid, uuidKey} from '../../../../common/lib/uuid';
import {permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import {APIError} from '../../lib/errors';
import {forEachLockedEventChild} from '../../database/services/EntityLifecycleService';
import {getPermissionReviewSubjects, getProfileReferences, readProfileTransferReviewScope} from '../../database/services/UserService';
import {getProfileContributionSources} from '../../database/services/overview/contributions';
import {readPermissionGroupPolicyForWrite} from '../../database/services/permissions/PermissionStorageService';
import {PERMISSION_MAX_COMPILED_BYTES} from '../evaluation/compilation';
import {getPermissionPairs} from '../catalogue/catalogue';
import {permissionAudienceQualification, samePermissionPolicyTarget} from '../evaluation/resolution';
import {PERMISSION_AUDIENCES} from '../catalogue/values';
import {permissionReviewPairChanged} from './projection';
import {materializeCompiledPermissionPackage} from '../reading/sources';
import {evaluatePermissionFacts} from '../evaluation/evaluation';
import {readPermissionAssessmentSourcesOnManager} from '../evaluation/evaluator';
import {preparePermissionSubjectContributionSet, preparePermissionContributionRecords, validatePermissionContributionSources} from '../delivery/contributions';
import {readEventRegistrationFinanceReview, readPermissionFinanceContributions, registrationFinanceMaterial} from '../../invoice/reading/contributions';
import type {PermissionFinanceContribution} from '../../../../types/server/FinanceContributionTypes';
import type {Event} from '../../database/entities/event/Event';

/** Use exact typed logical resource identity while retaining real source objects unchanged. */
function key(reference: PermissionResourceReference): string {
    return `${reference.resourceType}:${uuidKey(reference.resourceId)}`;
}

/** Select only this actual recipient's personal/direct Group inputs; all audience rows remain validated. */
function selects(target: PermissionPolicyTarget, recipient: PermissionRecipient,
    current: readonly PermissionCompiledPolicySource[]): boolean {
    return target.kind === 'audience' || target.kind === 'personal' && sameUuid(target.profileId, recipient.profileId)
        || target.kind === 'group' && current.some(policy => samePermissionPolicyTarget(policy.target, target));
}

/** Apply exact qualified final effects to one transient source input, preserving untouched raw frames. */
function proposedInput(input: PermissionCompiledInputStorage, recipient: PermissionRecipient, plan: PermissionPreparedLocalSave,
    membershipFrames: ReadonlyMap<string, CompiledPermissionFrame>): PermissionCompiledInputStorage {
    if (key(input.resource) !== key(plan.resource)) return input;
    let policies = [...input.policies];

    /** Replace only the selected logical source; nonmember Group changes cannot create membership. */
    function policy(effect: PermissionPreparedPolicyEffect): void {
        const selected = selects(effect.target, recipient, policies);
        policies = policies.filter(row => !samePermissionPolicyTarget(row.target, effect.target));
        if (effect.operation === 'store' && selected) policies.push({target: effect.target, compiled: effect.prepared.compiled});
    }
    for (const effect of plan.policies) policy(effect);
    for (const effect of plan.groups) {
        const target = {kind: 'group' as const, groupId: effect.group.id};
        if (effect.operation === 'delete') policies = policies.filter(row => !samePermissionPolicyTarget(row.target, target));
        else if (effect.operation === 'create') {
            if (effect.group.memberProfileIds.some(id => sameUuid(id, recipient.profileId))) policies.push({target, compiled: effect.prepared.compiled});
        } else {
            const previous = policies.find(row => samePermissionPolicyTarget(row.target, target));
            const member = effect.members === undefined ? !!previous : effect.members.some(id => sameUuid(id, recipient.profileId));
            policies = policies.filter(row => !samePermissionPolicyTarget(row.target, target));
            if (member) {
                const compiled = effect.policy?.operation === 'store' ? effect.policy.prepared.compiled
                    : previous?.compiled ?? membershipFrames.get(uuidKey(effect.group.id));
                if (!compiled) throw new APIError('Proposed Group source unavailable', {}, 503);
                policies.push({target, compiled});
            }
        }
    }
    return {...input, policies};
}

/**
 * Evaluate selected finite pairs against the supplied complete actual or proposed graph. The recipient's source
 * branch is explicit, and unavailable source data refuses rather than becoming a closed permission result.
 */
function evaluateSource(source: PermissionCompiledSourceStorage, recipient: PermissionRecipient,
    pairs: readonly PermissionPair[] = getPermissionPairs(source.input.resource.resourceType)): readonly PermissionPairResult[] {
    const request = {resource: source.input.resource, recipient, context: 'ordinary' as const, pairs};
    const result = evaluatePermissionFacts(request, {status: 'complete', facts: materializeCompiledPermissionPackage(source, recipient, pairs)});
    if (result.status !== 'complete') throw new APIError('Contribution assessment source unavailable', {}, 503);
    return result.results;
}

/** Select the live Profile branch from persisted controller facts; a detached Profile has no recipient. */
function profileRecipient(fact: ProfileReferenceFact): PermissionRecipient | null {
    if (fact.userId !== null && fact.guestId !== null) throw new APIError('Ambiguous contribution subject', {}, 503);
    if (fact.userId !== null) return {accountKind: 'fullAccount', profileId: fact.id};
    return fact.guestId !== null ? {accountKind: 'guest', profileId: fact.id} : null;
}

/** Evaluate the exact planned source replacement against the already selected current package. */
function proposedOutcomes(source: PermissionCompiledSourceStorage, recipient: PermissionRecipient,
    plan: PermissionPreparedLocalSave, frames: ReadonlyMap<string, CompiledPermissionFrame>,
    destination: PermissionCompiledSourceStorage | null, pairs?: readonly PermissionPair[]): readonly PermissionPairResult[] {
    let proposed = {...source, input: proposedInput(source.input, recipient, plan, frames),
        eventSource: source.eventSource ? {...source.eventSource,
            input: proposedInput(source.eventSource.input, recipient, plan, frames)} : null};
    if (plan.association && key(source.input.resource) === key(plan.resource)) proposed = {...proposed,
        input: {...proposed.input, eventId: plan.association.eventId, acceptedPairs: plan.association.acceptedPairs},
        participant: destination?.participant ?? false,
        eventSource: destination ? {input: destination.input, participant: destination.participant} : null};
    return evaluateSource(proposed, recipient, pairs);
}

/**
 * Discover actual dependent roots while the caller holds the changed root. Event children are locked in the
 * common order before downstream source owners take their locks, and stale associations refuse the review.
 */
export async function getLockedPermissionReviewScope(manager: EntityManager,
    resource: PermissionResourceReference): Promise<readonly PermissionResourceReference[]> {
    const scope: PermissionResourceReference[] = [resource];
    if (resource.resourceType === 'event') await forEachLockedEventChild(manager, resource.resourceId,
        async (_manager, reference, current) => {
            if (!current || !sameUuid(current.eventId, resource.resourceId)) throw new APIError('Contribution scope changed', {}, 409);
            scope.push({resourceType: reference.type, resourceId: reference.id});
        });
    return scope;
}

/**
 * Assess a qualified local policy/Group Save on its existing held identity/Event/root transaction.
 * Every actual associated child participates when the changed root is an Event. Current subject
 * branches come from minimal persisted owner facts. A claim supplies its receiving Profile
 * and a directed policy review supplies its actual named Profiles. Qualitative audience
 * review does not enter this owner unless the same draft contains separate detailed work.
 */
export async function assessPermissionLocalSave(manager: EntityManager, context: PermissionAuthorityContext,
    plan: PermissionPreparedLocalSave, locale?: string,
    selectedProfiles?: string | readonly string[],
    audienceEditTargets?: PermissionDirectedReviewEvidence['targets']): Promise<PermissionLocalChangeAssessment> {
    if (key(context.resource) !== key(plan.resource)) throw new TypeError('Assessment plan resource mismatch');
    const scope = await getLockedPermissionReviewScope(manager, context.resource);
    const detailedPlan = audienceEditTargets
        ? {...plan, policies: plan.policies.filter(effect => effect.target.kind !== 'audience')} : plan;
    const audienceOnlyPlan = audienceEditTargets && selectedProfiles === undefined
        ? {resource: plan.resource, groups: [], policies: plan.policies.filter(effect => effect.target.kind === 'audience')} : undefined;

    // Only operations without a known bounded recipient set discover current relationships.
    const discovery = plan.association?.eventId ? [...scope, {resourceType: 'event' as const, resourceId: plan.association.eventId}] : scope;
    const candidates = selectedProfiles === undefined
        ? (await getPermissionReviewSubjects(manager, discovery)).referencedProfileIds
        : typeof selectedProfiles === 'string' ? [selectedProfiles] : selectedProfiles;
    const submitted = [...plan.policies.flatMap(effect => effect.target.kind === 'personal' ? [effect.target.profileId] : []),
        ...plan.groups.flatMap(effect => effect.operation === 'create' ? effect.group.memberProfileIds
            : effect.operation === 'update' ? effect.members ?? [] : [])];
    const required = new Set([...candidates, ...submitted].map(uuidKey));
    const facts = await getProfileReferences(manager, [...required]);
    const byProfile = new Map(facts.map(row => [uuidKey(row.id), row]));
    if ([...required].some(id => !byProfile.has(id))) throw new APIError('Contribution subject source unavailable', {}, 503);
    const frames = new Map<string, CompiledPermissionFrame>();
    for (const effect of plan.groups) if (effect.operation === 'update' && effect.members !== undefined && !effect.policy) {
        const existing = await readPermissionGroupPolicyForWrite(manager, context.resource, effect.group.id, PERMISSION_MAX_COMPILED_BYTES);
        frames.set(uuidKey(effect.group.id), existing.compiled);
    }
    const subjects: PermissionSubjectAssessment[] = [];
    for (const fact of facts) {
        const recipient = profileRecipient(fact);
        const editedPairs = audienceEditTargets?.get(uuidKey(fact.id));
        const sources = await getProfileContributionSources(manager, fact.id, undefined, scope);
        validatePermissionContributionSources(sources, fact.id);
        const access: PermissionSubjectResourceChange[] = [];
        if (recipient) {
            const packages = await readPermissionAssessmentSourcesOnManager(manager, scope, fact.id);
            const selected = new Map(packages.map(source => [key(source.input.resource), source]));
            if (selected.size !== scope.length) throw new APIError('Contribution assessment scope incomplete', {}, 503);
            const destination = plan.association?.eventId ? (await readPermissionAssessmentSourcesOnManager(manager,
                [{resourceType: 'event', resourceId: plan.association.eventId}], fact.id))[0] : null;

            // A destination is a real Event package, never a supplied hierarchy or an absent zero source.
            if (plan.association?.eventId && (!destination?.input.exists || destination.eventSource !== null)) {
                throw new APIError('Proposed Event source unavailable', {}, 503);
            }
            for (const reference of scope) {
                const source = selected.get(key(reference));
                if (!source) throw new APIError('Contribution assessment scope incomplete', {}, 503);
                const before = evaluateSource(source, recipient);
                const detailed = proposedOutcomes(source, recipient, detailedPlan, frames, destination ?? null);
                if (!audienceEditTargets) {
                    access.push({resource: source.input.resource, before, proposed: detailed});
                    continue;
                }

                // Qualify each pair by the separate operation in either audience state. A local audience
                // decision can mask an association or Group effect until both pending changes take effect.
                // Reuse this already selected subject and source package for both comparisons.
                const audienceOnly = audienceOnlyPlan ? proposedOutcomes(source, recipient, audienceOnlyPlan, frames, null) : undefined;
                const combinedOutcomes = audienceOnly ? proposedOutcomes(source, recipient, plan, frames, destination ?? null) : undefined;
                const editedHere = key(reference) === key(plan.resource) ? editedPairs : undefined;
                const selectedIndices = detailed.flatMap((pair, index) => {
                    const {capability, responsibility} = pair;
                    const independentEffect = permissionReviewPairChanged(before[index]!, pair);
                    const jointEffect = audienceOnly && combinedOutcomes
                        && permissionReviewPairChanged(audienceOnly[index]!, combinedOutcomes[index]!);
                    return editedHere?.has(permissionPairKey(capability, responsibility)) || independentEffect || jointEffect
                        ? [index] : [];
                });
                if (!selectedIndices.length) {
                    access.push({resource: source.input.resource, before, proposed: detailed});
                    continue;
                }
                const final = combinedOutcomes ?? proposedOutcomes(source, recipient, plan, frames, destination ?? null,
                    selectedIndices.map(index => {
                        const {capability, responsibility} = detailed[index]!;
                        return {capability, responsibility};
                    }));
                const proposed = [...detailed];
                const reviewPairs = new Set<string>();
                for (const [position, index] of selectedIndices.entries()) {
                    const pair = final[combinedOutcomes ? index : position]!;
                    proposed[index] = pair;
                    reviewPairs.add(permissionPairKey(pair.capability, pair.responsibility));
                }
                access.push({resource: source.input.resource, before, proposed, reviewPairs});
            }
        }
        subjects.push(await assessSubjectContributions(manager, fact.id, recipient, sources, context.recipient, access, locale));
    }
    return {scope, subjects};
}

/**
 * Retain each actual subject's source evidence and financial records for rechecking current material.
 * An absent controller still has saved source rows, but cannot supply a recipient to the own reader.
 */
async function assessSubjectContributions(manager: EntityManager, profileId: string, recipient: PermissionRecipient | null,
    sources: ProfileContributionSources, viewer: PermissionRecipient, access: readonly PermissionSubjectResourceChange[],
    locale?: string): Promise<PermissionSubjectAssessment> {
    const uncontrolledFinance: PermissionAssessmentFinancialSources[] = [];

    // Read detached financial relationships from the original registration and keep them private until projection.
    if (!recipient) for (const registration of sources.registrations) uncontrolledFinance.push({
        resource: {resourceType: 'event', resourceId: registration.eventId}, registrationId: registration.id,
        records: await readPermissionFinanceContributions(manager, registration, locale)});
    const uncontrolledRecords = recipient ? [] : (await preparePermissionContributionRecords(manager, profileId, sources, viewer)).records;
    return {profileId, recipient, access, sources, uncontrolledFinance, uncontrolledRecords,
        contributions: recipient ? await preparePermissionSubjectContributionSet(manager, recipient, sources, locale) : null};
}

/**
 * Assess an admitted transfer on the identity owner's current held snapshot. Evaluate the
 * same Profile UUID against the old and prospective branches, leaving all source relationships in place.
 * The viewer remains the receiver's current Profile throughout disclosure and confirmation.
 */
export async function assessPermissionProfileTransfer(manager: EntityManager, migration: ProfileMigrationReview,
    locale?: string): Promise<PermissionLocalChangeAssessment> {
    if (profileRecipient(migration.proposed)?.accountKind !== 'fullAccount' || !sameUuid(migration.proposed.id, migration.profile.id)
        || !sameUuid(migration.current.id, migration.profile.id)) throw new TypeError('Transfer assessment requires one Profile identity');

    const subject = await assessProfileControlChange(manager, migration.current, migration.proposed, migration.viewer, locale);
    return {scope: subject.access.map(change => change.resource), subjects: [subject]};
}

/**
 * Assess each Profile that the held identity operation will detach. The same Profile rows and
 * contributions remain. The viewer uses only their currently selected Profile's disclosure.
 */
export async function assessPermissionProfileRemoval(manager: EntityManager, affected: readonly ProfileReferenceFact[],
    viewer: PermissionRecipient, locale?: string): Promise<PermissionLocalChangeAssessment> {
    const subjects: PermissionSubjectAssessment[] = [];
    const scope = new Map<string, PermissionResourceReference>();

    // One connection holds all identity and source reads. Deduplicate scope when affected Profiles share a root.
    for (const profile of affected) {
        const subject = await assessProfileControlChange(manager, profile, null, viewer, locale);
        subjects.push(subject);
        for (const change of subject.access) scope.set(key(change.resource), change.resource);
    }
    return {scope: [...scope.values()], subjects};
}

/**
 * Evaluate the same retained Profile under the actual current controller and its proposed controller or detachment.
 * Include commitments whose governing Profile changes even when the permission winners do not.
 */
async function assessProfileControlChange(manager: EntityManager, currentFact: ProfileReferenceFact,
    proposedFact: ProfileReferenceFact | null, viewer: PermissionRecipient, locale?: string): Promise<PermissionSubjectAssessment> {
    const current = profileRecipient(currentFact);
    const proposed = proposedFact && profileRecipient(proposedFact);
    const profileId = currentFact.id;

    // Fixed audience branch changes use the evaluator's qualification. Participant is discovered from actual registrations.
    const audiences = PERMISSION_AUDIENCES.filter(audience =>
        (current !== null && permissionAudienceQualification(audience, current) === 'always')
        !== (proposed !== null && permissionAudienceQualification(audience, proposed) === 'always'));
    const scope = await readProfileTransferReviewScope(manager, profileId, audiences);

    // Discover this subject's actual saved contribution rows directly, even when its audience scope spans many roots.
    const sources = await getProfileContributionSources(manager, profileId);
    validatePermissionContributionSources(sources, profileId);
    const commitments = new Set<string>();
    for (const row of sources.packing) commitments.add(key({resourceType: 'packing', resourceId: row.entity.id}));
    for (const row of sources.drivers) commitments.add(key({resourceType: 'drivers', resourceId: row.entity.id}));
    for (const row of sources.activity) commitments.add(key({resourceType: 'activity', resourceId: row.entity.id}));
    for (const row of sources.registrations) commitments.add(key({resourceType: 'event', resourceId: row.eventId}));
    const packages = await readPermissionAssessmentSourcesOnManager(manager, scope, profileId);
    const byRoot = new Map(packages.map(source => [key(source.input.resource), source]));
    if (byRoot.size !== scope.length || [...commitments].some(id => !byRoot.has(id))) {
        throw new APIError('Contribution assessment scope incomplete', {}, 503);
    }

    // Load and present identifying context only for actual changed access or a retained commitment changing hands.
    const controllerChanged = currentFact.userId !== (proposedFact?.userId ?? null)
        || currentFact.guestId !== (proposedFact?.guestId ?? null);
    const access = scope.flatMap(reference => {

        // Compare the same actual source under each control branch before selecting its identifying context.
        const source = byRoot.get(key(reference));
        if (!source) throw new APIError('Contribution assessment scope incomplete', {}, 503);
        const before = current ? evaluateSource(source, current) : null;
        const next = proposed ? evaluateSource(source, proposed) : null;
        const changed = next ? next.some((value, index) => permissionReviewPairChanged(before?.[index] ?? null, value))
            : before?.some(value => value.effectiveValue === 'allow');
        return changed || controllerChanged && commitments.has(key(reference))
            ? [{resource: source.input.resource, before, proposed: next}] : [];
    });

    // Full-account to full-account transfer can change the controller of an unchanged retained record.
    const subject = await assessSubjectContributions(manager, profileId, current, sources, viewer, access, locale);
    return controllerChanged ? {...subject, controllerChanged: true} : subject;
}

/** Compare exact current/saved finance records within this registration's actual pool scopes. */
function registrationFinanceEffects(resource: PermissionResourceReference, registrationId: number | null,
    before: readonly PermissionFinanceContribution[], proposed: readonly PermissionFinanceContribution[]): PermissionRegistrationContributionEffect[] {
    const recordKey = (record: PermissionFinanceContribution) => JSON.stringify([record.kind, record.pool.id, record.sourceId]);
    const prior = new Map(before.map(record => [recordKey(record), record]));
    const next = new Map(proposed.map(record => [recordKey(record), record]));
    const effects: PermissionRegistrationContributionEffect[] = [];

    // Same source rows can retain an obligation while losing a payer, coverage row or current pool state.
    for (const key of new Set([...prior.keys(), ...next.keys()])) {
        const old = prior.get(key) ?? null;
        const value = next.get(key) ?? null;
        const beforeMaterial = old && registrationFinanceMaterial(old);
        const proposedMaterial = value && registrationFinanceMaterial(value);
        if (JSON.stringify(beforeMaterial) !== JSON.stringify(proposedMaterial)) {
            effects.push({resource, registrationId, before: old, proposed: value});
        }
    }
    return effects;
}

/**
 * Compare the Event's exact registration and finance effects on its already held scope. A second actual
 * registration keeps Participant eligibility after a single organizer removal. A new registration introduces
 * that eligibility through the actual Event source in any selected child, without inventing a personal Allow.
 */
export async function assessPermissionEventRegistration(manager: EntityManager, context: PermissionAuthorityContext, event: Event,
    scope: readonly PermissionResourceReference[], change: PermissionEventRegistrationChange, locale?: string) {
    const resource = context.resource;
    if (resource.resourceType !== 'event' || !sameUuid(resource.resourceId, event.id)) throw new TypeError('Registration review requires its actual Event');
    const finance = await readEventRegistrationFinanceReview(manager, event.id, change.kind === 'save'
        ? {kind: 'save', profileId: change.plan.profileId, registrationId: change.registrationId}
        : {kind: 'remove', registrationIds: change.registrationIds}, locale);
    const removed = new Set(change.kind === 'remove' ? change.registrationIds : []);
    const primaryId = change.kind === 'save' ? change.plan.profileId : undefined;
    const effects = new Map<string, PermissionRegistrationContributionEffect[]>();

    // Only actual affected source Profiles enter the review; no participant Overview or notice eligibility is inferred.
    for (const registration of finance.registrations) {
        const rows = registrationFinanceEffects(resource, registration.registrationId, registration.before, registration.proposed);
        if (!rows.length && registration.registrationId !== null && !removed.has(registration.registrationId)
            && !sameUuid(registration.profileId, primaryId)) continue;
        const profile = uuidKey(registration.profileId);
        effects.set(profile, [...(effects.get(profile) ?? []), ...rows]);
    }
    const facts = await getProfileReferences(manager, [...effects.keys()]);
    if (facts.length !== effects.size) throw new APIError('Contribution subject source unavailable', {}, 503);

    // Use genuine current and proposed attendance facts with the same evaluator and retained-source reader.
    const subjects: PermissionSubjectAssessment[] = [];
    for (const fact of facts) {
        const recipient = profileRecipient(fact);
        const sources = await getProfileContributionSources(manager, fact.id, undefined, scope);
        validatePermissionContributionSources(sources, fact.id);
        const records = effects.get(uuidKey(fact.id));
        if (!records) throw new APIError('Contribution subject source unavailable', {}, 503);
        const newRegistration = change.kind === 'save' && change.registrationId === null && sameUuid(change.plan.profileId, fact.id);
        const proposedParticipant = newRegistration || sources.registrations.some(row => !removed.has(row.id));
        const access: PermissionSubjectResourceChange[] = [];
        if (recipient) {
            const packages = await readPermissionAssessmentSourcesOnManager(manager, scope, fact.id);
            if (packages.length !== scope.length) throw new APIError('Contribution assessment scope incomplete', {}, 503);
            for (const source of packages) {
                const proposed = key(source.input.resource) === key(resource) ? {...source, participant: proposedParticipant}
                    : {...source, participant: proposedParticipant,
                        eventSource: source.eventSource ? {...source.eventSource, participant: proposedParticipant} : null};
                access.push({resource: source.input.resource, before: evaluateSource(source, recipient), proposed: evaluateSource(proposed, recipient)});
            }
        } else if (records.length || sources.registrations.some(row => removed.has(row.id))) {

            // A detached Profile has no controlled permission outcome. Its actual removed source can still be reviewed independently.
            access.push({resource, before: [], proposed: []});
        }

        // Represent new attendance with entered information and exact removed attendance with its persisted row.
        if (newRegistration && change.kind === 'save') records.push({resource, registrationId: null, before: null,
            proposed: {kind: 'event-registration', startDate: event.startDate, endDate: event.endDate, location: event.location ?? null,
                arrivalDate: change.plan.arrivalDate, departureDate: change.plan.departureDate,
                dietary: change.plan.dietary.map(choice => ({choice, additionalInfo: choice === 'ALLERGIES' ? change.plan.allergyNotes
                    : choice === 'COMMENT' ? change.plan.dietComment : null}))}});
        const current = await assessSubjectContributions(manager, fact.id, recipient, sources, context.recipient, access, locale);
        const actual = current.contributions?.records ?? current.uncontrolledRecords;
        for (const record of actual) if (record.kind === 'event-registration' && removed.has(record.sourceId)) {
            records.push({resource, registrationId: record.sourceId, before: record, proposed: null});
        }
        subjects.push({...current, registrationEffects: records});
    }
    return {assessment: {scope, subjects}, pools: finance.pools};
}
