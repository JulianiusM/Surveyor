/**
 * Owns generated browser adapters for Profile administration and explicit identity-workflow operations.
 * Profile pages read their admitted entry/current-profile/owned-roster projections separately from token issuance,
 * transfer, deactivation and account deletion. Requests preserve captured actor scope; bearer tokens stay in request
 * bodies and mounted feature state, while shared identity completion retains the server's actual partial outcomes
 * without inventing automatic command replay, client-selected ownership or a second Session lifecycle.
 */



import type {
    ApiOperationMap,
    MutationResultContract,
    NormalizedPermissionChangeReviewContract,
    NormalizedPermissionReviewAcknowledgementContract,
    PageEntryOutcomeContract,
    ProfileManagementContract,
    ProfileMigrationPreviewOutcomeContract,
    ProfileMigrationTokenContract,
    ProfileSettingsContract,
    ProfileUpdateInputContract,
    ProfileWorkflowCompletionContract,
    ProfileWorkflowEntryContract,
} from '../../../types/shared/ApiSchemas';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {ProfileWorkflowWorkflowKind} from '../../../types/shared/IdentityPresentationTypes';
import type {FrontendApi} from '../../app/transport/api';
import {validateProfileSettings} from '../../../../.generated/api/v1/browser/validateProfileSettings.mjs';
import {validateProfileManagement} from '../../../../.generated/api/v1/browser/validateProfileManagement.mjs';
import {validatePageEntryOutcome} from '../../../../.generated/api/v1/browser/validatePageEntryOutcome.mjs';
import {
    validateProfileMigrationPreviewOutcome,
} from '../../../../.generated/api/v1/browser/validateProfileMigrationPreviewOutcome.mjs';
import {validateMutationResult} from '../../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {validateProfileWorkflowEntry} from '../../../../.generated/api/v1/browser/validateProfileWorkflowEntry.mjs';
import {validateProfileMigrationToken} from '../../../../.generated/api/v1/browser/validateProfileMigrationToken.mjs';
import {validateNormalizedPermissionChangeReview} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionChangeReview.mjs';

/**
 * Bind Profile administration and workflow requests to the supplied shared FrontendApi instance.
 * The class selects generated private projections and explicit operation endpoints; common transport and identity
 * completion own response admission and actor changes. Server identity operations retain all ownership, cleanup,
 * Session and provider/mail decisions rather than the browser reproducing them.
 */
export class IdentityAdministrationApi {

    /**
     * Retain the caller's application-local FrontendApi transport without reading or changing identity.
     * Subsequent operations use that same captured-actor and completion owner; constructing this adapter issues no token,
     * creates no Profile and installs no browser-side Session mirror.
     */
    constructor(private readonly transport: FrontendApi) {}

