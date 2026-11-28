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


/**
 * Coordinates standalone Survey creation, ballot/result delivery and owner-only root/settings operations.
 * Direct document flows and versioned routes share parsing, views and feature mutations; the Survey feature owns
 * ballot validation/replacement, while DBAL owns root/choice inserts and property locks. Shared property, archival,
 * permission-state deletion and image-swap owners retain their existing behavior. Survey ownership/response-based
 * participation stays distinct from general entity administration, and prepared structural reads do not activate
 * the normalized permission engine on these routes.
 */

import type {
    MutationResultContract,
    SurveyBallotInputContract,
    SurveyCombinationInputContract,
    SurveyCreateInputContract,
    SurveyCreatedContract,
    SurveyDuplicateContract,
    SurveyMetadataContract,
    SurveyMetadataPatchContract,
    SurveyResponseViewContract,
    SurveySettingsContract,
} from '../../types/shared/ApiSchemas';
import {hasAccountProfile} from './userController';
import {QueryFailedError, type EntityManager} from 'typeorm';
import {entityDuplicateAvailability, normalizeBasicProperties} from './entity/properties';
import {assertEntityPropertyContext} from '../modules/event/linkage';
import {
    classifyArchiveCommandError, getArchiveStates, projectArchiveActions, setOwnedSurveyArchive,
} from '../modules/entityArchival';
import {comparisonToken, entityTag} from '../modules/api/transport';
import Joi from 'joi';
import {Survey} from '../modules/database/entities/surveys/Survey';
import {SurveyCombination} from '../modules/database/entities/surveys/SurveyCombination';

import * as surveyService from '../modules/database/services/SurveyService';
import {deleteRootWithPermissionState} from '../modules/permissions/management/cleanup';
import {APIError, ValidationError} from '../modules/lib/errors';
import {requireSessionProfileId} from '../modules/lib/identity/session';
import {checkNewImage, performImageSwap, removeImage} from '../modules/lib/files/fileCommons';
import {ApiProblem} from '../modules/api/errors';
import {addCombination, submitResponses} from '../modules/survey';
import {requireApiProfileId} from '../modules/api/session';
import {archiveKey} from '../modules/archive/policy';
import {projectEntityHeader} from '../modules/lib/presentation/entityCards';
import {presentSurveyView} from '../modules/survey/presentation';
import type {SurveyViewContext} from '../../types/shared/SurveyTypes';
import {sameUuid} from '../../common/lib/uuid';
import type {SessionLike} from '../../types/server/PermissionTypes';
import type {BasicEntityPropertyPatch} from '../../types/server/EntityTypes';

import type {WeekDay, WeekInMonth} from '../../types/shared/SurveyTypes';
import type {EntityBase} from '../../types/server/UserTypes';
import {surveyWeekdays, surveyOccurrences} from '../../common/generated/domainChoices';
import type {SurveyMutationPreparation, SurveyCombinationInput, MonthlySurveyDay, SurveyConstraintError} from '../../types/server/SurveyServerTypes';

const CREATE_TEMPLATE = 'surveyor/survey-create';

/**
 * Classify one declared occurrence value with the existing decimal-digit predicate for the legacy form's numeric branch.
 * The caller supplies the canonical authored occurrence list before constructing Joi alternatives.
 * This is branch selection, not a separate recurring-date vocabulary or calendar expansion.
 */
function isNumericOccurrence(value: string): boolean {
    return /^\d+$/u.test(value);
}

/**
 * Decode the legacy Survey form into trimmed title/description and the closed recurring-choice creation shape.
 * Accept array or numeric-keyed combination input, validate all choices and normalize numeric weeks into saved nthWeek strings.
 * Return the creation projection; Joi rejection carries the original body in ValidationError, while existing native input failures remain unchanged.
 */
