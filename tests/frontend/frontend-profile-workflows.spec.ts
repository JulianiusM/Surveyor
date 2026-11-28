// @vitest-environment happy-dom

/** Exercise hydrated profile workflows through actual routes, command guards and private-preview lifetimes.
 * Controlled HTTP separates admission reads, body-only bearer previews, issuance and destructive outcomes;
 * query/history checks inspect fixture secrets without establishing backend ownership or persisted migration. */

import type {
    NormalizedPermissionChangeReviewContract,
    ProfileMigrationPreviewContract,
    ProfileMigrationPreviewOutcomeContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestVoidCallback, TestValueCallback, TestValueConsumer} from '../../src/types/tests/TestTypes';
import type {TestFrontendProfileWorkflowsStatus, TestSessionProof} from '../../src/types/tests/TestIdentityTypes';

import type {FrontendBootstrap, FrontendProfileWorkflow} from '../../src/types/shared/FrontendTypes';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {defineComponent, nextTick, ref} from 'vue';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import I18NextVue from 'i18next-vue';
import {VueQueryPlugin} from '@tanstack/vue-query';
import {createFrontendApp, initializeFrontendApp} from '../../src/frontend/app/createApp';
import {render} from '../../src/frontend/app/entry-server';
import {decodeBootstrap} from '../../src/frontend/app/hydration/serializeBootstrap';
import {frontendContextKey} from '../../src/frontend/app/context';
import {identityAdministrationKeys} from '../../src/frontend/app/queries/queryKeys';
import {useDraftProtection} from '../../src/frontend/composables/commands/command';
import ProfileWorkflowPage from '../../src/frontend/features/identity/ProfileWorkflowPage.vue';
import {IdentityAdministrationApi} from '../../src/frontend/features/identity/administrationApi';

beforeAll(() => prepareFrontendInputContracts([
    'getSession',
    'getProfileAdministrationEntry',
    'getIdentityProfile',
    'getProfileWorkflowEntry',
    'requestProfileMigrationToken',
    'previewIdentityProfileMigration',
    'executeIdentityProfileMigration',
    'reviewIdentityProfileDeactivation',
    'reviewIdentityAccountDeletion',
]));

const profileId = '11111111-1111-4111-8111-111111111111';
const token = 'private-migration-token-1234567890';
const session: SessionViewContract & TestSessionProof = {
    kind: 'account', context: 'workflow-context-12345678901234567890', csrfToken: 'workflow-csrf-12345678901234567890',
    deployment: {buildId: 'fixture', apiCompatibility}, locale: 'en',
    activeProfile: {id: profileId, name: 'Fixture profile'}, profiles: [{id: profileId, name: 'Fixture profile'}],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'fixture', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'},
};
const report: NormalizedPermissionChangeReviewContract = {status: 'limited', disclosure: 'limited', accessChanges: [],
    contributions: [], warnings: ['disclosure-limited'], prospectiveGroupIds: [], reviewToken: '"edit-private-comparison"'};
const preview: ProfileMigrationPreviewContract = {kind: 'preview', token, consequences: report,
    profile: {id: profileId, name: 'Transferred <profile>', owner: {kind: 'account', name: 'Original owner',
            username: 'original-owner', email: 'owner@example.test'}}};
const cleanups: (TestVoidCallback)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.innerHTML = '';
    window.history.replaceState({}, '', '/');
});

/** Use actual routes, SSR bootstrap, hydration, shell and SPA command owners.
 * Only HTTP is substituted; persistence and real browser delivery belong to application E2E. */
async function mounted(workflow: FrontendProfileWorkflow | undefined,
    path = '/users/profile/migrate/show',
    read: typeof fetch = rejectUnexpectedRequest,
    readAdmission?: TestValueCallback<Request, Promise<Response>>) {
    const request = vi.fn(function deliverWorkflowRequest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const received = input as Request;
        const pathname = new URL(received.url).pathname;

        // Workflow-entry admission contains no bearer or private preview. Bind
        // its response header below to the captured request after retirement.
        if (pathname === '/api/v1/session' && read === rejectUnexpectedRequest) return Promise.resolve(json(session));
        if (pathname === '/api/v1/profiles/workflow-entry') {

            // A focused lifecycle case may hold this genuine production-client
            // read separately from session verification; other cases stay immediate.
            return readAdmission ? readAdmission(received) : Promise.resolve(json({entry: {kind: 'render'}}, 200,
                received.headers.get('X-Surveyor-Context') ?? session.context));
        }
        if (pathname === '/api/v1/profiles/entry') return Promise.resolve(json({kind: 'render'}));
        return read(input, init);
    });
    vi.stubGlobal('fetch', request);
    const bootstrap: FrontendBootstrap = {session, ...(workflow ? {profileWorkflow: workflow} : {})};
    const rendered = await render(path, bootstrap);
    const host = document.createElement('div');
    host.innerHTML = rendered.html;
    document.body.append(host);
    window.history.replaceState({}, '', path);
    const application = createFrontendApp(await decodeBootstrap(JSON.parse(rendered.state)), true);
    await application.router.isReady();
    const stop = await initializeFrontendApp(application, host);
    cleanups.push(function disposeApplication() { application.app.unmount(); stop(); });
    await flushPromises();
    return {...application, host, request};
}

/** Reject unconfigured workflow transport so no fixture silently issues a bearer or destructive command. */
function rejectUnexpectedRequest(): Promise<Response> {
    return Promise.reject(new Error('No unexpected workflow read or mutation may be dispatched.'));
}

/** Match authored response shapes while preserving actual generated validation. */
function json(value: unknown, status = 200, responseContext = session.context): Response {
    return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': responseContext}});
}

/** Supply a controlled validated rejection or unknown server outcome without replacing command classification. */
function rejection(status: TestFrontendProfileWorkflowsStatus): Response {
    const code = status === 412 ? 'PRECONDITION_FAILED' : status === 400 ? 'VALIDATION_FAILED' : 'WORKFLOW_OUTCOME_UNKNOWN';
    return new Response(JSON.stringify({type: 'about:blank', title: 'Workflow rejected', status,
        code, messageKey: `api:errors.${code}`,
        params: {}, detail: 'A workflow result.', requestId: 'workflow-response'}),
        {status, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}});
}

/** Check query keys/data for the fixture's known bearer and private-preview values; admission may be cached. */
function expectPrivateCache(context: ReturnType<typeof createFrontendApp>['context']): void {
    const cached = JSON.stringify(context.queryClient.getQueryCache().getAll().map(query => ({key: query.queryKey, data: query.state.data})));
    for (const secret of [token, 'validated-response-token', preview.profile.name, 'owner@example.test'])
        expect(cached).not.toContain(secret);
}

/** Substitute only the HTTP boundary; generated request/response validation remains actual. */
function previewResponse(outcome: ProfileMigrationPreviewOutcomeContract): Response {
    return new Response(JSON.stringify(outcome), {headers: {'Content-Type': 'application/json',
            'X-Surveyor-Context': session.context}});
}