    /**
     * Read the admission/presentation outcome for kind and returnTo under the captured scope and optional signal.
     * Validate ProfileWorkflowEntry before returning it so a warm visit can choose its existing form or redirect without
     * issuing a token or executing transfer/deletion. Cancellation and read cooldown remain shared transport behavior.
     */
    async workflowEntry(kind: ApiOperationMap['getProfileWorkflowEntry']['parameters']['query']['kind'], returnTo: string,
        scope: FrontendRequestScope, signal?: AbortSignal): Promise<ProfileWorkflowEntryContract> {
        const transport = this.transport;

        /**
         * Send this workflow visit's captured kind, return destination, actor headers and cancellation signal.
         * GET /profiles/workflow-entry is a pure admission read with HTTP caching disabled; the enclosing method validates
         * the result and supplies no mutation effect through ordinary Query refresh or read recovery.
         */
        function readWorkflowEntry() {
            return transport.client.GET('/profiles/workflow-entry', {
                params: {query: {kind, returnTo}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // Entry decoding chooses a form/redirect outcome without issuing a secret or executing the workflow.
        return (await transport.readJson(`identity/workflow-entry/${kind}`, scope, readWorkflowEntry, 'getProfileWorkflowEntry', validateProfileWorkflowEntry, signal)).data;
    }

    /**
     * Request a new Profile migration token only for the caller's explicit action under captured scope.
     * Decode the generated token projection and return it to the mounted feature; no token enters a URL, query key or
     * history payload here. This POST is a command and is not wrapped as an automatically repeated read.
     */
    async migrationToken(scope: FrontendRequestScope): Promise<ProfileMigrationTokenContract> {
        return this.transport.read('requestProfileMigrationToken', await this.transport.client.POST('/profiles/migration/token', {
            params: {header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateProfileMigrationToken, scope).data;
    }

    /**
     * Submit the bearer token and its displayed review acknowledgement once to the existing execution endpoint.
     * Use shared workflow decoding to retain the server's actual completion, ownership-cleanup and delivery outcomes.
     * The adapter performs no local transfer or rollback and does not retry an uncertain command response.
     */
    async transfer(token: string, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope): Promise<ProfileWorkflowCompletionContract> {
        return this.transport.workflow('executeIdentityProfileMigration', await this.transport.client.POST('/profiles/migration/execute', {
            params: {header: this.transport.headers(scope)}, body: {token, acknowledgement}, cache: 'no-store',
        }), scope);
    }

    /** Read the qualified consequences for one exact identity-removal intent without changing control. */
    async reviewControlRemoval(kind: Extract<ProfileWorkflowWorkflowKind, 'deactivate' | 'delete-account'>, value: string,
        scope: FrontendRequestScope, signal: AbortSignal): Promise<NormalizedPermissionChangeReviewContract> {
        const transport = this.transport;
        const deactivating = kind === 'deactivate';
        const operation = deactivating ? 'reviewIdentityProfileDeactivation' : 'reviewIdentityAccountDeletion';

        /** Keep confirmation text in the no-store request body and use the current actor in both previews. */
        function readControlRemoval() {
            const options = {params: {header: transport.headers(scope)}, signal, cache: 'no-store' as const};
            return deactivating
                ? transport.client.POST('/profiles/current/deactivation-review', {...options, body: {name: value}})
                : transport.client.POST('/account/deletion-review', {...options, body: {username: value}});
        }

        // A preview can be repeated deliberately without changing authority or reusing a stale receipt.
        return (await transport.readJson(`identity/control-removal/${kind}`, scope, readControlRemoval, operation,
            validateNormalizedPermissionChangeReview, signal, undefined, true)).data;
    }

    /**
     * Submit the exact Profile name and its reviewed deactivation acknowledgement under the captured actor.
     * The server retains selection, ownership cleanup and Session completion order; shared workflow decoding returns its
     * actual outcome. No browser-selected Profile ID, cleanup sequence or speculative identity replacement is introduced.
     */
    async deactivate(name: string, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope): Promise<ProfileWorkflowCompletionContract> {
        return this.transport.workflow('deactivateIdentityProfile', await this.transport.client.POST('/profiles/current/deactivate', {
            params: {header: this.transport.headers(scope)}, body: {name, acknowledgement}, cache: 'no-store',
        }), scope);
    }

    /**
     * Submit the current username and its reviewed deletion acknowledgement under the caller's captured scope.
     * The server chooses the actual full/guest account owner and retains its deletion/identity/provider behavior.
     * Return shared workflow completion evidence rather than inferring success, replaying the DELETE or deleting local
     * identity state from an ambiguous network result.
     */
    async deleteAccount(username: string, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope): Promise<ProfileWorkflowCompletionContract> {
        return this.transport.workflow('deleteIdentityAccount', await this.transport.client.DELETE('/account', {
            params: {header: this.transport.headers(scope)}, body: {username, acknowledgement}, cache: 'no-store',
        }), scope);
    }

    /**
     * Read a token-holder migration preview under scope without consuming the token.
     * POST carries the bearer value in a private body rather than a URL, and the generated preview-outcome validator
     * admits the response before return. The optional signal and shared read deadline support cancellation/recovery
     * without treating this preview as transfer execution or persisting its token in a query key.
     */
    async preview(token: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<ProfileMigrationPreviewOutcomeContract> {
        const transport = this.transport;

        /**
         * Send the captured migration token in a no-store POST body with the same actor headers and signal.
         * This endpoint is explicitly a preview read despite its HTTP method; the enclosing preview operation owns
         * generated validation and read recovery. The callback neither consumes the token nor executes Profile transfer.
         */
        function readMigrationPreview() {

            // POST keeps the bearer value out of URLs; this operation remains a
            // read with captured actor/cancellation and the existing cooldown owner.
            return transport.client.POST('/profiles/migration/preview', {
                params: {header: transport.headers(scope)}, body: {token}, signal, cache: 'no-store',
            });
        }

        // The cooldown identity omits the bearer token; validate the preview under the captured actor and signal.
        return (await transport.readJson('identity/profile-migration-preview', scope, readMigrationPreview, 'previewIdentityProfileMigration', validateProfileMigrationPreviewOutcome, signal)).data;
    }

    /**
     * Read page admission for the requested administration view and returnTo before private Profile/roster reads.
     * Validate the generated PageEntryOutcome under scope and signal. An account-only redirect remains navigation for a
     * valid guest rather than fabricated authentication loss, and this adapter does not infer admission from cached identity.
     */
    async entry(view: ApiOperationMap['getProfileAdministrationEntry']['parameters']['query']['view'], returnTo: string, scope: FrontendRequestScope,
        signal?: AbortSignal): Promise<PageEntryOutcomeContract> {
        const transport = this.transport;

        /**
         * Send the captured administration view and return destination through the page-entry GET operation.
         * Use the same actor headers and cancellation signal with HTTP caching disabled. Response decoding stays in entry;
         * this callback performs no private Profile/roster lookup on behalf of a denied or redirected page.
         */
        function readProfileEntry() {

            // An account-only redirect is navigation, not authentication loss for a valid guest.
            return transport.client.GET('/profiles/entry', {
                params: {query: {view, returnTo}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // A validated render/redirect/denial remains admission evidence, separate from private Profile data.
        return (await transport.readJson(`identity/profile-entry/${view}`, scope, readProfileEntry, 'getProfileAdministrationEntry', validatePageEntryOutcome, signal)).data;
    }

    /**
     * Read only the captured actor's active Profile settings with optional cancellation.
     * Validate the private ProfileSettings projection and return its admitted fields; no arbitrary Profile ID, account
     * roster, credential or migration token is requested. Failures and cooldowns remain with shared read transport.
     */
    async current(scope: FrontendRequestScope, signal?: AbortSignal): Promise<ProfileSettingsContract> {
        const transport = this.transport;

        /**
         * Dispatch GET /profiles/current using this read's captured actor headers and signal.
         * HTTP caching is disabled for the private projection. The enclosing current method performs generated decoding;
         * the callback does not select a different Profile or widen the result to account/token data.
         */
        function readCurrentProfile() {

            // This private projection supplies no account, token or unrelated profile data.
            return transport.client.GET('/profiles/current', {
                params: {header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // Only the admitted current-Profile settings cross this read; the decoder cannot manufacture account/token data.
        return (await transport.readJson('identity/current-profile', scope, readCurrentProfile, 'getIdentityProfile', validateProfileSettings, signal)).data;
    }

    /**
     * Read the current account's admitted Profile-management roster under captured scope and signal.
     * The server retains full-account versus guest admission and determines which Profiles belong in the projection.
     * Validate the generated roster and fence known changes to the captured actor scope before returning it.
     * Mounted-page publication and navigation owners still decide whether the caller remains current; this adapter
     * cannot discover an actor change in another tab before the application has observed that change.
     */
    async profiles(scope: FrontendRequestScope, signal?: AbortSignal): Promise<ProfileManagementContract> {
        const transport = this.transport;

        /**
         * Dispatch the private owned-roster GET with the same captured headers and cancellation signal.
         * Disable browser HTTP caching and leave account ownership filtering to the server. The enclosing profiles method
         * admits the response; this callback stores no separate roster or default-Profile selection.
         */
        function readOwnedProfiles() {

            // Carry the captured scope so transport admission can reject actor changes already observed by this app.
            return transport.client.GET('/profiles', {
                params: {header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // Scope validation fences this private roster before a caller can publish it for the current account.
        return (await transport.readJson('identity/profiles', scope, readOwnedProfiles, 'getIdentityProfiles', validateProfileManagement, signal)).data;
    }

    /**
     * Create one additional account-owned Profile with the supplied name while preserving the captured actor.
     * Send a single POST and return only its validated mutation acknowledgement; subsequent Session/roster display reads
     * belong to the caller. An uncertain response does not prove absence and never authorizes automatic Profile creation replay.
     */
    async create(name: string, scope: FrontendRequestScope): Promise<MutationResultContract> {

        // This operation preserves the actor and returns only its prepared acknowledgement.
        return this.transport.read('createIdentityProfile', await this.transport.client.POST('/profiles', {
            params: {header: this.transport.headers(scope)}, body: {name}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Submit the generated current-Profile name/default patch under the captured scope without coercing its fields.
     * The existing server controller owns name/default validation and Session-save behavior. Decode only the declared
     * mutation acknowledgement; this adapter introduces no revision, optimistic precondition or automatic write retry.
     */
    async update(input: ProfileUpdateInputContract, scope: FrontendRequestScope): Promise<MutationResultContract> {

        // Name/default/session-save behavior remains in the shared controller.
        return this.transport.read('updateIdentityProfile', await this.transport.client.PATCH('/profiles/current', {
            params: {header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }
}
