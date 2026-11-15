/**
 * Owns the server-document bootstrap JSON encoding and browser admission boundary before reactive application state exists.
 * Every declared bootstrap field, including optional feature seeds, has one required validator binding;
 * unknown fields fail closed and generated feature validators load only when those payloads are present.
 * Local presentation-only variants admit exact documented fields, while API projections reuse their
 * generated contracts rather than copied schema logic. Decoding preserves the validated whole object
 * so server entry/feedback/completion outcomes cannot be dropped by a reconstruction list. Encoding
 * escapes HTML-script delimiters without changing feature values; actor/visit/secret lifetimes remain
 * with context and mounted feature owners after structural admission.
 */

import type {FrontendBootstrapValidators} from '../../../types/browser/FrontendAppTypes';
import type {FrontendBootstrap, PackingPageError} from '../../../types/shared/FrontendTypes';
import {validateSessionView} from '../../../../.generated/api/v1/browser/validateSessionView.mjs';
import {validateProblem} from '../../../../.generated/api/v1/browser/validateProblem.mjs';
import {validatePageEntryOutcome} from '../../../../.generated/api/v1/browser/validatePageEntryOutcome.mjs';
import {validateEntryNotice} from '../../../../.generated/api/v1/browser/validateEntryNotice.mjs';
import {frontendIdentityFeedback} from '../../../common/lib/frontendIdentity';
import {isPlainMessageKey} from '../../../common/localization/translator';

/** Every declared field has one validation owner. The required mapped keys deliberately
 * include optional bootstrap properties: a new renderer field must also define its browser
 * boundary here. Decoding preserves the validated object instead of maintaining a second
 * reconstruction whitelist that can silently discard a server-owned outcome. */
const bootstrapValidators = {
    session: validateSessionView,
    landing: validateLanding,
    commonPage: validateCommonPage,
    profileWorkflow: validateProfileWorkflow,
    pageEntry: validatePageEntryOutcome,
    pageNotice: validateEntryNotice,
    pageCompletion: validateCompletion,
    help: validateHelp,
    passwordReset: validateReset,
    identityProblem: validateProblem,
    identityFeedback: validateIdentityFeedback,
    guestEntry: validateGuest,
    packingError: validatePackingError,
    packingCreateContext: validatePackingCreate,
    packingSelectedEvent: validateSelectedEvent,
    packingDuplicate: validatePackingDuplicate,
    driversCreateContext: validateDriversCreate,
    driversSelectedEvent: validateSelectedEvent,
    driversDuplicate: validateDriversDuplicate,
    surveyCreateContext: validateSurveyCreate,
    surveyDuplicate: validateSurveyDuplicate,
    activityCreateContext: validateActivityCreate,
    activitySelectedEvent: validateSelectedEvent,
    activityDuplicate: validateActivityDuplicate,
    eventEntry: validateEventEntry,
    eventCreateContext: validateEventCreateContext,
    eventDuplicate: validateEventDuplicate,
    personalLink: validateString,
    overview: validateOverview,
    initialUrl: validateString,
} satisfies FrontendBootstrapValidators;

/**
 * Validate an unknown bootstrap object completely before returning it as FrontendBootstrap to startup.
 * Require a nonarray record with its own session field, reject unknown top-level keys and await
 * each actual field validator. Invalid shape/field throws a bounded internal bootstrap error;
 * lazy validator-import failure propagates. Preserve the admitted object intact rather than
 * copying a second whitelist that might discard a server-owned redirect/feedback/completion.
 */
export async function decodeBootstrap(value: unknown): Promise<FrontendBootstrap> {
    if (!isRecord(value) || !Object.hasOwn(value, 'session')) throw new Error('Invalid frontend bootstrap.');

    for (const [field, payload] of Object.entries(value)) {
        if (!Object.hasOwn(bootstrapValidators, field)) throw new Error('Invalid frontend bootstrap field.');
        const validate = bootstrapValidators[field as keyof FrontendBootstrap];
        if (!await validate(payload)) throw new Error(`Invalid frontend bootstrap field: ${field}.`);
    }

    // All declared values have crossed their runtime validator; preserving them together
    // keeps admission, feedback and confirmed completion intact during hydration.
    return value as unknown as FrontendBootstrap;
}

/**
 * Narrow unknown input to a nonnull nonarray object for local presentation-variant checks.
 * This is only a structural prerequisite, not a plain-prototype, field whitelist or permission
 * guarantee. Each consuming validator supplies its exact allowed keys/types before bootstrap
 * state can enter the application.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Accept only a string for bootstrap's declared plain-string fields such as initial URL or personal link.
 * This helper performs no URL safety, identity or secret-lifetime decision. Those field owners
 * recheck destination/current actor at use time; an admitted string alone never authorizes
 * navigation, a command or publication in another visit.
 */