/** Visible workflow contracts remain explicit after retiring native templates. */
const workflowPresentation = {
    "profile/migrate-token": {
        "headings": [
            "Migrate your profile"
        ],
        "lead": [
            "Below is your personal migration token for this profile (Fixture profile). This will allow to migrate your profile to another user."
        ],
        "labels": [],
        "buttons": []
    },
    "profile/migrate-token-enter": {
        "headings": [
            "Migrate profile to your user"
        ],
        "lead": [
            "Enter the migration token below. You will get a preview of the profile you are about to migrate."
        ],
        "labels": [
            "Migration token *"
        ],
        "buttons": [
            "Show migration profile"
        ]
    },
    "profile/migrate-validate": {
        "headings": [
            "Migrate profile to your user"
        ],
        "lead": [
            "Look at the profile to migrate below. When you are ready, confirm migration to proceed."
        ],
        "labels": [],
        "buttons": [
            "Permanently migrate profile"
        ]
    },
    "profile/delete": {
        "headings": [
            "Deactivate your profile?"
        ],
        "lead": [
            "Enter your profile name to confirm deactivating this profile. If this is the account's last profile, the account can also be permanently deleted. This action is permanent and cannot be undone!"
        ],
        "labels": [
            "Profile name *"
        ],
        "buttons": [
            "Review access changes"
        ]
    },
    "delete-account": {
        "headings": [
            "Delete your account?"
        ],
        "lead": [
            "Enter your username to confirm deleting your account. This action is permanent and cannot be undone!"
        ],
        "labels": [
            "Username *"
        ],
        "buttons": [
            "Review access changes"
        ]
    }
};

function text(element: Element): string { return element.textContent!.replace(/\s+/gu, ' ').trim(); }

function submit(form: HTMLFormElement): Event {
    const event = new Event('submit', {bubbles: true, cancelable: true});
    form.dispatchEvent(event);
    return event;
}

/** Exercise the real entry form before inspecting its validated local preview. */
async function enterPreview(host: HTMLElement): Promise<void> {
    const input = host.querySelector<HTMLInputElement>('#token')!;
    input.value = token;
    input.dispatchEvent(new Event('input', {bubbles: true}));
    await nextTick();
    expect(submit(host.querySelector<HTMLFormElement>('#forgotForm')!).defaultPrevented).toBe(true);
    await flushPromises();
}

/** Mount the actual workflow alongside another draft under the production root
 * owner. This protects cross-form consent through a real destructive action. */
async function guardedWorkflow() {
    const busy = ref(false);
    const dirty = ref(false);
    const uncertain = ref(false);
    const request = vi.fn(async function deliverRemoval(input: RequestInfo | URL) {
        const received = input as Request;
        const pathname = new URL(received.url).pathname;
        if (received.method === 'POST' && pathname === '/api/v1/profiles/current/deactivation-review') return json(report);
        if (received.method === 'POST' && pathname === '/api/v1/profiles/current/deactivate') return rejection(400);
        return rejectUnexpectedRequest();
    });
    vi.stubGlobal('fetch', request);
    window.history.replaceState({}, '', '/users/profile/delete');
    const application = createFrontendApp({session, initialUrl: '/users/profile/delete', profileWorkflow: {kind: 'deactivate', value: ''}}, true);
    await application.router.isReady();
    application.context.hydrated.value = true;
    const Sibling = defineComponent({
        setup() {
            useDraftProtection({dirty: () => dirty.value, busy: () => busy.value, uncertain: () => uncertain.value,
                unknownMessage: 'draft.leaveUnknown'});
            return {};
        },
        template: '<p>Other mounted work</p>',
    });
    const Owner = defineComponent({
        components: {ProfileWorkflowPage, Sibling},
        setup() { useDraftProtection({dirty: () => false, unknownMessage: 'draft.leaveUnknown'}); return {}; },
        template: '<ProfileWorkflowPage /><Sibling />',
    });
    const wrapper = mount(Owner, {attachTo: document.body, global: {plugins: [application.router,
            [VueQueryPlugin, {queryClient: application.context.queryClient}],
            [I18NextVue, {i18next: application.context.i18next}]],
            provide: {[frontendContextKey as symbol]: application.context}}});
    cleanups.push(function disposeGuards() { wrapper.unmount(); application.context.start()(); });
    await flushPromises();
    return {wrapper, request, context: application.context, busy, dirty, uncertain};
}

/** Keep the finite approved presentation on the actual operation lifetimes. */
function expectWorkflowPresentation(host: HTMLElement, template: keyof typeof workflowPresentation,
    context: ReturnType<typeof createFrontendApp>['context']): void {
    const expected = workflowPresentation[template];
    const actual = host.querySelector('main > section.card')!;
    expect(text(actual.querySelector('h1')!)).toBe(expected.headings[0]);
    const lead = template === 'profile/delete' ? [context.messages.value.t('profile.deactivateIntro')] : expected.lead;
    expect(Array.from(actual.querySelectorAll('p.lead'), text)).toEqual(lead);
    expect(Array.from(actual.querySelectorAll('label'), text)).toEqual(expected.labels);
    expect(Array.from(actual.querySelectorAll('form button'), text)).toEqual(expected.buttons);
    for (const anchor of host.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        expect(anchor.href).not.toContain(token);
        expect(anchor.href).not.toContain('validated-response-token');
    }
    expect(actual.querySelector('profile')).toBeNull();
}

/** Explicit Refresh may re-admit authority but may not issue a bearer or preview. */
async function expectAuthorityRefresh(host: HTMLElement, request: ReturnType<typeof vi.fn>): Promise<void> {
    const before = request.mock.calls.length;
    host.querySelector<HTMLButtonElement>('button[aria-label="Refresh"]')!.click();
    await flushPromises();
    const reads = request.mock.calls.slice(before).map(([input]) => input as Request);
    expect(reads.map(input => new URL(input.url).pathname)).toEqual(['/api/v1/session', '/api/v1/profiles/workflow-entry']);
    expect(reads.every(input => input.method === 'GET')).toBe(true);
}

