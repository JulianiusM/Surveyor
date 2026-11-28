/**
 * Reviews and rechecks one local Save through its actual qualified plan and existing transaction owner.
 * Existing field-comparison evidence binds server-issued prospective Group identities and private material.
 * No preview writes, server review store, permission revision, automatic replay or proposed self-authority
 * is introduced. A current material/authority change requires a deliberate new review before persistence.
 */
import type {EntityManager} from 'typeorm';
import type {PermissionAdministrationContext, PermissionAdministrationSave, PermissionAdministrationSaveResult, PermissionCell,
    PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewAcknowledgementContract} from '../../../../types/shared/ApiSchemas';
import type {PermissionDirectedReviewEvidence, PermissionLocalChangeAssessment, PermissionMixedAccessEvidence,
    PermissionPreparedLocalSave, PermissionPreparedPolicyEffect, PermissionProjectedLocalChange, PermissionReviewMaterialOptions,
    PermissionSubjectAssessment} from '../../../../types/server/PermissionReviewTypes';
import type {PermissionFinanceContribution, PermissionOwnContributions} from '../../../../types/server/FinanceContributionTypes';
import type {NormalizedPermissionReviewContributionContentContract} from '../../../../types/shared/ApiSchemas';
import {createHmac} from 'node:crypto';
import {canonicalUuid, uuidKey} from '../../../../common/lib/uuid';
import {permissionPairKey} from '../../../../common/lib/permissionIdentifiers';
import settings from '../../settings';
import {ApiProblem} from '../../api/errors';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {contractValidator} from '../../api/contracts';
import {withPreparedPermissionLocalSave, applyPreparedPermissionLocalSave} from '../management/commands';
import {assessPermissionLocalSave} from './assessment';
import {hasGroupMutationReviewEffects, permissionReviewPairChanged, projectPermissionLocalChange} from './projection';
import {applyPreparedPermissionAssociation} from '../../event/linkage';
import {registrationFinanceMaterial} from '../../invoice/reading/contributions';
import {readCurrentPermissionDecisions} from '../management/policies';
import {samePermissionPolicyTarget} from '../evaluation/resolution';
import {capturePersonalPolicyNoticeActorName, notifyCommittedPersonalPolicyChanges} from './notifications';

/** Sort semantic collections for hashing without dropping arbitrary field names or changing source/output order. */
function material(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(material).sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
        .filter(([, field]) => field !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([name, field]) => [name, material(field)]));
    return value;
}

/**
 * Exclude derived finance wording from material comparison. Registration also excludes the separate invoice revision.
 * Saved names/descriptions/notes, signed amounts, component keys, coverage and other invoice fields
 * remain exact. Notice presence remains bound along with its machine pool/share state; its rendered
 * label/description and share caption/status label come from the existing locale formatter.
 */
function contributionMaterial(record: PermissionOwnContributions['records'][number] | PermissionFinanceContribution
    | NormalizedPermissionReviewContributionContentContract, registration: boolean): unknown {
    if (registration && record.kind === 'own-invoice') return registrationFinanceMaterial(record);
    if (record.kind !== 'financial-participation') return record;

    const payer = record.payer;
    if (!payer) return {...record, settledShareNotice: record.settledShareNotice !== null};
    const {statusLabel, caption, settledShareNotice, ...share} = payer.share;
    return {...record, settledShareNotice: record.settledShareNotice !== null, payer: {
        share: {...share, settledShareNotice: settledShareNotice !== null},
        components: payer.components.map(component => ({key: component.key, amount: component.amount}))}};
}

