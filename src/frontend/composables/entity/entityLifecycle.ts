/**
 * Shares explicit archive/restore, schedule pause/resume and permanent-removal journeys across Settings, Overview and Event children.
 * Features supply actual lifecycle operations, current saved state and command owners; this module
 * chooses established localized confirmation/success wording and keeps archive/automation distinct
 * from personal visibility and permanent deletion. Removal obtains whole-page draft consent, dispatches
 * DELETE once and hands a confirmed result to the common destination receipt. That
 * receipt recovers failed reads/navigation without repeating DELETE, while original discard consent
 * ends after the first settlement/delivery attempt rather than authorizing later departures indefinitely.
 */

import {onBeforeUnmount} from 'vue';
import type {Ref} from 'vue';
import {useRouter} from 'vue-router';
import type {LocalizationContext} from '../../../types/shared/LocalizationTypes';
import type {FrontendConfirmedNavigation, FrontendPlainMessageKey, FrontendRequestScope, FrontendVoidCallback} from '../../../types/browser/FrontendUiTypes';
import type {useCommand} from '../commands/command';
import type {EntityAutomationMessages, EntityLifecycleOperations, EntityRemovalRequest} from '../../../types/browser/FrontendEntityTypes';
import {useActionState, useFrontend} from '../../app/context';
import {overviewKeys} from '../../app/queries/queryKeys';
import {frontendOverviewPageEntry, frontendOverviewPath} from '../../../common/lib/frontendIdentity';

// These existing Event/Activity messages describe one shared schedule action.
// A feature may supply its established override without duplicating its policy.
const automationMessages: EntityAutomationMessages = {
    confirmResume: 'event.organizer.confirmResumeAutomation',
    pausedSuccess: 'event.organizer.automationPaused',
    resumedSuccess: 'event.organizer.automationResumed',
};

/**
 * Create archive/restore and optional automation handlers using the supplied feature API, existing command and live locale context.
 * Retain no additional reactive state, draft or query; each consumer keeps its current capability
 * and refresh dependencies. Confirmation wording is shared for matching journeys, with feature
 * overrides where required, while backend operations remain the lifecycle/schedule policy owners.
 */
export function createEntityLifecycle(api: EntityLifecycleOperations,
    command: Pick<ReturnType<typeof useCommand>, 'run'>,
    messages: Readonly<Ref<LocalizationContext>>) {

    /**
     * Confirm direct/inherited archive or restore for the supplied resource ID and current feature state.
     * An explicit confirmationKey wins; otherwise restore takes precedence and scheduled restoration
     * uses its established warning, while inherited archive uses independent-archive wording. Dispatch
     * the desired state once through the existing command/refresh and localized success key. Personal
     * visibility, permanent deletion and actual server archival/schedule effects remain separate owners.
     */
    async function archive(listId: string, restore: boolean, inherited: boolean | undefined,
        confirmationKey?: FrontendPlainMessageKey, hasAutomaticSchedule = false): Promise<void> {

        // Restore takes precedence over inherited archival, matching both existing
        // journeys. Read wording from the current locale at the user action boundary.
        // Independent schedules pause on restoration in the existing backend.
        // Every matching host supplies its admitted schedule presence here;
        // explicit feature wording (including Event's attached-entity warning) takes priority.
        const confirmation = confirmationKey ?? (restore
            ? hasAutomaticSchedule ? 'event.organizer.confirmRestoreScheduled' : 'packing.confirmRestore'
            : inherited === true ? 'packing.confirmArchiveIndependent' : 'packing.confirmArchive');
        if (!window.confirm(messages.value.t(confirmation))) return;

        // Keep this consumer's existing command lifetime and refresh callback.
        await command.run(changeArchive, true, false, {
            success: restore ? 'overview.restored' : 'overview.archived'});

        /**
         * Invoke the feature's archive operation with this gesture's captured resource ID, restore flag and command scope.
         * The surrounding shared command supplies dispatch/currentness, confirmation and saved refresh.
         * This adapter changes no local archive snapshot or permissions and preserves the API's returned
         * result/failure without starting another command or recovery path.
         */
        function changeArchive(scope: FrontendRequestScope) {
            return api.archive(listId, restore, scope);
        }
    }

    /**
     * Pause a supported schedule immediately or confirm before resuming it using the supplied/default feature labels.
     * Return without work when the feature has no automation operation; bind the actual API receiver
     * before passing it to the command. Current capabilities stay with callers and server policy;
     * lost delivery retains shared uncertainty instead of automatically repeating the desired-state write.
     */
    async function automate(id: string, paused: boolean,
        labels: EntityAutomationMessages = automationMessages): Promise<void> {
        const operation = api.automate;
        if (!operation) return;
        const changeAutomation = operation.bind(api);

        // Resuming may make an already expired resource eligible for archival.
        // Pausing has no corresponding confirmation in any current consumer.
        if (!paused && !window.confirm(messages.value.t(labels.confirmResume))) return;

        // Use the caller's existing command/feedback lifetime. A lost response
        // stays uncertain and recovery reads authority without replaying this write.
        await command.run(changeSchedule, true, false, {
            success: paused ? labels.pausedSuccess : labels.resumedSuccess,
        });

        /**
         * Call the bound feature automation operation with the selected resource ID, paused flag and captured command scope.
         * Preserve the actual API receiver and result/failure contract inside the consumer's existing
         * command lifetime. No local deadline/schedule projection is optimistically replaced, and this
         * adapter introduces neither a second dispatch owner nor an alternate server policy.
         */
        function changeSchedule(scope: FrontendRequestScope) {
            return changeAutomation(id, paused, scope);
        }
    }

    return {archive, automate};
}

