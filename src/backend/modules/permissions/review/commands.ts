/**
 * Reviews and rechecks one local Save through its actual qualified plan and existing transaction owner.
 * Existing field-comparison evidence binds server-issued prospective Group identities and private material.
 * No preview writes, server review store, permission revision, automatic replay or proposed self-authority
 * is introduced. A current material/authority change requires a deliberate new review before persistence.
 */
import type {EntityManager} from 'typeorm';
import type {PermissionAdministrationContext, PermissionAdministrationSave, PermissionAdministrationSaveResult,
    PermissionResourceReference} from '../../../../types/server/PermissionTypes';
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewAcknowledgementContract} from '../../../../types/shared/ApiSchemas';
import type {PermissionDirectedReviewEvidence, PermissionLocalChangeAssessment, PermissionMixedAccessEvidence,
    PermissionPreparedLocalSave, PermissionProjectedLocalChange, PermissionReviewMaterialOptions,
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
import {permissionReviewPairChanged, projectPermissionLocalChange} from './projection';
import {applyPreparedPermissionAssociation} from '../../event/linkage';
import {registrationFinanceMaterial} from '../../invoice/reading/contributions';
import {readCurrentPermissionDecisions} from '../management/policies';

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
        const proposed = change.proposed[index]!;
        return permissionReviewPairChanged(before, proposed) ? [{before, proposed}] : [];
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
export function permissionChangeReviewToken(input: PermissionAdministrationSave, assessment: PermissionLocalChangeAssessment,
    report: PermissionProjectedLocalChange, claim?: Readonly<Record<string, unknown>>, mixed?: PermissionMixedAccessEvidence): string {
    const prospectiveGroupIds = input.groups.flatMap(group => group.operation === 'create' ? [group.groupId!] : []);

    // Audience review is informational. A repeat review or rejected confirmation must not identify a private-only change.
    const audienceReview = input.policies.some(policy => policy.target.kind === 'audience');
    const digest = permissionReviewMaterial({scope: 'permission-review', actor: input.session, resource: input.resource,
        policies: input.policies, groups: input.groups, association: input.association, claim, governingEventId: mixed?.eventId},
        audienceReview || mixed ? null : assessment, report, {prospectiveGroupIds, claim: claim !== undefined, directed: mixed?.directed});
    return comparisonToken(`permission-${input.resource.resourceType}-review`, uuidKey(input.resource.resourceId),
        input.session, {material: digest});
}

/** Keep directed effects with privately selected identity, independent of presentation labels and source attribution. */
function directedReviewMaterial(directed: PermissionDirectedReviewEvidence): unknown {
    const accessChanges = directed.accessChanges.map(({profileId, change}) => ({profileId,
        resource: change.context.resource, mayOpen: change.context.mayOpen,
        pairs: change.pairs.map(({pair, before, proposed}) => ({pair,
            before: {value: before.value, protectedOwner: before.protectedOwner},
            proposed: {value: proposed.value, protectedOwner: proposed.protectedOwner}}))}));
    const contributions = directed.contributions.map(({profileId, change}) => ({profileId,
        resource: change.context.resource, mayOpen: change.context.mayOpen, content: contributionMaterial(change.content, false)}));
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
    const projection = directed ? directedReviewMaterial(directed)
        : {...visible, contributions: contributions.map(row => ({...row, content: contributionMaterial(row.content, registration),
        previousContent: row.previousContent ? contributionMaterial(row.previousContent, registration) : undefined}))};

    // Other participants can enter an organizer removal assessment solely through hidden finance. Their qualified
    // visible effects still compare above; the private receipt keeps only nonfinance evidence of the selected target.
    const subjects = assessment?.subjects.filter(subject => !limitedFinanceTargetProfileId || uuidKey(subject.profileId) === limitedFinanceTargetProfileId)
        .map(subject => subjectMaterial(subject, claim, registration, limitedFinanceTargetProfileId !== undefined));
    const state = material({...intent, subjects, projection});
    return createHmac('sha256', settings.value.sessionSecret).update(JSON.stringify({state, prospectiveGroupIds})).digest('base64url');
}

/** Identify the actual Personal cells affected by a mixed draft without carrying the full subject report into confirmation. */
function mixedAccessEvidence(context: PermissionAdministrationContext, plan: PermissionPreparedLocalSave,
    captured: PermissionAdministrationSave): PermissionMixedAccessEvidence | undefined {
    const hasGeneralEdit = captured.groups.length || captured.association || captured.policies.some(policy => policy.target.kind !== 'personal');
    if (!hasGeneralEdit || !captured.policies.some(policy => policy.target.kind === 'personal')) return;

    const targets = new Map<string, ReadonlySet<string>>();
    for (const effect of plan.policies) {
        if (effect.target.kind !== 'personal') continue;
        const profileId = uuidKey(effect.target.profileId);
        const prior = context.access.personal.find(policy => policy.target.kind === 'personal' && uuidKey(policy.target.profileId) === profileId);
        const current = readCurrentPermissionDecisions(plan.resource.resourceType, prior?.decisions ?? []);
        const final = effect.operation === 'store' ? readCurrentPermissionDecisions(plan.resource.resourceType, effect.prepared.canonical.cells) : [];
        const before = new Map(current.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell.value]));
        const after = new Map(final.map(cell => [permissionPairKey(cell.capability, cell.responsibility), cell.value]));
        const pairs = [...new Set([...before.keys(), ...after.keys()])].filter(pair => before.get(pair) !== after.get(pair));
        if (pairs.length) targets.set(profileId, new Set(pairs));
    }

    // Parent identity establishes intent without exposing another Event or changing the existing relationship check.
    const eventId = context.write.root?.eventId;
    return {eventId: eventId ? uuidKey(eventId) : null, directed: {targets, accessChanges: [], contributions: []}};
}

/** Run both confirmation stages through one evidence owner on the already prepared operation and held manager. */
async function prepareLocalReview(manager: EntityManager, context: PermissionAdministrationContext,
    plan: PermissionPreparedLocalSave, captured: PermissionAdministrationSave, locale?: string): Promise<NormalizedPermissionChangeReviewContract> {
    const mixed = mixedAccessEvidence(context, plan, captured);
    const assessment = await assessPermissionLocalSave(manager, context, plan, locale);
    const report = await projectPermissionLocalChange(manager, context, plan, assessment, false, mixed?.directed);
    return {...report, prospectiveGroupIds: captured.groups.flatMap(group => group.operation === 'create' ? [group.groupId!] : []),
        reviewToken: permissionChangeReviewToken(captured, assessment, report, undefined, mixed)};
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

/** Recheck current authority/material consequences, then commit exactly the reviewed plan on that same manager. */
export function saveReviewedPermissionAdministration(input: PermissionAdministrationSave,
    acknowledgement: NormalizedPermissionReviewAcknowledgementContract, locale?: string): Promise<PermissionAdministrationSaveResult> {
    if (!acknowledgement?.reviewToken) throw new ApiProblem('PRECONDITION_REQUIRED');
    const reviewed = candidates(input, acknowledgement);
    const expected = acknowledgement.reviewToken;
    return withPreparedPermissionLocalSave(reviewed, async (manager, context, plan, captured) => {
        const current = await prepareLocalReview(manager, context, plan, captured, locale);
        requireFieldComparison(expected, current.reviewToken, ['material']);

        if (plan.association) await applyPreparedPermissionAssociation(manager, context, plan.association);
        const result = await applyPreparedPermissionLocalSave(manager, plan);
        captured.prepare?.(result);
        return result;
    });
}
