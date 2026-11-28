/**
 * Owns the shell's Session/locale and explicit account/Profile/guest identity transport adapter on top of shared browser request handling.
 * Generated validators admit actual successful response contracts; captured initiating scopes fence
 * ordinary commands, while cookie-changing identity responses bind their resulting context header
 * to validated evidence before the context owner bootstraps authoritative private admission. Password
 * reset checks remain cancellable token-specific reads, and feature APIs are lazily reused only
 * within the same application/request transport. No method replays credentials, bearer commands or
 * mail requests automatically, and response confirmation alone never opens a replacement actor's views.
 */


import type {
    EmailInputContract,
    GuestLoginInputContract,
    LoginInputContract,
    PasswordResetCheckContract,
    RegistrationInputContract,
    ResetInputContract,
    TokenInputContract,
    UsernameInputContract,
} from '../../../types/shared/ApiSchemas';
import type {FrontendApiSession as Session, FrontendApiIdentityEvidence as IdentityEvidence, FrontendTransportValidator} from '../../../types/browser/FrontendAppTypes';
import type {FrontendContext, FrontendDecodedResponse, FrontendRequestScope, FrontendFeatureApiConstructor} from '../../../types/browser/FrontendUiTypes';

import type {ApiOperationId} from '../../../types/shared/ApiTypes';
import {FrontendTransport} from './transport';
import {ObsoleteRequestError} from './errors';
import {UnconfirmedResponseError} from './errors';
import {validateSessionView} from '../../../../.generated/api/v1/browser/validateSessionView.mjs';
import {validatePasswordResetCheck} from '../../../../.generated/api/v1/browser/validatePasswordResetCheck.mjs';
import {validateIdentityResult} from '../../../../.generated/api/v1/browser/validateIdentityResult.mjs';
import {validateRegistrationResult} from '../../../../.generated/api/v1/browser/validateRegistrationResult.mjs';
import {validateMutationResult} from '../../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {validateGuestEmailExists} from '../../../../.generated/api/v1/browser/validateGuestEmailExists.mjs';
import {
    validateProfileWorkflowCompletion,
} from '../../../../.generated/api/v1/browser/validateProfileWorkflowCompletion.mjs';

/**
 * Create one lazy feature-adapter resolver/cache for the supplied adapter constructor.
 * Each resolver owns a WeakMap keyed by actual FrontendApi transport, so localized component
 * wrappers reuse one adapter while separate SSR requests/applications remain isolated.
 * Construction loads no central feature registry and captures no actor/body outside its transport.
 */
export function createFeatureApiResolver<Adapter>(AdapterType: FrontendFeatureApiConstructor<Adapter>) {
    const owners = new WeakMap<FrontendApi, Adapter>();

    /**
     * Resolve the feature adapter for the supplied context's actual application/request API transport.
     * Reuse its existing WeakMap value or construct it once with AdapterType; localization wrappers
     * may differ while transport identity remains the same. No feature request is executed here,
     * and another SSR request cannot inherit this transport's adapter or captured authority.
     */
    return function resolveFeatureApi(context: Pick<FrontendContext, 'api'>): Adapter {

        // Key only by the request-local transport; localized component wrappers
        // reuse its adapter, while another SSR request starts its own lazy owner.
        let owner = owners.get(context.api);
        if (!owner) {
            owner = new AdapterType(context.api);
            owners.set(context.api, owner);
        }
        return owner;
    };
}

/**
 * Provide the shell's generated Session/locale and explicit identity operation methods over FrontendTransport.
 * Ordinary responses retain initiating-scope/header validation; cookie-changing commands instead
 * verify current original authority plus the validated resulting-context header. Feature business
 * operations stay in lazy feature adapters. This class owns decoding/dispatch only: context and
 * mounted identity owners retain Session acceptance, safe destination, unknown-result review and secrets.
 */
export class FrontendApi extends FrontendTransport {

    /**
     * Read the authoritative current Session with an optional cancellation signal and no previously captured actor snapshot.
     * Use no-store and the shared Session read/deadline owner with generated SessionView validation.
     * Return the admitted Session or propagate its read failure; this GET does not establish a new
     * identity command, reuse conditional private data or open admission outside the context owner.
     */
    async bootstrap(signal?: AbortSignal): Promise<Session> {
        const transport = this;

        /**
         * Dispatch this bootstrap's no-store GET /session with its captured optional AbortSignal.
         * The surrounding readJson owner applies shared deadline/cancellation and generated response validation.
         * No original actor header or cached conditional Session representation is supplied, allowing
         * authoritative bootstrap to determine the actual current server identity.
         */
        function readSession() {
            return transport.client.GET('/session', {signal, cache: 'no-store'});
        }
        return (await this.readJson('session', undefined, readSession, "getSession", validateSessionView, signal)).data;
    }

