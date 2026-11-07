// @vitest-environment happy-dom
import type {TestValueFactory, TestValueCallback, TestValueConsumer, TestVoidCallback} from '../../src/types/TestTypes';
import type {TestFrontendFinanceMode, TestFrontendFinanceLocaleDelivery, FrontendFinanceReadSnapshotSignal} from '../../src/types/TestInvoiceTypes';
import type {components} from '../../src/types/api/v1';
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {DOMWrapper} from '@vue/test-utils';
import FinanceSection from '../../src/frontend/features/finance/FinanceSection.vue';
import FinanceSubmission from '../../src/frontend/features/finance/FinanceSubmission.vue';
import FinanceCoverage from '../../src/frontend/features/finance/FinanceCoverage.vue';
import FinanceShares from '../../src/frontend/features/finance/FinanceShares.vue';
import FinanceHistory from '../../src/frontend/features/finance/FinanceHistory.vue';
import FinanceBreakdown from '../../src/frontend/features/finance/FinanceBreakdown.vue';
import StatusNotice from '../../src/frontend/components/StatusNotice.vue';
import {ApiFailure} from '../../src/frontend/app/transport';
import {eventKeys} from '../../src/frontend/app/queryKeys';
import {createFrontendEventSession, frontendEventId as eventId} from '../factories/frontendEventFactory';
import {flushFrontendPromises as flushPromises} from '../support/frontendAsync';
import {frontendEventButton as button, frontendEventJson as json, mountFrontendEvent} from '../keywords/frontendUiKeywords';

beforeAll(() => prepareFrontendInputContracts([
    'getEventFinance',
    'retractEventInvoice',
]));

const poolId = '22222222-2222-4222-8222-222222222222';
const pool: components['schemas']['FinancePool'] = {id: poolId, name: '<Saved pool>', description: 'Saved costs', status: 'OPEN',
    isDefault: true, needsRecalculation: false, hasPendingTakeovers: false, revision: 7, canSubmit: true, summary: null,
    calculation: null, exampleCalculation: null, coverageKnown: true, coverageGroups: [], pendingCoverageGroups: [], assignedCount: 1, assignAll: true};
const invoice: components['schemas']['FinanceInvoice'] = {id: '12', poolId, poolName: pool.name, revision: 7, status: 'NEW',
    amount: '10.00', description: '<Original evidence>', correctedAmount: null, correctedDescription: null, rejectionReason: null,
    createdAt: '2026-10-20T10:00:00Z', organizerRecorded: false, recordedByName: null, participantName: 'Payer',
    participantEmail: null, proofOriginalName: 'proof.pdf', proofUrl: '/api/proof-output', canRetract: true, canClose: false};
const share: components['schemas']['FinanceShare'] = {id: '2', poolId, poolName: pool.name, payerName: 'Payer', notes: ['<Saved note>'],
    needsRecalculation: true, amount: '-4.00', status: 'refund', statusLabel: 'Refund due', isPaid: false, caption: 'Refund to receive',
    settledShareNotice: null, coveredNames: [], coverageKnown: true};
const snapshot: components['schemas']['FinanceView'] = {audience: 'participant', registrationId: '7', pools: [pool], invoices: [invoice], shares: [share]};
const breakdown: components['schemas']['FinanceBreakdown'] = {components: [{key: 'shareAmount', label: 'Calculated balance', amount: '-4.00'}],
    calculation: {title: 'Your saved calculation', sections: [{key: 'own', title: '<Saved participant>', metrics: [{label: 'Attendance', value: '2'}]}]},
    notes: ['<Saved note>'], statusLabel: 'Refund due', needsRecalculation: true, settledShareNotice: null};
const cleanups: Array<TestValueFactory<Promise<void>>> = [];
afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

/** Mount the real admitted Vue read/command owners. Only server delivery is
 * supplied; generated response decoding remains production behavior. */
async function mountFinance(handler: TestValueCallback<Request, Promise<Response>>, admin = false) {
    const mounted = await mountFrontendEvent(FinanceSection, handler, {eventId, admin, enabled: true});
    cleanups.push(mounted.dispose);
    await vi.waitFor(() => expect(mounted.context.queryClient.isFetching()).toBe(0));
    await flushPromises();
    return mounted;
}

/** Choose actual file bytes without replacing the input or component; the form's
 * native validity engine is outside happy-dom's file-control implementation. */
async function fillInvoice(wrapper: Awaited<ReturnType<typeof mountFrontendEvent>>['wrapper']) {
    await wrapper.get('input[name="amount"]').setValue('12.34');
    await wrapper.get('input[name="description"]').setValue('Retained receipt');
    const file = new File(['same proof bytes'], 'receipt.pdf', {type: 'application/pdf'});
    const chooser = wrapper.get<HTMLInputElement>('input[name="proof"]');
    expect(chooser.attributes('accept')).toBe('image/jpeg,image/png,image/gif,application/pdf');
    Object.defineProperty(chooser.element, 'files', {value: [file], configurable: true});
    await chooser.trigger('change');
    vi.spyOn(wrapper.get('form').element, 'reportValidity').mockReturnValue(true);
    return {file, chooser: chooser.element};
}

/** Keep a real cache read pending so a locale command must decide its lifetime.
 * Seeded data makes invalidation observable separately from cancellation; only
 * this test's delivery promise is held, without replacing Query or context logic. */
function holdLocaleRead(context: Awaited<ReturnType<typeof mountFinance>>['context'], queryKey: readonly unknown[], value: unknown) {
    const received = {signal: null as AbortSignal | null};
    let complete: (TestValueConsumer<unknown>) | undefined;
    context.queryClient.setQueryData(queryKey, value);

    /** Consume Query's real signal while retaining the original cached value. */
    function readSnapshot({signal}: FrontendFinanceReadSnapshotSignal): Promise<unknown> {
        received.signal = signal;
        // The caller releases delivery after checking which reads were aborted.
        return new Promise(function holdSnapshot(resolve) { complete = resolve; });
    }

    function acceptCancellation(): void { /* Expected canceled reads have no delivered replacement. */ }
    function finish(): void { complete?.(value); }
    // The cache's ordinary freshness must not replace the pending read under
    // examination with its just-seeded value.
    const settled = context.queryClient.fetchQuery({queryKey, queryFn: readSnapshot, staleTime: 0}).catch(acceptCancellation);
    return {queryKey, received, finish, settled};
}

