// @vitest-environment happy-dom

/**
 * Exercises actual command outcome, reconciliation and draft/departure ownership through mounted composables.
 * Controlled operations, following reads and selected real-transport replies distinguish definite rejection,
 * confirmed writes, unknown outcomes and actor/owner retirement. Separate held promises protect an admitted
 * command through its write/read lifetime while deliberate read recovery never replays the operation.
 * These synthetic outcomes and Session projections establish client handling only, without proving server
 * persistence, authorization, actual logout or a complete native-browser departure.
 */

import type {ProblemContract, SessionViewContract} from '../../src/types/shared/ApiSchemas';
import type {TestVoidCallback, TestValueConsumer, TestValueFactory, TestIdentifierRow} from '../../src/types/tests/TestTypes';
import type {FrontendCommandRecoveryResolveWriteValueChanged} from '../../src/types/tests/TestFrontendTypes';

import type {FrontendRequestScope} from '../../src/types/browser/FrontendUiTypes';
import {apiCompatibility} from '../../.generated/api/v1/policy.mjs';
import * as inputPolicy from '../../.generated/api/v1/policy.mjs';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {mount} from '@vue/test-utils';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {defineComponent, nextTick, onBeforeUnmount, ref, shallowRef} from 'vue';
import {createMemoryHistory, createRouter} from 'vue-router';
import I18NextVue from 'i18next-vue';
import {createFrontendContext, frontendContextKey} from '../../src/frontend/app/context';
import {ApiFailure} from '../../src/frontend/app/transport/errors';
import {InvalidInputError} from '../../src/frontend/app/transport/errors';
import {ObsoleteRequestError} from '../../src/frontend/app/transport/errors';
import {useCommand} from '../../src/frontend/composables/commands/command';
import {presentAction} from '../../src/frontend/composables/entity/listActions';
import {useSettingsAccessRetirement} from '../../src/frontend/composables/entity/listDetail';
import CommandFeedback from '../../src/frontend/components/feedback/CommandFeedback.vue';

const session: SessionViewContract = {
    kind: 'account', context: 'command-context-1234567890', csrfToken: 'command-csrf-1234567890', locale: 'en',
    deployment: {buildId: 'fixture', apiCompatibility},
    activeProfile: {id: '11111111-1111-4111-8111-111111111111', name: 'Owner'}, profiles: [],
    loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'test', imprintUrl: '/imprint',
        privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'SSO'},
};
const cleanups: (TestVoidCallback)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('initiating action presentation', () => {
    it.each(['normal', 'shallow'] as const)(
        'keeps a newer selection when an older %s-ref operation completes', async kind => {
            const selection = kind === 'normal' ? ref<TestIdentifierRow | null>(null) : shallowRef<TestIdentifierRow | null>(null);
            let finishFirst!: TestValueConsumer<string>;
            let finishSecond!: TestValueConsumer<string>;
            const first = presentAction(selection, {id: 'first'},
                () => new Promise<string>(resolve => { finishFirst = resolve; }));
            const second = presentAction(selection, {id: 'second'},
                () => new Promise<string>(resolve => { finishSecond = resolve; }));

            finishFirst('first result');
            expect(await first).toBe('first result');
            expect(selection.value?.id).toBe('second');
            finishSecond('second result');
            expect(await second).toBe('second result');
            expect(selection.value).toBeNull();
        },
    );

    it('releases its presentation and preserves the operation failure', async () => {
        const selection = ref<TestIdentifierRow | null>(null);
        const failure = new Error('Operation failed');
        await expect(presentAction(selection, {id: 'selected'}, async () => { throw failure; })).rejects.toBe(failure);
        expect(selection.value).toBeNull();
    });
});

/**
 * Mount the real command owner with optional explicit-review behavior and controlled transport delivery.
 * Mark this isolated context initialized and supply an observable no-op refresh so cases independently choose
 * operation and following-read outcomes. Return the real command/context/wrapper plus refresh observer and
 * register local unmount/query/update cleanup; startup admission and server writes remain outside the fixture.
 */
