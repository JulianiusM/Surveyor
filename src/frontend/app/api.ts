import type {
    FrontendApiSession as Session, FrontendApiIdentityEvidence as IdentityEvidence, FrontendTransportValidator,
} from '../../types/FrontendAppTypes';
import type {
    FrontendContext, FrontendDecodedResponse, FrontendRequestScope, FrontendFeatureApiConstructor,
} from '../../types/FrontendUiTypes';
import type {components} from '../../types/api/v1';
import type {ApiOperationId} from '../../types/ApiTypes';
import {FrontendTransport} from './transport';
import {ObsoleteRequestError} from './obsoleteRequestError';
import {UnconfirmedResponseError} from './unconfirmedResponseError';
import {validateSessionView} from '../../../.generated/api/v1/browser/validateSessionView.mjs';
import {validatePasswordResetCheck} from '../../../.generated/api/v1/browser/validatePasswordResetCheck.mjs';
import {validateIdentityResult} from '../../../.generated/api/v1/browser/validateIdentityResult.mjs';
import {validateRegistrationResult} from '../../../.generated/api/v1/browser/validateRegistrationResult.mjs';
import {validateMutationResult} from '../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {validateGuestEmailExists} from '../../../.generated/api/v1/browser/validateGuestEmailExists.mjs';
import {
    validateProfileWorkflowCompletion,
} from '../../../.generated/api/v1/browser/validateProfileWorkflowCompletion.mjs';

/** Reuse one lazily constructed feature adapter per application transport.
 * Each feature creates its own resolver/cache; no feature registry is loaded and
 * request-local SSR transports never share adapters or captured actors. */
export function createFeatureApiResolver<Adapter>(AdapterType: FrontendFeatureApiConstructor<Adapter>) {
    const owners = new WeakMap<FrontendApi, Adapter>();

    /** Context wrappers may differ for localization while retaining this transport identity. */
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

/** Session and identity commands are needed by the shell; product feature operations stay with their routes. */
export class FrontendApi extends FrontendTransport {

    /** Bootstrap reads the current server identity without establishing a session.
     * Its shared deadline is application-local; no conditional private snapshot or
     * previously captured actor is supplied to this identity admission request. */
    async bootstrap(signal?: AbortSignal): Promise<Session> {
        const transport = this;
        function readSession() {
            return transport.client.GET('/session', {signal, cache: 'no-store'});
        }
        return (await this.readJson('session', undefined, readSession, "getSession", validateSessionView, signal)).data;
    }

    async setLocale(locale: string, scope: FrontendRequestScope): Promise<Session> {
        return this.read("setLocale", await this.client.PUT('/locale', {
            body: {locale}, params: {header: this.headers(scope)}, cache: 'no-store',
        }), validateSessionView, scope).data;
    }

    /** Check this token without consuming it or replaying password submission.
     * Cancellation, captured actor validation and the token-specific read deadline
     * remain with the transport; only validated admission reaches the reset form. */
    async checkPasswordReset(token: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<components['schemas']['PasswordResetCheck']> {
        const transport = this;
        function readResetAdmission() {
            return transport.client.GET('/auth/reset-password', {
                params: {query: {token}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await this.readJson(`identity/reset/${token}`, scope, readResetAdmission, "checkPasswordReset", validatePasswordResetCheck, signal)).data;
    }

    /** Validate a cookie-changing command from its still-current original actor.
     * Its response legitimately carries a new context; bind that header to the
     * returned session, leaving authoritative new-actor bootstrap to the context owner. */
    identity(operationId: ApiOperationId, result: FrontendDecodedResponse, scope: FrontendRequestScope) {
        return this.readIdentity(operationId, result, validateIdentityResult, scope);
    }

    /** Legacy workflow completion supplies a scalar actor receipt, not a fallible
     * postcommit SessionView. The same confirmation boundary admits either shape. */
    workflow(operationId: ApiOperationId, result: FrontendDecodedResponse, scope: FrontendRequestScope) {
        return this.readIdentity(operationId, result, validateProfileWorkflowCompletion, scope);
    }

    /** Bind generated confirmation to the initiating actor and resulting header.
     * Only the existing authoritative session read can open the resulting identity. */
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

    async login(input: components['schemas']['LoginInput'], scope: FrontendRequestScope) {
        return this.identity("loginIdentity", await this.client.POST('/auth/login', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), scope);
    }

    async logout(scope: FrontendRequestScope) {
        return this.identity("logoutIdentity", await this.client.POST('/auth/logout', {params: {header: this.headers(scope)}, cache: 'no-store'}), scope);
    }

    async guestLogin(input: components['schemas']['GuestLoginInput'], scope: FrontendRequestScope) {
        return this.identity("loginGuestIdentity", await this.client.POST('/auth/guest-login', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), scope);
    }

    async switchProfile(profileId: string, scope: FrontendRequestScope) {
        return this.identity("switchIdentityProfile", await this.client.PUT('/auth/profile', {params: {header: this.headers(scope)}, body: {profileId}, cache: 'no-store'}), scope);
    }

    async register(input: components['schemas']['RegistrationInput'], scope: FrontendRequestScope) {
        return this.read("registerAccount", await this.client.POST('/auth/register', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateRegistrationResult, scope).data;
    }

    async forgotPassword(input: components['schemas']['UsernameInput'], scope: FrontendRequestScope) {
        return this.read("requestPasswordReset", await this.client.POST('/auth/forgot-password', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    async resetPassword(input: components['schemas']['ResetInput'], scope: FrontendRequestScope) {
        return this.read("resetAccountPassword", await this.client.POST('/auth/reset-password', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    async activate(input: components['schemas']['TokenInput'], scope: FrontendRequestScope) {
        return this.read("activateIdentity", await this.client.POST('/auth/activate', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    async recoverGuest(input: components['schemas']['EmailInput'], scope: FrontendRequestScope) {
        return this.read("recoverGuestIdentity", await this.client.POST('/auth/guest-recovery', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateMutationResult, scope).data;
    }

    async guestEmailExists(input: components['schemas']['EmailInput'], scope: FrontendRequestScope) {
        return this.read("findGuestEmail", await this.client.POST('/auth/guest-email-exists', {params: {header: this.headers(scope)}, body: input, cache: 'no-store'}), validateGuestEmailExists, scope).data;
    }
}
