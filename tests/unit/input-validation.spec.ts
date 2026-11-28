/**
 * Checks safe generated input diagnostics across real server admission, public Problem projection and browser feedback
 * formatting.
 * Actual operation schemas select constraint/field/row identities for malformed scalar, metadata, combination,
 * capacity and deadline inputs.
 * English/German replies are schema-validated and compared with the client's rendering of the same saved receipt while
 * private values and validator internals remain absent.
 * No HTTP listener, Session, database or substitute validation schema is used.
 */

import type {TestValueFactory} from '../../src/types/tests/TestTypes';
import type {ApiOperationId} from '../../src/types/shared/ApiTypes';
import {describe, expect, it} from 'vitest';
import {contractValidator} from '../../src/backend/modules/api/contracts';
import {ApiProblem} from '../../src/backend/modules/api/errors';
import {validatedProblemBody} from '../../src/backend/modules/api/problem';
import {decodeApiParameters, validateApiInput} from '../../src/backend/modules/api/transport';
import {createTranslator} from '../../src/common/localization/translator';
import {formatFieldDiagnostic} from '../../src/common/localization/inputValidation';
import {problemMessage} from '../../src/frontend/composables/commands/feedback';

/**
 * Capture the actual ApiProblem thrown by one supplied synchronous admission action.
 * An unexpected error fails the class assertion, while an action which returns normally fails the test instead of
 * fabricating rejection evidence.
 * The helper awaits no asynchronous work and leaves schema validation/error construction with production owners.
 */
function rejection(operation: TestValueFactory<unknown>): ApiProblem {

    // Preserve the actual synchronous thrown object and verify its production error class before returning it.
    try { operation(); } catch (error) {
        expect(error).toBeInstanceOf(ApiProblem);
        return error as ApiProblem;
    }

    // An unexpectedly accepted input must fail this helper rather than provide synthetic rejection evidence.
    throw new Error('Expected generated input validation to reject');
}

/**
 * Validate unknown input through the real schema selected by the supplied operation ID and return its generated
 * rejection.
 * The production operation manifest retains parameter/body/multipart boundaries; no test-local schema reproduces those
 * constraints.
 * A valid input unexpectedly admitted by production causes the enclosing rejection helper to fail.
 */
function invalidInput(operation: ApiOperationId, input: unknown): ApiProblem {
    return rejection(() => validateApiInput(operation, input));
}

/**
 * Prepare and validate public English/German replies for one actual generated input problem.
 * For each selected locale, compare the browser's formatting of the saved English receipt with the server's localized
 * detail, preserving one machine error contract.
 * Return both admitted reply values for case-specific privacy assertions; no request, translator or validator is
 * mocked.
 */
function localizedReplies(problem: ApiProblem) {
    const english = validatedProblemBody(problem, 'en', 'input-diagnostic');
    const german = validatedProblemBody(problem, 'de', 'input-diagnostic');

    // Validate each actual localized reply, then reformat the same English machine receipt through the current browser locale.
    for (const [locale, body] of [['en', english], ['de', german]] as const) {
        expect(contractValidator('Problem')(body)).toBe(true);
        expect(body).toMatchObject({code: 'VALIDATION_FAILED', status: 400, params: {}});
        expect(problemMessage(createTranslator(locale), english)).toBe(body.detail);
    }
    return {english, german};
}

/**
 * Inspect actual generated input rejection metadata and shared localized server/browser feedback.
 * Each case submits a real operation input and checks finite field/rule/row identities plus private-value omission.
 * English/German output uses the actual Problem validator and current translator, with no HTTP, Session, datasource or replacement schema.
 */
