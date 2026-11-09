import {onBeforeUnmount} from 'vue';
import type {Ref} from 'vue';
import {useRouter} from 'vue-router';
import type {LocalizationContext} from '../../types/LocalizationTypes';
import type {
    FrontendConfirmedNavigation, FrontendPlainMessageKey, FrontendRequestScope, FrontendVoidCallback,
} from '../../types/FrontendUiTypes';
import type {useCommand} from './command';
import type {
    EntityAutomationMessages, EntityLifecycleOperations, EntityRemovalRequest,
} from '../../types/FrontendEntityTypes';
import {useActionState, useFrontend} from '../app/context';
import {overviewKeys} from '../app/queryKeys';
import {frontendOverviewPath} from '../../common/lib/frontendIdentity';

// These existing Event/Activity messages describe one shared schedule action.
// A feature may supply its established override without duplicating its policy.
const automationMessages: EntityAutomationMessages = {
    confirmResume: 'event.organizer.confirmResumeAutomation',
    pausedSuccess: 'event.organizer.automationPaused',
    resumedSuccess: 'event.organizer.automationResumed',
};

/** Share entity archive/restore action across Settings, Overview and Event children.
 * Existing command/API owners retain admission, refresh dependencies,
 * uncertainty and server authority; this owner adds no state or second command. */
export function createEntityLifecycle(api: EntityLifecycleOperations,
    command: Pick<ReturnType<typeof useCommand>, 'run'>,
    messages: Readonly<Ref<LocalizationContext>>) {

    /** Confirm the same direct/inherited lifecycle choice in every presentation.
     * The caller supplies its current resource state;
     * personal visibility and permanent deletion remain separate operations. */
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

        function changeArchive(scope: FrontendRequestScope) {
            return api.archive(listId, restore, scope);
        }
    }

    /** Pause immediately, or confirm before resuming an elapsed schedule. Feature
     * callers retain capability checks and the command's refresh dependencies;
     * the existing server operation remains the schedule's sole policy owner. */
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

        function changeSchedule(scope: FrontendRequestScope) {
            return changeAutomation(id, paused, scope);
        }
    }

    return {archive, automate};
}

/** Share permanent deletion across Settings, Overview and Event children. Consent
 * covers the irreversible write and its first delivery attempt; later departures
 * review current drafts, while confirmed Retry can only read/deliver, never write. */
export function useEntityRemoval(command: Pick<ReturnType<typeof useCommand>, 'run' | 'prepareDeparture' | 'pending' | 'outcome' | 'action'>,
    destination: FrontendConfirmedNavigation) {
    const context = useFrontend();
    const {messages} = context;
    const router = useRouter();

    // Receipt capacity is application-owned, while this action retains its
    // command's admission. Sibling drafts and other writes stay independent.
    const action = useActionState({eligible: () => destination.available.value,
        blocked: () => command.action.disabled.value});
    let releaseDeparture: FrontendVoidCallback | undefined;
    onBeforeUnmount(releaseUnconfirmedDeparture);

    /** Capture one feature intent only after every mounted draft permits leaving.
     * A canceled confirmation releases consent without changing any draft. */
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

                // Every deletion consumer returns to the actor's Overview. The
                // delivery owner installs its receipt synchronously, then marks
                // warm variants stale/cancels older reads under that lifetime.
                const readFamilies = [overviewKeys.all(scope.context)];

                // The write is already confirmed. A failed current Overview read
                // belongs to the existing delivery receipt, whose Retry repeats
                // only admitted reads/navigation and never this DELETE.
                await destination.navigate(frontendOverviewPath, scope, origin,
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

        async function deleteResource(commandScope: FrontendRequestScope): Promise<boolean> {
            await request.operation(commandScope);
            return true;
        }
    }

    function releaseApprovedDeparture(): void {
        releaseDeparture?.();
        releaseDeparture = undefined;
    }

    /** A denial can retire the view before DELETE settles. Its admitted command
     * keeps root consent until its first settlement/delivery attempt finishes. */
    function releaseUnconfirmedDeparture(): void {
        if (!command.pending.value && command.outcome.value?.confirmation !== 'confirmed') releaseApprovedDeparture();
    }

    return {action, remove};
}