describe('P7 finance saved reads and participant invoices', () => {
    it('keeps the participant disclosure and exact invoice draft through one independent heading Refresh', async () => {
        let held = false;
        let finish: (TestVoidCallback) | undefined;
        const mounted = await mountFinance(async () => {
            if (!held) return json(snapshot);
            return new Promise<Response>(resolve => {finish = () => resolve(json(snapshot));});
        });
        const {wrapper, request} = mounted;
        await button(wrapper, 'Invoice pools & payments').trigger('click');
        await button(wrapper, 'Submit an invoice & history').trigger('click');
        const amount = wrapper.get<HTMLInputElement>('input[name="amount"]');
        await amount.setValue('0012.340');
        const heading = wrapper.get('.accordion-header');
        const disclosure = heading.get('.accordion-button');
        const refresh = heading.get<HTMLButtonElement>('button[aria-label="Refresh"]');
        const before = request.mock.calls.length;
        held = true;
        try {
            await refresh.trigger('click');
            await vi.waitFor(() => expect(request.mock.calls.length).toBe(before + 1));
            expect(refresh.element.disabled).toBe(true);
            refresh.element.click();
            expect(request.mock.calls.length).toBe(before + 1);
            expect(disclosure.attributes('aria-expanded')).toBe('true');
        } finally {finish?.(); await flushPromises();}
        expect(refresh.element.disabled).toBe(false);
        expect(disclosure.attributes('aria-expanded')).toBe('true');
        expect(wrapper.get('input[name="amount"]').element).toBe(amount.element);
        expect(amount.element.value).toBe('0012.340');
        expect(request.mock.calls.every(([req]) => (req as Request).method === 'GET')).toBe(true);
    });

    it.each([false, true])('keeps organizer management visible with header creation and native context (empty=%s)', async empty => {
        const organizer: components['schemas']['FinanceView'] = {...snapshot, audience: 'organizer', registrationId: null,
            pools: empty ? [] : [pool], invoices: [], shares: []};
        const {wrapper, context, request} = await mountFinance(async () => json(organizer), true);
        const header = wrapper.get('[data-finance-management-header]');
        expect(header.text()).toContain('Invoice pools');
        expect(header.find('[aria-expanded]').exists()).toBe(false);
        expect(wrapper.get('.card-body').isVisible()).toBe(true);
        expect(wrapper.text()).toContain(context.messages.value.t(empty
            ? 'finance.noInvoicePoolsCreatedYet' : 'finance.openAPoolToReviewInvoicesAndSettlementUse'));
        expect(wrapper.findAll('[data-finance-pool]')).toHaveLength(empty ? 0 : 1);

        // Creation stays available directly in the management header even when
        // there are no saved pools; opening/canceling it performs no command.
        await button(header, 'Create pool').trigger('click');
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        expect(dialog.text()).toContain('Create a new pool');
        await button(dialog, 'Cancel').trigger('click');
        await flushPromises();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        expect(wrapper.get('.card-body').isVisible()).toBe(true);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it.each([false, true])('cancels and invalidates translated finance reads across Events without retiring machine or foreign-actor reads (admin=%s)', async admin => {
        const saved = {...snapshot, audience: admin ? 'organizer' as const : 'participant' as const,
            registrationId: admin ? null : snapshot.registrationId};
        const mounted = await mountFinance(async function deliverLocale(request) {
            return json(new URL(request.url).pathname === '/api/v1/locale'
                ? {...createFrontendEventSession(), locale: 'de'} : saved);
        }, admin);
        const {context} = mounted;
        const actor = context.capture().context;
        const otherActor = 'another-admitted-actor';
        const otherEvent = '33333333-3333-4333-8333-333333333333';
        const translated: ReturnType<typeof holdLocaleRead>[] = [];
        const protectedReads: ReturnType<typeof holdLocaleRead>[] = [];

        // Both audiences and every Event retain the same family boundary. An
        // open explanation is a descendant, not a separately maintained registry.
        for (const resource of [eventId, otherEvent]) {
            translated.push(holdLocaleRead(context, [...eventKeys.finance(actor, resource, admin), 'en'], saved),
                holdLocaleRead(context, [...eventKeys.financeBreakdown(actor, resource, poolId, share.id, admin), 'en'], breakdown));
            // These are independently admitted machine projections, including a
            // pending editor baseline which translation must never cancel.
            protectedReads.push(holdLocaleRead(context, eventKeys.detail(actor, resource, admin), {title: 'Saved Event'}),
                holdLocaleRead(context, eventKeys.metadata(actor, resource), {title: 'Reviewed title'}),
                holdLocaleRead(context, [...eventKeys.finance(otherActor, resource, admin), 'en'], saved),
                holdLocaleRead(context, [...eventKeys.financeBreakdown(otherActor, resource, poolId, share.id, admin), 'en'], breakdown));
        }
        expect([...translated, ...protectedReads].every(read => read.received.signal && !read.received.signal.aborted)).toBe(true);

        // Exercise the production preference command and its real QueryClient
        // cancellation/invalidation consumer, rather than calling the matcher.
        await context.changeLocale('de');
        expect(context.locale.value).toBe('de');
        for (const read of translated) {
            expect(read.received.signal?.aborted).toBe(true);
            expect(context.queryClient.getQueryState(read.queryKey)?.isInvalidated).toBe(true);
        }
        for (const read of protectedReads) {
            expect(read.received.signal?.aborted).toBe(false);
            expect(context.queryClient.getQueryState(read.queryKey)).toMatchObject({isInvalidated: false, fetchStatus: 'fetching'});
        }

        // Release every held transport before disposal. Canceled finance reads
        // remain canceled even if their obsolete delivery subsequently resolves.
        for (const read of [...translated, ...protectedReads]) read.finish();
        await Promise.all([...translated, ...protectedReads].map(read => read.settled));
    });

    it.each([false, true])('sorts equal balances by case-insensitive displayed name and names each breakdown action (admin=%s)', async admin => {
        const rows = ['beta', 'ALPHA', 'alpha'].map((name, index) => ({...share, id: String(index + 20),
            poolName: `${name} pool`, payerName: `${name} payer`}));
        const mounted = await mountFrontendEvent(FinanceShares, async () => json(snapshot), {shares: rows, admin});
        cleanups.push(mounted.dispose);
        for (const sort of ['amount-desc', 'amount-asc']) {
            await mounted.wrapper.get('select[id$="-sort"]').setValue(sort);
            expect(mounted.wrapper.findAll('[data-finance-share]').map(row => row.attributes('data-finance-share'))).toEqual(['21', '22', '20']);
        }
        const name = admin ? 'ALPHA payer' : 'ALPHA pool';
        expect(mounted.wrapper.get(`[data-finance-share="21"] button`).attributes('aria-label')).toBe(`View breakdown for ${name}`);
        if (admin) expect(mounted.wrapper.get('caption').text()).toBe('Calculated payer shares and settlement status');
    });

    it('retains organizer fallback attribution, original proof names and recorded/submitted audit wording', async () => {
        const mounted = await mountFrontendEvent(FinanceHistory, async () => json(snapshot), {admin: true, invoices: [
                {...invoice, organizerRecorded: true, recordedByName: null, participantName: null},
                {...invoice, id: '13', proofUrl: '/api/legacy-proof', proofOriginalName: null},
            ]});
        cleanups.push(mounted.dispose);
        const recorded = mounted.wrapper.get('[data-finance-invoice="12"]');
        const submitted = mounted.wrapper.get('[data-finance-invoice="13"]');
        expect(recorded.text()).toContain('Recorded by Organizer');
        expect(recorded.text()).toContain('Recorded Oct 20, 2026');
        expect(submitted.text()).toContain('Submitted Oct 20, 2026');
        expect(recorded.get('a').attributes('title')).toBe('proof.pdf');
        expect(submitted.get('a').attributes('title')).toBe('Invoice proof');
        await mounted.wrapper.get('input[type="search"]').setValue('Organizer');
        expect(mounted.wrapper.get('[data-finance-invoice="12"]').isVisible()).toBe(true);
        expect(mounted.wrapper.get('[data-finance-invoice="13"]').isVisible()).toBe(false);
        await mounted.wrapper.get('input[type="search"]').setValue('Pool expense');
        expect(mounted.wrapper.get('[data-finance-invoice="12"]').isVisible()).toBe(true);
    });

    it.each([null, '11.25'])('confirms the effective participant amount %s and closes only the captured invoice', async correctedAmount => {
        let closed = false;
        const confirm = vi.fn(() => true);
        vi.stubGlobal('confirm', confirm);
        const accepted = {...invoice, correctedAmount, status: 'APPROVED' as const, canRetract: false, canClose: true};
        const displayedAmount = correctedAmount ?? invoice.amount;
        const mounted = await mountFinance(async req => {
            if (req.method === 'POST') {
                expect(new URL(req.url).pathname).toBe(`/api/v1/events/${eventId}/finance/pools/${poolId}/invoices/12/close`);
                closed = true;
                return json({changed: true});
            }
            return json({...snapshot, invoices: [{...accepted, status: closed ? 'CLOSED' : 'APPROVED', canClose: !closed}]});
        });
        await button(mounted.wrapper, 'Invoice pools & payments').trigger('click');
        await button(mounted.wrapper, 'Submit an invoice & history').trigger('click');
        const row = mounted.wrapper.get('[data-finance-invoice="12"]');
        expect(row.text()).toContain(displayedAmount);
        await button(row, 'Close').trigger('click');
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        expect(dialog.get('.modal-title').text()).toBe('Confirm invoice action');
        expect(dialog.get('p.fw-semibold').text()).toBe('Invoice #12');
        // The selected row and confirmation present the same counted amount;
        // opening/canceling still has no persistence effect.
        expect(dialog.text()).toContain(`Close this accepted invoice for ${displayedAmount}`);
        expect(closed).toBe(false);
        await button(dialog, 'Cancel').trigger('click');
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        expect(confirm).not.toHaveBeenCalled();
        expect(closed).toBe(false);

        await button(row, 'Close').trigger('click');
        const reopened = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        // A new saved row can move ahead in the ledger while the selected
        // confirmation retains invoice12 and its own participant command.
        mounted.context.queryClient.setQueryData([...eventKeys.finance(mounted.context.session.value?.context, eventId), 'en'],
            {...snapshot, invoices: [{...invoice, id: '13', createdAt: '2026-10-21T10:00:00Z', status: 'REJECTED',
                    canRetract: false, rejectionReason: 'Historical rejection'}, accepted]});
        await flushPromises();
        expect(reopened.get('p.fw-semibold').text()).toBe('Invoice #12');
        expect(mounted.wrapper.get('[data-finance-invoice="13"] small.text-danger-emphasis strong').text()).toBe('Reason:');
        const submit = reopened.get('.modal-footer button[type="submit"]');
        expect(submit.text()).toBe('Close');
        expect(submit.classes()).toContain('btn-warning');
        await submit.trigger('click'); await flushPromises();
        expect(closed).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        expect(mounted.request.mock.calls.filter(([req]) => (req as Request).method === 'POST')).toHaveLength(1);
    });

    it('searches an organizer invoice by its admitted participant email without requesting another projection', async () => {
        const mounted = await mountFrontendEvent(FinanceHistory, async () => json(snapshot), {
            invoices: [{...invoice, participantEmail: 'receipt.owner@example.test'}], admin: true,
        });
        cleanups.push(mounted.dispose);
        await mounted.wrapper.get('input[type="search"]').setValue('receipt.owner@example.test');
        expect(mounted.wrapper.get(`[data-finance-invoice="${invoice.id}"]`).isVisible()).toBe(true);
        await mounted.wrapper.get('input[type="search"]').setValue('No admitted invoice');
        expect(mounted.wrapper.get(`[data-finance-invoice="${invoice.id}"]`).isVisible()).toBe(false);
        expect(mounted.request).not.toHaveBeenCalled();
    });

    it.each([false, true])('distinguishes total-empty history from filtered-empty while retaining mounted controls through snapshots (admin=%s)', async admin => {
        const mounted = await mountFrontendEvent(FinanceHistory, async () => json(snapshot), {invoices: [], admin});
        cleanups.push(mounted.dispose);
        const ledger = mounted.wrapper.get('[data-finance-history]');
        const search = ledger.get<HTMLInputElement>('input[type="search"]');
        const status = ledger.get<HTMLSelectElement>('select[id$="-status"]');
        const size = ledger.get<HTMLSelectElement>('select[id$="-size"]');
        const emptyText = admin ? 'No invoices yet.' : 'You have not submitted any invoices yet.';
        expect(ledger.isVisible()).toBe(false);
        expect(mounted.wrapper.get('[data-finance-history-empty]').text()).toBe(emptyText);

        await mounted.wrapper.setProps({invoices: [invoice]});
        expect(ledger.isVisible()).toBe(true);
        expect(mounted.wrapper.find('[data-finance-history-empty]').exists()).toBe(false);
        await search.setValue('No matching invoice');
        await status.setValue('NEW');
        await size.setValue('50');
        expect(ledger.get('[data-finance-invoice]').isVisible()).toBe(false);
        expect(ledger.text()).toContain('No invoices match these filters.');

        // An admitted empty snapshot changes presentation, not the lifetime of
        // the reader's filter inputs. Returning records still use that choice.
        await mounted.wrapper.setProps({invoices: []});
        expect(ledger.isVisible()).toBe(false);
        expect(mounted.wrapper.get('[data-finance-history-empty]').text()).toBe(emptyText);
        await mounted.wrapper.setProps({invoices: [invoice]});
        expect(ledger.isVisible()).toBe(true);
        expect(ledger.get('input[type="search"]').element).toBe(search.element);
        expect(search.element.value).toBe('No matching invoice');
        expect(status.element.value).toBe('NEW');
        expect(size.element.value).toBe('50');
        expect(ledger.text()).toContain('No invoices match these filters.');
        await search.setValue('Original evidence');
        expect(ledger.get(`[data-finance-invoice="${invoice.id}"]`).isVisible()).toBe(true);
        expect(mounted.request).not.toHaveBeenCalled();
    });

    it.each([
        {admin: false, label: 'personal pool descriptions', needle: 'Saved source keyword'},
        {admin: true, label: 'organizer applied covered names', needle: 'Covered person keyword'},
    ])('searches $label from the admitted saved projection', async ({admin, needle}) => {
        const mounted = await mountFrontendEvent(FinanceShares, async () => json(snapshot), {
            shares: [{...share, coveredNames: ['Covered person keyword']},
            ...(admin ? [{...share, id: '999', payerName: 'Another payer', coveredNames: [], notes: []}] : [])], admin,
            pools: [{id: poolId, description: 'Saved source keyword'}],
        });
        cleanups.push(mounted.dispose);
        await mounted.wrapper.get('input[type="search"]').setValue(needle);
        expect(mounted.wrapper.find(`[data-finance-share="${share.id}"]`).exists()).toBe(true);
        if (admin) {
            expect(mounted.wrapper.findAll('[data-finance-share]')).toHaveLength(1);
            expect(mounted.wrapper.get('[data-finance-payer-count]').text()).toBe('2 payers');
        }
        await mounted.wrapper.get('input[type="search"]').setValue('No saved match');
        expect(mounted.wrapper.find(`[data-finance-share="${share.id}"]`).exists()).toBe(false);
        if (admin) expect(mounted.wrapper.get('[data-finance-payer-count]').text()).toBe('2 payers');
        expect(mounted.request).not.toHaveBeenCalled();
    });

    it('preserves native amount spelling through change, blur, rejection and later render while submitting its numeric value', async () => {
        const mounted = await mountFrontendEvent(FinanceSubmission, async () => json(snapshot), {
            eventId, pools: [pool], active: true, refresh: vi.fn(async () => {}),
        });
        cleanups.push(mounted.dispose);
        const upload = vi.spyOn(mounted.context.api, 'uploadJson').mockImplementation(async (_operation, _path, form) => {
            expect(JSON.parse(form.get('data') as string)).toEqual({amount: '13.5', description: 'Changed before submission'});
            throw new ApiFailure(400, null, null, 'Rejected proof', true);
        });
        const {file, chooser} = await fillInvoice(mounted.wrapper);
        const amount = mounted.wrapper.get<HTMLInputElement>('input[name="amount"]');
        await amount.setValue('013.50');
        await amount.trigger('change');
        await amount.trigger('blur');
        expect(amount.element.value).toBe('013.50');
        await mounted.wrapper.get('input[name="description"]').setValue('Changed before submission');
        expect(amount.element.value).toBe('013.50');
        await mounted.wrapper.get('form').trigger('submit'); await flushPromises();
        expect(upload).toHaveBeenCalledTimes(1);
        expect(amount.element.value).toBe('013.50');
        expect(chooser.files?.[0]).toBe(file);
        await mounted.wrapper.get('input[name="description"]').setValue('Changed after rejection');
        expect(amount.element.value).toBe('013.50');
    });

    it('retains the live invoice draft after new-language delivery and releases it on a validated finance denial', async () => {
        let mode: TestFrontendFinanceMode = 'held';
        const delayed: Array<TestVoidCallback> = [];
        const localized = {...snapshot, pools: [{...pool, description: 'Localized saved costs'}]};
        const mounted = await mountFinance(async req => {
            if (new URL(req.url).pathname === '/api/v1/locale') return json({...createFrontendEventSession(), locale: 'de'});
            if (req.headers.get('X-Surveyor-Locale') !== 'de') return json(snapshot);
            if (mode === 'denied') return new Response(JSON.stringify({type: 'about:blank', title: 'Forbidden', status: 403,
                detail: 'Not allowed', code: 'FORBIDDEN', messageKey: 'api:errors.FORBIDDEN', params: {}, requestId: 'finance-denial'}),
                {status: 403, headers: {'Content-Type': 'application/problem+json', 'X-Surveyor-Context': createFrontendEventSession().context}});
            if (mode === 'saved') return json(localized);
            return new Promise<Response>(resolve => delayed.push(() => resolve(json(localized))));
        });
        const {wrapper, context} = mounted;
        await button(wrapper, 'Invoice pools & payments').trigger('click');
        await button(wrapper, 'Submit an invoice & history').trigger('click');
        const {file, chooser} = await fillInvoice(wrapper);
        await wrapper.get('input[name="amount"]').setValue('12.340');
        const form = wrapper.get('form').element;
        const switching = context.changeLocale('de');
        await vi.waitFor(() => expect(delayed.length).toBeGreaterThan(0));
        mode = 'saved';
        for (const finish of delayed.splice(0)) finish();
        await switching;
        await vi.waitFor(() => expect(context.queryClient.isFetching()).toBe(0));
        await flushPromises();
        expect(wrapper.get('form').element).toBe(form);
        expect(wrapper.get<HTMLInputElement>('input[name="amount"]').element.value).toBe('12.340');
        expect(chooser.files?.[0]).toBe(file);
        expect(wrapper.get('form button[type="submit"]').attributes('disabled')).toBeUndefined();
        mode = 'denied';
        await wrapper.get(`button[aria-label="${context.messages.value.t('common.refresh')}"]`).trigger('click');
        await vi.waitFor(() => expect(context.queryClient.isFetching()).toBe(0));
        await flushPromises();
        expect(wrapper.find('[data-finance-submission]').exists()).toBe(false);
        expect(chooser.isConnected).toBe(false);
    });

    it('keeps the exact invoice File and lexical draft through delayed and failed locale reads, prolonged outage and explicit cache retirement', async () => {
        let localeDelivery: TestFrontendFinanceLocaleDelivery = 'held';
        const delayed: Array<TestVoidCallback> = [];
        const unavailable = () => new Response(JSON.stringify({type: 'about:blank', title: 'Unavailable', status: 503,
            detail: 'Temporarily unavailable', requestId: 'locale-read-failure'}), {status: 503,
            headers: {'Content-Type': 'application/problem+json', 'Retry-After': '600', 'X-Surveyor-Context': createFrontendEventSession().context}});
        const mounted = await mountFinance(async req => {
            if (new URL(req.url).pathname === '/api/v1/locale') return json({...createFrontendEventSession(), locale: 'de'});
            if (req.headers.get('X-Surveyor-Locale') === 'de') {
                if (localeDelivery === 'unavailable') return unavailable();
                return new Promise<Response>(resolve => delayed.push(() => resolve(unavailable())));
            }
            return json(snapshot);
        });
        const {wrapper, context, request} = mounted;
        await button(wrapper, 'Invoice pools & payments').trigger('click');
        await button(wrapper, 'Submit an invoice & history').trigger('click');
        const {file, chooser} = await fillInvoice(wrapper);
        await wrapper.get('input[name="amount"]').setValue('12.340');
        const form = wrapper.get('form').element;
        const switching = context.changeLocale('de');
        await vi.waitFor(() => expect(delayed.length).toBeGreaterThan(0));
        await flushPromises();
        expect(wrapper.get('form').element).toBe(form);
        expect(wrapper.get<HTMLInputElement>('input[name="proof"]').element).toBe(chooser);
        expect(chooser.files?.[0]).toBe(file);
        expect(wrapper.get<HTMLInputElement>('input[name="amount"]').element.value).toBe('12.340');
        expect(wrapper.get('form button[type="submit"]').attributes('disabled')).toBeDefined();

        const previousKey = [...eventKeys.finance(context.session.value?.context, eventId), 'en'];
        const lastUpdatedAt = context.queryClient.getQueryState(previousKey)?.dataUpdatedAt;
        expect(lastUpdatedAt).toBeGreaterThan(0);
        expect(wrapper.text()).toContain(context.messages.value.t('finance.choosePool'));

        localeDelivery = 'unavailable';
        for (const finish of delayed.splice(0)) finish();
        await switching;
        await vi.waitFor(() => expect(context.queryClient.isFetching()).toBe(0));
        await flushPromises();
        expect(wrapper.get('form').element).toBe(form);
        expect(chooser.files?.[0]).toBe(file);
        expect(wrapper.get<HTMLInputElement>('input[name="amount"]').element.value).toBe('12.340');
        expect(wrapper.get<HTMLInputElement>('input[name="description"]').element.value).toBe('Retained receipt');
        expect(wrapper.get('form button[type="submit"]').attributes('disabled')).toBeDefined();
        expect(wrapper.findAllComponents(StatusNotice).some(notice => notice.props('lastUpdatedAt') === lastUpdatedAt)).toBe(true);

        // A prolonged outage may outlast inactive-query GC. The disabled cache
        // lease retains this same Query/File without issuing another GET.
        context.visible.value = false;
        await flushPromises();
        const reads = request.mock.calls.length;
        vi.useFakeTimers();
        await vi.advanceTimersByTimeAsync(61_000);
        expect(request).toHaveBeenCalledTimes(reads);
        expect(wrapper.get('form').element).toBe(form);
        expect(chooser.files?.[0]).toBe(file);
        expect(context.queryClient.getQueryData(previousKey)).toEqual(snapshot);

        // Actual authority eviction is different from GC: its registered Query
        // removal must immediately retire the fallback and mounted private draft.
        context.queryClient.removeQueries({queryKey: previousKey, exact: true});
        await flushPromises();
        expect(wrapper.find('[data-finance-submission]').exists()).toBe(false);
        expect(chooser.isConnected).toBe(false);
    });

    it('keeps whole coverage groups searchable beyond the six-name preview without sending a mutation', async () => {
        const beneficiaries = Array.from({length: 8}, (_, index) => ({id: String(index + 10), name: `Covered ${index + 1}`}));
        const mounted = await mountFrontendEvent(FinanceCoverage, async () => json(snapshot), {
            groups: [{payerId: '7', payerName: 'Saved payer', beneficiaries}], known: true, registrationId: '7',
        });
        cleanups.push(mounted.dispose);
        expect(mounted.wrapper.findAll('.coverage-name-chip')).toHaveLength(6);
        await button(mounted.wrapper, 'Show all 8').trigger('click');
        expect(mounted.wrapper.findAll('.coverage-name-chip')).toHaveLength(8);
        await mounted.wrapper.get('select').setValue('25');
        expect(mounted.wrapper.findAll('.coverage-name-chip')).toHaveLength(8);
        await mounted.wrapper.get('input[type="search"]').setValue('Covered 8');
        expect(mounted.wrapper.findAll('.coverage-name-chip')).toHaveLength(1);
        expect(mounted.wrapper.find('.coverage-name-chip').text()).toBe('Covered 8');
        expect(mounted.wrapper.text()).toContain('Saved payer');
        expect(mounted.request).not.toHaveBeenCalled();
    });

    it.each([
        {admin: false, savedStale: true, locale: 'en', showsWarning: true},
        {admin: false, savedStale: true, locale: 'de', showsWarning: true},
        {admin: false, savedStale: false, locale: 'en', showsWarning: false},
        {admin: true, savedStale: true, locale: 'en', showsWarning: false},
        {admin: true, savedStale: false, locale: 'en', showsWarning: false},
    ] as const)('preserves native audience context in a protected breakdown (admin=$admin, stale=$savedStale, locale=$locale)', async ({admin, savedStale, locale, showsWarning}) => {
        const historyDescription = 'Retained settlement explanation';
        const saved = {...breakdown, needsRecalculation: savedStale,
            settledShareNotice: {label: 'Retained settlement', description: historyDescription}};
        const mounted = await mountFrontendEvent(FinanceBreakdown, async request => {
            const url = new URL(request.url);
            expect(request.method).toBe('GET');
            expect(url.pathname).toBe(`/api/v1/events/${eventId}/finance/pools/${poolId}/shares/${share.id}`);
            expect(url.searchParams.get('audience')).toBe(admin ? 'organizer' : 'participant');
            return json(saved);
        }, {eventId, share: {...share, needsRecalculation: !savedStale}, admin});
        cleanups.push(mounted.dispose);
        // Supply the selected locale as fixture state; only the same protected
        // explanation GET may repeat for its independently localized cache key.
        if (locale === 'de') mounted.context.locale.value = 'de';
        await vi.waitFor(() => expect(mounted.context.queryClient.isFetching()).toBe(0));
        await flushPromises();
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        expect.soft(dialog.get('.modal-title').text()).toBe(locale === 'de'
            ? 'Anteilsaufschlüsselung · Deine Poolanteile'
            : `Share breakdown · ${admin ? pool.name : 'Your pool shares'}`);
        expect(dialog.get('h3.fs-6').text()).toBe(admin ? share.payerName : share.poolName);
        const warning = locale === 'de'
            ? 'Neuberechnung erforderlich. Diese Beträge und Berechnungsgrundlagen stammen aus der gespeicherten Berechnung.'
            : 'Recalculation required. These amounts and calculation inputs are from the saved calculation.';
        expect(dialog.findAll('p.text-warning').map(paragraph => paragraph.text())).toEqual(showsWarning
            ? [warning, historyDescription] : [historyDescription]);
        expect(dialog.get('.invoice-share-breakdown').text()).toContain('Calculated balance');
        expect(dialog.text()).toContain('<Saved note>');
        expect(mounted.request).toHaveBeenCalledTimes(locale === 'de' ? 2 : 1);
    });

    it('reads one personal projection, retains full history evidence and lazily reads only the selected saved share', async () => {
        let current = structuredClone(snapshot);
        const {wrapper, request} = await mountFinance(async req => json(new URL(req.url).pathname.includes('/shares/') ? breakdown : current));
        expect(request.mock.calls.filter(([req]) => new URL((req as Request).url).pathname.includes('/shares/'))).toHaveLength(0);
        expect(request.mock.calls.some(([req]) => new URL((req as Request).url).pathname.endsWith('/organizer'))).toBe(false);
        await button(wrapper, 'Invoice pools & payments').trigger('click');
        await button(wrapper, 'Submit an invoice & history').trigger('click');
        expect(wrapper.text()).toContain('<Original evidence>');
        expect(wrapper.find('[data-finance-history] script').exists()).toBe(false);
        expect(wrapper.get('a[href="/api/proof-output"]').attributes('target')).toBe('_blank');
        await button(wrapper, 'View breakdown').trigger('click'); await flushPromises();
        expect(request.mock.calls.filter(([req]) => new URL((req as Request).url).pathname.includes('/shares/'))).toHaveLength(1);
        expect(document.body.textContent).toContain('<Saved participant>');
        const explanation = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        expect(explanation.get('p.text-warning').text()).toBe('Recalculation required. These amounts and calculation inputs are from the saved calculation.');
        // Read-only selection follows the current admitted row after refresh,
        // while the explanation itself participates in explicit Refresh.
        current = {...current, shares: [{...share, poolName: 'Renamed saved pool'}]};
        await wrapper.get('button[aria-label="Refresh"]').trigger('click');
        await flushPromises();
        expect(document.body.textContent).toContain('Renamed saved pool');
        expect(request.mock.calls.filter(([req]) => new URL((req as Request).url).pathname.includes('/shares/'))).toHaveLength(2);
    });

    it('pages 180 personal pools without changing saved status and opens only one lazy concrete breakdown', async () => {
        const pools = Array.from({length: 180}, (_, index) => ({...pool,
            id: `22222222-2222-4222-8222-${String(index + 1).padStart(12, '0')}`,
            name: `Pool ${String(index).padStart(3, '0')}`, status: 'CLOSED' as const, canSubmit: false}));
        const shares: components['schemas']['FinanceShare'][] = pools.map((savedPool, index) => ({...share,
            id: String(index + 1), poolId: savedPool.id, poolName: savedPool.name, payerName: 'Returning participant',
            amount: (((index + 1) / 100) * (index % 3 === 1 ? -1 : 1)).toFixed(2),
            isPaid: index % 3 === 2, status: index % 3 === 2 ? 'settled' : index % 3 === 1 ? 'refund' : 'due',
            statusLabel: index % 3 === 2 ? 'Paid' : index % 3 === 1 ? 'Refund due' : 'Payment due',
            needsRecalculation: false, notes: [`Receipt ${String(index).padStart(3, '0')}`]}));
        const saved: components['schemas']['FinanceView'] = {...snapshot, pools, shares, invoices: []};
        const original = structuredClone(saved);
        const detail = {...breakdown, needsRecalculation: false, statusLabel: 'Paid', notes: ['Receipt 089'],
            components: [{key: 'shareAmount', label: 'Calculated balance', amount: '0.90'}],
            calculation: {title: 'Saved calculation', sections: [{key: 'balance', title: 'Calculated balance for Returning participant',
                    metrics: [{label: 'Calculated balance', value: '0.90'}]}]}};
        const {wrapper, request} = await mountFinance(async request => {
            const path = new URL(request.url).pathname;
            if (path.includes('/shares/')) {
                expect(path).toBe(`/api/v1/events/${eventId}/finance/pools/${pools[89]!.id}/shares/90`);
                return json(detail);
            }
            return json(saved);
        });
        await button(wrapper, 'Invoice pools & payments').trigger('click');
        const ledger = wrapper.get('[data-finance-shares]');
        expect(ledger.findAll('[data-finance-share]')).toHaveLength(25);
        expect(ledger.find('[data-finance-settle]').exists()).toBe(false);
        expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
        expect(wrapper.find('[data-calculation-display]').exists()).toBe(false);
        const initialReads = request.mock.calls.length;
        await ledger.get('select[id$="-size"]').setValue('100');
        expect(ledger.findAll('[data-finance-share]')).toHaveLength(100);
        await button(ledger, 'Next').trigger('click');
        expect(ledger.findAll('[data-finance-share]')).toHaveLength(80);
        expect(ledger.get('[role="status"]').text()).toBe('101–180 of 180');
        await ledger.get('select[id$="-status"]').setValue('due');
        expect(ledger.findAll('[data-finance-share]')).toHaveLength(60);
        await ledger.get('select[id$="-sort"]').setValue('amount-desc');
        expect(ledger.findAll('[data-finance-share]')[0]!.text()).toContain('1.78');
        await ledger.get('input[type="search"]').setValue('Pool 090');
        expect(ledger.findAll('[data-finance-share]')).toHaveLength(1);
        expect(ledger.get('[data-finance-share]').text()).toContain('Pool 090');
        await ledger.get('select[id$="-status"]').setValue('');
        await ledger.get('input[type="search"]').setValue('Receipt 089');
        expect(ledger.findAll('[data-finance-share]')).toHaveLength(1);
        expect(ledger.get('[data-finance-share] .badge').text()).toBe('Paid');
        expect(request).toHaveBeenCalledTimes(initialReads);
        await button(ledger, 'View breakdown').trigger('click');
        await flushPromises();
        expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        expect(dialog.text()).toContain('Calculated balance for Returning participant');
        expect(dialog.text()).not.toContain('Participant A');
        expect(dialog.findAll('[data-calculation-display]')).toHaveLength(1);
        expect(request).toHaveBeenCalledTimes(initialReads + 1);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
        expect(saved).toEqual(original);
    });

    it.each(['section', 'ledger'] as const)('keeps only %s Refresh pending through its selected breakdown read and rejects overlap', async source => {
        let holdBreakdown = false;
        let finishBreakdown: (TestVoidCallback) | undefined;
        let sectionReads = 0;
        const {wrapper} = await mountFinance(async request => {
            if (new URL(request.url).pathname.includes('/shares/')) {
                if (holdBreakdown) return new Promise<Response>(resolve => { finishBreakdown = () => resolve(json(breakdown)); });
                return json(breakdown);
            }
            sectionReads++;
            return json(snapshot);
        });
        await button(wrapper, 'Invoice pools & payments').trigger('click');
        await button(wrapper, 'Submit an invoice & history').trigger('click');
        await button(wrapper, 'View breakdown').trigger('click');
        await flushPromises();
        const refresh = wrapper.get<HTMLButtonElement>('button[aria-label="Refresh"]');
        const ledgerRefresh = wrapper.get<HTMLButtonElement>('[data-finance-ledger-refresh]');
        holdBreakdown = true;
        await (source === 'section' ? refresh : ledgerRefresh).trigger('click');
        await vi.waitFor(() => expect(finishBreakdown).toBeTypeOf('function'));
        try {
            // The section GET has already settled. Only the current saved
            // explanation remains in flight; no artificial command lease is used.
            expect(sectionReads).toBe(2);
            expect(refresh.element.disabled).toBe(true);
            expect(refresh.attributes('aria-busy')).toBe(source === 'section' ? 'true' : 'false');
            expect(ledgerRefresh.attributes('aria-busy')).toBe(source === 'ledger' ? 'true' : 'false');
            await (source === 'section' ? ledgerRefresh : refresh).trigger('click');
            await flushPromises();
            expect(sectionReads).toBe(2);
        } finally {
            finishBreakdown?.();
            await flushPromises();
        }
        expect(refresh.element.disabled).toBe(false);
        expect(refresh.attributes('aria-busy')).toBe('false');
        expect(sectionReads).toBe(2);
    });

    it('uses a distinct organizer projection with source totals and no participant submission or lifecycle commands', async () => {
        const organizer = {...snapshot, audience: 'organizer', registrationId: null,
            pools: [{...pool, status: 'CLOSED', canSubmit: false,
                summary: {primary: [{key: 'totalAmount', label: 'Invoice costs', amount: '20.00'}], details: [], saved: []}}],
            invoices: [{...invoice, organizerRecorded: true, participantName: null, recordedByName: 'Recorder', proofUrl: null, proofOriginalName: null}]} as components['schemas']['FinanceView'];
        const {wrapper, request} = await mountFinance(async () => json(organizer), true);
        expect(new URL((request.mock.calls[0]![0] as Request).url).pathname).toBe(`/api/v1/events/${eventId}/finance/organizer`);
        await wrapper.get('[data-finance-pool] .accordion-button').trigger('click');
        expect(wrapper.text()).toContain('Invoice costs');
        expect(wrapper.text()).toContain('Pool expense');
        expect(wrapper.text()).toContain('Recorded by Recorder');
        expect(wrapper.get('[data-finance-shares]').text()).toContain('Payment status describes the payer named in each row. The calculated balance stays visible after payment or refund.');
        expect(wrapper.find('[data-finance-submission]').exists()).toBe(false);
        expect(wrapper.findAll('button').some(item => item.text().trim() === 'Retract')).toBe(false);
        expect(wrapper.find('a[href$="/admin#invoicePoolAccordion"]').exists()).toBe(false);
        expect(wrapper.find('[data-finance-pool-outputs]').exists()).toBe(true);
        expect(wrapper.findAll('button').some(item => item.text().trim() === 'Recalculate pool')).toBe(true);
    });

    it.each([
        {poolStatus: 'CLOSED', invoiceStatus: 'APPROVED', open: false},
        {poolStatus: 'CLOSED', invoiceStatus: 'NEW', open: true},
        {poolStatus: 'OPEN', invoiceStatus: 'APPROVED', open: true},
    ] as const)('retains native invoice disclosure admission and a reader-open ledger through Refresh ($poolStatus/$invoiceStatus)', async ({poolStatus, invoiceStatus, open}) => {
        const organizer: components['schemas']['FinanceView'] = {...snapshot, audience: 'organizer', registrationId: null,
            pools: [{...pool, status: poolStatus, canSubmit: false}], invoices: [{...invoice, status: invoiceStatus}]};
        const {wrapper, request} = await mountFinance(async () => json(organizer), true);
        await wrapper.get('[data-finance-pool] .accordion-button').trigger('click');
        const disclosure = wrapper.get<HTMLDetailsElement>('[data-finance-invoice-disclosure]');
        expect(disclosure.element.open).toBe(open);
        expect(disclosure.get('summary').text()).toBe(invoiceStatus === 'NEW' ? 'Invoices (1) · 1 awaiting review' : 'Invoices (1)');

        // Opening the native disclosure must not recreate its ledger or discard
        // its controls when the shared read replaces the saved snapshot.
        disclosure.element.open = true;
        const ledger = disclosure.get('[data-finance-history]');
        const search = ledger.get<HTMLInputElement>('input[type="search"]');
        await search.setValue('Original evidence');
        await ledger.get('[data-finance-ledger-refresh]').trigger('click');
        await flushPromises();
        expect(disclosure.element.open).toBe(true);
        expect(disclosure.get('[data-finance-history]').element).toBe(ledger.element);
        expect(search.element.value).toBe('Original evidence');
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it('keeps complete persistent pending-change guidance and associates PDF outputs with saved shares', async () => {
        const organizer: components['schemas']['FinanceView'] = {...snapshot, audience: 'organizer', registrationId: null,
            pools: [{...pool, status: 'CLOSED', canSubmit: false, needsRecalculation: true, hasPendingTakeovers: true}],
            invoices: [{...invoice, status: 'APPROVED'}]};
        const {wrapper, context, request} = await mountFinance(async () => json(organizer), true);
        const badge = wrapper.get('[data-finance-recalculation]');
        expect(badge.classes()).toContain('badge');
        expect(badge.classes()).toContain('bg-warning');
        expect(badge.text()).toBe('Recalculation required');
        await wrapper.get('[data-finance-pool] .accordion-button').trigger('click');
        const warnings = wrapper.findAll('[data-finance-pool] .status-notice.alert-warning');
        expect(warnings).toHaveLength(2);
        expect(warnings[0]!.text()).toContain(context.messages.value.t('finance.savedChangesHaveNotBeenAppliedToTheShares').trim());
        expect(warnings[1]!.text()).toContain(context.messages.value.t('finance.takeoverChangesPendingIndicator'));
        expect(warnings[1]!.text()).toContain(context.messages.value.t('finance.takeoverChangesPendingDescription'));
        expect(warnings.every(warning => warning.attributes('role') === 'status' && !warning.find('.btn-close').exists())).toBe(true);
        const coverage = wrapper.get('[data-finance-pool-coverage]');
        const carryForward = context.messages.value.t('finance.theseSavedTakeoversApplyAfterRecalculationPreviousShareNotes');
        expect(coverage.get('[data-finance-coverage-kind="pending"]').text()).toContain(carryForward);
        expect(coverage.get('[data-finance-coverage-kind="applied"]').text()).not.toContain(carryForward);
        expect(coverage.findAll('p').filter(paragraph => paragraph.text() === carryForward)).toHaveLength(1);

        // Both variants remain direct full-ledger downloads beside the saved
        // shares heading, independent of filtering and calculation commands.
        const heading = wrapper.get('[data-finance-shares-heading]');
        expect(heading.text()).toContain('Calculated shares');
        const exports = heading.findAll('a[download]');
        expect(exports.map(link => link.attributes('href'))).toEqual([
            `/event/${eventId}/export/invoice-pools/${poolId}/shares`,
            `/event/${eventId}/export/invoice-pools/${poolId}/shares?example=false`,
        ]);
        expect(exports.map(link => link.attributes('aria-label'))).toEqual([
            'Export shares for <Saved pool> as PDF with example calculation',
            'Export shares for <Saved pool> as PDF without example calculation',
        ]);
        expect(wrapper.get('[data-finance-pool-outputs]').find('a[download]').exists()).toBe(false);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it('reveals the same closed-pool invoice ledger after a confirmed organizer expense', async () => {
        let saved = false;
        const organizer: components['schemas']['FinanceView'] = {...snapshot, audience: 'organizer', registrationId: null,
            pools: [{...pool, status: 'CLOSED', canSubmit: false}], invoices: [{...invoice, status: 'APPROVED'}]};
        const {wrapper, context, request} = await mountFinance(async () => json({...organizer, invoices: saved
                ? [...organizer.invoices, {...invoice, id: '13', status: 'APPROVED', organizerRecorded: true}]
                : organizer.invoices}), true);
        // XHR upload delivery has its own transport tests. This presentation
        // scenario retains the real form, command and following admitted GET.
        const upload = vi.spyOn(context.api, 'uploadJson').mockImplementation(async (operation, path) => {
            expect(operation).toBe('recordEventOrganizerInvoice');
            expect(path).toBe(`/events/${eventId}/finance/pools/${poolId}/invoices/organizer`);
            saved = true;
            return {changed: true};
        });
        await wrapper.get('[data-finance-pool] .accordion-button').trigger('click');
        const disclosure = wrapper.get<HTMLDetailsElement>('[data-finance-invoice-disclosure]');
        const ledger = disclosure.get('[data-finance-history]').element;
        expect(disclosure.element.open).toBe(false);
        await button(wrapper, 'Add invoice / amount').trigger('click');
        const dialog = new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!);
        await dialog.get('input[name="amount"]').setValue('10.00');
        await dialog.get('textarea[name="description"]').setValue('New organizer expense');
        const form = dialog.get<HTMLFormElement>('form[data-finance-organizer-invoice]');
        vi.spyOn(form.element, 'reportValidity').mockReturnValue(true);
        await form.trigger('submit');
        await flushPromises();
        expect(saved).toBe(true);
        expect(disclosure.element.open).toBe(true);
        expect(disclosure.get('[data-finance-history]').element).toBe(ledger);
        expect(disclosure.get('summary').text()).toBe('Invoices (2)');
        expect(disclosure.find('[data-finance-invoice="13"]').exists()).toBe(true);
        expect(upload).toHaveBeenCalledTimes(1);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it.each([
        {previous: undefined, expected: false},
        {previous: '0.00', expected: true},
        {previous: '-5.00', expected: true},
    ])('uses saved component presence for prior-settlement context, including net-zero credits ($previous)', async ({previous, expected}) => {
        const organizer: components['schemas']['FinanceView'] = {...snapshot, audience: 'organizer', registrationId: null,
            pools: [{...pool, status: 'CLOSED', canSubmit: false, needsRecalculation: true,
                summary: {primary: [], details: [], saved: previous === undefined ? []
                        : [{key: 'paymentCreditAmount', label: 'Previously settled', amount: previous}]}}]};
        const {wrapper, context, request} = await mountFinance(async () => json(organizer), true);
        await wrapper.get('[data-finance-pool] .accordion-button').trigger('click');
        const settlement = wrapper.get('[data-finance-settlement-context]');
        expect(settlement.get('h4').text()).toBe('Shares & settlement');
        expect(settlement.get('p.text-warning').text()).toBe(context.messages.value.t('finance.recalculationRequiredTheseAreThePreviousCalculatedAmountsYou'));
        const priorContext = context.messages.value.t('finance.previouslySettledRecordsPaymentsReceivedPositiveOrRefundsPaid');
        // A saved summary can retain this component when opposite payer credits
        // cancel. Neither that net amount nor a negative balance selects it.
        expect(settlement.text().includes(priorContext)).toBe(expected);
        expect(settlement.find('[data-finance-shares]').exists()).toBe(true);
        expect(request.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
    });

    it('explains a closed pool with no generated shares without inventing a ledger or PDF output', async () => {
        const organizer: components['schemas']['FinanceView'] = {...snapshot, audience: 'organizer', registrationId: null,
            pools: [{...pool, status: 'CLOSED', canSubmit: false}], shares: []};
        const {wrapper} = await mountFinance(async () => json(organizer), true);
        await wrapper.get('[data-finance-pool] .accordion-button').trigger('click');
        const settlement = wrapper.get('[data-finance-settlement-context]');
        expect(settlement.text()).toBe('No participant shares were generated.');
        expect(settlement.find('[data-finance-shares]').exists()).toBe(false);
        expect(settlement.find('a[download]').exists()).toBe(false);
        expect(wrapper.find('[data-finance-pool-outputs]').exists()).toBe(true);
    });

    it.each([false, true])('keeps stale row labels personal while organizer context supplies its pool warning (admin=%s)', async admin => {
        const mounted = await mountFrontendEvent(FinanceShares, async () => json(snapshot), {shares: [share], admin});
        cleanups.push(mounted.dispose);
        const row = mounted.wrapper.get(`[data-finance-share="${share.id}"]`);
        expect(row.text().includes('Recalculation required')).toBe(!admin);
        expect(row.text()).toContain('Refund due');
        expect(mounted.request).not.toHaveBeenCalled();
    });

    it('keeps coverage editing in its named action cell and emits only the selected current payer', async () => {
        const mounted = await mountFrontendEvent(FinanceCoverage, async () => json(snapshot), {
            groups: [{payerId: '7', payerName: 'Saved payer', beneficiaries: [{id: '8', name: 'Covered person'}]}],
            known: true, editable: true,
        });
        cleanups.push(mounted.dispose);
        expect(mounted.wrapper.findAll('thead th').map(cell => cell.text())).toEqual(['Payer', 'Covered participants', 'Actions']);
        const row = mounted.wrapper.get('[data-finance-coverage-payer="7"]');
        const action = row.get('td[data-label="Actions"] button');
        expect(row.get('th').find('button').exists()).toBe(false);
        expect(action.attributes('aria-label')).toBe('Edit takeovers for Saved payer');
        await action.trigger('click');
        expect(mounted.wrapper.emitted('edit')).toEqual([['7']]);

        await mounted.wrapper.setProps({disabled: true});
        expect((action.element as HTMLButtonElement).disabled).toBe(true);
        await action.trigger('click');
        expect(mounted.wrapper.emitted('edit')).toHaveLength(1);
        await mounted.wrapper.setProps({editable: false});
        expect(mounted.wrapper.findAll('thead th').map(cell => cell.text())).toEqual(['Payer', 'Covered participants']);
        expect(row.find('td[data-label="Actions"]').exists()).toBe(false);
        expect(mounted.request).not.toHaveBeenCalled();
    });

    it('captures reviewed retraction revision and preserves confirmed lifecycle outcome through failed refresh', async () => {
        let readCount = 0;
        const {wrapper, request} = await mountFinance(async req => {
            if (req.method === 'POST') {
                expect(new URL(req.url).pathname).toBe(`/api/v1/events/${eventId}/finance/pools/${poolId}/invoices/12/retract`);
                expect(await req.json()).toEqual({confirmed: true, expectedRevision: 7});
                return json({changed: true});
            }
            if (++readCount > 1) throw new Error('saved read unavailable');
            return json(snapshot);
        });
        await button(wrapper, 'Invoice pools & payments').trigger('click');
        await button(wrapper, 'Submit an invoice & history').trigger('click');
        await button(wrapper, 'Retract').trigger('click'); await flushPromises();
        expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Invoice #12 · 10.00');
        const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(item => item.textContent?.trim() === 'Confirm retraction');
        expect(confirm).toBeDefined(); confirm!.click(); await flushPromises();
        await vi.waitFor(() => expect(document.body.textContent).toContain('Your change was saved, but the refreshed data could not be loaded.'), {timeout: 10000});
        expect(request.mock.calls.filter(([req]) => (req as Request).method === 'POST')).toHaveLength(1);
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    });

    it('separates upload progress from save and retains the exact draft/file after definite rejection', async () => {
        const refresh = vi.fn(async () => {});
        const mounted = await mountFrontendEvent(FinanceSubmission, async () => json(snapshot), {eventId, pools: [pool], active: true, refresh});
        cleanups.push(mounted.dispose);
        const upload = vi.spyOn(mounted.context.api, 'uploadJson');
        let reject: (TestValueConsumer<unknown>) | undefined;
        upload.mockImplementation(async (_operation, _path, _form, _validate, _scope, progress) => {
            progress(5, 10);
            return new Promise((_resolve, rejectPromise) => {reject = rejectPromise;});
        });
        const {file, chooser} = await fillInvoice(mounted.wrapper);
        await mounted.wrapper.get('form').trigger('submit');
        expect(mounted.wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('50');
        expect(button(mounted.wrapper, 'Submitting…').attributes('disabled')).toBeDefined();
        await mounted.wrapper.get('form').trigger('submit');
        expect(upload).toHaveBeenCalledTimes(1);
        reject!(new ApiFailure(400, null, null, 'Rejected fields', true)); await flushPromises();
        expect(mounted.wrapper.get<HTMLInputElement>('input[name="amount"]').element.value).toBe('12.34');
        expect(mounted.wrapper.get<HTMLInputElement>('input[name="description"]').element.value).toBe('Retained receipt');
        expect(mounted.wrapper.get<HTMLInputElement>('input[name="proof"]').element).toBe(chooser);
        expect(chooser.files?.[0]).toBe(file);
        expect(button(mounted.wrapper, 'Submit invoice').attributes('disabled')).toBeUndefined();
        expect(refresh).not.toHaveBeenCalled();
    });

    it('locks unknown submission until history inspection and explicit review, without replay', async () => {
        let holdRefresh = false;
        let finishRefresh: (TestVoidCallback) | undefined;
        const refresh = vi.fn(async () => {
            if (holdRefresh) await new Promise<void>(resolve => {finishRefresh = resolve;});
        });
        const mounted = await mountFrontendEvent(FinanceSubmission, async () => json(snapshot), {eventId, pools: [pool], active: true, refresh});
        cleanups.push(mounted.dispose);
        const upload = vi.spyOn(mounted.context.api, 'uploadJson').mockRejectedValue(new Error('Delivery lost'));
        const {chooser, file} = await fillInvoice(mounted.wrapper);
        await mounted.wrapper.get('form').trigger('submit'); await flushPromises();
        expect(button(mounted.wrapper, 'Submission unconfirmed').attributes('disabled')).toBeDefined();
        expect(chooser.files?.[0]).toBe(file);
        const replacementRefresh = vi.fn(refresh);
        await mounted.wrapper.setProps({refresh: replacementRefresh});
        await button(mounted.wrapper, 'Check invoice history').trigger('click'); await flushPromises();
        expect(replacementRefresh).toHaveBeenCalledOnce();
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(upload).toHaveBeenCalledTimes(1);
        expect(button(mounted.wrapper, 'Submission unconfirmed').attributes('disabled')).toBeDefined();
        holdRefresh = true;
        await button(mounted.wrapper, 'Check invoice history').trigger('click'); await flushPromises();
        try {
            const acknowledge = button(mounted.wrapper, 'I have checked the invoice history');
            expect(button(mounted.wrapper, 'Check invoice history').attributes('aria-busy')).toBe('true');
            expect(acknowledge.attributes('disabled')).toBeDefined();
            expect(acknowledge.attributes('aria-busy')).toBe('false');
            expect(acknowledge.find('.spinner-border').exists()).toBe(false);
        } finally {finishRefresh?.(); await flushPromises();}
        expect(refresh).toHaveBeenCalledTimes(2);
        await button(mounted.wrapper, 'I have checked the invoice history').trigger('click'); await flushPromises();
        expect(button(mounted.wrapper, 'Submit invoice').attributes('disabled')).toBeUndefined();
        expect(mounted.wrapper.get<HTMLInputElement>('input[name="amount"]').element.value).toBe('');
        expect(mounted.wrapper.get<HTMLSelectElement>('select[name="poolId"]').element.value).toBe(poolId);
        expect(upload).toHaveBeenCalledTimes(1);
    });

    it('releases completed inputs after confirmed save even if the following saved read fails', async () => {
        const refresh = vi.fn(async () => {throw new Error('Read failed after save');});
        const mounted = await mountFrontendEvent(FinanceSubmission, async () => json(snapshot), {eventId, pools: [pool], active: true, refresh});
        cleanups.push(mounted.dispose);
        const upload = vi.spyOn(mounted.context.api, 'uploadJson').mockResolvedValue({changed: true});
        await fillInvoice(mounted.wrapper);
        await mounted.wrapper.get('form').trigger('submit'); await flushPromises();
        expect(upload).toHaveBeenCalledTimes(1);
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(mounted.wrapper.get<HTMLInputElement>('input[name="amount"]').element.value).toBe('');
        expect(mounted.wrapper.get<HTMLInputElement>('input[name="description"]').element.value).toBe('');
        expect(mounted.wrapper.get<HTMLSelectElement>('select[name="poolId"]').element.value).toBe(poolId);
        expect(mounted.wrapper.text()).not.toContain('Submission unconfirmed');
    });
});