async function mountedCommand(review = false, request?: typeof fetch) {
    const context = createFrontendContext({session}, false, request);

    // This fixture exercises initialized command ownership; startup admission has
    // its own assertions and must not be bypassed by the shared action state.
    context.hydrated.value = true;
    const refresh = vi.fn(async (): Promise<void> => undefined);
    let command!: ReturnType<typeof useCommand>;
    const component = defineComponent({

        /** Bind the actual mounted command composable to the controlled refresh; no fixture state machine substitutes for its outcome/guards. */
        setup() { command = useCommand(refresh, review); return {command}; },
        template: '<section><input value="Form draft" />'
            + '<p v-if="command.error.value" data-command-diagnostic>{{ command.error.value }}</p>'
            + '<p v-if="command.uncertain.value" data-command-unknown>Uncertain write</p></section>',
    });
    const router = createRouter({history: createMemoryHistory(), routes: [{path: '/', component}]});
    await router.push('/');
    const wrapper = mount(defineComponent({template: '<RouterView />'}), {attachTo: document.body, global: {
            plugins: [router, [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context},
        }});
    await flushPromises();
    cleanups.push(() => { wrapper.unmount(); context.queryClient.clear(); context.updates.dispose(); });
    return {context, command, refresh, wrapper};
}

/**
 * Mount an explicitly reviewable command inside a separately removable editor with the supplied reconciliation read.
 * Return its visibility ref, real command/router/context so a case can unmount only the editor during held work.
 * The enclosing page survives as when a denied read closes an editor; production command/draft owners must retain
 * or release leases themselves, while suite cleanup unmounts the remaining tree and clears local query/update state.
 */
async function mountedRetirableCommand(refresh: TestValueFactory<Promise<unknown>> = async () => undefined) {
    const context = createFrontendContext({session}, false);
    context.hydrated.value = true;
    const visible = ref(true);
    let command!: ReturnType<typeof useCommand>;
    const editor = defineComponent({

        /** Capture this actual editor-owned command before the enclosing case optionally retires the component. */
        setup() { command = useCommand(refresh, true); return {}; }, template: '<p>Editor</p>',
    });
    const page = defineComponent({components: {Editor: editor},

        /** Expose only local editor visibility; the real mounted command handles outstanding work after unmount. */
        setup() { return {visible}; },
        template: '<Editor v-if="visible" />'});
    const router = createRouter({history: createMemoryHistory(), routes: [
            {path: '/', component: page}, {path: '/away', component: defineComponent({template: '<p>Away</p>'})},
        ]});
    await router.push('/');
    const wrapper = mount(defineComponent({template: '<RouterView />'}), {global: {
            plugins: [router, [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context},
        }});
    await flushPromises();
    cleanups.push(() => { wrapper.unmount(); context.queryClient.clear(); context.updates.dispose(); });
    return {context, command, router, visible};
}

/** Dispatch one cancellable beforeunload event and return its observed prevention state; no document is actually left or reloaded. */
function unloadAttempt(): Event {
    const event = new Event('beforeunload', {cancelable: true});
    window.dispatchEvent(event);
    return event;
}

describe('reconcile-only commands', () => {
    it('keeps a validator chunk failure definite and retains the unsent draft without unknown-write protection', async () => {
        const request = vi.fn(async () => { throw new Error('Unexpected dispatch'); });
        const {command, context, wrapper} = await mountedCommand(true, request);
        await wrapper.get('input').setValue('Keep this unsent draft');
        vi.spyOn(inputPolicy, 'loadInputValidator').mockRejectedValueOnce(new TypeError('Retired validator chunk'));
        await command.run(scope => context.api.logout(scope), false);
        expect(request).not.toHaveBeenCalled();
        expect(command.outcome.value).toEqual({confirmation: 'rejected', refresh: 'not-requested'});
        expect(command.uncertain.value).toBe(false);
        expect(command.pending.value).toBe(false);
        expect(wrapper.get<HTMLInputElement>('input').element.value).toBe('Keep this unsent draft');
    });
    it.each(['notice', 'error'] as const)('retains a newer same-key %s receipt while an older read finishes', async kind => {
        const {command, refresh} = await mountedCommand();
        const previous = new Error('Previous failed GET');
        const newer = new Error('Independent later failed GET');
        if (kind === 'notice') command.setReadNotice('state.savedRefreshFailed', previous);
        else command.setReadError('state.loadFailed', previous);
        let finish!: TestVoidCallback;
        refresh.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
        const recovering = command.feedback.reconcileRead();
        expect(command.recovering.value).toBe(true);
        expect(command.feedback.readRecoveryAction.disabled.value).toBe(true);
        expect(await command.feedback.reconcileRead()).toBe(false);
        expect(refresh).toHaveBeenCalledOnce();

        // A matching message key is insufficient to consume another receipt.
        if (kind === 'notice') command.setReadNotice('state.savedRefreshFailed', newer);
        else command.setReadError('state.loadFailed', newer);
        finish();
        expect(await recovering).toBe(true);
        expect(kind === 'notice' ? command.feedback.noticeReadError.value : command.feedback.errorReadError.value).toBe(newer);
        expect(kind === 'notice' ? command.notice.value : command.error.value).not.toBeNull();
        if (kind === 'notice') {
            const repeated = new Error('Retry GET failed');
            refresh.mockRejectedValueOnce(repeated);
            expect(await command.feedback.reconcileRead()).toBe(false);
            expect(command.feedback.noticeReadError.value).toBe(repeated);
            expect(command.notice.value).toBe('state.savedRefreshFailed');
            expect(command.recovering.value).toBe(false);
            expect(command.feedback.readRecoveryAction.disabled.value).toBe(false);
        }
    });

    it('confirms explicitly silent success while retaining ordinary saved feedback by default', async () => {
        const {command, refresh, context} = await mountedCommand();
        const operation = vi.fn(async () => ({changed: true}));
        command.setNotice('state.saved');

        expect(await command.run(operation, false, false, {success: null})).toEqual({changed: true});
        expect(command.outcome.value).toEqual({confirmation: 'confirmed', refresh: 'not-requested'});
        expect(command.notice.value).toBeNull();
        expect(command.pending.value).toBe(false);
        expect(command.uncertain.value).toBe(false);
        expect(context.mayChangeIdentity()).toBe(true);
        expect(refresh).not.toHaveBeenCalled();

        // Silence is an explicit caller choice, never a new command-wide default.
        expect(await command.run(operation, false)).toEqual({changed: true});
        expect(command.notice.value).toBe('state.saved');
        expect(operation).toHaveBeenCalledTimes(2);
    });

    it.each(['validation', 'unknown', 'refresh'] as const)('retains %s feedback when success would be silent', async failure => {
        const {command, refresh, context} = await mountedCommand(true);
        cleanups.push(() => command.acknowledge());
        const operation = vi.fn(async () => {
            if (failure === 'validation') throw new InvalidInputError();
            if (failure === 'unknown') throw new TypeError('Response lost after dispatch');
            return {changed: true};
        });
        if (failure === 'refresh') refresh.mockRejectedValueOnce(new TypeError('Saved-state read failed'));

        const result = await command.run(operation, failure === 'refresh', true, {success: null});
        expect(operation).toHaveBeenCalledOnce();
        expect(command.pending.value).toBe(false);
        if (failure === 'validation') {
            expect(result).toBeUndefined();
            expect(command.outcome.value).toEqual({confirmation: 'rejected', refresh: 'not-requested'});
            expect(command.error.value).toBe(context.messages.value.t('api:errors.VALIDATION_FAILED'));
            expect(command.transientError.value).toBe(true);
            expect(command.uncertain.value).toBe(false);
        } else if (failure === 'unknown') {
            expect(result).toBeUndefined();
            expect(command.outcome.value).toEqual({confirmation: 'unknown', refresh: 'not-requested'});
            expect(command.notice.value).toBe('state.unknownOutcome');
            expect(command.uncertain.value).toBe(true);
            const leave = vi.fn(() => false);
            vi.stubGlobal('confirm', leave);
            expect(context.mayChangeIdentity()).toBe(false);
            expect(leave).toHaveBeenCalledOnce();
        } else {
            expect(result).toEqual({changed: true});
            expect(command.outcome.value).toEqual({confirmation: 'confirmed', refresh: 'failed'});
            expect(command.notice.value).toBe('state.savedRefreshFailed');
            expect(command.uncertain.value).toBe(false);
            expect(context.mayChangeIdentity()).toBe(true);
        }
    });

    it.each(['current', 'resource', 'actor', 'disposed'] as const)('retires Settings caches before recovering only a current detail owner (%s)', async change => {
        const {context} = await mountedCommand();
        const refresh = vi.fn(async () => undefined);
        let resource = 'original-resource';
        let active = true;
        let retire!: ReturnType<typeof useSettingsAccessRetirement>;
        const owner = mount(defineComponent({

            /** Bind actual Settings retirement to this mounted owner's activity/read callback, then mark it inactive on real unmount. */
            setup() {
                retire = useSettingsAccessRetirement({active: () => active, refresh});
                onBeforeUnmount(() => { active = false; });
                return {};
            }, template: '<p>Settings retirement owner</p>',
        }), {global: {plugins: [[I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context}}});
        cleanups.push(() => owner.unmount());
        const editorKey = ['private-editors', resource] as const;
        const detailKey = ['independent-detail', resource] as const;
        context.queryClient.setQueryData(editorKey, {private: 'Settings projection'});
        context.queryClient.setQueryData(detailKey, {title: 'Readable detail'});
        const retiring = retire({resourceId: resource, currentResource: () => resource, families: [editorKey]});

        // Cache cancellation yields before recovery. A changed visit/actor or
        // retired component must not start a later detail read from this callback.
        if (change === 'resource') resource = 'replacement-resource';
        if (change === 'actor') context.epoch.value++;
        if (change === 'disposed') owner.unmount();
        await retiring;
        expect(context.queryClient.getQueryData(editorKey)).toBeUndefined();
        expect(context.queryClient.getQueryData(detailKey)).toEqual({title: 'Readable detail'});
        expect(refresh).toHaveBeenCalledTimes(change === 'current' ? 1 : 0);
    });

    it('consumes failed UI recovery without releasing an unknown command or its mounted draft', async () => {
        const {command, refresh, wrapper} = await mountedCommand(true);
        cleanups.push(() => command.acknowledge());
        const draft = wrapper.get<HTMLInputElement>('input');
        await draft.setValue('Keep this unknown-operation draft');
        const write = vi.fn(async () => { throw new TypeError('Response lost after dispatch'); });
        await command.run(write, false);
        refresh.mockRejectedValue(new TypeError('Recovery GET failed'));

        // UI delivery resolves false, while the original throwing reconciliation
        // contract remains available to causal/dependent refresh owners.
        await expect(command.reconcileSafely()).resolves.toBe(false);
        expect(command.uncertain.value).toBe(true);
        expect(command.notice.value).toBe('state.unknownOutcome');
        expect(command.recovering.value).toBe(false);
        expect(wrapper.get('input').element).toBe(draft.element);
        expect(draft.element.value).toBe('Keep this unknown-operation draft');
        expect(write).toHaveBeenCalledOnce();
        await expect(command.reconcile()).rejects.toThrow('Recovery GET failed');
        expect(command.uncertain.value).toBe(true);
        expect(write).toHaveBeenCalledOnce();
    });

    it('presents a command receipt without inferring another caller\'s dismissal lock', async () => {
        const {context, command} = await mountedCommand();
        command.setError('common.error');
        const presentation = mount(CommandFeedback, {attachTo: document.body,
            props: {feedback: command.feedback, part: 'error'}, global: {
                plugins: [[I18NextVue, {i18next: context.i18next}]],
                provide: {[frontendContextKey as symbol]: context},
            }});
        try {

            // Transient receipts use the shared notification presentation.
            // Only the feature's explicit disabled input can lock its Close action.
            expect(presentation.find('.alert-dismissible').exists()).toBe(true);
            command.pending.value = true;
            await nextTick();
            expect(presentation.get<HTMLButtonElement>('.btn-close').element.disabled).toBe(false);
            await presentation.setProps({disabled: true});
            expect(presentation.get<HTMLButtonElement>('.btn-close').element.disabled).toBe(true);
            await presentation.get('.btn-close').trigger('click');
            expect(command.error.value).not.toBeNull();
            await presentation.setProps({disabled: false});
            await presentation.get('.btn-close').trigger('click');
            expect(command.error.value).toBeNull();
        } finally { command.pending.value = false; presentation.unmount(); }
    });

    it('admits initialized commands and bootstrap recovery independently of the resource-read barrier', async function separatesActionAdmission() {
        const {context, command} = await mountedCommand();
        const write = vi.fn(async () => ({changed: true}));
        context.hydrated.value = false;
        expect(command.action.disabled.value).toBe(true);
        expect(await command.run(write, false)).toBeUndefined();
        expect(await command.recover()).toBe(false);
        expect(write).not.toHaveBeenCalled();

        context.hydrated.value = true;

        // A real bootstrap failure closes only resource reads. Deliberate API
        // commands retain their existing captured actor, while recovery can reopen it.
        vi.spyOn(context.api, 'bootstrap').mockRejectedValueOnce(new TypeError('Session unavailable'));
        await context.refreshSession().catch(() => {});
        expect(context.mayRead()).toBe(false);
        expect(command.action.disabled.value).toBe(false);
        expect(await command.run(write, false)).toEqual({changed: true});
        expect(write).toHaveBeenCalledOnce();
        vi.spyOn(context.api, 'bootstrap').mockResolvedValueOnce(session);
        expect(await command.recover(async () => { await context.refreshSession(); })).toBe(true);
        expect(context.mayRead()).toBe(true);
        expect(write).toHaveBeenCalledOnce();
    });

    it.each(['future', 'known', 'malformed'] as const)('presents only validated %s server diagnostics while retaining unknown command protection', async representation => {
        const status = representation === 'known' ? 500 : 503;
        const safeDetail = 'The server could not confirm this write.';
        const body = representation === 'malformed' ? {detail: 'Untrusted proxy diagnostic'}
            : {type: 'urn:surveyor:problem:server-failure', title: 'Unavailable', status, detail: safeDetail,
                requestId: 'unknown-command-diagnostic', code: representation === 'known' ? 'INTERNAL_ERROR' : 'FUTURE_FAILURE',
                messageKey: representation === 'known' ? 'api:errors.INTERNAL_ERROR' : 'api:errors.FUTURE_FAILURE', params: {}};
        const request = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify(body), {status,
            headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': session.context}}));
        const {context, command, refresh, wrapper} = await mountedCommand(true, request);
        const draft = wrapper.get<HTMLInputElement>('input');
        await draft.setValue('Retained unknown command draft');
        draft.element.focus();
        draft.element.setSelectionRange(3, 11);

        /** Dispatch the actual generated logout transport with its captured scope so validated/unknown reply classification stays production-owned. */
        function submitLogout(scope: FrontendRequestScope) { return context.api.logout(scope); }
        const write = vi.fn(submitLogout);

        await command.run(write, false);
        await nextTick();
        expect(command.outcome.value).toEqual({confirmation: 'unknown', refresh: 'not-requested'});
        expect(command.notice.value).toBe('state.unknownOutcome');
        expect(command.uncertain.value).toBe(true);
        expect(wrapper.find('[data-command-unknown]').exists()).toBe(true);
        if (representation === 'malformed') {
            expect(command.error.value).toBeNull();
            expect(wrapper.find('[data-command-diagnostic]').exists()).toBe(false);
            expect(wrapper.text()).not.toContain('Untrusted proxy diagnostic');
        } else {
            expect(command.transientError.value).toBe(false);
            expect(wrapper.get('[data-command-diagnostic]').text()).toBe(representation === 'known'
                ? context.messages.value.t('api:errors.INTERNAL_ERROR') : safeDetail);
            context.locale.value = 'de';
            await nextTick();
            expect(wrapper.get('[data-command-diagnostic]').text()).toBe(representation === 'known'
                ? context.messages.value.t('api:errors.INTERNAL_ERROR') : safeDetail);
        }

        // A rendered explanation never resolves uncertainty or admits another POST.
        // The explicit review-required read also retains the same draft and lease.
        await command.run(write, false);
        await command.reconcile();
        expect(refresh).toHaveBeenCalledOnce();
        expect(command.uncertain.value).toBe(true);
        expect(write).toHaveBeenCalledOnce();
        expect(request).toHaveBeenCalledOnce();
        expect((request.mock.calls[0][0] as Request).method).toBe('POST');
        expect(wrapper.get('input').element).toBe(draft.element);
        expect(draft.element.value).toBe('Retained unknown command draft');
        expect([draft.element.selectionStart, draft.element.selectionEnd]).toEqual([3, 11]);
        expect(document.activeElement).toBe(draft.element);
        command.acknowledge();
    });

    it('retains operation-specific success through async confirmation and renews repeated outcomes independently', async () => {
        const {command} = await mountedCommand();
        let resolveWrite!: TestValueConsumer<FrontendCommandRecoveryResolveWriteValueChanged>;
        const write = new Promise<FrontendCommandRecoveryResolveWriteValueChanged>(function captureWrite(resolve) { resolveWrite = resolve; });
        const submitted = command.run(function submitWrite() { return write; }, true, false, {success: 'permissions.updated'});
        expect(command.notice.value).toBeNull();
        resolveWrite({changed: true});
        await expect(submitted).resolves.toEqual({changed: true});
        expect(command.notice.value).toBe('permissions.updated');
        expect(command.noticeKind.value).toBe('success');
        expect(command.transientNotice.value).toBe(true);
        const receipt = command.noticeRenewal.value;
        command.setNotice('permissions.updated');
        expect(command.noticeRenewal.value).not.toBe(receipt);
        command.notice.value = 'state.savedRefreshFailed';
        expect(command.noticeKind.value).toBe('warning');
        expect(command.transientNotice.value).toBe(false);
    });

    it.each(['recover', 'reconcile'] as const)('retains %s protection after editor retirement until the read settles, without acknowledging creation', async recovery => {
        let finishRead!: TestVoidCallback;
        const read = new Promise<void>(resolve => { finishRead = resolve; });
        const {context, command, router, visible} = await mountedRetirableCommand(() => read);
        const write = vi.fn(async () => { throw new TypeError('Creation response lost'); });
        await command.run(write, false);
        const running = command[recovery]();
        visible.value = false;
        await nextTick();
        const confirmation = vi.fn(() => true);
        vi.stubGlobal('confirm', confirmation);

        expect(command.recovering.value).toBe(true);
        expect(context.mayChangeIdentity()).toBe(false);
        expect(unloadAttempt().defaultPrevented).toBe(true);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/');
        expect(confirmation).not.toHaveBeenCalled();

        finishRead();
        await running;
        expect(command.recovering.value).toBe(false);
        expect(command.uncertain.value).toBe(true);
        expect(write).toHaveBeenCalledOnce();
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/away');
        expect(confirmation).toHaveBeenCalledOnce();
        expect(unloadAttempt().defaultPrevented).toBe(false);
    });

    it.each([false, true])('does not let an earlier ordinary refresh affect a later unknown command (failure=%s)', async failed => {
        let finishRead!: TestVoidCallback;
        let failRead!: TestValueConsumer<Error>;
        const read = new Promise<void>((resolve, reject) => { finishRead = resolve; failRead = reject; });
        const {command, refresh} = await mountedCommand();
        refresh.mockImplementationOnce(() => read);
        const refreshing = command.reconcile();

        // This read began before the mutation. Its later completion cannot prove
        // whether that independently submitted write persisted after response loss.
        await command.run(async () => { throw new TypeError('Later write response lost'); }, false);
        if (failed) failRead(new TypeError('Earlier read failed'));
        else finishRead();
        await refreshing;
        expect(command.uncertain.value).toBe(true);
        expect(command.outcome.value?.confirmation).toBe('unknown');
        expect(command.notice.value).toBe('state.unknownOutcome');

        // Deliberate acknowledgement ends this fixture's retained unknown lifetime.
        command.acknowledge();
    });

    it('keeps a creation unknown after a successful read until deliberate acknowledgement, without replay', async () => {
        const {command, refresh} = await mountedCommand(true);
        const create = vi.fn(async () => { throw new TypeError('Response was lost'); });
        await command.run(create);
        expect(command.uncertain.value).toBe(true);
        expect(command.outcome.value).toEqual({confirmation: 'unknown', refresh: 'not-requested'});
        await command.reconcile();
        expect(refresh).toHaveBeenCalledOnce();
        expect(command.uncertain.value).toBe(true);
        await command.run(create);
        expect(create).toHaveBeenCalledOnce();
        command.acknowledge();
        expect(command.uncertain.value).toBe(false);
    });

    it.each(['validation', 'success'] as const)('keeps native transient %s feedback through an ordinary successful refresh', async result => {
        const {command} = await mountedCommand();
        if (result === 'validation') {
            await command.run(async () => { throw new InvalidInputError(); }, false);
            const rejection = command.error.value;
            expect(rejection).toBeTruthy();
            await command.reconcile();
            expect(command.error.value).toBe(rejection);
            expect(command.transientError.value).toBe(true);
        } else {
            await command.run(async () => ({changed: true}), false);
            await command.reconcile();
            expect(command.notice.value).toBe('state.saved');
        }
    });

    it('reconciles a desired-state command and retains confirmed success when its read fails', async () => {
        const {command, refresh} = await mountedCommand();
        await command.run(async () => { throw new TypeError('Response was lost'); });
        await command.reconcile();
        expect(command.uncertain.value).toBe(false);
        refresh.mockRejectedValueOnce(new TypeError('Read failed'));
        expect(await command.run(async () => ({changed: true}))).toEqual({changed: true});
        expect(command.notice.value).toBe('state.savedRefreshFailed');
        expect(command.outcome.value).toEqual({confirmation: 'confirmed', refresh: 'failed'});
        expect(command.uncertain.value).toBe(false);
        await command.reconcile();
        expect(command.notice.value).toBeNull();
    });

    it('retains a confirmed result when only its same-actor follow-up read becomes obsolete', async function preservesConfirmedReadFailure() {
        const {command, context, refresh} = await mountedCommand();
        const scope = context.capture();
        const write = vi.fn(async function confirmWrite() { return {changed: true}; });
        refresh.mockRejectedValueOnce(new ObsoleteRequestError());

        // A paused/canceled read owns no authority over the already confirmed
        // write. Its still-current form receives that result and stale-read notice.
        expect(await command.run(write)).toEqual({changed: true});
        expect(context.isCurrent(scope)).toBe(true);
        expect(command.outcome.value).toEqual({confirmation: 'confirmed', refresh: 'failed'});
        expect(command.notice.value).toBe('state.savedRefreshFailed');
        expect(command.uncertain.value).toBe(false);

        // Deliberate recovery repeats only the read, never the completed write.
        await command.reconcile();
        expect(command.notice.value).toBeNull();
        expect(refresh).toHaveBeenCalledTimes(2);
        expect(write).toHaveBeenCalledOnce();
    });

    it.each(['success', 'failure', 'actor-change'] as const)(
        'waits for an overlapping session read before confirmed-command refresh (%s)', async mode => {
            let finishSession!: TestValueConsumer<Response>;
            let failSession!: TestValueConsumer<Error>;
            const request = vi.fn(() => new Promise<Response>((resolve, reject) => {
                finishSession = resolve;
                failSession = reject;
            }));
            const {command, context, refresh} = await mountedCommand(false, request);
            const write = vi.fn(async () => ({changed: true}));

            // Focus after native confirmation starts this existing session read.
            // The completed command must wait without another bootstrap or write.
            const checking = context.refreshSession().catch(() => undefined);
            const running = command.run(write);
            await flushPromises();
            expect(command.outcome.value).toEqual({confirmation: 'confirmed', refresh: 'pending'});
            expect(command.pending.value).toBe(true);
            expect(refresh).not.toHaveBeenCalled();

            // Request admission may load its generated validator before fetch.
            // Observe the actual outstanding read before releasing its response.
            await vi.dynamicImportSettled();
            expect(request).toHaveBeenCalledOnce();

            if (mode === 'failure') failSession(new TypeError('Session read unavailable'));
            else {
                const current = mode === 'actor-change' ? {...session, context: 'replacement-context-1234567890'} : session;
                finishSession(new Response(JSON.stringify(current), {headers: {'Content-Type': 'application/json',
                        'X-Surveyor-Context': current.context!}}));
            }
            await checking;
            const result = await running;

            // Only healthy current-actor admission starts the resource refresh.
            // Real failure retains saved feedback; actor replacement retires it.
            expect(write).toHaveBeenCalledOnce();
            expect(request).toHaveBeenCalledOnce();
            expect(refresh).toHaveBeenCalledTimes(mode === 'success' ? 1 : 0);
            expect(command.pending.value).toBe(false);
            expect(command.uncertain.value).toBe(false);
            expect(command.outcome.value?.confirmation).toBe(mode === 'actor-change' ? 'obsolete' : 'confirmed');
            expect(command.notice.value).toBe(mode === 'success' ? 'state.saved'
                : mode === 'failure' ? 'state.savedRefreshFailed' : null);
            expect(result).toEqual(mode === 'actor-change' ? undefined : {changed: true});
        },
    );

    it('classifies an obsolete operation before confirmation without manufacturing saved or unknown feedback', async function preservesPreconfirmationDisposal() {
        const {command, context, refresh} = await mountedCommand();
        const scope = context.capture();

        // No admitted result exists to preserve. Disposal before confirmation
        // must not invent saved feedback or classify the write as unknown.
        await command.run(async function retireUnconfirmedOperation() { throw new ObsoleteRequestError(); });
        expect(context.isCurrent(scope)).toBe(true);
        expect(command.outcome.value).toEqual({confirmation: 'obsolete', refresh: 'not-requested'});
        expect(command.notice.value).toBeNull();
        expect(command.uncertain.value).toBe(false);
        expect(refresh).not.toHaveBeenCalled();
    });

    it('retires a confirmed result when its following read changes the active identity', async () => {
        const {command, context, refresh} = await mountedCommand();
        refresh.mockImplementationOnce(async () => { context.epoch.value++; });
        expect(await command.run(async () => ({changed: true}))).toBeUndefined();
        expect(command.outcome.value).toEqual({confirmation: 'obsolete', refresh: 'succeeded'});
        expect(command.notice.value).toBeNull();
    });

    it('does not start a new command after its owner retires', async function retiredOwnerAdmission() {
        const {context, command, visible} = await mountedRetirableCommand();
        const operation = vi.fn(async function submitRetiredOperation(): Promise<void> { throw new TypeError('Fixture response lost'); });
        visible.value = false;
        await nextTick();

        // The same actor is still current, but this form has already closed. A
        // newly invoked run must not dispatch or invent an invisible uncertainty lease.
        try {
            expect(await command.run(operation, false)).toBeUndefined();
            expect(operation).not.toHaveBeenCalled();
            expect(command.outcome.value).toBeNull();
            expect(command.pending.value).toBe(false);
            expect(command.uncertain.value).toBe(false);
            expect(context.mayChangeIdentity()).toBe(true);
            expect(unloadAttempt().defaultPrevented).toBe(false);
        } finally { command.acknowledge(); }
    });

    it('lets an admitted deferred operation dispatch after retirement and protects it until settlement', async function admittedDeferredOperation() {
        let releasePrerequisite!: TestVoidCallback;
        let finishRequest!: TestValueConsumer<FrontendCommandRecoveryResolveWriteValueChanged>;
        const prerequisite = new Promise<void>(function holdPrerequisite(resolve) { releasePrerequisite = resolve; });
        const response = new Promise<FrontendCommandRecoveryResolveWriteValueChanged>(function holdExternalResult(resolve) { finishRequest = resolve; });
        const {context, command, router, visible} = await mountedRetirableCommand();
        const request = vi.fn(function submitAdmittedRequest(_scope: FrontendRequestScope) { return response; });
        const confirm = vi.fn(() => true);
        vi.stubGlobal('confirm', confirm);

        /** The public command is admitted while mounted. Its own operation may
         * legitimately wait before reaching the external request boundary. */
        async function submitAfterPrerequisite(scope: FrontendRequestScope) {
            await prerequisite;
            return request(scope);
        }
        const running = command.run(submitAfterPrerequisite, false);
        try {
            visible.value = false;
            await nextTick();
            expect(request).not.toHaveBeenCalled();
            expect(command.pending.value).toBe(true);
            expect(context.mayChangeIdentity()).toBe(false);
            expect(unloadAttempt().defaultPrevented).toBe(true);
            await router.push('/away');
            expect(router.currentRoute.value.path).toBe('/');

            // Closure does not cancel previously admitted work or release its
            // captured-actor protection while the later request is outstanding.
            releasePrerequisite();
            await flushPromises();
            expect(request).toHaveBeenCalledOnce();
            expect(request.mock.calls[0][0].context).toBe(session.context);
            expect(command.pending.value).toBe(true);
            expect(context.mayChangeIdentity()).toBe(false);
            expect(unloadAttempt().defaultPrevented).toBe(true);

            finishRequest({changed: true});
            expect(await running).toEqual({changed: true});
            expect(command.outcome.value).toEqual({confirmation: 'confirmed', refresh: 'not-requested'});
            expect(command.pending.value).toBe(false);
            expect(context.mayChangeIdentity()).toBe(true);
            expect(unloadAttempt().defaultPrevented).toBe(false);
            await router.push('/away');
            expect(router.currentRoute.value.path).toBe('/away');
            expect(confirm).not.toHaveBeenCalled();
        } finally {
            releasePrerequisite();
            finishRequest({changed: true});
            await running;
        }
    });

    it('keeps a retired command root protected through its write and following read, then releases it', async () => {
        let finishWrite!: TestValueConsumer<FrontendCommandRecoveryResolveWriteValueChanged>;
        let finishRead!: TestVoidCallback;
        const write = new Promise<FrontendCommandRecoveryResolveWriteValueChanged>(resolve => { finishWrite = resolve; });
        const read = new Promise<void>(resolve => { finishRead = resolve; });
        const {context, command, router, visible} = await mountedRetirableCommand(() => read);
        const confirmation = vi.fn(() => true);
        vi.stubGlobal('confirm', confirmation);
        const running = command.run(() => write);
        visible.value = false;
        await nextTick();

        expect(context.mayChangeIdentity()).toBe(false);
        expect(unloadAttempt().defaultPrevented).toBe(true);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/');
        expect(confirmation).not.toHaveBeenCalled();

        finishWrite({changed: true});
        await flushPromises();
        expect(command.outcome.value).toEqual({confirmation: 'confirmed', refresh: 'pending'});
        expect(context.mayChangeIdentity()).toBe(false);
        expect(unloadAttempt().defaultPrevented).toBe(true);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/');

        finishRead();
        expect(await running).toEqual({changed: true});
        expect(context.mayChangeIdentity()).toBe(true);
        expect(unloadAttempt().defaultPrevented).toBe(false);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/away');
        expect(confirmation).not.toHaveBeenCalled();
    });

    it('releases a retired command after a known conditional rejection without reading or replaying', async () => {
        let rejectWrite!: TestValueConsumer<Error>;
        const write = new Promise<void>((_resolve, reject) => { rejectWrite = reject; });
        const refresh = vi.fn(async () => undefined);
        const {context, command, router, visible} = await mountedRetirableCommand(refresh);
        const operation = vi.fn(() => write);
        const rejection = new ApiFailure(412, {type: 'about:blank', title: 'Conflict', status: 412,
            code: 'PRECONDITION_FAILED', detail: 'Reload the current value.', requestId: 'retired-conflict',
            messageKey: 'api:errors.PRECONDITION_FAILED', params: {}});
        const running = command.run(operation);
        try {
            visible.value = false;
            await nextTick();
            expect(context.mayChangeIdentity()).toBe(false);
            expect(unloadAttempt().defaultPrevented).toBe(true);
            await router.push('/away');
            expect(router.currentRoute.value.path).toBe('/');

            rejectWrite(rejection);
            expect(await running).toBeUndefined();
            expect(command.outcome.value).toEqual({confirmation: 'rejected', refresh: 'not-requested'});
            expect(command.uncertain.value).toBe(false);
            expect(command.pending.value).toBe(false);
            expect(refresh).not.toHaveBeenCalled();
            expect(context.mayChangeIdentity()).toBe(true);
            expect(unloadAttempt().defaultPrevented).toBe(false);
            await router.push('/away');
            expect(router.currentRoute.value.path).toBe('/away');
            expect(operation).toHaveBeenCalledOnce();
        } finally {
            rejectWrite(rejection);
            await running;
        }
    });

    it('retains a retired unknown command until an accepted departure, without replaying it', async () => {
        let rejectWrite!: TestValueConsumer<Error>;
        const write = new Promise<void>((_resolve, reject) => { rejectWrite = reject; });
        const {context, command, router, visible} = await mountedRetirableCommand();
        const operation = vi.fn(() => write);
        const running = command.run(operation, false);
        visible.value = false;
        await nextTick();
        rejectWrite(new TypeError('Response lost'));
        await running;

        const confirmation = vi.fn(() => false);
        vi.stubGlobal('confirm', confirmation);
        expect(command.uncertain.value).toBe(true);
        expect(unloadAttempt().defaultPrevented).toBe(true);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/');
        expect(confirmation).toHaveBeenCalledWith(context.messages.value.t('draft.leaveUnknown'));
        expect(context.mayChangeIdentity()).toBe(false);
        await command.run(operation, false);
        expect(operation).toHaveBeenCalledOnce();

        confirmation.mockReturnValue(true);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/away');
        expect(context.mayChangeIdentity()).toBe(true);
        expect(unloadAttempt().defaultPrevented).toBe(false);
    });

    it('retires old command guards immediately when a new authoritative actor supersedes their scope', async () => {
        let finishWrite!: TestValueConsumer<FrontendCommandRecoveryResolveWriteValueChanged>;
        const write = new Promise<FrontendCommandRecoveryResolveWriteValueChanged>(resolve => { finishWrite = resolve; });
        const {context, command, router, visible} = await mountedRetirableCommand();
        const running = command.run(() => write, false);
        visible.value = false;
        await nextTick();
        context.epoch.value++;
        expect(context.mayChangeIdentity()).toBe(true);
        expect(unloadAttempt().defaultPrevented).toBe(false);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/away');
        finishWrite({changed: true});
        expect(await running).toBeUndefined();
        expect(command.outcome.value?.confirmation).toBe('obsolete');
        expect(command.notice.value).toBeNull();
    });

    it('protects a later actor command from a persistent owner whose original draft scope retired', async () => {
        let finishWrite!: TestVoidCallback;
        const write = new Promise<void>(resolve => { finishWrite = resolve; });
        const {context, command, router} = await mountedRetirableCommand();
        await command.run(async () => { throw new TypeError('Old actor response lost'); }, false);
        expect(command.uncertain.value).toBe(true);
        context.epoch.value++;
        expect(command.uncertain.value).toBe(false);
        const running = command.run(() => write, false);
        expect(command.pending.value).toBe(true);
        expect(context.mayChangeIdentity()).toBe(false);
        expect(unloadAttempt().defaultPrevented).toBe(true);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/');
        finishWrite();
        await running;
        expect(context.mayChangeIdentity()).toBe(true);
        expect(unloadAttempt().defaultPrevented).toBe(false);
    });

    it('aggregates parent and child drafts into one departure, preserving cancellation and blocking pending work', async () => {
        const context = createFrontendContext({session}, false);
        context.hydrated.value = true;
        const parentDirty = ref(true);
        const childDirty = ref(true);
        const refresh = async () => undefined;
        let parentCommand!: ReturnType<typeof useCommand>;
        let childCommand!: ReturnType<typeof useCommand>;
        const identityGuard = vi.spyOn(context, 'registerIdentityGuard');
        const child = defineComponent({

            /** Register the real child command with its independent dirty/unknown wording; its parent contributes a separate mounted draft. */
            setup() {
                childCommand = useCommand(refresh, true, {dirty: () => childDirty.value,
                    unknownMessage: 'auth.leaveUnknown'});
                return {};
            },
            template: '<p>Child draft</p>',
        });
        const parent = defineComponent({
            components: {ChildDraft: child},

            /** Register the real parent command before mounting the child, leaving aggregate departure/identity admission with production owners. */
            setup() {
                parentCommand = useCommand(refresh, false, {dirty: () => parentDirty.value,
                    unknownMessage: 'draft.leaveUnknown'});
                return {};
            },
            template: '<ChildDraft />',
        });
        const router = createRouter({history: createMemoryHistory(), routes: [
                {path: '/', component: parent}, {path: '/away', component: defineComponent({template: '<p>Away</p>'})},
            ]});
        await router.push('/');
        const wrapper = mount(defineComponent({template: '<RouterView />'}), {global: {
                plugins: [router, [I18NextVue, {i18next: context.i18next}]], provide: {[frontendContextKey as symbol]: context},
            }});
        cleanups.push(() => { wrapper.unmount(); context.queryClient.clear(); context.updates.dispose(); });
        await flushPromises();
        expect(identityGuard).toHaveBeenCalledOnce();

        const confirm = vi.fn(() => false);
        vi.stubGlobal('confirm', confirm);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/');
        expect(confirm).toHaveBeenCalledOnce();
        expect(parentDirty.value).toBe(true);
        expect(childDirty.value).toBe(true);

        await childCommand.run(async () => { throw new TypeError('Response lost'); });
        confirm.mockClear();
        expect(context.mayChangeIdentity()).toBe(false);
        expect(confirm).toHaveBeenCalledOnce();
        expect(confirm).toHaveBeenCalledWith(context.messages.value.t('auth.leaveUnknown'));
        expect(childCommand.uncertain.value).toBe(true);
        childCommand.acknowledge();

        let finish!: TestVoidCallback;
        const pending = childCommand.run(() => new Promise<void>(resolve => { finish = resolve; }), false);
        confirm.mockClear();
        expect(parentCommand.mayLeave()).toBe(false);
        expect(confirm).not.toHaveBeenCalled();
        finish();
        await pending;

        confirm.mockReturnValue(true);
        await router.push('/away');
        expect(router.currentRoute.value.path).toBe('/away');
        expect(confirm).toHaveBeenCalledOnce();
        expect(context.mayChangeIdentity()).toBe(true);
    });

    it('changes known server and local validation messages with the mounted form language', async () => {
        const {command, context} = await mountedCommand();
        const problem: ProblemContract = {type: 'about:blank', title: 'Request failed',
            status: 400, detail: 'English server detail', requestId: 'command-validation', code: 'VALIDATION_FAILED',
            messageKey: 'api:errors.VALIDATION_FAILED', params: {}};
        await command.run(async () => { throw new ApiFailure(400, problem); });
        const english = command.error.value;
        context.locale.value = 'de';
        await nextTick();
        expect(command.error.value).not.toBe(english);
        expect(command.error.value).toBe(context.messages.value.t('api:errors.VALIDATION_FAILED'));
        command.setError('auth.passwordMismatch');
        expect(command.error.value).toBe(context.messages.value.t('auth.passwordMismatch'));
    });
});