    /**
     * Submit the selected locale under the supplied initiating request scope and decode the resulting SessionView.
     * Use the existing no-store PUT/header path so generated operation/response and current-context
     * checks remain in shared transport. The context owner applies locale/session presentation;
     * this method performs no identity switch, automatic command retry or feature-data translation itself.
     */
    async setLocale(locale: string, scope: FrontendRequestScope): Promise<Session> {
        return this.read("setLocale", await this.client.PUT('/locale', {
            body: {locale}, params: {header: this.headers(scope)}, cache: 'no-store',
        }), validateSessionView, scope).data;
    }

    /**
     * Read admission for the supplied password-reset bearer without consuming it or submitting a new password.
     * Pass captured actor headers and optional AbortSignal, with token-specific shared read deadline
     * and generated PasswordResetCheck validation. Return only admitted form evidence or propagate
     * failure; mounted identity owners retain the bearer and current workflow lifetime, and no
     * failed check replays the eventual reset command.
     */
    async checkPasswordReset(token: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<PasswordResetCheckContract> {
        const transport = this;

        /**
         * Dispatch this captured reset-token GET with scope headers, no-store and the optional cancellation signal.
         * The token remains query input to the actual server admission endpoint, not proof of a valid
         * workflow. The surrounding readJson operation handles deadline/currentness/decoding and returns
         * no successful admission merely because HTTP completed.
         */
        function readResetAdmission() {
            return transport.client.GET('/auth/reset-password', {
                params: {query: {token}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await this.readJson(`identity/reset/${token}`, scope, readResetAdmission, "checkPasswordReset", validatePasswordResetCheck, signal)).data;
    }

    /**
     * Decode a cookie-changing operation result using generated IdentityResult confirmation and the initiating scope.
     * The validated payload may legitimately identify a different resulting actor than the request.
     * Delegate exact header/payload binding to readIdentity; this adapter does not bootstrap the
     * new Session, publish private data or deliver an identity workflow destination itself.
     */
    identity(operationId: ApiOperationId, result: FrontendDecodedResponse, scope: FrontendRequestScope) {
        return this.readIdentity(operationId, result, validateIdentityResult, scope);
    }

    /**
     * Decode a legacy workflow completion whose generated result carries scalar resulting-context evidence.
     * Use the same original-actor/current-result binding as other cookie-changing operations without
     * requiring a fallible postcommit SessionView inside the command response. Authoritative Session
     * acceptance and destination delivery remain with context/mounted workflow owners.
     */
    workflow(operationId: ApiOperationId, result: FrontendDecodedResponse, scope: FrontendRequestScope) {
        return this.readIdentity(operationId, result, validateProfileWorkflowCompletion, scope);
    }

    /**
     * Validate a supplied identity/workflow response only while its initiating scope remains current.
     * Decode the generated success without comparing its header to the old actor, then require
     * X-Surveyor-Context to equal the validated resulting Session/scalar context. Mismatch throws
     * UnconfirmedResponseError and obsolete initiation throws ObsoleteRequestError. Confirmed result
     * evidence alone cannot open private views; context must still admit the resulting actor authoritatively.
     */
    private readIdentity<T extends IdentityEvidence>(operationId: ApiOperationId,
        result: FrontendDecodedResponse,
        validate: FrontendTransportValidator<T>, scope: FrontendRequestScope): T {
        if (!this.isCurrent(scope)) throw new ObsoleteRequestError();

        // Intentionally omit the old scope from ordinary response validation:
        // login/logout/profile/guest success returns the resulting session context,
        // so comparing its header with the submitted actor would reject confirmation.
        const value = this.read(operationId, result, validate).data;

        // The new context must positively bind both header and validated payload.
        // Accepting this result alone does not open private views under that actor.
        const resultingContext = 'session' in value ? value.session.context : value.resultingContext;
        if (result.response.headers.get('X-Surveyor-Context') !== resultingContext) throw new UnconfirmedResponseError();
        return value;
    }

    /**
     * Submit the supplied generated login credentials once under initiating scope headers and decode identity confirmation.
     * Use the actual no-store login endpoint; shared transport validates request/response and
     * resulting-context evidence. Return or propagate the existing outcome to the mounted identity
     * owner, which retains secrets, Session acceptance, uncertainty and destination recovery.
     */
    async login(input: LoginInputContract, scope: FrontendRequestScope) {
        return this.identity("loginIdentity", await this.client.POST('/auth/login', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), scope);
    }

    /**
     * Submit explicit logout once under the supplied current initiating scope and decode its resulting identity evidence.
     * No-store and original-actor/result-header binding remain shared transport responsibilities.
     * The context owner admits the resulting Session and navigation; failed/unknown delivery does
     * not trigger automatic logout replay or clear independent feature drafts here.
     */
    async logout(scope: FrontendRequestScope) {
        return this.identity("logoutIdentity", await this.client.POST('/auth/logout', {params: {header: this.headers(scope)}, cache: 'no-store'}), scope);
    }

    /**
     * Submit the generated guest ID/bearer login input once with initiating scope headers.
     * Return validated cookie-changing identity evidence or propagate failure/uncertainty through
     * the existing transport. The mounted workflow owns bearer lifetime and resulting Session
     * acceptance; this method does not perform a guest lookup read or consume a resource registration bypass.
     */
    async guestLogin(input: GuestLoginInputContract, scope: FrontendRequestScope) {
        return this.identity("loginGuestIdentity", await this.client.POST('/auth/guest-login', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), scope);
    }

    /**
     * Submit the explicitly selected Profile ID under initiating authority and validate the resulting identity confirmation.
     * The server decides account ownership/switch admission; a browser-supplied ID does not establish it.
     * Context then bootstraps the actual resulting actor, while this no-store adapter replays no
     * switch automatically and copies no old actor's private query data.
     */
    async switchProfile(profileId: string, scope: FrontendRequestScope) {
        return this.identity("switchIdentityProfile", await this.client.PUT('/auth/profile', {params: {header: this.headers(scope)}, body: {profileId}, cache: 'no-store'}), scope);
    }

    /**
     * Submit the supplied generated account-registration input once under captured scope headers.
     * Validate RegistrationResult against the initiating context and return its actual confirmation/
     * workflow evidence; authoritative activation/mail/account policy remains server-owned.
     * This method neither logs in optimistically nor repeats an uncertain registration or delivery request.
     */
    async register(input: RegistrationInputContract, scope: FrontendRequestScope) {
        return this.read("registerAccount", await this.client.POST('/auth/register', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateRegistrationResult, scope).data;
    }

    /**
     * Request password-reset delivery for the supplied generated username input under the captured scope.
     * Validate the ordinary mutation confirmation without inferring recipient existence or SMTP receipt.
     * Return the actual operation outcome to mounted workflow feedback; no automatic retry or
     * secret-bearing Session transition is performed by this adapter.
     */
    async forgotPassword(input: UsernameInputContract, scope: FrontendRequestScope) {
        return this.read("requestPasswordReset", await this.client.POST('/auth/forgot-password', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    /**
     * Submit the generated reset bearer/new-password input once under the supplied captured scope.
     * Use the actual reset endpoint and validate MutationResult with ordinary initiating-context checks.
     * The server owns token consumption/password policy; failed response evidence remains uncertain
     * and never authorizes this adapter to repeat the reset or change local identity admission.
     */
    async resetPassword(input: ResetInputContract, scope: FrontendRequestScope) {
        return this.read("resetAccountPassword", await this.client.POST('/auth/reset-password', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    /**
     * Submit the supplied activation-token input once under initiating scope headers and validate mutation confirmation.
     * Server token/account policy remains authoritative; a mounted token value is not admitted identity
     * by itself. Return or propagate the actual outcome without replay, optimistic account activation
     * or an automatic new-actor bootstrap in this transport method.
     */
    async activate(input: TokenInputContract, scope: FrontendRequestScope) {
        return this.read("activateIdentity", await this.client.POST('/auth/activate', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    /**
     * Request guest identity recovery for the generated email input once under captured scope headers.
     * Validate the existing mutation result and leave address privacy/delivery policy with the server.
     * Confirmation is request outcome evidence rather than recipient receipt; mounted workflow owns
     * feedback/unknown review, and no guest login or resource registration is synthesized here.
     */
    async recoverGuest(input: EmailInputContract, scope: FrontendRequestScope) {
        return this.read("recoverGuestIdentity", await this.client.POST('/auth/guest-recovery', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    /**
     * Perform the explicit generated guest-email existence check under captured initiating scope headers.
     * Decode GuestEmailExists from the actual no-store POST response using ordinary current-context
     * validation. The result serves the mounted feature's existing workflow only; this method creates
     * no identity, sends no recovery message and treats no email string as resource authority.
     */
    async guestEmailExists(input: EmailInputContract, scope: FrontendRequestScope) {
        return this.read("findGuestEmail", await this.client.POST('/auth/guest-email-exists', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateGuestEmailExists, scope).data;
    }
}