export function preprocessCreate(body: any): Partial<Survey> & SurveyCombinationInput {

    // The form parser can supply numeric-keyed objects. Missing input becomes
    // an empty set so the existing minimum-choice validator owns its rejection.
    let combos = body.combinations;
    if (!combos) {
        combos = [];
    } else if (!Array.isArray(combos)) {

        // qs parsing gives an object with numeric keys
        combos = Object.values(combos);
    }

    // Retain the canonical weekday/week choices and trimmed form fields before
    // any conversion to persisted combination properties.
    const schema = Joi.object({
        title: Joi.string().trim().required(),
        description: Joi.string().trim().allow('').required(),
        combinations: Joi.array()
            .items(
                Joi.object({
                    weekday: Joi.string()
                        .valid(...surveyWeekdays)
                        .required(),
                    week: Joi.alternatives()
                        .try(Joi.number().integer().valid(...surveyOccurrences.filter(isNumericOccurrence).map(Number)),
                            Joi.string().valid(...surveyOccurrences.filter(value => !isNumericOccurrence(value))))
                        .required()
                })
            )
            .min(1)
            .required()
    });

    // Validate the explicit creation projection; diagnostics retain the original
    // submitted body for the existing form error/redraw path.
    const {error, value} = schema.validate(
        {
            title: body.title?.trim(),
            description: body.description?.trim(),
            combinations: combos
        },
        {abortEarly: false, allowUnknown: false}
    );

    if (error) {

        // Combine all messages into one
        const msg = error.details.map((d: any) => d.message).join(', ');

        // Throw a ValidationError to be caught by your centralized error handler
        throw new ValidationError(CREATE_TEMPLATE, msg, {body});
    }

    // Stored nthWeek uses the declared string union. Convert numeric choices
    // once while preserving LAST and the validated combination order.
    const normalized: Partial<SurveyCombination>[] = value.combinations.map(
        (c: MonthlySurveyDay) => ({
            weekday: c.weekday,
            nthWeek: (typeof c.week === 'number' ? String(c.week) : c.week) as WeekInMonth,
        })
    );

    return {
        title: value.title,
        description: value.description || null,
        combinations: normalized,
    };
}

/**
 * Adapt preprocessed Survey fields to the existing standalone transactional creator.
 * Forward the owner, title/description/header and each recurring nthWeek under the DBAL's week spelling, then return its generated ID.
 * The caller owns actor/input admission; this adapter introduces no Event association or response copying.
 */
export async function createEntity(
    ownerId: string,
    p: Partial<Survey> & SurveyCombinationInput,
) {

    // Translate the controller's nthWeek spelling into the existing DBAL input;
    // the service owns related inserts and no Event association is introduced here.
    return surveyService.createSurveyTx(
        ownerId,
        p.title!,
        p.description!,
        p.combinations.map((it) => ({
            weekday: it.weekday!,
            week: it.nthWeek!,
        })),
        p.headerImg,
    );
}

/**
 * Read the selected Survey's structural choices followed by its grouped named responses.
 * Return those independent results with the supplied root for existing view consumers.
 * This sequence establishes no common snapshot or additional respondent permission; the calling workflow owns admission.
 */
export async function fetchForView(survey: Survey) {
    const combinations = await surveyService.getCombinationsBySurveyId(survey.id);
    const responses = await surveyService.getResponsesSorted(survey.id);
    return {survey, combinations, responses};
}

/**
 * Read only the supplied Survey's recurring choices after the adapter has admitted duplication.
 * Return the actual ordered structural rows without loading answers or creating a destination.
 * The later create operation retains independent actor and validation requirements.
 */
async function fetchForDuplicate(survey: Survey) {
    return await surveyService.getCombinationsBySurveyId(survey.id);
}

/**
 * Compose current-owner admission and Survey deletion with the shared permission-state cleanup transaction.
 * Reload the held root for its actual header reference, delete through the same manager and return that reference for later cleanup.
 * The session must still own the locked Survey; rejection prevents dependent deletion and archive remains a separate lifecycle.
 */