/**
 * Create one permanent-removal action combining the feature's command admission and confirmed-destination capacity.
 * Obtain root draft consent before irreversible confirmation, retain it through DELETE settlement
 * and the first destination read/navigation attempt, then release it in finally. A confirmed write
 * uses the existing common destination receipt for read-only Retry, while rejected/unknown outcomes
 * retain their command semantics and unmount cannot prematurely release an admitted pending deletion.
 */
export function useEntityRemoval(command: Pick<ReturnType<typeof useCommand>, 'run' | 'departureBusy' | 'prepareDeparture' | 'pending' | 'outcome' | 'action'>,
    destination: FrontendConfirmedNavigation) {
    const context = useFrontend();
    const {messages} = context;
    const router = useRouter();

    // Show the same whole-page pending guard that would block before either native prompt.
    const action = useActionState({eligible: () => destination.available.value,
        blocked: () => command.action.disabled.value || command.departureBusy()});
    let releaseDeparture: FrontendVoidCallback | undefined;
    onBeforeUnmount(releaseUnconfirmedDeparture);

    /**
     * Attempt one supplied resource-removal request after action admission, whole-page departure consent and localized confirmation.
     * Cancel consent immediately if the native confirmation is declined. Capture actor/origin, execute
     * request.operation once without a duplicate success notice, then hand confirmed current deletion
     * to the admitted Overview or home destination. Return only this attempt's confirmed
     * current boolean; destination failure does not undo DELETE, and finally ends original draft approval.
     */
    async function remove(request: EntityRemovalRequest): Promise<boolean> {
        if (!action.isAvailable()) return false;
        const approval = command.prepareDeparture();
        if (!approval) return false;
        if (!window.confirm(messages.value.t(request.confirmation))) {
            approval();
            return false;
        }

        releaseDeparture = approval;
        const scope = context.capture();
        const origin = router.currentRoute.value.fullPath;
        try {

            // The confirmed destination owns the one common success receipt.
            // Keeping a second command notice would announce deletion twice when
            // Overview is already mounted and the destination does not unmount it.
            const confirmed = await command.run(deleteResource, false, false, {success: null});
            if (confirmed && context.isCurrent(scope)) {

                // Refresh the personal Overview only when the current actor can enter it.
                // Readers deleting through an Everyone grant can receive feedback on public home.
                const session = context.session.value;
                const overviewAvailable = session !== null && frontendOverviewPageEntry(session).kind === 'render';
                const readFamilies = overviewAvailable ? [overviewKeys.all(scope.context)] : [];

                // The write is already confirmed. A failed destination read
                // belongs to the existing delivery receipt, whose Retry repeats
                // only admitted reads/navigation and never this DELETE.
                await destination.navigate(overviewAvailable ? frontendOverviewPath : '/', scope, origin,
                    {kind: 'success', messageKey: request.success}, false, readFamilies);
            }

            // Report only this attempt, including when a previous command was confirmed.
            // The shared command still owns settlement and the destination owns delivery.
            return confirmed === true && context.isCurrent(scope);
        } finally {

            // The confirmed read/navigation receipt survives failed delivery,
            // but the original draft approval ends with this first attempt.
            // Retry or another departure must review the current mounted input.
            releaseApprovedDeparture();
        }

        /**
         * Await the request's actual DELETE operation under the command-provided scope, then return true as confirmation.
         * This explicit boolean lets removal distinguish the current attempt from previous outcomes.
         * API rejection/unknown delivery propagates to the existing command classifier; no retry, local
         * resource removal or read/navigation handoff occurs inside this adapter itself.
         */
        async function deleteResource(commandScope: FrontendRequestScope): Promise<boolean> {
            await request.operation(commandScope);
            return true;
        }
    }

    /**
     * Release and forget this removal's original root discard-consent handle when one exists.
     * Repeated cleanup is harmless after the handle is cleared. The confirmed destination receipt
     * may still retain read-only recovery; releasing consent does not clear that result, acknowledge
     * unknown DELETE delivery or discard any current mounted feature fields.
     */
    function releaseApprovedDeparture(): void {
        releaseDeparture?.();
        releaseDeparture = undefined;
    }

    /**
     * On component retirement, release original consent only when no DELETE is pending and the outcome is not confirmed.
     * A denial may unmount the view before settlement, so pending/confirmed work retains consent
     * until remove's first settlement/delivery finally path. This cleanup performs no write, cancels
     * no admitted operation and does not turn a retained confirmed result into a repeatable deletion.
     */
    function releaseUnconfirmedDeparture(): void {
        if (!command.pending.value && command.outcome.value?.confirmation !== 'confirmed') releaseApprovedDeparture();
    }

    return {action, remove};
}
