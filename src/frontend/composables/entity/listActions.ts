/**
 * Shares explicit membership, deletion, organizer-unassignment and Quick Add gestures for admitted list features.
 * Features provide their generated operations, current action context, live input collector/reset and
 * message identities. This owner consistently checks command availability, asks existing deletion
 * confirmation and retains the initiating control through command settlement and any confirmed reset.
 * The shared command remains the sole dispatch/actor/uncertainty owner; no list row, count, selected
 * profile or saved membership is optimistically copied or changed here.
 */

import {useFrontend} from '../../app/context';
import {listCapacityState} from '../../../common/lib/listCapacity';
import {sameUuid} from '../../../common/lib/uuid';
import type {Ref} from 'vue';
import type {FrontendListActionItem, FrontendListActionSource, FrontendListPendingControl} from '../../../types/browser/FrontendListTypes';
import type {FrontendPlainMessageKey, FrontendAsyncOperation, FrontendScopedOperation, FrontendValueGetter, FrontendVoidCallback} from '../../../types/browser/FrontendUiTypes';

/**
 * Retain the supplied initiating selection while awaiting its existing asynchronous operation and return that result.
 * Compare the actual assigned ref value because normal Vue refs may proxy an object. Finally
 * clear only if this same initiator is still selected, preserving a newer/retired gesture's state.
 * Rejections propagate after local cleanup; this helper owns presentation only and never replays work.
 */
export async function presentAction<Selection, Result>(selection: Ref<Selection | null>, intent: Selection,
    operation: FrontendAsyncOperation<Result>): Promise<Result> {
    selection.value = intent;

    // Normal refs may proxy an object; compare the actual assigned ref value.
    const initiator = selection.value;
    try {
        return await operation();
    } finally {
        if (selection.value === initiator) selection.value = null;
    }
}

/**
 * Create shared list membership/removal/Quick Add handlers from feature operations and live source getters.
 * Reuse the feature's command and pending-control ref instead of creating another dispatcher or
 * permission mirror. Features retain actual payload construction, eligibility and draft reset;
 * this owner preserves initiating-control lifetime and confirmed versus unknown-result semantics.
 */
export function useListActions(source: FrontendListActionSource) {
    const {messages} = useFrontend();

    /**
     * Run one supplied scoped list operation under the selected initiating control and feature success key.
     * reviewUnknown selects creation-like deliberate review, and optional confirmed runs only for a
     * truthy confirmed result returned by the command, including saved writes with failed refresh.
     * Invoke the synchronous reset before releasing presentation; rejection/uncertainty never clears a Quick Add draft,
     * and finally cleanup does not replay the operation or erase a newer initiating selection.
     */
    async function perform(control: FrontendListPendingControl,
        operation: FrontendScopedOperation, success: FrontendValueGetter<FrontendPlainMessageKey>,
        reviewUnknown = false, confirmed?: FrontendVoidCallback): Promise<void> {

        /**
         * Execute this gesture through the existing command with one follow-up read and its resolved success message.
         * Invoke the optional feature reset only for a truthy confirmed result; unknown, rejected and
         * obsolete results preserve input. This nested operation finishes confirmed reset before the
         * outer initiating-control lease ends and relies on command.run for captured authority and failures.
         */
        async function submitCommand(): Promise<void> {
            const result = await source.command.run(operation, true, reviewUnknown, {success: success()});

            // useCommand returns a confirmed result even after a failed follow-up
            // read. Rejection, uncertain delivery and actor retirement return none.
            if (result) confirmed?.();
        }
        await presentAction(source.pendingControl, control, submitCommand);
    }

    /**
     * Submit the selected row's desired inverse self-membership when current shared/feature action admission permits it.
     * Choose assignment/unassignment success wording from that admitted row and pass its ID/scope to
     * the feature operation. No membership count or local row is changed before saved refresh, and
     * server identity/capacity plus command rejection/uncertainty remain authoritative.
     */
    async function assign(item: FrontendListActionItem): Promise<void> {
        if (!source.command.action.isAvailable()) return;
        const list = source.current();
        if (!list?.capabilities?.selfAssign || list.blockedActions?.selfAssign) return;

        // An intent from an older row cannot reverse a later saved membership or take a now-unavailable place.
        const current = list.items.find(row => sameUuid(row.id, item.id));
        if (!current || current.selfAssigned !== item.selfAssigned) return;
        const assigned = !current.selfAssigned;
        if (assigned && (('requiredByAll' in current && current.requiredByAll)
            || listCapacityState(current.assignedCount, current.maxAssignees).full)) return;

        await perform({kind: 'assign', id: current.id},
            scope => source.assign(current.id, assigned, scope),
            () => assigned ? source.messages.assigned : source.messages.unassigned);
    }

    /**
     * Confirm deletion of the supplied admitted row ID before taking presentation ownership or dispatching.
     * A blocked action or cancelled localized native prompt leaves every control/draft untouched.
     * After approval use the feature remove operation and existing command refresh/outcome path;
     * this handler does not select another row, broaden permission or reset Quick Add input.
     */
    async function removeItem(item: Pick<FrontendListActionItem, 'id'>): Promise<void> {

        // A blocked sibling cannot open confirmation or overwrite the active
        // initiator. Canceling confirmation leaves every control and draft intact.
        if (!source.command.action.isAvailable()) return;
        const current = source.current()?.items.find(row => sameUuid(row.id, item.id));
        if (!current?.capabilities?.removeItem || current.blockedActions?.removeItem
            || !window.confirm(messages.value.t(source.messages.confirmDelete))) return;
        await perform({kind: 'delete', id: current.id}, scope => source.removeItem(current.id, scope), () => source.messages.deleted);
    }

    /**
     * Remove the supplied organizer assignment immediately through the feature's existing operation when available.
     * Retain that assignment's initiating control and common removal receipt without adding a new
     * confirmation or touching Quick Add input. Profile/resource/grant selection remains with the
     * feature/API, and a lost response follows the shared command's uncertainty recovery.
     */
    async function removeAssignment(assignmentId: string): Promise<void> {
        if (!source.command.action.isAvailable()) return;

        // Only a still-visible, independently allowed handle can initiate removal.
        const current = source.current()?.items.some(item => item.capabilities?.removeAssignments
            && item.assignees?.some(assignee => assignee.assignmentId === assignmentId));
        if (!current) return;
        await perform({kind: 'assignment', id: assignmentId},
            scope => source.removeAssignment(assignmentId, scope), () => 'common.removed');
    }

    /**
     * Invoke the feature's live Quick Add operation only after current shared/feature admission succeeds.
     * Use creation-like unknown-result review and reset the feature draft only for a confirmed truthy
     * result, before the initiating control retires. Title/description/capacity are collected inside
     * the existing scoped operation; rejected or unknown delivery preserves input and never replays creation.
     */
    async function addItem(): Promise<void> {
        if (!source.command.action.isAvailable()) return;
        const current = source.current();
        if (!current?.capabilities?.addItem || current.blockedActions?.addItem) return;

        // The feature reads its live title/description/capacity only inside the
        // existing command scope. Confirmation resets before the initiator retires.
        await perform({kind: 'add'}, source.addItem, () => 'common.added', true, source.resetItem);
    }

    return {assign, removeItem, removeAssignment, addItem};
}