export async function deleteEntity(survey: Survey, session: SessionLike) {
    return deleteRootWithPermissionState({type: 'survey', id: survey.id},
        async function removeStoredSurvey(manager, current) {

            // The existing Survey projection owns the current file reference;
            // no header fields are added to generic lifecycle/source contracts.
            const stored = await requireSurvey(current.id, manager);
            await surveyService.deleteSurvey(current.id, manager);
            return stored.headerImg ?? undefined;
        }, undefined, async function admitCurrentSurvey(manager, current) {
            const profileId = requireApiProfileId(session);
            if (!sameUuid(profileId, current.ownerId)) throw new ApiProblem('FORBIDDEN');
        });
}

/**
 * Apply the existing image-swap workflow to this Survey and optional uploaded file.
 * Delegate path persistence to SurveyService, preserve its void-result prior-image fallback and return the direct-form success message.
 * Upload validation/persistence failures propagate; old/new file retirement remains best-effort under the shared owner.
 */
async function updateHeaderImg(entity: EntityBase, file?: Express.Multer.File) {
    await performImageSwap(entity, surveyService.updateHeaderImage, file);
    return 'Image updated';
}

/**
 * Clear this Survey's header through the same image-swap operation used for replacement.
 * Persist the empty selection, retain best-effort retirement of the original reference and return the direct-form message.
 * This wrapper adds no current-value precondition, root reload or speculative deletion policy.
 */
async function deleteHeaderImg(entity: EntityBase) {
    await performImageSwap(entity, surveyService.updateHeaderImage);
    return 'Image deleted';
}

/**
 * Surveys keep their owner-only authorization in the shared property controller. Normalize before
 * locking, then check existence under the lock so a concurrent deletion cannot report a false save.
 * The service receives a plain patch and transaction manager, never request-specific error policy.
 */
export async function updateProperties(entity: EntityBase, body: unknown) {
    const patch = normalizeBasicProperties(body);
    await saveSurveyProperties(entity.id, patch);
    return 'Properties updated';
}

/** Both transports retain the existing property lock and persistence owner.
 * Versioned calls check the captured owner under that lock and build their
 * response from the same current row without a fallible postcommit read. */
async function saveSurveyProperties(id: string, patch: BasicEntityPropertyPatch, session?: SessionLike) {
    return surveyService.withSurveyLock(id, async function saveLocked(manager, current) {

        // Direct-call admission remains with its existing adapter. The added transport
        // checks its own actor against current ownership before the shared write.
        assertEntityPropertyContext(current);
        if (session) await requireSurveyOwner(current as Survey, session, manager);

        // Metadata tokens identify returned values for draft refresh only. They
        // are not write preconditions and do not change last-write behavior.
        const result = session ? surveyMetadataResult({...current, ...patch} as Survey, session) : undefined;
        await surveyService.updateSurveyProperties(current.id, patch, manager);
        return result;
    });
}

/**
 * Require an admitted Profile and its ownership of the supplied Survey owner evidence.
 * Reject missing identity or a different owner through the existing API errors; general administrator masks do not grant this method.
 * The optional manager signature creates no additional query or lock, so callers retain responsibility for current row evidence.
 */
async function requireSurveyOwner(survey: Pick<Survey, 'ownerId'>, session: SessionLike, manager?: EntityManager): Promise<void> {
    const profileId = requireApiProfileId(session);
    if (!sameUuid(profileId, survey.ownerId)) throw new ApiProblem('FORBIDDEN');
}

/**
 * Load the requested Survey on the optional existing manager and return the real row.
 * Translate absence to the existing NOT_FOUND problem while letting database failure propagate.
 * Root existence alone grants no owner, ballot or header permission; callers perform their separate admission.
 */
async function requireSurvey(id: string, manager?: EntityManager): Promise<Survey> {
    const survey = await surveyService.getSurveyById(id, manager);
    if (!survey) throw new ApiProblem('NOT_FOUND');
    return survey;
}