function validateString(value: unknown): boolean {
    return typeof value === 'string';
}

/**
 * Validate the landing suggestion as an exact one-field object selecting one currently rendered feature link family.
 * Require string quickCreate in the finite supported landing choices and reject extra fields.
 * The random suggestion is presentation only; acceptance grants neither create permission nor
 * action dispatch, which the selected destination's actual entry owner admits separately.
 */
function validateLanding(value: unknown): boolean {
    return isRecord(value) && Object.keys(value).length === 1
        && typeof value.quickCreate === 'string'
        && ['survey', 'event', 'activity', 'packing', 'drivers'].includes(value.quickCreate);
}

/**
 * Admit only the private document's bounded workflow presentation variant, never a serialized account/Profile entity.
 * entry carries only kind, token carries exactly its bearer string and kind, while deactivate/
 * delete-account carry only kind plus string value. Reject cross-variant/extra fields so an
 * input form cannot inherit another variant's token/preview/error state. Mounted workflow owns
 * secret lifetime and actual server command/identity admission after this structural check.
 */
function validateProfileWorkflow(value: unknown): boolean {
    if (!isRecord(value)) return false;

    // Each variant owns only its presentation fields. In particular, an
    // input form cannot acquire another variant's preview, token or error identity.
    if (value.kind === 'entry') return Object.keys(value).length === 1;
    if (value.kind === 'token') return typeof value.token === 'string' && Object.keys(value).length === 2;
    if (value.kind !== 'deactivate' && value.kind !== 'delete-account' || typeof value.value !== 'string') return false;
    return Object.keys(value).every(key => ['kind', 'value'].includes(key));
}

/**
 * Validate escaped common message/error presentation fields from an unknown bootstrap value.
 * Require string message and any supplied plain message key; error requires HTTP-range integer
 * status and optional string stack, while message requires known severity and optional valid
 * status. Reject unlisted keys/diagnostic objects, leaving rendering/current-route ownership
 * with the common page rather than admitting URL-selected HTML or feature command state.
 */
function validateCommonPage(value: unknown): boolean {

    // Both variants render escaped text. Explicit fields keep error stacks out of
    // message data and bound status to the document's HTTP presentation range.
    if (!isRecord(value) || typeof value.message !== 'string'
        || value.messageKey !== undefined && !isPlainMessageKey(value.messageKey)) return false;
    const validStatus = Number.isInteger(value.status) && Number(value.status) >= 100 && Number(value.status) <= 599;
    if (value.kind === 'error') {
        return validStatus && (value.stack === undefined || typeof value.stack === 'string')
            && Object.keys(value).every(key => ['kind', 'message', 'messageKey', 'status', 'stack'].includes(key));
    }
    return value.kind === 'message' && typeof value.severity === 'string'
        && ['info', 'success', 'warning', 'error'].includes(value.severity)
        && (value.status === undefined || validStatus)
        && Object.keys(value).every(key => ['kind', 'severity', 'message', 'messageKey', 'status'].includes(key));
}

/**
 * Admit the exact four-field application completion receipt: nullable/string context, destination string, plain message key and success/info kind.
 * The receipt is presentation for a previously confirmed command, not an API result or grant.
 * Context/view owners recheck actor and destination before rendering; this structural predicate
 * never confirms a new command, navigates or retains feature callbacks/secrets.
 */
function validateCompletion(value: unknown): boolean {
    if (!isRecord(value)) return false;
    return Object.keys(value).length === 4 && (value.context === null || typeof value.context === 'string')
        && typeof value.destination === 'string' && isPlainMessageKey(value.messageKey)
        && (value.kind === 'success' || value.kind === 'info');
}

/**
 * Accept only a string in the shared finite identity-feedback vocabulary.
 * This preserves known login/activation/recovery presentation identity without guessing a catalog
 * key from arbitrary server text. Actual workflow/Session owners still control when the label
 * applies and whether any identity command was confirmed.
 */
function validateIdentityFeedback(value: unknown): boolean {
    return typeof value === 'string' && frontendIdentityFeedback.includes(value as typeof frontendIdentityFeedback[number]);
}

// Require every declared admission label at the browser boundary. An added
// server outcome must update this owner too, instead of silently failing hydration.
const packingPageErrors = {
    'packing.notFound': true,
    'packing.eventRegistrationRequired': true,
    'common.notAllowed': true,
} satisfies Record<PackingPageError, true>;

/**
 * Admit only an own key of the complete declared Packing page-error message map.
 * The satisfies constraint keeps that map aligned with the authored bootstrap union.
 * Unknown/prototype-like strings are rejected rather than rendered as guessed translation keys;
 * entry permission, query retirement and safe message placement stay with their actual owners.
 */