describe('safe generated input diagnostics', () => {

    /**
     * Submit an oversized private description through the actual Packing metadata request schema.
     * Require the generated field/rule/16000 limit, then compare English/German public detail and browser formatting.
     * Neither submitted text nor validator prose/schema paths may enter the serialized public reply.
     */
    it('explains the actual description limit in English and German without exposing its value or validator prose', () => {

        // Keep a recognizably private oversized value as a disclosure witness before actual generated admission.
        const value = 'PRIVATE_DESCRIPTION_'.repeat(1000);
        const problem = invalidInput('updatePackingMetadata', {description: value});
        const {english, german} = localizedReplies(problem);

        // Require exact machine metadata before comparing localized wording and serialized privacy in each language.
        expect(problem.fieldErrors).toContainEqual({pointer: '/description', code: 'invalid',
            diagnostic: {field: 'description', rule: 'maxLength', limit: 16000}});
        for (const [locale, body] of [['en', english], ['de', german]] as const) {
            const messages = createTranslator(locale);
            expect(body.detail).toBe(messages.t('validation.fieldError', {
                field: messages.t('validation.fields.description'), reason: messages.t('validation.maxLength', {limit: 16000}),
            }));
            expect(JSON.stringify(body)).not.toContain('PRIVATE_DESCRIPTION_');
            expect(JSON.stringify(body)).not.toContain('must NOT have more than');
            expect(JSON.stringify(body)).not.toContain('schemaPath');
        }
    });

    /**
     * Use kind to omit the Survey title or supply whitespace while retaining an otherwise valid combination.
     * Require the precise required versus nonBlank generated rule and both localized title explanations.
     * The expected rule derives from the explicit missing/blank scenario rather than a copied validation implementation.
     */
    it.each(['missing', 'blank'] as const)('identifies a %s survey title using its precise generated rule', kind => {

        // Keep the remaining Survey form valid so the supplied missing/blank title determines the generated rule.
        const data = {description: '', combinations: [{weekday: 'MON', nthWeek: '1'}],
            ...(kind === 'blank' ? {title: '   '} : {})};
        const problem = invalidInput('createSurvey', {data});
        const {english, german} = localizedReplies(problem);

        // Compare the finite machine rule separately from locale-specific field and reason text.
        expect(problem.fieldErrors?.find(error => error.diagnostic?.field === 'title')?.diagnostic)
            .toEqual({field: 'title', rule: kind === 'missing' ? 'required' : 'nonBlank'});
        for (const [locale, body] of [['en', english], ['de', german]] as const) {
            const messages = createTranslator(locale);
            expect(body.detail).toContain(messages.t('validation.fields.title'));
            expect(body.detail).toContain(messages.t(kind === 'missing' ? 'validation.required' : 'validation.nonBlank'));
        }
    });

    /**
     * Submit an otherwise valid Survey creation request with an explicitly empty combination list.
     * Require the actual minItems diagnostic with limit1 and the localized combination/minimum-entry explanation in both languages.
     * No Survey or choice is created, and expected field identity remains separate from localized wording.
     */
    it('explains why an empty survey combination list is rejected', () => {
        const problem = invalidInput('createSurvey', {data: {title: 'Monthly meeting', description: '', combinations: []}});
        const {english, german} = localizedReplies(problem);

        // The empty list supplies its actual minimum constraint, then each locale must identify that collection.
        expect(problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic)
            .toEqual({field: 'combinations', rule: 'minItems', limit: 1});
        for (const [locale, body] of [['en', english], ['de', german]] as const) {
            const messages = createTranslator(locale);
            expect(body.detail).toContain(messages.t('validation.fields.combinations'));
            expect(body.detail).toContain(messages.t('validation.minItem'));
        }
    });

    /**
     * Submit an empty Packing metadata patch through its actual generated request schema.
     * Require request-level minProperties limit1 and the exact shared localized field-error composition in English/German.
     * A missing patch member must not become a guessed individual property or expose validator internals.
     */
    it('explains an actual empty property patch using one field in both languages', () => {
        const problem = invalidInput('updatePackingMetadata', {});
        const {english, german} = localizedReplies(problem);

        // An empty patch is a request-level minimum-property failure, followed by exact locale composition.
        expect(problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic)
            .toEqual({field: 'request', rule: 'minProperties', limit: 1});
        for (const [locale, body] of [['en', english], ['de', german]] as const) {
            const messages = createTranslator(locale);
            expect(body.detail).toBe(messages.t('validation.fieldError', {
                field: messages.t('validation.fields.request'), reason: messages.t('validation.minProperty'),
            }));
        }
    });

    /**
     * Use rule, singular and plural to compare collection/property-bound wording with actual shared formatting.
     * For each locale, require singular only at1, plural at2 and the explicit zero-item control, retaining the exact numeric limit.
     * An absent bound falls back to the safe invalid reason instead of inventing a limit.
     */
    it.each([
        {rule: 'minItems', singular: 'validation.minItem', plural: 'validation.minItems'},
        {rule: 'maxItems', singular: 'validation.maxItem', plural: 'validation.maxItems'},
        {rule: 'minProperties', singular: 'validation.minProperty', plural: 'validation.minProperties'},
        {rule: 'maxProperties', singular: 'validation.maxProperty', plural: 'validation.maxProperties'},
    ] as const)('uses singular $rule wording only for one, retaining the exact bounds', ({rule, singular, plural}) => {

        // Inspect each locale against the same explicit singular/plural bounds and missing-limit fallback.
        for (const locale of ['en', 'de']) {
            const messages = createTranslator(locale);

            // Exactly one selects singular wording; the second bound retains its actual plural numeric parameter.
            for (const limit of [1, 2]) {
                expect(formatFieldDiagnostic(messages, {field: 'request', rule, limit})).toBe(messages.t('validation.fieldError', {
                    field: messages.t('validation.fields.request'),
                    reason: limit === 1 ? messages.t(singular) : messages.t(plural, {limit}),
                }));
            }

            // Zero items is an explicit plural control, separate from the ordinary positive bounds.
            if (rule === 'minItems') {
                expect(formatFieldDiagnostic(messages, {field: 'request', rule, limit: 0})).toBe(messages.t('validation.fieldError', {
                    field: messages.t('validation.fields.request'), reason: messages.t(plural, {limit: 0}),
                }));
            }

            // Missing numeric evidence must use a safe generic reason without inventing a bound.
            expect(formatFieldDiagnostic(messages, {field: 'request', rule})).toBe(messages.t('validation.fieldError', {
                field: messages.t('validation.fields.request'), reason: messages.t('validation.invalid'),
            }));
        }
    });

    /**
     * Submit a private unsupported ballot answer under the record key1489.
     * Require the real answers/enum diagnostic without array-row metadata or the numeric record key.
     * Both public replies must omit the rejected answer and the false one-based row1490.
     */
    it('keeps a survey answer record identifier out of row numbering and does not disclose the rejected answer', () => {
        const problem = invalidInput('submitSurveyBallot', {answers: {'1489': 'PRIVATE_REJECTED_ANSWER'}});
        const {english, german} = localizedReplies(problem);

        // Record keys cannot become array-row coordinates or survive as diagnostic display metadata.
        const diagnostic = problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic;
        expect(diagnostic).toEqual({field: 'answers', rule: 'enum'});
        expect(diagnostic).not.toHaveProperty('row');
        expect(JSON.stringify(diagnostic)).not.toContain('1489');

        // Public translations retain the same privacy boundary as the finite machine diagnostic.
        for (const body of [english, german]) {
            expect(body.detail).not.toContain('1490');
            expect(JSON.stringify(body)).not.toContain('PRIVATE_REJECTED_ANSWER');
        }
    });

    /**
     * Submit an otherwise valid metadata title with an unsupported private property/value.
     * Require the real request/additionalProperties diagnostic and inspect both localized replies for omission of both private strings.
     * Unknown names cannot become visible field labels or echo raw values through public Problem construction.
     */
    it('does not echo an unsupported property name or its value into the public problem', () => {
        const problem = invalidInput('updatePackingMetadata', {title: 'Valid title', PRIVATE_PROPERTY_NAME: 'PRIVATE_PROPERTY_VALUE'});
        const {english, german} = localizedReplies(problem);

        // The unknown field is classified at request scope before inspecting both public serialized replies.
        expect(problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic)
            .toEqual({field: 'request', rule: 'additionalProperties'});
        for (const body of [english, german]) {
            expect(JSON.stringify(body)).not.toContain('PRIVATE_PROPERTY_NAME');
            expect(JSON.stringify(body)).not.toContain('PRIVATE_PROPERTY_VALUE');
        }
    });

    /**
     * Decode an actual Overview query containing two private page values instead of one scalar.
     * Require the exact query/page type diagnostic and localized page label from both public replies.
     * Repeated values fail at the real scalar decoding boundary without either supplied string being disclosed.
     */
    it('identifies a repeated page query value at the real scalar decoding boundary', () => {
        const problem = rejection(() => decodeApiParameters('getOverview', {
            path: {}, query: {page: ['PRIVATE_FIRST_PAGE', 'PRIVATE_SECOND_PAGE']}, header: {},
        }));
        const {english, german} = localizedReplies(problem);

        // Require the exact real scalar type failure before checking localized label and private repeated-value omission.
        expect(problem.fieldErrors).toEqual([{pointer: '/query/page', code: 'type',
            diagnostic: {field: 'page', rule: 'type', type: 'string'}}]);
        for (const [locale, body] of [['en', english], ['de', german]] as const) {
            expect(body.detail).toContain(createTranslator(locale).t('validation.fields.page'));
            expect(JSON.stringify(body)).not.toContain('PRIVATE_FIRST_PAGE');
            expect(JSON.stringify(body)).not.toContain('PRIVATE_SECOND_PAGE');
        }
    });

    /**
     * Submit two actual Survey combination rows with weekday missing from the second.
     * Require weekday/required with one-based row2 and the exact localized entry/field composition.
     * The numeric row is an actual array position, independently distinguished from record-shaped ballot identifiers.
     */
    it('numbers an actual combination array row from one while preserving its missing-field identity', () => {
        const problem = invalidInput('createSurvey', {data: {title: 'Monthly meeting', description: '',
                combinations: [{weekday: 'MON', nthWeek: '1'}, {nthWeek: '2'}]}});
        const {english, german} = localizedReplies(problem);

        // Verify the actual one-based array coordinate before composing the exact localized entry label.
        expect(problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic)
            .toEqual({field: 'weekday', rule: 'required', row: 2});
        for (const [locale, body] of [['en', english], ['de', german]] as const) {
            const messages = createTranslator(locale);
            const field = messages.t('validation.rowField', {row: messages.t('validation.entry'), number: 2,
                field: messages.t('validation.fields.weekday')});
            expect(body.detail).toBe(messages.t('validation.fieldError', {field, reason: messages.t('validation.required')}));
        }
    });

    /**
     * Submit an invalid nthWeek occurrence in the first otherwise valid Survey combination.
     * Require occurrence/enum with row1 and the correct localized occurrence label.
     * The private occurrence text must not appear in either public reply or fall back to an unrelated collection label.
     */
    it('recognizes the actual survey occurrence property instead of falling back to the whole combination list', () => {
        const problem = invalidInput('createSurvey', {data: {title: 'Monthly meeting', description: '',
                combinations: [{weekday: 'MON', nthWeek: 'PRIVATE_INVALID_OCCURRENCE'}]}});
        const {english, german} = localizedReplies(problem);

        // Verify the occurrence alias and actual first-row coordinate before checking both localized privacy projections.
        expect(problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic)
            .toEqual({field: 'occurrence', rule: 'enum', row: 1});
        for (const [locale, body] of [['en', english], ['de', german]] as const) {
            expect(body.detail).toContain(createTranslator(locale).t('validation.fields.occurrence'));
            expect(JSON.stringify(body)).not.toContain('PRIVATE_INVALID_OCCURRENCE');
        }
    });

    /**
     * Submit explicit wrong-type Activity capacity, Event deadline and Event timezone values to their real operation schemas.
     * Require each actual rejection to select its independent expected visible field alias.
     * This checks shared label routing without creating Activity/Event rows or replacing the authored schema constraints.
     */
    it('identifies the real activity capacity and event deadline/timezone properties through their existing labels', () => {

        // Keep expected visible aliases literal for three actual operation/property combinations.
        const cases = [
            {operation: 'addActivitySlot', input: {day: '2026-10-24', title: 'Talk', description: '',
                    startTime: null, endTime: null, maxAssignees: false, roles: []}, field: 'capacity'},
            {operation: 'updateEventMetadata', input: {bindingDeadline: false}, field: 'deadline'},
            {operation: 'updateEventMetadata', input: {deadlineTz: false}, field: 'timezone'},
        ] as const;

        // Submit each actual invalid type through its generated operation schema and inspect the selected field only.
        for (const {operation, input, field} of cases) {
            const problem = invalidInput(operation, input);
            expect(problem.fieldErrors?.find(error => error.diagnostic)?.diagnostic?.field).toBe(field);
        }
    });
});