/** Project named answers from the same shared reads as the voting projection.
 * Missing choices remain omitted and display No in the client. No profile email,
 * account identity, raw response handle or stored image path crosses this boundary. */
export async function readSurvey(id: string, session: SessionLike) {
    const profileId = requireApiProfileId(session);
    const survey = await requireSurvey(id);
    const {combinations, responses} = await fetchForView(survey);

    // Keep one answer map per visible participant. The grouped query is
    // authoritative for names and grouping; no second ballot or results owner exists.
    const results: SurveyResponseViewContract[] = [];
    for (const [respondentId, answers] of Object.entries(responses)) {
        const values: SurveyBallotInputContract['answers'] = {};
        for (const answer of answers) values[String(answer.combinationId)] = answer.answer ?? 'no';
        results.push({profileId: respondentId, name: answers[0].name, answers: values});
    }
    const context = {
        responses: results, ownAnswers: results.find(response => response.profileId === profileId)?.answers ?? {},
        profileName: session.profile!.name ?? '',
        capabilities: {manageSettings: sameUuid(profileId, survey.ownerId), addCombination: true, submitBallot: true},
    } satisfies Required<SurveyViewContext>;

    // Existing voting and named-result owners provide their exact current context. The same shared view
    // builder accepts ordinary structure alone for staged read-only delivery without fabricating ballots.
    const data = presentSurveyView({id, title: survey.title, description: survey.description ?? null, combinations},
        {...projectEntityHeader('survey', survey), archived: Boolean(survey.archivedAt)}, context);
    return {data, etag: entityTag('survey-view', {data, profileId})};
}

/**
 * Require the current API Profile and an actual account-backed Profile for standalone creation.
 * Reject guests or absent identity through the existing problems before creation work begins.
 * This guard performs no persistence or destination lookup and does not authorize a duplicated source read.
 */
export function requireSurveyCreation(session: SessionLike): void {
    requireApiProfileId(session);
    if (!hasAccountProfile(session)) throw new ApiProblem('FORBIDDEN');
}

/** Decode the versioned recurring-choice names into the form parser,
 * then invoke its existing transactional creator. The shared operation alone owns
 * validation/normalization and persistence; this adapter adds no parent or ACLs. */
export async function createSurvey(body: SurveyCreateInputContract, file: Express.Multer.File | undefined, session: SessionLike): Promise<SurveyCreatedContract> {
    requireSurveyCreation(session);
    checkNewImage(file);
    const parsed = preprocessCreate({...body, combinations: body.combinations.map(combination => ({weekday: combination.weekday, week: combination.nthWeek}))});

    // Only admitted upload bytes may supply a persisted path. Creation retains
    // the established transaction and has no fallible postcommit projection read.
    parsed.headerImg = file?.path;
    const id = await createEntity(requireApiProfileId(session), parsed);
    return {id};
}

/** Duplicate reads retain the shared owner grant and copy only form content.
 * Ballots, header, owner, archival and any unrelated feature state are excluded. */
export async function readSurveyDuplicate(id: string, session: SessionLike): Promise<SurveyDuplicateContract> {
    const survey = await requireSurvey(id);
    await requireSurveyOwner(survey, session);
    const combinations = await fetchForDuplicate(survey);
    return {title: survey.title, description: survey.description ?? null,
        combinations: combinations.map(combination => ({weekday: combination.weekday, nthWeek: combination.nthWeek}))};
}

/** Metadata refresh identity is independent from ballots and new combinations.
 * It supplies no optimistic write guarantee beyond the existing property owner. */
function surveyMetadataResult(survey: Survey, session: SessionLike) {
    const data: SurveyMetadataContract = {
        entityType: 'survey', id: survey.id, values: {title: survey.title, description: survey.description ?? null},
        editableFields: ['title', 'description'], currentEventId: null, archived: Boolean(survey.archivedAt), inheritedArchived: false,
    };
    return {data, etag: entityTag('survey-meta', {data, profileId: session.profile!.id})};
}