/** Keep the current subject evidence; a limited organizer receipt compares nonfinance evidence of its own target. */
function subjectMaterial(subject: PermissionSubjectAssessment, claim: boolean, registration: boolean, limitedFinance: boolean): unknown {
    const changes = claim ? subject.access.map(change => ({resource: change.resource, pairs: (change.before ?? []).flatMap((before, index) => {
        const proposed = change.proposed?.[index];
        return proposed && permissionReviewPairChanged(before, proposed) ? [{before, proposed}] : [];
    })})).filter(change => change.pairs.length) : null;

    // A claim on an Event must not become stale merely because unrelated child commitments changed.
    const scopeKey = (resource: PermissionResourceReference) => `${resource.resourceType}:${uuidKey(resource.resourceId)}`;
    const affected = changes && new Set(changes.map(change => scopeKey(change.resource)));
    const included = (resource: PermissionResourceReference) => !affected || affected.has(scopeKey(resource));
    const recordMaterial = (record: PermissionOwnContributions['records'][number] | PermissionFinanceContribution) =>
        contributionMaterial(record, registration);
    const includeRecord = (record: PermissionOwnContributions['records'][number]) => included(record.resource)
        && (!limitedFinance || record.kind !== 'own-invoice' && record.kind !== 'financial-participation');
    const registrationEffects = subject.registrationEffects?.filter(effect => !limitedFinance
        || !(effect.before && 'pool' in effect.before) && !(effect.proposed && 'pool' in effect.proposed));
    return {profileId: subject.profileId, recipient: subject.recipient, controllerChanged: subject.controllerChanged, access: changes ?? subject.access,
        contributions: subject.contributions?.records.filter(includeRecord).map(recordMaterial) ?? null,
        uncontrolledRecords: subject.uncontrolledRecords.filter(includeRecord).map(recordMaterial),
        registrationEffects: registrationEffects?.map(effect => ({...effect,
            before: effect.before ? contributionMaterial(effect.before, registration) : null,
            proposed: effect.proposed ? contributionMaterial(effect.proposed, registration) : null})),
        uncontrolledFinance: limitedFinance ? undefined : subject.uncontrolledFinance.filter(row => included(row.resource))
            .map(row => ({...row, records: row.records.map(recordMaterial)}))};
}

/** Bind the captured intent and admitted consequences to confirmation on the same command owner. */
export function permissionChangeReviewToken(input: PermissionAdministrationSave, assessment: PermissionLocalChangeAssessment | null,
    report: PermissionProjectedLocalChange, claim?: Readonly<Record<string, unknown>>, mixed?: PermissionMixedAccessEvidence,
    governingEventId?: string | null): string {
    const prospectiveGroupIds = input.groups.flatMap(group => group.operation === 'create' ? [group.groupId!] : []);

    // Audience review is informational. A repeat review or rejected confirmation must not identify a private-only change.
    const audienceReview = input.policies.some(policy => policy.target.kind === 'audience');
    const digest = permissionReviewMaterial({scope: 'permission-review', actor: input.session, resource: input.resource,
        policies: input.policies, groups: input.groups, association: input.association, claim,
        governingEventId: governingEventId === undefined ? mixed?.eventId : governingEventId},
        audienceReview || mixed ? null : assessment, report, {prospectiveGroupIds, claim: claim !== undefined, directed: mixed?.directed});
    return comparisonToken(`permission-${input.resource.resourceType}-review`, uuidKey(input.resource.resourceId),
        input.session, {material: digest});
}

/** Keep directed effects with privately selected identity, independent of presentation labels and source attribution. */
function directedReviewMaterial(directed: PermissionDirectedReviewEvidence) {
    const accessChanges = directed.accessChanges.map(({profileId, change}) => ({profileId,
        resource: change.context.resource, mayOpen: change.context.mayOpen,
        pairs: change.pairs.map(({pair, before, proposed}) => ({pair,
            before: {value: before.value, explicitDeny: before.explicitDeny, protectedOwner: before.protectedOwner},
            proposed: {value: proposed.value, explicitDeny: proposed.explicitDeny, protectedOwner: proposed.protectedOwner}}))}));
    const contributions = directed.contributions.map(({profileId, change}) => ({profileId,
        resource: change.context.resource, mayOpen: change.context.mayOpen, content: contributionMaterial(change.content, false),
        actions: change.actions}));
    return {accessChanges, contributions};
}

