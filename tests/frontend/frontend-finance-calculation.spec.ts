// @vitest-environment happy-dom

/**
 * Exercises actual Finance calculation-review and saved-output components with generated decoding and shared command
 * state.
 * Controlled HTTP responses and deferred refreshes expose preview admission, captured revisions, explicit mail choice,
 * locale/actor retirement and uncertain command delivery.
 * Assertions distinguish rejected previews, stale reviewed evidence, unknown writes and confirmed writes whose
 * following read failed; saved-share acknowledgement cannot borrow an older refresh.
 * No server calculation, database write or email is performed here. Mounted fixtures own their query/component
 * lifetimes, and teardown restores spies, globals and the DOM.
 */


import type {FinancePoolContract, FinancePreviewContract} from '../../src/types/shared/ApiSchemas';
import type {TestValueFactory, TestValueConsumer, TestVoidCallback} from '../../src/types/tests/TestTypes';

import {afterEach, describe, expect, it, vi} from 'vitest';
import {DOMWrapper} from '@vue/test-utils';
import FinanceCalculationReview from '../../src/frontend/features/finance/settlement/FinanceCalculationReview.vue';
import FinancePoolOutputs from '../../src/frontend/features/finance/settlement/FinancePoolOutputs.vue';
import {frontendEventId as eventId} from '../factories/frontendEventFactory';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {
    frontendEventButton as button, frontendEventJson as json, mountFrontendEvent,
} from '../keywords/frontendUiKeywords';

const poolId = '22222222-2222-4222-8222-222222222222';
const pool: FinancePoolContract = {id: poolId, name: 'Reviewed pool', description: '', status: 'OPEN',
    isDefault: false, assignAll: true, assignedCount: 1, registrationIds: ['7'], revision: 7, canSubmit: false,
    needsRecalculation: false, hasPendingTakeovers: false, coverageKnown: true, coverageGroups: [], pendingCoverageGroups: [],
    calculation: null, exampleCalculation: null, summary: null,
    settings: {distribution: 'EQUAL', roundUpShares: true, sendCalculationEmails: false, subtractPersonalInvoices: true}};
const calculation = {title: 'Factual saved basis', sections: [{key: 'basis', title: 'Saved cost', metrics: [{label: 'Invoice total', value: '10.00'}]}]};
const preview: FinancePreviewContract = {revision: 7, roundUpShares: true, calculation,
    exampleCalculation: {title: 'Anonymous example', sections: []},
    columns: [{key: 'baseShareAmount', label: 'Base'}, {key: 'shareAmount', label: 'Balance'}],
    shares: [{registrationId: '7', payerName: '<Reviewed payer>', baseShareAmount: '10.00', extraAmount: '0.00',
        invoiceCreditAmount: '0.00', paymentCreditAmount: '0.00', shareAmount: '10.00', calculatedAmount: '10.00',
        isPaid: false, notes: ['<Original audit note>'], statusLabel: 'Payment due'}],
    totals: {invoiceAmount: '10.00', redistributedAmount: '0.00', distributableAmount: '10.00', allocatedBaseAmount: '10.00',
        roundingDifference: '0.00', adjustmentAmount: '0.00', grossAmount: '10.00', invoiceCreditAmount: '0.00',
        expectedNetAmount: '10.00', calculatedAmount: '10.00', paymentCreditAmount: '0.00', outstandingAmount: '10.00', creditAmount: '0.00'}};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];

/**
 * Dispose every registered mounted Finance fixture before restoring spies, browser globals and DOM contents.
 * Await real component/query cleanup so held observers are not inherited by the next case.
 * This hook does not resolve independently held refresh promises; each scenario releases its own asynchronous gate.
 */
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = '';
});

/**
 * Mount the actual FinanceCalculationReview with an admitted frontend fixture, generated validation and shared command
 * state.
 * The optional HTTP handler defaults to preview GET and successful command delivery; explicit props override the pool,
 * lifetime, dirty-sibling and refresh inputs.
 * Register actual disposal and return the real mounted wrapper plus teleported dialog. No server calculation or
 * persistence is substituted into the resulting assertions.
 */
