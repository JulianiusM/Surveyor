/** Owns selection, confirmation and recovery of the original source action shown in a permission review. */
import type {PermissionAccessRemedy, PermissionRemedyReviewSource} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionChangeReviewContract, NormalizedPermissionReviewRemedyContract,
    NormalizedPermissionReviewInvoiceRemedyContract} from '../../../types/shared/ApiSchemas';
import type {FrontendRecoveryRead} from '../../../types/browser/FrontendUiTypes';
import {ref, shallowRef, watch} from 'vue';
import {sameUuid} from '../../../common/lib/uuid';
import {useFrontend} from '../../app/context';
import {ObsoleteRequestError} from '../../app/transport/errors';
import type {useCommand} from '../commands/command';

/** Match the exact operation and resource and, for item operations, the actual item identity. */
function sameRemedy(option: NormalizedPermissionReviewRemedyContract, selected: PermissionAccessRemedy): boolean {
    return option.operation === selected.operation && option.resource.resourceType === selected.resource.resourceType
        && sameUuid(option.resource.resourceId, selected.resource.resourceId)
        && (!('itemId' in selected) || 'itemId' in option && sameUuid(option.itemId, selected.itemId));
}

/** Share original source-action commands without sharing or replacing the initiating host's draft. */
export function usePermissionRemedyReview(source: PermissionRemedyReviewSource, command: ReturnType<typeof useCommand>) {
    const context = useFrontend();
    const selected = shallowRef<PermissionAccessRemedy | null>(null);
    const uncertain = shallowRef<PermissionAccessRemedy | null>(null);
    const registration = shallowRef<NormalizedPermissionChangeReviewContract | null>(null);
    const present = ref<boolean | null>(null);
    watch([source.report, () => context.locale.value], clearSelection, {flush: 'sync'});

    /** Retire only a pending choice from the previous review, leaving unknown committed outcomes reviewable. */
    function clearSelection(): void { selected.value = null; registration.value = null; }

    /** True only for a presently wired native item or reviewed Event operation. */
    function usable(option: NormalizedPermissionReviewRemedyContract): option is PermissionAccessRemedy {
        const operations = source.operations();
        return Boolean(operations && ('itemId' in option || option.operation === 'event-cancel-registration' && operations.registration));
    }

    /** Let Finance preserve its own permission, review, and saved outcome ownership. */
    function openFinance(option: NormalizedPermissionReviewInvoiceRemedyContract): void {
        const report = source.report();
        const finance = source.operations()?.finance;
        if (source.blocked() || !report || !finance?.canOpenFinanceReview(option)) return;
        const scope = context.capture();
        finance.openFinanceReview(option, scope, () => {
            if (!context.isCurrent(scope, true) || !source.current() || source.report() !== report) return;
            source.invalidate();
            void source.refresh();
        });
    }

    /** Capture the exact qualified source; Event cancellation obtains its separate fresh review. */
    async function select(option: PermissionAccessRemedy): Promise<void> {
        const report = source.report();
        if (source.blocked() || !report || !usable(option)) return;
        const choice = {...option, resource: {...option.resource}};
        selected.value = choice;
        registration.value = null;
        const operations = source.operations()?.registration;
        if (choice.operation !== 'event-cancel-registration' || !operations) return;

        // A stale review or selection cannot publish an independently read confirmation.
        const renewal = command.errorRenewal.value;
        let ownsSelection = () => false;
        try {
            await command.recover(async (scope, ownsRead) => {

                // The original source choice and locale must still own both the response and its feedback.
                ownsSelection = () => ownsRead() && context.isCurrent(scope, true) && source.current()
                    && source.report() === report && selected.value === choice && source.operations()?.registration === operations;
                const value = await operations.review(choice, scope);
                if (ownsSelection()) registration.value = value;
            }, false);
        } catch (error) {
            if (ownsSelection() && command.errorRenewal.value === renewal && !(error instanceof ObsoleteRequestError)) {
                command.setReadError('state.loadFailed', error);
            }
        }
    }

    /** Confirm the selected source once, preserving the initiating draft and refreshing its consequences after success. */
    async function apply(): Promise<void> {
        const report = source.report();
        const remedy = selected.value;
        const operations = source.operations();
        const confirmed = registration.value;
        if (source.blocked() || !report || !remedy || !operations
            || remedy.operation === 'event-cancel-registration' && (!confirmed || !operations.registration)
            || !report.contributions.some(entry => entry.remedies.some(option => sameRemedy(option, remedy)))) return;

        // Retire the initiating comparison before the independent source command can change its effects.
        const scope = context.capture();
        clearSelection();
        source.invalidate();
        uncertain.value = remedy;
        present.value = null;
        source.beforeWrite?.();
        const result = await command.run(actor => remedy.operation === 'event-cancel-registration'
            ? operations.registration!.apply(remedy, {reviewToken: confirmed!.reviewToken, prospectiveGroupIds: confirmed!.prospectiveGroupIds}, actor)
            : operations.apply(remedy, actor), false, true);
        if (!command.uncertain.value) uncertain.value = null;
        if (result && source.current() && context.isCurrent(scope, true)) await source.refresh();
    }

    /** Inspect the exact current source following uncertain delivery without running the source action again. */
    const inspect: FrontendRecoveryRead = async (scope, ownsRead) => {
        const remedy = uncertain.value;
        const operations = source.operations();
        if (!remedy || !operations) throw new ObsoleteRequestError();
        const read = remedy.operation === 'event-cancel-registration'
            ? operations.registration?.inspect(remedy, scope) : operations.inspect(remedy, scope);
        if (!read) throw new ObsoleteRequestError();
        const value = await read;
        if (!ownsRead() || !source.current() || !context.isCurrent(scope, true) || uncertain.value !== remedy
            || source.operations() !== operations) throw new ObsoleteRequestError();
        present.value = value;
    };

    /** Release the inspected uncertainty without changing any initiating draft or saved relationship. */
    function release(): void { uncertain.value = null; present.value = null; }

    return {selected, uncertain, registration, present, usable, openFinance, select, apply, inspect, release, clearSelection,
        operations: source.operations};
}