/**
 * Bind the captured operation and admitted projection. Supply a private assessment only when the consequence
 * comparison may reveal its changes. Prospective Group identities retain submitted order.
 */
export function permissionReviewMaterial(intent: Readonly<Record<string, unknown>>, assessment: PermissionLocalChangeAssessment | null,
    report: PermissionProjectedLocalChange, {prospectiveGroupIds = [], claim = false, directed,
        limitedFinanceTargetProfileId}: PermissionReviewMaterialOptions = {}): string {
    const registration = intent.scope === 'event-registration';
    const {contributions, ...visible} = report;
    const projection = directed ? {...directedReviewMaterial(directed), audienceChanges: report.audienceChanges}
        : {...visible, contributions: contributions.map(row => ({...row, content: contributionMaterial(row.content, registration),
        previousContent: row.previousContent ? contributionMaterial(row.previousContent, registration) : undefined}))};

    // Other participants can enter an organizer removal assessment solely through hidden finance. Their qualified
    // visible effects still compare above; the private receipt keeps only nonfinance evidence of the selected target.
    const subjects = assessment?.subjects.filter(subject => !limitedFinanceTargetProfileId || uuidKey(subject.profileId) === limitedFinanceTargetProfileId)
        .map(subject => subjectMaterial(subject, claim, registration, limitedFinanceTargetProfileId !== undefined));
    const state = material({...intent, subjects, projection});
    return createHmac('sha256', settings.value.sessionSecret).update(JSON.stringify({state, prospectiveGroupIds})).digest('base64url');
}

/**
 * Compare the exact held value and qualified plan for one local policy. Return only actual
 * changed cells, including explicit clears to Inherit. Omitted/unchanged cells and retired
 * allocations do not become effects merely because the submitted policy contains them.
 */
function localPolicyReviewChanges(context: PermissionAdministrationContext, effect: PermissionPreparedPolicyEffect) {
    const current = [...context.access.personal, ...context.access.audiences]
        .find(policy => samePermissionPolicyTarget(policy.target, effect.target));
    const previousCells = readCurrentPermissionDecisions(context.resource.resourceType, current?.decisions ?? []);
    const finalCells = effect.operation === 'store'
        ? readCurrentPermissionDecisions(context.resource.resourceType, effect.prepared.canonical.cells) : [];
    const before = new Map(previousCells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell]));
    const after = new Map(finalCells.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell]));

    // At least one side exists for each present cell key. Missing on the other side is Inherit.
    return [...new Set([...before.keys(), ...after.keys()])].flatMap(key => {
        const previous = before.get(key);
        const next = after.get(key);
        const pair = previous ?? next!;
        const beforeValue: PermissionCell['value'] = previous?.value ?? 'inherit';
        const proposed: PermissionCell['value'] = next?.value ?? 'inherit';
        return beforeValue === proposed ? [] : [{pair: {capability: pair.capability, responsibility: pair.responsibility},
            before: beforeValue, proposed}];
    });
}

/** Present the local setting changes for each fixed audience without making a per-person claim. */
function qualitativeAudienceChanges(context: PermissionAdministrationContext, plan: PermissionPreparedLocalSave):
    NonNullable<PermissionProjectedLocalChange['audienceChanges']> {
    return plan.policies.flatMap(effect => {

        // Group and Personal effects have separate assessment scopes. This section shows only fixed audiences.
        if (effect.target.kind !== 'audience') return [];
        const audience = effect.target.audience;
        return localPolicyReviewChanges(context, effect).map(change => ({audience, ...change}));
    });
}

/** Identify actual Personal cell edits, including directed changes whose effective outcome stays the same. */
function directedPolicyEvidence(context: PermissionAdministrationContext, plan: PermissionPreparedLocalSave, onlyNamed = false): PermissionDirectedReviewEvidence {
    const targets = new Map<string, ReadonlySet<string>>();
    for (const effect of plan.policies) {
        if (effect.target.kind !== 'personal') continue;
        const pairs = localPolicyReviewChanges(context, effect).map(({pair}) => permissionPairKey(pair.capability, pair.responsibility));
        if (pairs.length) targets.set(uuidKey(effect.target.profileId), new Set(pairs));
    }
    return {targets, onlyNamed, accessChanges: [], contributions: []};
}