function validatePackingError(value: unknown): boolean {
    return typeof value === 'string' && Object.hasOwn(packingPageErrors, value);
}

/**
 * Lazily validate an initial Help page payload with the generated HelpPageData contract.
 * Only present Help seeds load that feature validator, including its actual structured document
 * tokens rather than accepting arbitrary markup. Return its boolean and propagate import failure;
 * locale admission and escaped/rich rendering remain with Help/context owners.
 */
async function validateHelp(value: unknown): Promise<boolean> {
    const {validateHelpPageData} = await import('../../../../.generated/api/v1/browser/validateHelpPageData.mjs');
    return validateHelpPageData(value);
}

/**
 * Lazily validate initial password-reset form evidence as generated PasswordResetCheck or a known Problem.
 * A valid rejected check is therefore readable bootstrap presentation rather than malformed data.
 * The mounted identity owner retains bearer/current workflow and explicit reset submission;
 * this predicate neither consumes the token nor confirms password mutation.
 */
async function validateReset(value: unknown): Promise<boolean> {
    const {validatePasswordResetCheck} = await import('../../../../.generated/api/v1/browser/validatePasswordResetCheck.mjs');
    return validatePasswordResetCheck(value) || validateProblem(value);
}

/**
 * Lazily admit the generated GuestEntry projection used by the mounted guest identity/resource-entry journey.
 * Reuse the actual API shape rather than serialized identity entities or copied local fields.
 * The boolean proves structure only; explicit guest creation/login and resulting Session/read
 * authority remain with feature/context/server owners.
 */
async function validateGuest(value: unknown): Promise<boolean> {
    const {validateGuestEntry} = await import('../../../../.generated/api/v1/browser/validateGuestEntry.mjs');
    return validateGuestEntry(value);
}

/**
 * Lazily validate Packing's initial neutral EntityCreationContext before the root create form reads it.
 * Reuse generated permission/default/context fields rather than deriving authority from URL data.
 * Return the contract result with import failure propagated; actual current standalone submission
 * admission is rechecked by the creation owner before collecting a draft.
 */
async function validatePackingCreate(value: unknown): Promise<boolean> {
    const {validateEntityCreationContext} = await import('../../../../.generated/api/v1/browser/validateEntityCreationContext.mjs');
    return validateEntityCreationContext(value);
}

/**
 * Lazily validate Survey's initial standalone create context with its generated contract.
 * This permits the distinct recurring-choice form to initialize only from structured admitted
 * context, without pulling unrelated feature validators into every bootstrap. A true result
 * creates no Survey and does not replace current submission admission.
 */
async function validateSurveyCreate(value: unknown): Promise<boolean> {
    const {validateSurveyCreateContext} = await import('../../../../.generated/api/v1/browser/validateSurveyCreateContext.mjs');
    return validateSurveyCreateContext(value);
}

/**
 * Lazily validate the actual saved Survey values/combinations allowed in a duplicate seed.
 * Use the generated duplicate projection rather than copying ballot/result/entity fields.
 * The feature initializes one independent draft from accepted structure; current source/actor
 * and standalone create authority are still separately fenced by entry/submission owners.
 */
async function validateSurveyDuplicate(value: unknown): Promise<boolean> {
    const {validateSurveyDuplicate} = await import('../../../../.generated/api/v1/browser/validateSurveyDuplicate.mjs');
    return validateSurveyDuplicate(value);
}

/**
 * Lazily validate Activity's initial root creation context, including its authored public form constraints.
 * The generated contract supplies actual shape instead of a local settings/schema copy.
 * Public duration/default hints guide native form presentation only; backend creation policy
 * and current submission admission remain authoritative after this structural check.
 */
async function validateActivityCreate(value: unknown): Promise<boolean> {
    const {validateActivityCreateContext} = await import('../../../../.generated/api/v1/browser/validateActivityCreateContext.mjs');
    return validateActivityCreateContext(value);
}

/**
 * Lazily admit Activity's generated duplicate projection for root values and copied slot creation input.
 * This validator does not accept arbitrary assignments, administrative state or historical entities.
 * The feature owns one-time draft initialization and out-of-range preservation; acceptance here
 * never creates a plan or substitutes copy permission for standalone create admission.
 */
async function validateActivityDuplicate(value: unknown): Promise<boolean> {
    const {validateActivityDuplicate} = await import('../../../../.generated/api/v1/browser/validateActivityDuplicate.mjs');
    return validateActivityDuplicate(value);
}

/**
 * Accept null as confirmed absence or lazily validate a supplied Event selection with generated EventPickerOption.
 * Use the same option shape as discovery, including contextual URL selection that resolved to no
 * admitted option. Structural acceptance grants no link/create permission; the picker/creation
 * owners recheck current selection and server admission at their actual command boundary.
 */