/**
 * Read this Survey and require its current supplied owner context before preparing editable metadata.
 * Return only title/description, root appearance facts and the existing read-identity ETag.
 * The metadata token is a refresh/comparison identity, not a new optimistic write precondition.
 */
export async function readSurveyMetadata(id: string, session: SessionLike) {
    const survey = await requireSurvey(id);
    await requireSurveyOwner(survey, session);
    return surveyMetadataResult(survey, session);
}

/**
 * Copy an object-shaped Survey metadata patch before generated closed-shape validation.
 * Trim a string title and translate only an exactly empty description to null; other inputs retain their existing values.
 * Nonobjects/arrays pass through for validation, and this normalization changes no saved row or actor authority.
 */
export function normalizeSurveyMetadataPatch(body: unknown): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const patch = {...body} as Record<string, unknown>;
    if (typeof patch.title === 'string') patch.title = patch.title.trim();
    if (patch.description === '') patch.description = null;
    return patch;
}

/** Versioned property saves retain last-write behavior under its existing
 * root lock. No comparison token is accepted as authority or stale-write evidence. */
export async function patchSurveyMetadata(id: string, body: SurveyMetadataPatchContract, session: SessionLike) {
    const survey = await requireSurvey(id);
    const profileId = requireSessionProfileId(session);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new APIError('Invalid property update.', {}, 400);
    for (const field of Object.keys(body)) {
        if (field !== 'title' && field !== 'description') throw new APIError('Unknown entity property.', {field}, 400);
        if (!sameUuid(profileId, survey.ownerId)) throw new APIError('Not allowed to edit this property.', {field}, 403);
    }
    const patch = normalizeBasicProperties(body);
    return (await saveSurveyProperties(id, patch, session))!;
}

/** Compose the shared settings presentation with only applicable survey actions.
 * The lifecycle feature owns archive eligibility; no permission matrix, event
 * selector, automatic schedule or administrator list is disclosed or introduced. */
export async function readSurveySettings(id: string, session: SessionLike): Promise<SurveySettingsContract> {
    const survey = await requireSurvey(id);
    await requireSurveyOwner(survey, session);
    const duplicate = entityDuplicateAvailability(true, session);
    const reference = {type: 'survey' as const, id};
    const archive = (await getArchiveStates([reference])).get(archiveKey(reference))!;
    const archiveActions = projectArchiveActions(archive, sameUuid(session.profile?.id, archive.ownerId));

    // Settings tokens describe the rendered image only. Header writes deliberately
    // retain their existing last-write behavior instead of adding a concurrency rule.
    return {id, title: survey.title, ...projectEntityHeader('survey', survey),
        settingsToken: comparisonToken('survey-settings', id, session, {header: survey.headerImg ?? null}),
        editableFields: ['title', 'description'], currentEvent: null, access: null,
        capabilities: {editHeader: true, linkEvent: false, managePermissions: false,
            ...duplicate, remove: true, manageArchive: archiveActions.canManage,
            archive: archiveActions.canArchive, restore: archiveActions.canRestore},
        archive: {direct: archive.directArchived, inherited: false, archivedAt: survey.archivedAt?.toISOString() ?? null,
            autoArchivePaused: false, eventUrl: null}};
}

/** Any admitted account or registered guest may extend the shared choices.
 * The finite generated input constrains transport and the existing unique
 * index remains authoritative, including a choice added after the caller read. */
