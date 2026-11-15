/**
 * Owns Survey HTTP adapters for route admission, recurring-choice creation/copying, personal ballots and owner settings.
 * Survey components supply captured actor scope and generated wire values; this owner selects their declared operations
 * and validators while common transport handles cancellation, comparison evidence and delivery outcomes. Survey metadata
 * and image writes retain their existing unversioned semantics, and server controllers own actual authorization, uniqueness,
 * ballot replacement and persistence. No adapter retries an uncertain creation or turns a read into a guest identity command.
 */


import type {
    GuestRegistrationInputContract,
    SurveyBallotInputContract,
    SurveyCombinationInputContract,
    SurveyCreateInputContract,
    SurveyMetadataPatchContract,
} from '../../../types/shared/ApiSchemas';
import type {SurveysApiSurvey as Survey, SurveysApiMetadata as Metadata} from '../../../types/browser/FrontendSurveyTypes';

import type {FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import {createFeatureApiResolver} from '../../app/transport/api';
import {createMultipartForm, generatedInputError} from '../../app/transport/transport';
import {InvalidInputError} from '../../app/transport/errors';
import {validateSurveyView} from '../../../../.generated/api/v1/browser/validateSurveyView.mjs';
import {validateSurveyCreateEntry} from '../../../../.generated/api/v1/browser/validateSurveyCreateEntry.mjs';
import {validateSurveyResourceEntry} from '../../../../.generated/api/v1/browser/validateSurveyResourceEntry.mjs';
import {validateSurveyDuplicate} from '../../../../.generated/api/v1/browser/validateSurveyDuplicate.mjs';
import {validateSurveyCreateInput} from '../../../../.generated/api/v1/browser/validateSurveyCreateInput.mjs';
import {validateSurveyCreated} from '../../../../.generated/api/v1/browser/validateSurveyCreated.mjs';
import {validateSurveyMetadata} from '../../../../.generated/api/v1/browser/validateSurveyMetadata.mjs';
import {validateSurveyMetadataPatch} from '../../../../.generated/api/v1/browser/validateSurveyMetadataPatch.mjs';
import {validateSurveySettings} from '../../../../.generated/api/v1/browser/validateSurveySettings.mjs';
import {validateSurveyBallotInput} from '../../../../.generated/api/v1/browser/validateSurveyBallotInput.mjs';
import {validateSurveyCombinationInput} from '../../../../.generated/api/v1/browser/validateSurveyCombinationInput.mjs';
import {validateMutationResult} from '../../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {validateGuestEntry} from '../../../../.generated/api/v1/browser/validateGuestEntry.mjs';
import {combinationIdentity} from './presentation';
import type {EntityEntryRetirementSource} from '../../../types/browser/FrontendEntityTypes';

/**
 * Bind Survey operations to one application/request-local FrontendApi transport.
 * Methods select their generated request/response contracts and explicit Survey endpoints; shared transport retains
 * actor retirement and result classification. Local generated checks improve field feedback without duplicating
 * server authorization or strengthening the established Survey write/concurrency protocol.
 */
export class SurveysApi {

    /**
     * Retain the supplied FrontendApi instance for later Survey operations without dispatching a request.
     * The caller's transport remains the sole actor/header, cancellation and delivery owner. Construction creates no
     * Survey read, form draft, ballot, guest identity or cache entry.
     */
    constructor(private readonly transport: FrontendApi) {}

    /**
     * Read the supplied Survey ID under captured scope, optionally revalidating a previous admitted representation.
     * Carry signal through the request and generated decoder, and return both the admitted Survey view and its response
     * ETag. The caller retains actor/resource query ownership; this adapter does not infer personal ballot or results
     * fields when the server omits their independently admitted context.
     */
    async survey(surveyId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<Survey>): Promise<FrontendRead<Survey>> {
        const transport = this.transport;

        /**
         * Dispatch this detail read with the captured Survey ID, actor headers and optional previous ETag/signal.
         * GET uses no-store delivery while allowing the common decoder to handle a legitimate conditional response against
         * previous. This callback performs no ballot merge, projection widening or independent data caching.
         */
        function readSurvey() {

            // Carry the previous representation's validator through the same
            // captured actor and cancellation scope as this network read.
            return transport.client.GET('/surveys/{surveyId}', {
                params: {path: {surveyId}, header: transport.headers(scope, previous?.etag)}, signal, cache: 'no-store',
            });
        }
        return transport.readJson(`survey/${surveyId}`, scope, readSurvey, 'getSurvey', validateSurveyView, signal, previous);
    }

    /**
     * Read the account-only Survey creation-entry outcome for scope and optional returnTo destination.
     * The server chooses its admitted context, login navigation or denial; validate that outcome rather than deriving
     * creation authority from cached identity. The optional signal cancels only this read and never creates a Survey.
     */
    async createEntry(scope: FrontendRequestScope, signal?: AbortSignal, returnTo?: string) {
        const transport = this.transport;

        /**
         * Dispatch the creation-entry GET with the captured returnTo value, actor headers and signal.
         * Keep the requested destination intact and disable HTTP caching. The enclosing createEntry method validates the
         * server-selected entry/context outcome; this callback neither reads a duplication source nor executes creation.
         */
        function readEntry() {

            // The server chooses render/login/denied; the browser validates that
            // outcome instead of deriving account admission from cached identity.
            return transport.client.GET('/surveys/create-entry', {
                params: {query: {returnTo}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson('survey/create-entry/' + (returnTo ?? ''), scope, readEntry, 'getSurveyCreateEntry', validateSurveyCreateEntry, signal)).data;
    }

    /**
     * Read route admission for surveyId and the requested detail/guest intent under captured scope.
     * Validate the generated resource-entry outcome with optional cancellation. Preserve the separate public guest
     * entry exception and private detail grant: a cached successful route or title alone supplies no new admission.
     */
    async resourceEntry(surveyId: string, view: EntityEntryRetirementSource['intent'], scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch this resource-entry GET with its Survey ID, route intent, actor headers and signal.
         * HTTP caching remains disabled so the enclosing resourceEntry operation can admit the current server outcome.
         * The callback performs no Survey content read, guest registration or inference from a neighboring route intent.
         */
        function readEntry() {

            // Carry route intent and actor through the same cancelable read.
            return transport.client.GET('/surveys/{surveyId}/entry', {
                params: {path: {surveyId}, query: {view}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`survey/${surveyId}/entry/${view}`, scope, readEntry, 'getSurveyResourceEntry', validateSurveyResourceEntry, signal)).data;
    }

    /**
     * Read a creation draft from the supplied admitted Survey source under scope and optional cancellation.
     * Validate the duplicate projection containing copyable root metadata and recurring choices; votes, image bytes and
     * ownership are excluded. Reading a copy does not authorize the separate account-only creation command.
     */
    async duplicate(surveyId: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the Survey duplicate GET for the captured source ID and actor, carrying the same signal.
         * The enclosing duplicate method validates the returned draft rather than this callback copying cached rows or
         * files. Source-copy admission remains independent of the later destination creation workflow.
         */
        function readDuplicate() {

            // Reading a copy does not authorize its later creation command.
            return transport.client.GET('/surveys/{surveyId}/duplicate', {
                params: {path: {surveyId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`survey/${surveyId}/duplicate`, scope, readDuplicate, 'getSurveyDuplicate', validateSurveyDuplicate, signal)).data;
    }

    /**
     * Submit generated Survey creation values and optional selected image bytes once under captured scope.
     * Reject malformed local fields and duplicate weekday/occurrence rows before multipart dispatch, retaining those
     * rows for editing. Return only the validated created-identity receipt; the server still owns business checks and
     * persistence, and missing/unusable delivery must not trigger automatic creation replay.
     */
    async createSurvey(input: SurveyCreateInputContract, image: File | null, scope: FrontendRequestScope) {

        // Reject malformed local values before allocating or dispatching bytes.
        // Admission and business validation remain with the server controller.
        if (!validateSurveyCreateInput(input)) {
            throw generatedInputError(validateSurveyCreateInput.errors, (path, error) => {
                if (path === '/combinations' && error.keyword === 'minItems') return 'survey.combinationsRequired';
                if (path === '/title') return 'survey.titleInvalid';
                if (path === '/description') return 'survey.descriptionInvalid';
                if (path.startsWith('/combinations/')) return 'survey.combinationInvalid';
                return undefined;
            });
        }

        // The saved combination has a unique weekday/occurrence identity. Keep
        // duplicate local rows editable, but explain their conflict before any
        // multipart write rather than exposing a database rejection as uncertainty.
        const identities = input.combinations.map(combinationIdentity);
        if (new Set(identities).size !== identities.length) {
            throw new InvalidInputError('Duplicate survey combination.', 'survey.combinationAlreadyPresent');
        }

        const form = createMultipartForm(input, image);

        // Send the captured draft once. Shared decoding distinguishes a confirmed
        // creation from rejected or uncertain delivery without replaying it.
        const result = await this.transport.client.POST('/surveys', {
            params: {header: this.transport.headers(scope)}, body: {data: input}, bodySerializer: () => form, cache: 'no-store',
        });
        return this.transport.read('createSurvey', result, validateSurveyCreated, scope).data;
    }

    /**
     * Submit the supplied generated answer map for surveyId and the captured current Profile.
     * Validate its structure before the single ballot PUT; the server checks combination containment before its
     * existing replacement sequence. Return the mutation acknowledgement while the shared command/draft owner decides
     * when a confirmed result releases personal radio values; this method does not promise atomic server replacement.
     */
    async submitBallot(surveyId: string, input: SurveyBallotInputContract, scope: FrontendRequestScope) {

        // Structural validation precedes dispatch; the server checks that every
        // answer belongs to this Survey before its unchanged replacement write.
        if (!validateSurveyBallotInput(input)) throw generatedInputError(validateSurveyBallotInput.errors, () => undefined);

        const result = await this.transport.client.PUT('/surveys/{surveyId}/ballot', {
            params: {path: {surveyId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        });
        return this.transport.read('submitSurveyBallot', result, validateMutationResult, scope).data;
    }

    /**
     * Submit one generated recurring weekday/occurrence choice for the supplied Survey under scope.
     * Local generated validation supplies the established invalid-combination feedback before dispatch, and the server
     * retains uniqueness and permission checks. Decode the mutation acknowledgement without treating an uncertain
     * response as a missing row or permission to create the same choice automatically again.
     */
    async addCombination(surveyId: string, input: SurveyCombinationInputContract, scope: FrontendRequestScope) {

        // Generated validation owns the finite weekday/occurrence wire values.
        if (!validateSurveyCombinationInput(input)) {
            throw generatedInputError(validateSurveyCombinationInput.errors, () => 'survey.combinationInvalid');
        }

        const result = await this.transport.client.POST('/surveys/{surveyId}/combinations', {
            params: {path: {surveyId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        });
        return this.transport.read('addSurveyCombination', result, validateMutationResult, scope).data;
    }

    /**
     * Read an admitted Survey metadata baseline with optional signal and previous representation evidence.
     * Return its generated data plus ETag and require a usable representation identity for local draft reconciliation.
     * This token describes the read baseline only; the existing Survey metadata write receives no new optimistic
     * precondition or revision protocol from this method.
     */
    async metadata(surveyId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<Metadata>): Promise<FrontendRead<Metadata>> {
        const transport: FrontendApi = this.transport;

        /**
         * Dispatch the metadata GET with the captured Survey/actor and optional previous ETag and cancellation signal.
         * Keep this baseline distinct from public results and personal ballot projections. The enclosing metadata method
         * validates the response and comparison identity rather than the callback selecting another Profile's data.
         */
        function readMetadata() {

            // The returned identity belongs to this admitted metadata baseline,
            // independently of public results and another profile's ballot.
            return transport.client.GET('/surveys/{surveyId}/metadata', {
                params: {path: {surveyId}, header: transport.headers(scope, previous?.etag)}, signal, cache: 'no-store',
            });
        }
        const result = await transport.readJson(`survey/${surveyId}/metadata`, scope, readMetadata, 'getSurveyMetadata', validateSurveyMetadata, signal, previous);

        // The shared editor requires a representation identity to reconcile
        // refreshes; this is not an optimistic server write precondition.
        transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Submit the generated sparse Survey metadata patch once under scope and return the resulting data/ETag.
     * Validate allowed fields locally, preserving the existing field diagnostics. The supplied _token remains caller
     * comparison evidence and is deliberately not sent as If-Match; require only the returned baseline identity for
     * editor reconciliation, without implying server conflict rejection or automatic write retry.
     */
    async saveMetadata(surveyId: string, patch: SurveyMetadataPatchContract, _token: string,
        scope: FrontendRequestScope): Promise<FrontendRead<Metadata>> {

        // Keep the generated sparse patch distinct from its local baseline token.
        if (!validateSurveyMetadataPatch(patch)) {
            throw generatedInputError(validateSurveyMetadataPatch.errors, path => path === '/title' ? {label: 'survey.title'}
                : path === '/description' ? {label: 'survey.description'} : undefined);
        }

        const result = this.transport.read('updateSurveyMetadata', await this.transport.client.PATCH('/surveys/{surveyId}/metadata', {
            params: {path: {surveyId}, header: this.transport.headers(scope)}, body: patch, cache: 'no-store',
        }), validateSurveyMetadata, scope);
        this.transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Read the current owner's applicable Survey settings separately from ordinary participation.
     * Validate the generated settings projection under scope and optional signal before the shared dialog consumes it.
     * The returned feature contract exposes its actual owner/lifecycle controls without inventing Event linkage,
     * administrator management or general permission panels.
     */
    async settings(surveyId: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the owner-settings GET for the captured Survey and actor with cancellation and no-store delivery.
         * The enclosing settings operation validates the actual shared-panel projection. A detail edit button or previous
         * settings cache is not used here to select additional controls or bypass server admission.
         */
        function readSettings() {

            // The generated projection, rather than the detail's edit button,
            // decides which shared settings panels may be rendered.
            return transport.client.GET('/surveys/{surveyId}/settings', {
                params: {path: {surveyId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`survey/${surveyId}/settings`, scope, readSettings, 'getSurveySettings', validateSurveySettings, signal)).data;
    }

    /**
     * Read authorized Survey image bytes for surveyId under the captured actor and optional signal.
     * Use common binary decoding so success becomes a Blob while error representations retain generated Problem
     * validation, cancellation and cooldown behavior. The caller owns object-URL lifetime and image presentation.
     */
    async header(surveyId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<Blob> {
        const transport = this.transport;

        /**
         * Dispatch the Survey header GET as a Blob response with the same actor headers and signal.
         * The enclosing binary decoder distinguishes actual image success from admitted structured errors; this callback
         * does not interpret HTML/error bytes as an image or select a filesystem path from the browser.
         */
        function readHeader() {

            // Successful media becomes a Blob; Problems retain normal JSON
            // validation rather than entering a second image-only error path.
            return transport.client.GET('/surveys/{surveyId}/header', {
                params: {path: {surveyId}, header: transport.headers(scope)}, signal, cache: 'no-store', parseAs: 'blob',
            });
        }
        return transport.readHeaderImage(`survey/${surveyId}/header`, scope, readHeader, signal);
    }

    /**
     * Capture the selected File bytes in the native multipart envelope and replace the Survey header once.
     * The supplied _token is a local settings baseline and is not promoted into an If-Match precondition or new lock.
     * Return the validated mutation acknowledgement; selected-file lifetime, refresh and uncertainty remain with the
     * existing field/command owners rather than the adapter caching bytes or replaying the upload.
     */
    async uploadHeader(surveyId: string, image: File, _token: string, scope: FrontendRequestScope) {

        // Capture the selected bytes without placing them in a query cache or
        // sending the local comparison token as new write authority.
        const form = createMultipartForm(null, image);

        return this.transport.read('uploadSurveyHeader', await this.transport.client.PUT('/surveys/{surveyId}/header', {
            params: {path: {surveyId}, header: this.transport.headers(scope)}, body: {image: image.name}, bodySerializer: () => form, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Request removal of the current Survey header through the existing owner-only DELETE operation.
     * Ignore _token as server write authority while preserving the caller's local baseline protocol. Decode the invariant
     * mutation acknowledgement before normal caller refresh; uncertain delivery does not establish whether the image
     * was removed and does not cause an automatic second deletion.
     */
    async removeHeader(surveyId: string, _token: string, scope: FrontendRequestScope) {

        // Decode the invariant acknowledgement before the caller releases image
        // state; uncertain delivery stays with its existing shared command owner.
        return this.transport.read('deleteSurveyHeader', await this.transport.client.DELETE('/surveys/{surveyId}/header', {
            params: {path: {surveyId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Select archive or restore for surveyId from the explicit restore flag under captured scope.
     * Use the distinct generated operation identity and return its validated mutation acknowledgement. Eligibility,
     * shared lifecycle behavior and idempotence remain server-owned; the adapter does not derive dates, delete data
     * or infer that a readable Survey may be archived.
     */
    async archive(surveyId: string, restore: boolean, scope: FrontendRequestScope) {
        const options = {params: {path: {surveyId}, header: this.transport.headers(scope)}, cache: 'no-store' as const};

        // Both generated operations share transport/result handling while keeping
        // their explicit archive-versus-restore command identity.
        const result = restore ? await this.transport.client.POST('/surveys/{surveyId}/restore', options)
            : await this.transport.client.POST('/surveys/{surveyId}/archive', options);
        return this.transport.read(restore ? 'restoreSurvey' : 'archiveSurvey', result, validateMutationResult, scope).data;
    }

    /**
     * Permanently remove the supplied owned Survey through one explicit DELETE under captured scope.
     * Send no browser-selected Profile, lifecycle timestamp or deletion-state claim, and decode the declared mutation
     * acknowledgement. Archival remains a separate operation; confirmed destination handling and ambiguous-delivery
     * recovery stay with the shared removal command instead of speculative cleanup or replay here.
     */
    async deleteSurvey(surveyId: string, scope: FrontendRequestScope) {

        // Send no browser-selected profile, lifecycle timestamp or deletion state.
        return this.transport.read('deleteSurvey', await this.transport.client.DELETE('/surveys/{surveyId}', {
            params: {path: {surveyId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Read the Survey's public guest-entry title/admission projection under scope and optional cancellation.
     * Validate the generated guest surface independently of private ballots and owner settings. This read creates no
     * identity and cannot replace the separate explicit guest-registration command.
     */
    async guestEntry(surveyId: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the guest-entry GET with the captured Survey ID, actor headers and cancellation signal.
         * The enclosing guestEntry method validates only the admitted title/entry projection. This callback requests no
         * private votes or settings and performs no identity registration while a page is read or refreshed.
         */
        function readGuest() {

            // Keep the title surface independent from private ballots/settings.
            return transport.client.GET('/surveys/{surveyId}/guest', {
                params: {path: {surveyId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`survey/${surveyId}/guest`, scope, readGuest, 'getSurveyGuestEntry', validateGuestEntry, signal)).data;
    }

    /**
     * Submit the explicit generated guest-registration values for surveyId under the captured scope.
     * Shared identity decoding installs only the server's validated completion and retains the command's uncertain
     * outcomes. A prior public title read supplies no extra authority, and this adapter neither manufactures a Session
     * nor automatically resubmits guest creation after failed delivery.
     */
    async registerGuest(surveyId: string, input: GuestRegistrationInputContract, scope: FrontendRequestScope) {

        // Shared identity decoding installs only the validated captured completion.
        // Its command owner retains input and uncertainty after failed delivery.
        return this.transport.identity('registerSurveyGuest', await this.transport.client.POST('/surveys/{surveyId}/guest', {
            params: {path: {surveyId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), scope);
    }
}

/** Reuse this feature adapter for its application-local transport. */
export const useSurveysApi = createFeatureApiResolver(SurveysApi);