async function validateSelectedEvent(value: unknown): Promise<boolean> {
    if (value === null) return true;
    const {validateEventPickerOption} = await import('../../../../.generated/api/v1/browser/validateEventPickerOption.mjs');
    return validateEventPickerOption(value);
}

/**
 * Lazily validate the generated Packing duplicate-values projection before initializing the common list form.
 * The actual contract determines copyable metadata/defaults/items rather than an arbitrary entity row.
 * Return its boolean without creating a list, copying assignments or overwriting an already
 * independent mounted draft on later background reads.
 */
async function validatePackingDuplicate(value: unknown): Promise<boolean> {
    const {validatePackingDuplicate: validatePayload} = await import('../../../../.generated/api/v1/browser/validatePackingDuplicate.mjs');
    return validatePayload(value);
}

/**
 * Lazily validate Drivers' initial create context with the generated DriversCreateContext schema.
 * This retains its real context/defaults boundary while sharing neutral form contracts where
 * authored. The predicate selects no driver, ride offer or profile and cannot replace current
 * standalone create admission before an explicit command.
 */
async function validateDriversCreate(value: unknown): Promise<boolean> {
    const {validateDriversCreateContext} = await import('../../../../.generated/api/v1/browser/validateDriversCreateContext.mjs');
    return validateDriversCreateContext(value);
}

/**
 * Lazily admit the generated Drivers duplicate seed used for root metadata/default initialization.
 * Do not reconstruct a broader driver/ride/identity entity from optional fields.
 * The feature/common form retain actor/source checks and independent input lifetime; a valid
 * seed alone creates neither a list nor any participant's ride offer.
 */
async function validateDriversDuplicate(value: unknown): Promise<boolean> {
    const {validateDriversDuplicate: validatePayload} = await import('../../../../.generated/api/v1/browser/validateDriversDuplicate.mjs');
    return validatePayload(value);
}

/**
 * Lazily validate Event's generated resource-entry envelope before the route publishes its admitted presentation.
 * Use actual server-owned render/redirect/denial and feature payload structure, with no browser
 * permission inference from a matching path. Mounted entry/section owners still fence actor,
 * intent, locale and independent roster/finance reads after this structural admission.
 */
async function validateEventEntry(value: unknown): Promise<boolean> {
    const {validateEventResourceEntry} = await import('../../../../.generated/api/v1/browser/validateEventResourceEntry.mjs');
    return validateEventResourceEntry(value);
}

/**
 * Lazily admit Event's generated initial creation definitions/default masks for the standalone form.
 * The contract validates shape; native lexical controls and server business parsing retain
 * their own responsibilities. A true result sends no upload or registration and does not
 * authorize creation without the later current submission-entry check.
 */
async function validateEventCreateContext(value: unknown): Promise<boolean> {
    const {validateEventCreateContext: validate} = await import('../../../../.generated/api/v1/browser/validateEventCreateContext.mjs');
    return validate(value);
}

/**
 * Lazily validate Event's generated bounded duplicate form context/values.
 * This preserves the actual copied metadata/defaults shape while excluding unrelated attendance
 * or registrations. Feature source matching initializes once, and separate entry/submission
 * owners still enforce actor/current-document and standalone creation admission.
 */
async function validateEventDuplicate(value: unknown): Promise<boolean> {
    const {validateEventDuplicate: validate} = await import('../../../../.generated/api/v1/browser/validateEventDuplicate.mjs');
    return validate(value);
}

/**
 * Require an array whose every region passes the generated OverviewRegion validator.
 * Load that validator only when initial Overview data is present, preserving server paging/
 * audience/region projections rather than a copied browser shape. The predicate mutates no
 * card membership, URL or personal placement and does not grant lifecycle command authority.
 */
async function validateOverview(value: unknown): Promise<boolean> {
    const {validateOverviewRegion} = await import('../../../../.generated/api/v1/browser/validateOverviewRegion.mjs');
    return Array.isArray(value) && value.every(validateOverviewRegion);
}

/**
 * Encode typed bootstrap as JSON escaped for an inert HTML script element, including translated/Help text.
 * Escape angle brackets, ampersand and JavaScript line separators after JSON serialization so
 * embedded text cannot terminate the host script. Preserve decoded values and expose native
 * JSON serialization failure to the renderer; this function validates no actor/permission and
 * must receive the renderer's intended bounded bootstrap projection.
 */
export function serializeBootstrap(bootstrap: FrontendBootstrap): string {
    return JSON.stringify(bootstrap).replace(/</gu, '\\u003c').replace(/>/gu, '\\u003e')
        .replace(/&/gu, '\\u0026').replace(/\u2028/gu, '\\u2028').replace(/\u2029/gu, '\\u2029');
}