/** Bind an admitted mixed draft to the governing Event and its directed effects. */
function mixedAccessEvidence(context: PermissionAdministrationContext, captured: PermissionAdministrationSave,
    directed: PermissionDirectedReviewEvidence): PermissionMixedAccessEvidence | undefined {
    const hasGeneralEdit = captured.groups.length || captured.association || captured.policies.some(policy => policy.target.kind !== 'personal');
    if (!hasGeneralEdit || !captured.policies.some(policy => policy.target.kind === 'personal')) return;

    // Parent identity establishes intent without exposing another Event or changing the existing relationship check.
    const eventId = context.write.root?.eventId;
    return {eventId: eventId ? uuidKey(eventId) : null, directed};
}

/** Present potential effects with the disclosure qualifier established by any separately submitted Personal scope. */
function qualitativeReview(audienceChanges: NonNullable<PermissionProjectedLocalChange['audienceChanges']>,
    hasDirectedEdits = false): PermissionProjectedLocalChange {
    if (!audienceChanges.length) {
        return {status: 'no-affected-contributions', disclosure: 'complete', accessChanges: [], contributions: [], warnings: []};
    }
    return {status: 'informational', disclosure: 'limited', audienceChanges, accessChanges: [], contributions: [],
        warnings: hasDirectedEdits ? ['disclosure-limited'] : []};
}

/** Keep mixed fixed-audience and Personal changes independent on the delivered report. */
function directedAudienceReview(audienceChanges: NonNullable<PermissionProjectedLocalChange['audienceChanges']>,
    directed: PermissionDirectedReviewEvidence): PermissionProjectedLocalChange {
    const accessChanges = directed.accessChanges.map(row => row.change);
    const contributions = directed.contributions.map(row => row.change);
    if (!accessChanges.length && !contributions.length) return qualitativeReview(audienceChanges, directed.targets.size > 0);
    return {status: 'review', disclosure: 'limited', audienceChanges, accessChanges, contributions,
        warnings: ['disclosure-limited', ...(contributions.length ? ['remaining-contributions' as const] : [])]};
}

/** Run both confirmation stages through one evidence owner on the already prepared operation and held manager. */
async function prepareLocalReview(manager: EntityManager, context: PermissionAdministrationContext,
    plan: PermissionPreparedLocalSave, captured: PermissionAdministrationSave, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const audienceChanges = qualitativeAudienceChanges(context, plan);
    const audienceReview = captured.policies.some(policy => policy.target.kind === 'audience');
    const namedReview = captured.policies.some(policy => policy.target.kind === 'personal');
    const currentEventId = context.write.root?.eventId;
    const governingEventId = audienceReview || namedReview ? currentEventId ? uuidKey(currentEventId) : null : undefined;
    const prospectiveGroupIds = captured.groups.flatMap(group => group.operation === 'create' ? [group.groupId!] : []);
    const hasSeparateScope = plan.association?.relationshipChanged || plan.association?.acceptanceChanged || hasGroupMutationReviewEffects(plan)
        || plan.policies.some(policy => policy.target.kind === 'group');
    const named = plan.policies.flatMap(effect => effect.target.kind === 'personal' ? [effect.target.profileId] : []);

    // Fixed audiences have no subject population. An independently authorized metadata-only Group edit
    // can share this Save without creating child, registration or per-Profile review work.
    if (audienceReview && !hasSeparateScope && !named.length) {
        const report = qualitativeReview(audienceChanges);
        return {...report, prospectiveGroupIds,
            reviewToken: permissionChangeReviewToken(captured, null, report, undefined, undefined, governingEventId)};
    }

    // Only independently submitted Group or association work keeps the previous relationship-wide
    // assessment contract. A direct named review supplies exact subjects without discovery.
    const directed = directedPolicyEvidence(context, plan, namedReview && !hasSeparateScope);
    const mixed = mixedAccessEvidence(context, captured, directed);
    const assessment = await assessPermissionLocalSave(manager, context, plan, locale, hasSeparateScope ? undefined : named,
        audienceChanges.length ? directed.targets : undefined);
    const projected = await projectPermissionLocalChange(manager, context, plan, assessment, false, directed);
    const report = audienceChanges.length && mixed && !hasSeparateScope ? directedAudienceReview(audienceChanges, mixed.directed)
        : audienceChanges.length ? {...projected, audienceChanges,
            status: projected.status === 'review' ? 'review' as const : 'informational' as const, disclosure: 'limited' as const} : projected;

    // A directed-only confirmation compares the current qualified report over the exact Profile scope.
    // Private facts behind the same report must not signal a change through the Save response.
    const materialAssessment = directed.onlyNamed ? null : assessment;
    return {...report, prospectiveGroupIds,
        reviewToken: permissionChangeReviewToken(captured, materialAssessment, report, undefined, mixed, governingEventId)};
}