async function mountReview(handler = async (request: Request) => json(request.method === 'GET' ? preview : {changed: true}),
    props: Record<string, unknown> = {}) {
    const mounted = await mountFrontendEvent(FinanceCalculationReview, handler, {eventId, pool, savedShares: [],
        open: true, active: true,

        /**
         * Report that this default mounted fixture has no sibling finance drafts blocking preview admission.
         * The caller can override this prop to exercise dirty-sibling behavior; the component still performs its
         * actual gate checks.
         * This fixture callback creates no server authorization or saved-data evidence.
         */
        hasPendingEdits: () => false, refresh: vi.fn(async () => {}), ...props});
    cleanups.push(mounted.dispose);
    return {...mounted, dialog: new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!)};
}

describe('P9 saved calculation review', () => {

    /**
     * Supply one actual Problem response from the controlled preview GET boundary.
     * Require localized English/German refusal and disabled calculation while the request log remains exactly one GET.
     * The real validator and dialog handle the rejection; changing presentation language must not replay a failed preview.
     */
    it('keeps the empty-pool reason localized and blocks calculation without replaying a rejected preview', async () => {

        // Supply an actual decoded Problem boundary instead of fabricating a disabled component state.
        const mounted = await mountReview(async () => new Response(JSON.stringify({
            type: 'urn:surveyor:problem:finance-no-participants-assigned-to-this-pool-400',
            title: 'No participants assigned to this pool', detail: 'No participants assigned to this pool',
            status: 400, requestId: 'empty-calculation-pool', params: {},
            code: 'FINANCE_NO_PARTICIPANTS_ASSIGNED_TO_THIS_POOL_400', messageKey: 'finance.noParticipantsAssignedToThisPool',
        }), {status: 400, headers: {'Content-Type': 'application/problem+json'}}));
        for (const locale of ['en', 'de'] as const) {
            mounted.context.locale.value = locale;
            await flushPromises();
            const reason = mounted.context.messages.value.t('finance.noParticipantsAssignedToThisPool');
            expect(mounted.dialog.get('.alert-danger').text()).toContain(reason);
            expect(button(mounted.dialog, mounted.context.messages.value.t('finance.closePoolCalculate')).attributes('disabled')).toBeDefined();
        }
        expect(mounted.request).toHaveBeenCalledTimes(1);
        expect(mounted.request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    /**
     * Render the controlled preview's payer label as literal text and retain its adaptive visible columns.
     * Change the saved pool prop after review, then explicitly choose email delivery and submit the dialog.
     * Inspect the actual outgoing JSON for the original reviewed revision and selected mail flag, independently from later pool props.
     */
    it('renders escaped adaptive evidence and captures the original revision and explicit mail choice through background reads', async () => {
        const mounted = await mountReview();
        expect(mounted.dialog.text()).toContain('<Reviewed payer>');
        expect(mounted.dialog.find('reviewed').exists()).toBe(false);
        expect(mounted.dialog.find('[data-finance-preview-example]').exists()).toBe(false);
        expect(mounted.dialog.findAll('thead th').map(node => node.text())).toEqual(['Payer', 'Base', 'Balance']);

        // A later saved projection must not retarget the revision captured by the currently reviewed preview.
        await mounted.wrapper.setProps({pool: {...pool, revision: 99}});
        await mounted.dialog.get('input[name="sendEmails"]').setValue(true);
        await button(mounted.dialog, 'Close pool & calculate').trigger('click'); await flushPromises();
        const request = mounted.request.mock.calls.find(([request]) => (request as Request).method === 'POST')![0] as Request;
        expect(await request.clone().json()).toEqual({expectedRevision: 7, sendEmails: true});
        expect(mounted.wrapper.emitted('close')).toHaveLength(1);
    });

    /**
     * Start with a dirty sibling and require no preview request, then obtain one preview after explicitly clearing that condition.
     * Make the sibling dirty again before applying the reviewed calculation.
     * Require the real dialog to disable apply without another request; the previous preview supplies no continuing write authority.
     */
    it('blocks previews and consumes apply authority if a sibling becomes dirty after review', async () => {

        // Exercise the dirty-sibling fence both before preview admission and after reviewed evidence exists.
        let dirty = true;
        const mounted = await mountReview(undefined, {

            /**
             * Read this case's current controlled dirty flag whenever the actual calculation dialog checks sibling drafts.
             * The test changes the flag before preview and again before apply, without replacing the production admission
             * code.
             * Return the current boolean only; this callback does not consume preview evidence or issue a command.
             */
            hasPendingEdits: () => dirty});
        expect(mounted.request).not.toHaveBeenCalled();
        expect(mounted.dialog.text()).toContain('Save or discard');
        dirty = false;
        await button(mounted.dialog, 'Refresh preview').trigger('click'); await flushPromises();
        dirty = true;
        await button(mounted.dialog, 'Close pool & calculate').trigger('click'); await flushPromises();
        expect(mounted.request).toHaveBeenCalledTimes(1);
        expect(button(mounted.dialog, 'Close pool & calculate').attributes('disabled')).toBeDefined();
    });

    /**
     * Reject the actual calculation POST with a controlled conflict while retaining previously displayed evidence.
     * Require disabled apply until an explicit refreshed preview supplies a newer revision.
     * Inspect the request log to ensure refresh did not automatically repeat the rejected write.
     */
    it('keeps stale review evidence after rejection and requires a fresh preview before another apply', async () => {

        // Keep stale evidence visible after conflict, but require explicit new evidence before another apply is offered.
        let revision = 7;
        const mounted = await mountReview(async request => {
            if (request.method === 'GET') return json({...preview, revision});
            return new Response(JSON.stringify({type: 'https://surveyor.invalid/problems/resource-conflict', title: 'Conflict',
                status: 409, requestId: 'p9-conflict', code: 'RESOURCE_CONFLICT', messageKey: 'api:errors.RESOURCE_CONFLICT', params: {}, detail: 'Pool changed'}),
                {status: 409, headers: {'Content-Type': 'application/problem+json'}});
        });
        await button(mounted.dialog, 'Close pool & calculate').trigger('click'); await flushPromises();
        expect(mounted.dialog.text()).toContain('<Reviewed payer>');
        expect(button(mounted.dialog, 'Close pool & calculate').attributes('disabled')).toBeDefined();
        revision = 9;
        await button(mounted.dialog, 'Refresh preview').trigger('click'); await flushPromises();
        expect(button(mounted.dialog, 'Close pool & calculate').attributes('disabled')).toBeUndefined();
        expect(mounted.request.mock.calls.filter(([request]) => (request as Request).method === 'POST')).toHaveLength(1);
    });

    /**
     * Hold preview delivery, retire the component's active admission, then release otherwise valid data.
     * Require the retired read to remain invisible and apply-disabled; reactivation and an explicit new read receive an invalid revision.
     * The generated response boundary must reject that revision rather than enabling calculation from malformed evidence.
     */
    it('rejects a malformed revision and late reads after admission retirement', async () => {

        /**
         * Initialize the held preview's mutable response resolver with a no-op before the request executor installs
         * its resolver.
         * The mounted request supplies the real resolver before the scenario delivers after active admission retires.
         * This initializer creates no response or timer and cannot manufacture successful preview admission.
         */
        let resolve: TestValueConsumer<Response> = () => {};
        const mounted = await mountReview(() => new Promise<Response>(complete => {resolve = complete;}));

        // Deliver the held response only after admission retires, then separately test malformed evidence after reactivation.
        await mounted.wrapper.setProps({active: false});
        resolve(json(preview)); await flushPromises();
        expect(mounted.dialog.find('[data-finance-preview-payer]').exists()).toBe(false);
        expect(button(mounted.dialog, 'Close pool & calculate').attributes('disabled')).toBeDefined();
        await mounted.wrapper.setProps({active: true});
        const read = button(mounted.dialog, 'Refresh preview').trigger('click'); await flushPromises();
        resolve(json({...preview, revision: -1})); await read; await flushPromises();
        expect(button(mounted.dialog, 'Close pool & calculate').attributes('disabled')).toBeDefined();
    });

    /**
     * Hold a preview, switch locale and then deliver a response carrying an obsolete foreign context.
     * Require the current actor to survive and prevent the retired response from displaying payer evidence.
     * The real lifecycle fence must run before that stale delivery can expire the admitted actor or enable calculation.
     */
    it('discards a retired-locale response before its foreign context can expire the current actor', async () => {

        /**
         * Initialize this locale-retirement scenario's response callback before its pending request installs the
         * resolver.
         * The test later resolves that actual held request with a foreign-context response after switching locale.
         * This no-op initializer does not expire an actor, publish evidence or dispatch another request.
         */
        let resolve: TestValueConsumer<Response> = () => {};
        const mounted = await mountReview(() => new Promise<Response>(complete => {resolve = complete;}));

        // The retired locale must be rejected before its foreign context can affect the still-current actor.
        const actor = mounted.context.session.value?.context;
        mounted.context.locale.value = 'de'; await flushPromises();
        const response = json(preview);
        response.headers.set('X-Surveyor-Context', 'obsolete-foreign-context');
        resolve(response); await flushPromises();
        expect(mounted.context.session.value?.context).toBe(actor);
        expect(mounted.dialog.find('[data-finance-preview-payer]').exists()).toBe(false);
        expect(mounted.dialog.get<HTMLButtonElement>('button.btn-warning').element.disabled).toBe(true);
    });

    /**
     * Lose the calculation command response after a valid preview, then explicitly inspect saved data through the real recovery UI.
     * Hold a second refresh and require acknowledgement to remain disabled without borrowing the earlier inspection result.
     * Release the owned refresh in finally, acknowledge current evidence and require exactly one POST throughout the workflow.
     */
    it('keeps unknown calculation locked during saved inspection and never retries its write', async () => {

        // Hold a later saved read so acknowledgement cannot reuse a previously completed inspection.
        let holdRefresh = false;
        let finishRefresh: (TestVoidCallback) | undefined;

        /**
         * Observe this scenario's explicit saved-data refresh and optionally hold its completion.
         * Install a resolver for the held refresh so the case can inspect disabled acknowledgement before release.
         * The caller releases the gate in finally; this seam does not replay a write or infer a saved outcome.
         */
        const refresh = vi.fn(async () => {
            if (holdRefresh) await new Promise<void>(resolve => {finishRefresh = resolve;});
        });
        const mounted = await mountReview(async request => {
            if (request.method === 'GET') return json(preview);
            throw new Error('Committed response lost');
        }, {refresh});
        await button(mounted.dialog, 'Close pool & calculate').trigger('click'); await flushPromises();
        expect(button(mounted.dialog, 'Close pool & calculate').attributes('disabled')).toBeDefined();
        await button(mounted.dialog, 'Refresh').trigger('click'); await flushPromises();
        expect(mounted.dialog.find('[data-finance-calculation-inspection]').exists()).toBe(true);
        expect(refresh).toHaveBeenCalledTimes(1);
        holdRefresh = true;
        await button(mounted.dialog, 'Refresh').trigger('click'); await flushPromises();
        try {
            const acknowledge = button(mounted.dialog, 'I have checked the saved shares');
            expect(button(mounted.dialog, 'Refresh').attributes('aria-busy')).toBe('true');
            expect(acknowledge.attributes('disabled')).toBeDefined();
            expect(acknowledge.attributes('aria-busy')).toBe('false');
            expect(acknowledge.find('.spinner-border').exists()).toBe(false);
        } finally {finishRefresh?.(); await flushPromises();}
        expect(refresh).toHaveBeenCalledTimes(2);
        await button(mounted.dialog, 'I have checked the saved shares').trigger('click'); await flushPromises();
        expect(mounted.wrapper.emitted('close')).toHaveLength(1);
        expect(mounted.request.mock.calls.filter(([request]) => (request as Request).method === 'POST')).toHaveLength(1);
    });

    /**
     * Confirm the real dialog's controlled calculation command, then reject the supplied following refresh.
     * Require the saved-but-read-failed explanation, removal of apply and no automatic close.
     * An explicit Close may retire the dialog; this state must not offer another calculation merely because projection refresh failed.
     */
    it('locks a confirmed calculation after its failed following read without offering apply again', async () => {

        // Separate confirmed command completion from failure to refresh its resulting saved projection.
        const mounted = await mountReview(undefined, {

            /**
             * Reject the following saved-data read after this case's calculation command has been acknowledged.
             * This controlled failure separates confirmed persistence delivery from inability to refresh its projection.
             * The real command owner must preserve the saved-but-read-failed state and must not expose apply again.
             */
            refresh: async () => {throw new Error('Read failed');}});
        await button(mounted.dialog, 'Close pool & calculate').trigger('click'); await flushPromises();
        expect(mounted.dialog.text()).toContain('Your change was saved, but the refreshed data could not be loaded.');
        expect(mounted.dialog.findAll('button').some(node => node.text() === 'Close pool & calculate')).toBe(false);
        expect(mounted.wrapper.emitted('close')).toBeUndefined();
        await button(mounted.dialog, 'Close').trigger('click');
        expect(mounted.wrapper.emitted('close')).toHaveLength(1);
    });
});

describe('P9 saved outputs and rollback', () => {

    /**
     * Lose a rollback response through the controlled command seam and enter deliberate saved-share inspection.
     * Hold a later refresh so the real acknowledgement remains disabled without showing its own pending spinner.
     * Release in finally, acknowledge only after current inspection and require exactly one command request.
     */
    it('keeps local rollback acknowledgement blocked without borrowing a repeated saved read', async () => {

        // Hold a later saved read so acknowledgement cannot reuse a previously completed inspection.
        let holdRefresh = false;
        let finishRefresh: (TestVoidCallback) | undefined;

        /**
         * Observe this scenario's explicit saved-data refresh and optionally hold its completion.
         * Install a resolver for the held refresh so the case can inspect disabled acknowledgement before release.
         * The caller releases the gate in finally; this seam does not replay a write or infer a saved outcome.
         */
        const refresh = vi.fn(async () => {
            if (holdRefresh) await new Promise<void>(resolve => {finishRefresh = resolve;});
        });
        const mounted = await mountFrontendEvent(FinancePoolOutputs, async () => {throw new Error('Lost command response');},
            {eventId, pool: {...pool, status: 'CLOSED', needsRecalculation: true, canRollback: true}, shares: [],
                active: true,

                /**
                 * Keep unrelated sibling drafts absent from the rollback acknowledgement scenario.
                 * The real saved-inspection and uncertain-command state, rather than another dirty editor, must block
                 * acknowledgement.
                 * This controlled false value neither approves rollback nor supplies a successful following refresh.
                 */
                hasPendingEdits: () => false, refresh});
        cleanups.push(mounted.dispose);
        await button(mounted.wrapper, 'Roll back pool changes').trigger('click');
        await flushPromises();
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        await button(dialog, 'Restore last calculated settings').trigger('click');
        await flushPromises();
        await button(dialog, 'Refresh').trigger('click'); await flushPromises();
        holdRefresh = true;
        await button(dialog, 'Refresh').trigger('click'); await flushPromises();
        try {
            const acknowledge = button(dialog, 'I have checked the saved shares');
            expect(button(dialog, 'Refresh').attributes('aria-busy')).toBe('true');
            expect(acknowledge.attributes('disabled')).toBeDefined();
            expect(acknowledge.attributes('aria-busy')).toBe('false');
            expect(acknowledge.find('.spinner-border').exists()).toBe(false);
        } finally {finishRefresh?.(); await flushPromises();}
        expect(refresh).toHaveBeenCalledTimes(2);
        await button(dialog, 'I have checked the saved shares').trigger('click'); await flushPromises();
        expect(mounted.request).toHaveBeenCalledTimes(1);
    });

    /**
     * Deliver each actual rollback-result shape with its explicit recalculation/external-change flag.
     * Require matching saved-share guidance while the completed rollback action disappears.
     * The request observation must remain one command rather than replaying rollback to resolve stale presentation.
     */
    it.each([true, false])('reports rollback staleness=%s while keeping the completed command locked', async needsRecalculation => {

        // A completed rollback reports its saved-result condition without making the command available for replay.
        const mounted = await mountFrontendEvent(FinancePoolOutputs, async () => json({needsRecalculation, externalChanges: needsRecalculation}),
            {eventId, pool: {...pool, status: 'CLOSED', needsRecalculation: true, canRollback: true}, shares: [],
                active: true,

                /**
                 * Keep sibling-draft interference absent while the rollback-result flag controls saved-share guidance.
                 * The actual command owner still locks completed rollback and the component renders its supplied
                 * result.
                 * Returning false supplies no persistence, refresh outcome or authority to repeat the command.
                 */
                hasPendingEdits: () => false,

                /**
                 * Complete this rollback-result scenario's following projection refresh without an additional network
                 * fixture.
                 * The supplied rollback response controls the result guidance while production command state remains
                 * in use.
                 * This callback does not prove database persistence or create another rollback receipt.
                 */
                refresh: async () => {}});
        cleanups.push(mounted.dispose);
        await button(mounted.wrapper, 'Roll back pool changes').trigger('click'); await flushPromises();
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        await button(dialog, 'Restore last calculated settings').trigger('click'); await flushPromises();
        expect(dialog.text()).toContain(needsRecalculation ? 'A new calculation is still required' : 'Existing shares and payments have been preserved');
        expect(dialog.findAll('button').some(node => node.text() === 'Restore last calculated settings')).toBe(false);
        expect(mounted.request).toHaveBeenCalledTimes(1);
    });

    /**
     * Render saved-output actions for a closed pool whose calculation is stale and open its settlement-mail confirmation.
     * Require the saved-calculation warning and actual action grouping before delivering the controlled eligible payer count.
     * After the receipt, require the count notice and removal of the send action with only one command attempt.
     */
    it('shows the eligible email count and saved-calculation warning without replaying delivery', async () => {

        // Mail delivery uses the saved calculation; expose that warning before the one explicit send attempt.
        const mounted = await mountFrontendEvent(FinancePoolOutputs, async () => json({count: 2}),
            {eventId, pool: {...pool, status: 'CLOSED', needsRecalculation: true}, shares: [],
                active: true,

                /**
                 * Keep sibling drafts absent while the settlement-mail confirmation exercises stale-calculation
                 * guidance.
                 * The real action and command owners still govern the one deliberate send attempt.
                 * This prop does not perform mail delivery or substitute a payer-count result.
                 */
                hasPendingEdits: () => false,

                /**
                 * Complete the settlement-mail scenario's supplied following refresh without dispatching another
                 * command.
                 * The actual controlled mail response remains the sole source of its displayed eligible count.
                 * This callback sends no mail and must not be interpreted as integrated delivery or persistence
                 * evidence.
                 */
                refresh: async () => {}});
        cleanups.push(mounted.dispose);
        const actions = mounted.wrapper.findAll('button');
        expect(actions.map(action => action.text())).toEqual(['Send settlement emails', 'Recalculate pool', 'Roll back pool changes']);
        expect(actions[0]!.element.parentElement).toBe(actions[1]!.element.parentElement);
        expect(actions[2]!.element.parentElement).not.toBe(actions[1]!.element.parentElement);
        await button(mounted.wrapper, 'Send settlement emails').trigger('click'); await flushPromises();
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        expect(dialog.text()).toContain('These emails describe the previous calculation');
        expect(dialog.get('.status-notice.alert-warning').text()).toContain('These emails describe the previous calculation');
        expect(dialog.find('.status-notice .bi').exists()).toBe(false);
        await button(dialog, 'Send settlement emails').trigger('click'); await flushPromises();
        expect(dialog.text()).toContain('Settlement email delivery requested for 2 payers.');
        expect(dialog.findAll('button').some(node => node.text() === 'Send settlement emails')).toBe(false);
        expect(mounted.request).toHaveBeenCalledTimes(1);
    });
});