describe('SPA profile workflows', () => {
    it('requires a fresh qualified transfer review after a definite conflict and never replays uncertain confirmation', async function reconcilesTransferReview() {
        const reviewed: unknown[] = [];
        const confirmed: unknown[] = [];
        const currentReport = {...report, reviewToken: '"edit-new-comparison"'};
        const {host, context, request} = await mounted({kind: 'entry'}, '/users/profile/migrate/show', async function deliverTransfer(input) {
            const received = input as Request;
            const pathname = new URL(received.url).pathname;
            if (pathname === '/api/v1/session') return json(session);
            expect(received.method).toBe('POST');
            expect(received.headers.get('X-Surveyor-Context')).toBe(session.context);
            expect(received.headers.get('X-CSRF-Token')).toBe(session.csrfToken);
            if (pathname === '/api/v1/profiles/migration/preview') {
                reviewed.push(await received.json());
                return previewResponse({...preview, consequences: reviewed.length === 1 ? report : currentReport});
            }
            expect(pathname).toBe('/api/v1/profiles/migration/execute');
            confirmed.push(await received.json());
            return rejection(confirmed.length === 1 ? 412 : 500);
        });

        // The exact token admits the Profile and prior-owner preview. Only the separately qualified report enters the review.
        await enterPreview(host);
        expect(reviewed).toEqual([{token}]);
        expect(confirmed).toHaveLength(0);
        const review = host.querySelector('[data-permission-consequence-review]')!;
        expect(review.textContent).toContain(context.messages.value.t('permissions.changeReview.pointInTime'));
        expect(review.textContent).not.toContain('Original owner');
        expect(host.textContent).toContain('Original owner');
        expect(host.textContent).toContain('owner@example.test');
        expect(host.textContent).not.toContain(report.reviewToken);
        expect(JSON.stringify(window.history.state)).not.toContain(report.reviewToken);
        expect(window.location.href).not.toContain(token);
        expectPrivateCache(context);

        submit(host.querySelector<HTMLFormElement>('#forgotForm')!);
        await flushPromises();
        expect(confirmed).toEqual([{token, acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: []}}]);
        expect(host.querySelector('[data-permission-consequence-review]')).toBeNull();
        expect(host.querySelector<HTMLInputElement>('#token')?.value).toBe(token);
        expect(reviewed).toHaveLength(1);

        // A deliberate read reopens confirmation. After uncertain delivery, authority recovery stays a read.
        submit(host.querySelector<HTMLFormElement>('#forgotForm')!);
        await flushPromises();
        expect(reviewed).toEqual([{token}, {token}]);
        expect(confirmed).toHaveLength(1);
        submit(host.querySelector<HTMLFormElement>('#forgotForm')!);
        await flushPromises();
        expect(confirmed[1]).toEqual({token, acknowledgement: {reviewToken: currentReport.reviewToken, prospectiveGroupIds: []}});
        expect(confirmed).toHaveLength(2);
        await expectAuthorityRefresh(host, request);
        expect(host.querySelector<HTMLInputElement>('#token')?.value).toBe(token);
        submit(host.querySelector<HTMLFormElement>('#forgotForm')!);
        await flushPromises();
        expect(reviewed).toHaveLength(2);
        expect(confirmed).toHaveLength(2);
    });

    it('recovers a failed workflow authority read through the visible common retry without releasing its draft', async function recoversWorkflowRead() {
        let unavailable = true;
        let finishRecovery!: TestVoidCallback;
        const recovered = new Promise<void>(resolve => { finishRecovery = resolve; });
        const {host, context, request} = await mounted({kind: 'deactivate', value: ''},
            '/users/profile/delete', async function verifyCurrentSession(input) {
                expect(new URL((input as Request).url).pathname).toBe('/api/v1/session');
                return json(session);
            }, async function deliverWorkflowAdmission() {
                if (unavailable) throw new TypeError('The workflow entry GET was unavailable.');

                // Separate response instances preserve real fetch-body ownership
                // if recovery replaces an automatically resumed admission read.
                await recovered;
                return json({entry: {kind: 'render'}});
            });
        vi.useFakeTimers();
        request.mockClear();
        const field = host.querySelector<HTMLInputElement>('main input[name="name"]')!;
        field.value = 'Unsubmitted confirmation input';
        field.dispatchEvent(new Event('input', {bubbles: true}));
        const refresh = host.querySelector<HTMLButtonElement>('button[aria-label="Refresh"]')!;
        expect(refresh.disabled).toBe(false);
        refresh.click();
        await flushPromises();
        await vi.waitFor(() => expect(request.mock.calls.slice(0, 2).map(([input]) => new URL((input as Request).url).pathname))
            .toEqual(['/api/v1/session', '/api/v1/profiles/workflow-entry']));

        // Each production retry delay starts only after its preceding failure is registered.
        // Keep the actual Query and transport policies by advancing each scheduled retry separately.
        const workflowKey = identityAdministrationKeys.workflow(session.context, 'deactivate');
        const query = context.queryClient.getQueryCache().find({queryKey: workflowKey, exact: false});
        await vi.waitFor(() => expect(query?.state.fetchFailureCount).toBe(1));
        await vi.advanceTimersByTimeAsync(1000);
        await vi.waitFor(() => expect(query?.state.fetchFailureCount).toBe(2));
        await vi.advanceTimersByTimeAsync(2000);
        await vi.waitFor(() => expect(query?.state).toMatchObject({status: 'error', fetchStatus: 'idle', fetchFailureCount: 3}));
        await flushPromises();
        const failure = host.querySelector<HTMLElement>('main .status-notice.alert-danger')!;
        expect(text(failure)).toContain(context.messages.value.t('state.loadFailed'));
        const retry = Array.from(failure.querySelectorAll<HTMLButtonElement>('button'))
            .find(button => text(button) === context.messages.value.t('common.retry'))!;
        unavailable = false;
        retry.click();
        await flushPromises();
        try {

            // Reopened session admission may automatically start the entry GET.
            // Retry still owns a pending fresh read until actual delivery settles.
            expect(retry.disabled).toBe(true);
            expect(field.value).toBe('Unsubmitted confirmation input');
        } finally {
            finishRecovery();
            await flushPromises();
        }
        expect(host.querySelector('main .status-notice.alert-danger')).toBeNull();
        expect(host.querySelector('main input[name="name"]')).toBe(field);
        expect(field.value).toBe('Unsubmitted confirmation input');
        expect(request.mock.calls.every(([input]) => (input as Request).method === 'GET')).toBe(true);
        expectPrivateCache(context);
    });

    it('keeps token submission blocked while authority Refresh awaits its entry read after session verification', async function holdsWorkflowAuthority() {
        let finishAdmission!: TestValueConsumer<Response>;
        const admissionResponse = new Promise<Response>(resolve => { finishAdmission = resolve; });
        const {host, context, request} = await mounted({kind: 'token', token: ''},
            '/users/profile/migrate/request', async function verifySession(input) {
                expect(new URL((input as Request).url).pathname).toBe('/api/v1/session');
                return json(session);
            }, async function holdAuthorityAdmission(received) {
                expect(received.method).toBe('GET');
                return admissionResponse;
            });
        const refresh = host.querySelector<HTMLButtonElement>('button[aria-label="Refresh"]')!;
        const issueToken = Array.from(host.querySelectorAll<HTMLButtonElement>('main button'))
            .find(button => text(button) === context.messages.value.t('profile.showMigrationToken'))!;
        refresh.click();
        await flushPromises();
        try {

            // Session verification has restored ordinary read eligibility, but
            // the existing recovery lease still awaits its own fresh entry read.
            expect(context.mayRead()).toBe(true);
            expect(refresh.disabled).toBe(true);
            expect(refresh.getAttribute('aria-busy')).toBe('true');
            expect(issueToken.disabled).toBe(true);
            expect(issueToken.getAttribute('aria-busy')).toBe('false');
            expect(issueToken.querySelector('.spinner-border')).toBeNull();
            issueToken.click();
            await flushPromises();
            expect(request.mock.calls.map(([input]) => (input as Request).method)).toEqual(['GET', 'GET']);
        } finally {
            finishAdmission(json({entry: {kind: 'render'}}));
            await flushPromises();
        }
        expect(refresh.disabled).toBe(false);
        expect(refresh.getAttribute('aria-busy')).toBe('false');
        expect(issueToken.disabled).toBe(false);
        expectPrivateCache(context);
    });

    it('blocks authority Refresh without making it busy while the token command is pending', async function separatesWorkflowRefresh() {
        let finishToken!: TestValueConsumer<Response>;
        const response = new Promise<Response>(resolve => { finishToken = resolve; });
        const {host, context, request} = await mounted({kind: 'token', token: ''},
            '/users/profile/migrate/request', async function holdTokenCommand(input) {
                const received = input as Request;
                expect(received.method).toBe('POST');
                expect(new URL(received.url).pathname).toBe('/api/v1/profiles/migration/token');
                return response;
            });
        const refresh = host.querySelector<HTMLButtonElement>('button[aria-label="Refresh"]')!;
        const issueToken = Array.from(host.querySelectorAll<HTMLButtonElement>('main button'))
            .find(button => text(button) === context.messages.value.t('profile.showMigrationToken'))!;
        issueToken.click();
        await flushPromises();
        try {

            // Both controls share admission, but only this explicit token command
            // owns progress. Refresh cannot dispatch or borrow its busy/focus state.
            expect(issueToken.disabled).toBe(true);
            expect(issueToken.getAttribute('aria-busy')).toBe('true');
            expect(issueToken.querySelector('.spinner-border')).not.toBeNull();
            expect(refresh.disabled).toBe(true);
            expect(refresh.getAttribute('aria-busy')).toBe('false');
            expect(refresh.querySelector('.spinner-border')).toBeNull();
            refresh.click();
            await flushPromises();
            expect(request).toHaveBeenCalledOnce();
        } finally {
            finishToken(json({token}));
            await flushPromises();
        }
        expect(host.querySelector('h3')?.textContent).toBe(token);
        expect(refresh.disabled).toBe(false);
        expectPrivateCache(context);
    });

    it.each([{kind: 'entry', path: 'profile/migrate/show', field: 'token'}] as const)('shows paused $kind admission and retains its draft until an explicit recovered submit', async function mirrorsWorkflowAdmission(candidate) {
        let finishBootstrap!: TestValueConsumer<Response>;
        const bootstrap = new Promise<Response>(resolve => { finishBootstrap = resolve; });
        const {host, context, request} = await mounted({kind: 'entry'}, `/users/${candidate.path}`,
            async function readWorkflow(request) {
                if (new URL((request as Request).url).pathname === '/api/v1/session') return bootstrap;
                return previewResponse(preview);
            });
        const form = host.querySelector<HTMLFormElement>('#forgotForm')!;
        const input = form.querySelector<HTMLInputElement>('#' + candidate.field)!;
        input.value = token;
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.focus();
        input.setSelectionRange(2, 8);
        const checking = context.refreshSession();
        await nextTick();
        const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;

        expect(button.disabled).toBe(true);
        expect(button.getAttribute('aria-busy')).toBe('false');
        expect(input.disabled).toBe(false);
        expect(submit(form).defaultPrevented).toBe(true);
        await flushPromises();
        expect(request).toHaveBeenCalledOnce();
        expect(new FormData(form).get(candidate.field)).toBe(token);

        finishBootstrap(new Response(JSON.stringify(session), {headers: {'Content-Type': 'application/json',
                'X-Surveyor-Context': session.context}}));
        await checking;
        await flushPromises();
        expect(button.disabled).toBe(false);
        expect(form.querySelector('#' + candidate.field)).toBe(input);
        expect([input.selectionStart, input.selectionEnd]).toEqual([2, 8]);
        expect(document.activeElement).toBe(input);
        expect(request).toHaveBeenCalledOnce();

        // Reopening admission never submits. Only this second deliberate action
        // starts the generated body-only preview or destructive JSON command.
        expect(submit(form).defaultPrevented).toBe(true);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('retains the admitted workflow input and focus through failed authority Refresh and explicit read recovery', async function retainsFailedAuthorityDraft() {

        // Happy DOM has no layout. Let the shared presentation owner observe a
        // visible common receipt so it hides only this same causal query notice.
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        let failAdmission = true;
        const {host, context, request} = await mounted({kind: 'entry'}, undefined, rejectUnexpectedRequest,
            async function readRecoverableAdmission(received) {
                expect(received.method).toBe('GET');
                if (!failAdmission) return json({entry: {kind: 'render'}});

                // A real decoded temporary server failure owns its cooldown. It
                // cannot revoke the earlier admitted form or replay its token.
                const response = rejection(500);
                response.headers.set('Retry-After', '1');
                return response;
            });
        vi.useFakeTimers();
        const form = host.querySelector<HTMLFormElement>('#forgotForm')!;
        const input = form.querySelector<HTMLInputElement>('#token')!;
        const refresh = host.querySelector<HTMLButtonElement>('button[aria-label="Refresh"]')!;
        input.value = 'Keep unsubmitted token';
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.focus();
        input.setSelectionRange(2, 8);
        await nextTick();

        // The focused, editable draft stays mounted while a separate authority
        // read fails. Its common warning retains the actual read receipt.
        refresh.click();
        await flushPromises();
        expect(host.querySelector('#forgotForm')).toBe(form);
        expect(form.querySelector('#token')).toBe(input);
        expect(host.querySelector('button[aria-label="Refresh"]')).toBe(refresh);
        expect(input.value).toBe('Keep unsubmitted token');
        expect(document.activeElement).toBe(input);
        expect([input.selectionStart, input.selectionEnd]).toEqual([2, 8]);
        const warning = host.querySelector('.frontend-notification [data-read-retry-at]')!.closest('.frontend-notification')!;
        expect(warning.textContent).toContain(context.messages.value.t('state.loadFailed'));
        expect(host.querySelectorAll('[data-read-retry-at]')).toHaveLength(1);
        expect(warning.querySelector('[data-last-successful-refresh]')).not.toBeNull();
        const retry = warning.querySelector<HTMLButtonElement>('button')!;
        expect(retry.disabled).toBe(true);
        expect(refresh.disabled).toBe(true);

        // The toolbar shares command recovery admission with its handler. Even
        // a dispatched click cannot start a session read while entry waits.
        refresh.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
        await flushPromises();
        const failedRequests = request.mock.calls.map(([received]) => received as Request);
        expect(failedRequests.map(received => new URL(received.url).pathname))
            .toEqual(['/api/v1/session', '/api/v1/profiles/workflow-entry']);
        expect(failedRequests.every(received => received.method === 'GET')).toBe(true);

        // Expiring the server deadline changes only availability. The existing
        // common Retry delegates to the workflow's original session/admission
        // recovery owner without replacing local controls or repeating a write.
        await vi.advanceTimersByTimeAsync(1001);
        await flushPromises();
        expect(retry.disabled).toBe(false);
        expect(refresh.disabled).toBe(false);
        expect(request).toHaveBeenCalledTimes(2);
        failAdmission = false;
        const admissionReads = vi.spyOn(IdentityAdministrationApi.prototype, 'workflowEntry');
        admissionReads.mockClear();
        retry.click();
        await flushPromises();
        expect(host.querySelector('#forgotForm')).toBe(form);
        expect(form.querySelector('#token')).toBe(input);
        expect(host.querySelector('button[aria-label="Refresh"]')).toBe(refresh);
        expect(input.value).toBe('Keep unsubmitted token');
        expect(document.activeElement).toBe(input);
        expect([input.selectionStart, input.selectionEnd]).toEqual([2, 8]);
        expect(host.querySelector('[data-read-retry-at]')).toBeNull();

        // Session recovery resumes an automatic read, then the fresh admission
        // owner replaces it. Lazy preflight retires that first attempt before
        // HTTP; both real API attempts still carry the same current scope.
        expect(admissionReads).toHaveBeenCalledTimes(2);
        const [automatic, fresh] = admissionReads.mock.calls;
        expect(automatic!.slice(0, 2)).toEqual(fresh!.slice(0, 2));
        expect(automatic![2]).toEqual(fresh![2]);
        const admittedSession = context.session.value;
        if (!admittedSession) throw new Error('The recovered workflow must retain its admitted actor.');
        expect(fresh![2].context).toBe(admittedSession.context);
        expect(fresh![2].epoch).toBe(context.epoch.value);
        expect(automatic![3]!.aborted).toBe(true);
        expect(fresh![3]!.aborted).toBe(false);
        expect(request.mock.calls.map(([received]) => new URL((received as Request).url).pathname))
            .toEqual(['/api/v1/session', '/api/v1/profiles/workflow-entry', '/api/v1/session',
                '/api/v1/profiles/workflow-entry']);
        expect(request.mock.calls.every(([received]) => (received as Request).method === 'GET')).toBe(true);
        expectPrivateCache(context);
    });

    it('keeps workflow authority Refresh unavailable through the session cooldown and resumes explicit recovery without read admission', async function honorsWorkflowSessionCooldown() {
        let failSession = true;
        const {host, context, request} = await mounted({kind: 'entry'}, undefined,
            async function readRecoverableSession(input) {
                expect(new URL((input as Request).url).pathname).toBe('/api/v1/session');
                if (!failSession) return json(session);

                // Session and workflow admission are different required reads.
                // This failure pauses new resource reads without retiring drafts.
                const response = rejection(500);
                response.headers.set('Retry-After', '1');
                return response;
            });
        vi.useFakeTimers();
        const input = host.querySelector<HTMLInputElement>('#token')!;
        const refresh = host.querySelector<HTMLButtonElement>('button[aria-label="Refresh"]')!;
        input.value = 'Retained session-recovery draft';
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.focus();
        await nextTick();

        refresh.click();
        await flushPromises();
        expect(context.ready.value).toBe(true);
        expect(context.mayRead()).toBe(false);
        expect(host.querySelector('#token')).toBe(input);
        expect(input.value).toBe('Retained session-recovery draft');
        expect(document.activeElement).toBe(input);
        expect(refresh.disabled).toBe(true);
        refresh.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(request).toHaveBeenCalledOnce();

        // Deadline expiry permits this recovery command to establish admission;
        // requiring readsReady here would instead leave the toolbar in a dead end.
        await vi.advanceTimersByTimeAsync(1001);
        await flushPromises();
        expect(context.mayRead()).toBe(false);
        expect(refresh.disabled).toBe(false);
        expect(request).toHaveBeenCalledOnce();
        failSession = false;
        refresh.click();
        await flushPromises();
        expect(context.mayRead()).toBe(true);
        expect(host.querySelector('#token')).toBe(input);
        expect(input.value).toBe('Retained session-recovery draft');
        expect(document.activeElement).toBe(input);
        expect(request.mock.calls.map(([received]) => new URL((received as Request).url).pathname))
            .toEqual(['/api/v1/session', '/api/v1/session', '/api/v1/profiles/workflow-entry']);
        expect(request.mock.calls.every(([received]) => (received as Request).method === 'GET')).toBe(true);
        expectPrivateCache(context);
    });

    it('keeps entry text through secret-free preview Back/Forward and uses only the validated token for execution', async function retainsPreviewHistory() {
        let executedToken: string | undefined;
        let failPreview = true;
        const path = '/users/profile/migrate/show?locale=en&keep=hello%20world';
        const {host, router, context, request} = await mounted({kind: 'entry'}, path, async function readPreview(input) {
            const received = input as Request;
            if (new URL(received.url).pathname === '/api/v1/session') return json(session);
            if (new URL(received.url).pathname === '/api/v1/profiles/migration/execute') {
                expect(received.method).toBe('POST');
                const body = await received.json();
                executedToken = body.token;
                expect(body.acknowledgement).toEqual({reviewToken: report.reviewToken, prospectiveGroupIds: []});
                expect(received.headers.get('X-Surveyor-Context')).toBe(session.context);
                expect(received.headers.get('X-CSRF-Token')).toBe(session.csrfToken);
                return rejection(400);
            }
            expect(new URL(received.url).pathname).toBe('/api/v1/profiles/migration/preview');
            expect(received.method).toBe('POST');
            expect(await received.json()).toEqual({token});
            expect(received.headers.get('X-CSRF-Token')).toBe(session.csrfToken);
            if (failPreview) throw new TypeError('Fixture read response unavailable');
            return previewResponse({...preview, token: 'validated-response-token'});
        });
        expectWorkflowPresentation(host, 'profile/migrate-token-enter', context);
        const input = host.querySelector<HTMLInputElement>('#token')!;
        input.value = token;
        input.dispatchEvent(new Event('input', {bubbles: true}));
        await nextTick();
        expect(submit(host.querySelector<HTMLFormElement>('#forgotForm')!).defaultPrevented).toBe(true);
        await flushPromises();
        expect(host.querySelector('#token')).toBe(input);
        expect(input.value).toBe(token);
        expect(request).toHaveBeenCalledTimes(1);
        expect(host.textContent).toContain(context.messages.value.t('state.loadFailed'));
        failPreview = false;
        const retry = Array.from(host.querySelectorAll('button')).find(button => text(button) === context.messages.value.t('common.retry'))!;
        retry.click();
        await flushPromises();
        expectWorkflowPresentation(host, 'profile/migrate-validate', context);
        expect(host.querySelector('form')!.hasAttribute('action')).toBe(false);
        expect(host.querySelector('input[name="token"]')!.hasAttribute('hidden')).toBe(true);
        const validatedInput = host.querySelector<HTMLInputElement>('input[name="token"]')!;
        await expectAuthorityRefresh(host, request);
        expect(host.querySelector('input[name="token"]')).toBe(validatedInput);
        expect(validatedInput.value).toBe('validated-response-token');
        expect(host.textContent).toContain(preview.profile.name);
        expect(router.currentRoute.value.hash).toBe('#migration-preview');
        expect(router.currentRoute.value.fullPath).toBe(path + '#migration-preview');
        expect(router.currentRoute.value.fullPath).not.toContain(token);
        expect(host.textContent).toContain('Transferred <profile>');
        expect(new FormData(host.querySelector<HTMLFormElement>('#forgotForm')!).get('token')).toBe('validated-response-token');
        router.back();
        await flushPromises();
        expect(host.querySelector<HTMLInputElement>('#token')!.value).toBe(token);
        expect(host.querySelector<HTMLButtonElement>('main button[type="submit"]')!.disabled).toBe(false);
        router.forward();
        await flushPromises();
        expect(host.textContent).toContain('Transferred <profile>');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(2);
        expectPrivateCache(context);

        // Confirmation submits the validated preview bearer, not the entry draft.
        const confirm = vi.fn(() => false);
        vi.stubGlobal('confirm', confirm);
        submit(host.querySelector<HTMLFormElement>('#forgotForm')!);
        await flushPromises();
        expect(executedToken).toBe('validated-response-token');
        expect(confirm).not.toHaveBeenCalled();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(3);
        expectPrivateCache(context);
    });

    it('reloads a public preview marker as a blank entry without storing or automatically reading its private result', async function reloadsWithoutPrivateResult() {
        const path = '/users/profile/migrate/show?locale=en&keep=hello%20world';
        const {host, request, router} = await mounted({kind: 'entry'}, path + '#migration-preview',
            async function readExplicitReloadPreview() { return previewResponse(preview); });
        expect(host.querySelector<HTMLInputElement>('#token')!.value).toBe('');
        expect(host.textContent).not.toContain('Transferred <profile>');
        expect(request).not.toHaveBeenCalled();

        // Only deliberate submission may read again. Canonicalizing the public
        // reload marker must preserve the admitted document's complete query.
        await enterPreview(host);
        expect(router.currentRoute.value.fullPath).toBe(path + '#migration-preview');
        expect(host.textContent).toContain('Transferred <profile>');
        expect(request).toHaveBeenCalledTimes(1);
    });

    it('does not revive expired capability feedback when its locale changes, and retains the draft for Back', async function expiresCapabilityFeedback() {
        vi.useFakeTimers();
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        const {host, context, router, request} = await mounted({kind: 'entry'}, undefined, async function readDeniedPreview() {
            return previewResponse({kind: 'denied', status: 401, messageKey: 'profile.invalidMigrationToken'});
        });
        const input = host.querySelector<HTMLInputElement>('#token')!;
        input.value = 'Invalid entered token';
        input.dispatchEvent(new Event('input', {bubbles: true}));
        await nextTick();
        submit(host.querySelector<HTMLFormElement>('#forgotForm')!);
        await flushPromises();
        expect(host.querySelector('form#forgotForm')).toBeNull();
        expect(context.session.value?.kind).toBe('account');
        expect(context.ready.value).toBe(true);
        expect(context.pageTitle.value).toBe('Error | ControlPanel');
        expect(host.textContent).toContain('Invalid or mismatched token');
        await vi.advanceTimersByTimeAsync(10_001);
        await flushPromises();
        expect(host.querySelector('.alert-danger')).toBeNull();
        context.locale.value = 'de';
        await flushPromises();
        expect(host.querySelector('.alert-danger')).toBeNull();
        expect(context.session.value?.kind).toBe('account');
        expect(context.pageTitle.value).toBe('Fehler | ControlPanel');
        router.back();
        await flushPromises();
        expect(host.querySelector<HTMLInputElement>('#token')!.value).toBe('Invalid entered token');
        expect(context.pageTitle.value).toBe('Profil übertragen | Surveyor');
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
        expectPrivateCache(context);
    });

    it.each([
        {kind: 'deactivate', path: 'profile/delete', field: 'name', method: 'POST', endpoint: '/profiles/current/deactivate',
            review: '/profiles/current/deactivation-review'},
        {kind: 'delete-account', path: 'account/delete', field: 'username', method: 'DELETE', endpoint: '/account',
            review: '/account/deletion-review'},
    ] as const)('submits one captured $kind command while pending work fences navigation', async function submitsWorkflowOnce(candidate) {
        let finishBootstrap!: TestValueConsumer<Response>;
        const bootstrap = new Promise<Response>(resolve => { finishBootstrap = resolve; });
        let finish!: TestValueConsumer<Response>;
        const held = new Promise<Response>(resolve => { finish = resolve; });
        const {host, context, router, request} = await mounted(undefined, '/', function holdWorkflow(input) {
            const pathname = new URL((input as Request).url).pathname;
            if (pathname === '/api/v1/session') return bootstrap;
            if (pathname === '/api/v1' + candidate.review) return Promise.resolve(json(report));
            return held;
        });
        await router.push('/users/' + candidate.path);
        await flushPromises();
        expect(request).toHaveBeenCalledOnce();
        const admission = request.mock.calls[0]![0] as Request;
        expect(admission.method).toBe('GET');
        expect(new URL(admission.url).pathname).toBe('/api/v1/profiles/workflow-entry');
        expect(host.textContent).not.toContain('Open this page again to continue.');
        expectWorkflowPresentation(host, candidate.kind === 'deactivate' ? 'profile/delete' : 'delete-account', context);
        request.mockClear();
        vi.useFakeTimers();
        vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
        const form = host.querySelector<HTMLFormElement>('#forgotForm')!;
        const input = form.querySelector<HTMLInputElement>('#' + candidate.field)!;
        input.value = '  native confirmation text  ';
        input.dispatchEvent(new Event('input', {bubbles: true}));
        await nextTick();
        input.focus();
        input.setSelectionRange(2, 8);
        const checking = context.refreshSession();
        await nextTick();
        const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        try {
            expect(submitButton.disabled).toBe(true);
            expect(submitButton.getAttribute('aria-busy')).toBe('false');
            expect(input.disabled).toBe(false);
            expect(submit(form).defaultPrevented).toBe(true);
            expect(new FormData(form).get(candidate.field)).toBe(input.value);
            await flushPromises();
            expect(request).toHaveBeenCalledOnce();
            expect((request.mock.calls[0]![0] as Request).method).toBe('GET');
        } finally { finishBootstrap(json(session)); await checking; await flushPromises(); }
        expect(form.querySelector('#' + candidate.field)).toBe(input);
        expect([input.selectionStart, input.selectionEnd]).toEqual([2, 8]);
        expect(document.activeElement).toBe(input);
        expect(submitButton.disabled).toBe(false);
        expect(request).toHaveBeenCalledOnce();
        request.mockClear();
        const confirm = vi.fn(() => false);
        vi.stubGlobal('confirm', confirm);
        expect(submit(form).defaultPrevented).toBe(true);
        await flushPromises();
        expect(request).toHaveBeenCalledOnce();
        const reviewed = request.mock.calls[0][0] as Request;
        expect(new URL(reviewed.url).pathname).toBe('/api/v1' + candidate.review);
        expect(await reviewed.clone().json()).toEqual({[candidate.field]: input.value});
        expect(host.querySelector('[data-permission-consequence-review]')).not.toBeNull();
        expect(confirm).not.toHaveBeenCalled();
        request.mockClear();
        expect(submit(form).defaultPrevented).toBe(true);
        await flushPromises();

        // The real feature accepts its own submitted input without discard consent.
        // Its captured command still protects every competing page departure.
        expect(request).toHaveBeenCalledOnce();
        const received = request.mock.calls[0][0] as Request;
        expect(received.method).toBe(candidate.method);
        expect(new URL(received.url).pathname).toBe('/api/v1' + candidate.endpoint);
        expect(await received.clone().json()).toEqual({[candidate.field]: input.value,
            acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds}});
        expect(received.headers.get('X-Surveyor-Context')).toBe(session.context);
        expect(received.headers.get('X-CSRF-Token')).toBe(session.csrfToken);
        expect(received.headers.get('X-Surveyor-Locale')).toBe('en');
        expect(received.headers.get('X-Surveyor-Api-Compatibility')).toBe(session.deployment.apiCompatibility);
        expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
        expect(input.disabled).toBe(false);
        expect(submit(form).defaultPrevented).toBe(true);
        expect(context.mayChangeIdentity()).toBe(false);
        expect(context.updates.requestRecoveryReload()).toBe(false);
        await router.push('/');
        expect(router.currentRoute.value.path).toBe('/users/' + candidate.path);
        const unload = new Event('beforeunload', {cancelable: true});
        window.dispatchEvent(unload);
        expect(unload.defaultPrevented).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        expect(request).toHaveBeenCalledOnce();

        finish(rejection(400));
        await flushPromises();
        expect(input.value).toBe('  native confirmation text  ');
        expect(host.querySelector('[data-permission-consequence-review]')).toBeNull();
        expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
        const key = candidate.kind === 'deactivate' ? 'profile.invalidDeactivation' : 'profile.invalidAccountDeletion';
        expect(host.textContent).toContain(context.messages.value.t(key));
        context.locale.value = 'de';
        await flushPromises();
        expect(host.querySelector('#' + candidate.field)).toBe(input);
        expect(input.value).toBe('  native confirmation text  ');
        expect(host.textContent).toContain(context.messages.value.t(key));
        expect(request.mock.calls.filter(([input]) => (input as Request).method !== 'GET')).toHaveLength(1);
        if (candidate.kind === 'deactivate') {
            await vi.advanceTimersByTimeAsync(10_001);
            await flushPromises();
            expect(host.querySelector('.alert-danger')).toBeNull();
            context.locale.value = 'en';
            await flushPromises();
            expect(host.querySelector('.alert-danger')).toBeNull();
            expect(host.querySelector('#name')).toBe(input);
            expect(input.value).toBe('  native confirmation text  ');
        }
        expectPrivateCache(context);
    });

    it('requires deliberate rereview after a stale account deletion confirmation while retaining its exact username', async function rereviewsStaleDeletion() {
        const refreshedReport = {...report, reviewToken: '"edit-current-removal-comparison"'};
        const reviews: Request[] = [];
        const confirmations: Request[] = [];
        const {host} = await mounted({kind: 'delete-account', value: ''}, '/users/account/delete', async function deliverRemoval(input) {
            const received = input as Request;
            const path = new URL(received.url).pathname;

            // Record the removal workflow separately from shared Session and entry reads.
            if (path === '/api/v1/account/deletion-review' && received.method === 'POST') {
                reviews.push(received);
                return json(reviews.length === 1 ? report : refreshedReport);
            }
            if (path === '/api/v1/account' && received.method === 'DELETE') {
                confirmations.push(received);
                return rejection(confirmations.length === 1 ? 412 : 400);
            }
            if (path === '/api/v1/session') return json(session);
            return rejectUnexpectedRequest();
        });
        const form = host.querySelector<HTMLFormElement>('#forgotForm')!;
        const field = form.querySelector<HTMLInputElement>('#username')!;
        const username = 'Exact entered username';
        field.value = username;
        field.dispatchEvent(new Event('input', {bubbles: true}));
        await nextTick();

        // The initial review is followed by its separately confirmed command, which the held response rejects.
        submit(form);
        await flushPromises();
        expect(host.querySelector('[data-permission-consequence-review]')).not.toBeNull();
        expect(reviews).toHaveLength(1);
        expect(confirmations).toHaveLength(0);
        expect(await reviews[0]!.clone().json()).toEqual({username});
        submit(form);
        await flushPromises();
        expect(reviews).toHaveLength(1);
        expect(confirmations).toHaveLength(1);
        expect(await confirmations[0]!.clone().json()).toEqual({username,
            acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: []}});
        expect(host.querySelector('[data-permission-consequence-review]')).toBeNull();
        expect(form.querySelector('#username')).toBe(field);
        expect(field.value).toBe(username);
        expect(text(form.querySelector('button[type="submit"]')!)).toBe('Review access changes');

        // The user explicitly reviews the retained username again. This read still cannot repeat the destructive command.
        submit(form);
        await flushPromises();
        expect(host.querySelector('[data-permission-consequence-review]')).not.toBeNull();
        expect(reviews).toHaveLength(2);
        expect(confirmations).toHaveLength(1);
        expect(await reviews[1]!.clone().json()).toEqual({username});
        expect(field.value).toBe(username);

        // A new explicit confirmation binds the refreshed review while preserving the exact draft.
        submit(form);
        await flushPromises();
        expect(reviews).toHaveLength(2);
        expect(confirmations).toHaveLength(2);
        expect(await confirmations[1]!.clone().json()).toEqual({username,
            acknowledgement: {reviewToken: refreshedReport.reviewToken, prospectiveGroupIds: []}});
    });

    it.each([{path: 'profile/migrate/show', field: 'token'}])('admits the warm $path form through a read without a Refresh dead end or command', async function admitsWarmWorkflow(candidate) {
        const {host, router, request, context} = await mounted(undefined, '/');
        await router.push('/users/' + candidate.path);
        await flushPromises();
        expect(host.querySelector('form#forgotForm')).not.toBeNull();
        expect(host.querySelector<HTMLInputElement>('#' + candidate.field)!.value).toBe('');
        expect(host.textContent).not.toContain('Open this page again to continue.');
        expect(request).toHaveBeenCalledOnce();
        const received = request.mock.calls[0][0] as Request;
        expect(received.method).toBe('GET');
        expect(new URL(received.url).pathname).toBe('/api/v1/profiles/workflow-entry');
        expectPrivateCache(context);
    });

    it('never publishes a preview read completed after the admitted actor is retired', async function rejectsLatePreview() {
        let finish: TestValueConsumer<Response> = () => { throw new Error('The read has not started.'); };
        const response = new Promise<Response>(function captureCompletion(resolve) { finish = resolve; });
        let hold = false;
        const {host, context, request, router} = await mounted({kind: 'entry'}, undefined,
            function readPrivatePreview(input) {
                const received = input as Request;
                if (new URL(received.url).pathname === '/api/v1/session') return Promise.resolve(json(session));
                expect(new URL(received.url).pathname).toBe('/api/v1/profiles/migration/preview');
                return hold ? response : Promise.resolve(previewResponse(preview));
            });
        await enterPreview(host);
        expect(host.textContent).toContain('Transferred <profile>');
        context.session.value = {...session, context: 'another-workflow-context-1234567890'};
        context.epoch.value++;
        await flushPromises();
        expect(host.textContent).not.toContain('Transferred <profile>');
        expect(host.querySelector<HTMLInputElement>('input[name="token"]')?.value ?? '').toBe('');
        expectPrivateCache(context);

        // Re-enter through actual warm route admission, retaining this same app.
        context.session.value = session;
        context.epoch.value++;
        await router.push('/');
        await flushPromises();
        await router.push('/users/profile/migrate/show');
        await flushPromises();
        hold = true;
        await enterPreview(host);
        expect(request.mock.calls.filter(([input]) => new URL((input as Request).url).pathname === '/api/v1/profiles/migration/preview')).toHaveLength(2);
        context.session.value = {...session, context: 'another-workflow-context-1234567890'};
        context.epoch.value++;
        await nextTick();
        finish(previewResponse(preview));
        await flushPromises();
        expect(host.textContent).not.toContain('Transferred <profile>');
        expect(host.querySelector<HTMLInputElement>('input[name="token"]')?.value ?? '').toBe('');
        expectPrivateCache(context);
    });

    it('rejects default-canceled and invalid submissions without releasing the input', async function rejectsCanceledSubmission() {
        const {host, request} = await mounted({kind: 'deactivate', value: ''}, '/users/profile/delete');
        const form = host.querySelector<HTMLFormElement>('#forgotForm')!;
        expect(submit(form).defaultPrevented).toBe(true);
        const input = host.querySelector<HTMLInputElement>('#name')!;
        input.value = token;
        input.dispatchEvent(new Event('input', {bubbles: true}));
        await nextTick();
        const event = new Event('submit', {cancelable: true, bubbles: true});
        event.preventDefault();
        form.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(input.value).toBe(token);
        expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
        expect(request).not.toHaveBeenCalled();
    });

    it('keeps an uncertain command locked after failed and successful read recovery', async function retainsUnknownCommand() {
        let bootstrapFailure = true;
        const {host, context, request} = await mounted({kind: 'deactivate', value: ''}, '/users/profile/delete',
            async function readUnknownWorkflow(input) {
                const received = input as Request;
                const pathname = new URL(received.url).pathname;
                if (pathname === '/api/v1/session') {
                    if (bootstrapFailure) throw new TypeError('The authoritative session read failed.');
                    return json(session);
                }
                if (received.method === 'POST' && pathname === '/api/v1/profiles/current/deactivation-review') return json(report);
                if (received.method === 'POST' && pathname === '/api/v1/profiles/current/deactivate') return rejection(500);
                return rejectUnexpectedRequest();
            });
        const input = host.querySelector<HTMLInputElement>('#name')!;
        input.value = 'Uncertain confirmation';
        input.dispatchEvent(new Event('input', {bubbles: true}));
        await nextTick();
        const form = host.querySelector<HTMLFormElement>('#forgotForm')!;

        /** Match this operation's review or write requests independently of Session and workflow-entry reads. */
        function removalRequests(path = '/api/v1/profiles/current/deactivate'): Request[] {
            return request.mock.calls.map(([value]) => value as Request).filter(value =>
                value.method === 'POST' && new URL(value.url).pathname === path);
        }

        submit(form);
        await flushPromises();
        expect(removalRequests('/api/v1/profiles/current/deactivation-review')).toHaveLength(1);
        expect(await removalRequests('/api/v1/profiles/current/deactivation-review')[0]!.clone().json()).toEqual({name: input.value});
        expect(removalRequests()).toHaveLength(0);
        expect(host.querySelector('[data-permission-consequence-review]')).not.toBeNull();
        submit(form);
        await flushPromises();
        expect(removalRequests()).toHaveLength(1);
        expect(await removalRequests()[0]!.clone().json()).toEqual({name: input.value,
            acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds}});
        expect(host.textContent).toContain(context.messages.value.t('state.unknownOutcome'));
        expect(input.value).toBe('Uncertain confirmation');
        expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
        submit(form);
        const confirm = vi.fn(() => true);
        vi.stubGlobal('confirm', confirm);
        const review = Array.from(host.querySelectorAll('button')).find(button => text(button) === context.messages.value.t('common.refresh'))!;
        review.click();
        await flushPromises();
        expect(host.querySelector('#name')).toBe(input);
        expect(input.value).toBe('Uncertain confirmation');
        expect(host.textContent).toContain(context.messages.value.t('state.unknownOutcome'));
        expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
        expect(removalRequests('/api/v1/profiles/current/deactivation-review')).toHaveLength(1);
        expect(removalRequests()).toHaveLength(1);
        expect(request.mock.calls.some(([input]) => new URL((input as Request).url).pathname === '/api/v1/session')).toBe(true);
        expect(request.mock.calls.some(([input]) => new URL((input as Request).url).pathname === '/api/v1/profiles/workflow-entry')).toBe(!bootstrapFailure);
        expect(confirm).not.toHaveBeenCalled();
        bootstrapFailure = false;
        review.click();
        await flushPromises();
        expect(host.querySelector('#name')).toBe(input);
        expect(input.value).toBe('Uncertain confirmation');
        expect(host.textContent).toContain(context.messages.value.t('state.unknownOutcome'));
        expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
        expect(removalRequests('/api/v1/profiles/current/deactivation-review')).toHaveLength(1);
        expect(removalRequests()).toHaveLength(1);
        expect(request.mock.calls.filter(([input]) => new URL((input as Request).url).pathname === '/api/v1/session')).toHaveLength(2);
        expect(request.mock.calls.filter(([input]) => new URL((input as Request).url).pathname === '/api/v1/profiles/workflow-entry')).toHaveLength(1);
        expect(confirm).not.toHaveBeenCalled();
        expectPrivateCache(context);
    });

    /** Exercise deliberate token issuance and verify that revisiting the page cannot replay it. */
    it('issues once from the actual warm Show link, never from Back/Forward, and offers explicit issuance without intent', async function issuesFromDeliberateLink() {
        let issued = 0;
        const {host, context, request, router} = await mounted(undefined, '/', async function handleTokenWorkflow(input) {
            const received = input as Request;
            const pathname = new URL(received.url).pathname;
            if (pathname === '/api/v1/session') return json(session);
            if (pathname === '/api/v1/profiles/current') return json({id: profileId, name: session.activeProfile!.name, isDefault: true});
            expect(pathname).toBe('/api/v1/profiles/migration/token');
            expect(received.method).toBe('POST');
            expect(received.headers.get('X-Surveyor-Context')).toBe(session.context);
            expect(received.headers.get('X-CSRF-Token')).toBe(session.csrfToken);
            expect(window.history.state.profileTokenRequest).toBe(false);
            issued++;
            return json({token: issued === 1 ? token : token + '-second'});
        });
        await router.push('/users/profile');
        await flushPromises();
        const link = host.querySelector<HTMLAnchorElement>('a[href="/users/profile/migrate/request"]')!;
        expect(link).not.toBeNull();
        link.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
        await flushPromises();
        expect(issued).toBe(1);
        expect(host.querySelector('h3')?.textContent).toBe(token);
        expect(router.currentRoute.value.fullPath).not.toContain(token);
        expect(JSON.stringify(window.history.state)).not.toContain(token);
        expectWorkflowPresentation(host, 'profile/migrate-token', context);
        await expectAuthorityRefresh(host, request);
        expect(host.querySelector('h3')?.textContent).toBe(token);
        expect(issued).toBe(1);
        expectPrivateCache(context);

        router.back();
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/users/profile');
        router.forward();
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/users/profile/migrate/request');

        // Forward completes before the destination can enable issuance on its admitted visit.
        const explicit = await vi.waitFor(function findEnabledIssueButton() {
            const button = Array.from(host.querySelectorAll<HTMLButtonElement>('main button'))
                .find(candidate => text(candidate) === context.messages.value.t('profile.showMigrationToken'));
            expect(button?.disabled).toBe(false);
            return button!;
        });
        expect(issued).toBe(1);
        expect(host.querySelector('h3')).toBeNull();

        // The rendered token confirms that the explicit click completed through the real command owner.
        explicit.click();
        await vi.waitFor(() => expect(host.querySelector('h3')?.textContent).toBe(token + '-second'));
        expect(issued).toBe(2);
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(2);
        expectPrivateCache(context);
    });

    it('keeps lost token issuance unknown without automatic reissue during read recovery', async function retainsLostIssuance() {
        const {host, context, request, router} = await mounted(undefined, '/', async function loseTokenResponse(input) {
            if (new URL((input as Request).url).pathname === '/api/v1/session') return json(session);
            throw new TypeError('The issuance response was lost.');
        });
        await router.push({path: '/users/profile/migrate/request', state: {profileTokenRequest: true}});
        await flushPromises();
        expect(window.history.state.profileTokenRequest).toBe(false);
        expect(host.textContent).toContain(context.messages.value.t('state.unknownOutcome'));
        const issue = Array.from(host.querySelectorAll<HTMLButtonElement>('main button')).find(button => text(button) === context.messages.value.t('profile.showMigrationToken'))!;
        expect(issue.disabled).toBe(true);
        issue.click();
        const confirm = vi.fn(() => true);
        vi.stubGlobal('confirm', confirm);
        const review = Array.from(host.querySelectorAll('button')).find(button => text(button) === context.messages.value.t('common.refresh'))!;
        review.click();
        await flushPromises();
        context.locale.value = 'de';
        await flushPromises();
        expect(host.querySelector('h3')).toBeNull();
        expect(issue.disabled).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        expect(request.mock.calls.filter(([input]) => (input as Request).method === 'POST')).toHaveLength(1);
        expectPrivateCache(context);
    });

    it('keeps sibling pending, dirty and unknown work ahead of the actual destructive command', async function protectsSiblingWork() {
        const {wrapper, request, busy, dirty, uncertain} = await guardedWorkflow();
        const confirm = vi.fn(() => false);
        vi.stubGlobal('confirm', confirm);
        const form = wrapper.get('form').element as HTMLFormElement;
        const input = form.querySelector<HTMLInputElement>('#name')!;
        input.value = 'kept confirmation';
        input.dispatchEvent(new Event('input', {bubbles: true}));
        await nextTick();

        // Obtain the read-only review before testing sibling consent for the irreversible action.
        expect(submit(form).defaultPrevented).toBe(true);
        await flushPromises();
        expect(request).toHaveBeenCalledOnce();
        const reviewed = request.mock.calls[0]![0] as Request;
        expect(reviewed.method).toBe('POST');
        expect(new URL(reviewed.url).pathname).toBe('/api/v1/profiles/current/deactivation-review');
        expect(await reviewed.clone().json()).toEqual({name: input.value});
        expect(wrapper.find('[data-permission-consequence-review]').exists()).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        busy.value = true;
        expect(submit(form).defaultPrevented).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        busy.value = false;
        dirty.value = true;
        expect(submit(form).defaultPrevented).toBe(true);
        expect(confirm).toHaveBeenCalledTimes(1);
        dirty.value = false;
        uncertain.value = true;
        expect(submit(form).defaultPrevented).toBe(true);
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(request).toHaveBeenCalledOnce();
        expect(input.value).toBe('kept confirmation');
        uncertain.value = false;
        expect(submit(form).defaultPrevented).toBe(true);
        await flushPromises();
        expect(request).toHaveBeenCalledTimes(2);
        const saved = request.mock.calls[1]![0] as Request;
        expect(saved.method).toBe('POST');
        expect(new URL(saved.url).pathname).toBe('/api/v1/profiles/current/deactivate');
        expect(await saved.clone().json()).toEqual({name: input.value,
            acknowledgement: {reviewToken: report.reviewToken, prospectiveGroupIds: report.prospectiveGroupIds}});
        expect(confirm).toHaveBeenCalledTimes(2);
    });
});