/** Capture finite review metadata; the existing keyed field comparison later verifies its issued intent and current material. */
function candidates(input: PermissionAdministrationSave, acknowledgement: NormalizedPermissionReviewAcknowledgementContract): PermissionAdministrationSave {
    const expected = input.groups.filter(group => group.operation === 'create').length;
    if (!contractValidator('NormalizedPermissionReviewAcknowledgement')(acknowledgement)
        || acknowledgement.prospectiveGroupIds.length !== expected) throw new ApiProblem('PRECONDITION_FAILED');
    const ids = acknowledgement.prospectiveGroupIds.map(canonicalUuid);
    if (new Set(ids).size !== ids.length) throw new ApiProblem('PRECONDITION_FAILED');
    let index = 0;
    return {...input, groups: input.groups.map(group => group.operation === 'create' ? {...group, groupId: ids[index++]!} : group)};
}

/** Perform read-only review using the same final local/association effects consumed by its eventual Save. */
export function reviewPermissionAdministrationSave(input: PermissionAdministrationSave,
    locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    return withPreparedPermissionLocalSave(input, (manager, context, plan, captured) => prepareLocalReview(manager, context, plan, captured, locale));
}

/** Commit exactly the reviewed plan before notifying Profiles whose own stored permission cells changed. */
export function saveReviewedPermissionAdministration(input: PermissionAdministrationSave,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, locale?: string): Promise<PermissionAdministrationSaveResult> {
    if (!acknowledgement?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    const reviewed = candidates(input, acknowledgement);
    const expected = acknowledgement.reviewToken;
    return withPreparedPermissionLocalSave(reviewed, async (manager, context, plan, captured) => {
        const current = await prepareLocalReview(manager, context, plan, captured, locale);
        requireFieldComparison(expected, current.reviewToken, ['material']);

        // Reuse the prepared cell comparison. Only actual named targets become mail recipients.
        const {targets} = directedPolicyEvidence(context, plan);
        const recipients = context.write.profileReferences.filter(profile => targets.has(uuidKey(profile.id))
            && (profile.userId !== null || profile.guestId !== null));
        if (plan.association) await applyPreparedPermissionAssociation(manager, context, plan.association);
        const result = await applyPreparedPermissionLocalSave(manager, plan);
        captured.prepare?.(result);
        const actorName = recipients.length ? await capturePersonalPolicyNoticeActorName(manager, captured.session.profile!.id) : undefined;
        return {result, actorName, recipients};
    }).then(async ({result, actorName, recipients}) => {

        // Commit and result validation precede private contact lookup and any external delivery.
        if (actorName !== undefined) await notifyCommittedPersonalPolicyChanges(actorName, recipients, new Date().toISOString());
        return result;
    });
}