export async function addSurveyCombination(id: string, body: SurveyCombinationInputContract, session: SessionLike,
    prepare?: SurveyMutationPreparation): Promise<MutationResultContract> {
    requireApiProfileId(session);
    const survey = await requireSurvey(id);
    prepare?.({changed: true});
    try {
        await addCombination(survey, body.weekday, body.nthWeek);
    } catch (failure) {

        // This operation inserts only one generated-ID recurring choice. Its
        // duplicate-key rejection confirms that the weekday/occurrence already
        // exists; classify it without exposing driver text or adding a racy
        // precheck. Every other persistence failure retains normal uncertainty.
        if (failure instanceof QueryFailedError
            && (failure.driverError as Error & SurveyConstraintError).code === 'ER_DUP_ENTRY') {
            throw new ApiProblem('SURVEY_COMBINATION_EXISTS');
        }
        throw failure;
    }
    return {changed: true};
}

/** Submit exactly this profile's supplied ballot through the shared
 * validator/replacement operation. Omitted choices and empty ballots retain their
 * existing meaning, and no stronger concurrent persistence guarantee is added. */
export async function submitSurveyBallot(id: string, body: SurveyBallotInputContract, session: SessionLike,
    prepare?: SurveyMutationPreparation): Promise<MutationResultContract> {
    requireApiProfileId(session);
    const survey = await requireSurvey(id);
    prepare?.({changed: true});
    await submitResponses(survey, session, body.answers);
    return {changed: true};
}

/**
 * Resolve this Survey and require its admitted owner before an upload is allowed to write bytes.
 * Return that real root for the shared upload adapter, preserving NOT_FOUND/FORBIDDEN and query failures.
 * The separate header command still owns persistence and best-effort file cleanup; no general ACL interface is introduced.
 */
export async function requireSurveyHeaderWrite(id: string, session: SessionLike): Promise<Survey> {
    const survey = await requireSurvey(id);
    await requireSurveyOwner(survey, session);
    return survey;
}

/** Prepare the acknowledgement before the established image-swap operation and return its completed result.
 * The swap owner keeps best-effort upload cleanup on rejected persistence and previous-file cleanup after
 * acknowledged persistence; rejection does not itself prove rollback and no postcommit root read is added. */
export async function setSurveyHeader(id: string, file: Express.Multer.File | undefined, session: SessionLike,
    prepare?: SurveyMutationPreparation): Promise<MutationResultContract> {
    const survey = await requireSurveyHeaderWrite(id, session);
    const changed = Boolean(file || survey.headerImg);
    prepare?.({changed});
    if (file) await updateHeaderImg(survey, file);
    else await deleteHeaderImg(survey);
    return {changed};
}

/**
 * Require an admitted Profile, resolve the Survey and return its stored header reference when present.
 * Missing root/header retains NOT_FOUND; the surrounding delivery adapter confines and streams the file.
 * This read shares ordinary detail-page admission rather than requiring owner-only header mutation authority.
 */
export async function readSurveyHeaderPath(id: string, session: SessionLike): Promise<string> {
    requireApiProfileId(session);
    const survey = await requireSurvey(id);
    if (!survey.headerImg) throw new ApiProblem('NOT_FOUND');
    return survey.headerImg;
}

/** Archive and restore retain the shared lifecycle feature's locked owner checks,
 * idempotence and separation from permanent deletion and file retention. */
export async function setSurveyArchived(id: string, archived: boolean, session: SessionLike,
    prepare?: SurveyMutationPreparation): Promise<MutationResultContract> {
    requireApiProfileId(session);
    try {

        // Prepare the established Survey acknowledgement before the lifecycle transaction can write.
        prepare?.({changed: true});
        await setOwnedSurveyArchive(id, archived, session);
        return {changed: true};
    } catch (error) {
        throw classifyArchiveCommandError(error, archived);
    }
}

/** Delete through the original simple survey operation, then retire its header
 * using the same best-effort cleanup as shared deletion. Archive is independent. */
export async function deleteSurvey(id: string, session: SessionLike,
    prepare?: SurveyMutationPreparation): Promise<MutationResultContract> {
    const survey = await requireSurvey(id);
    await requireSurveyOwner(survey, session);
    prepare?.({changed: true});
    const header = await deleteEntity(survey, session);
    if (header) removeImage(header);
    return {changed: true};
}
