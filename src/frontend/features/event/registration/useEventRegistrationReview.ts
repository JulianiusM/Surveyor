/** Own the proposed attendance command between an explicit review and human confirmation. */

import type {EventRegistrationReviewCommandContract} from '../../../../types/shared/ApiSchemas';
import type {EventRegistrationReviewCapture} from '../../../../types/browser/FrontendEventTypes';
import type {FrontendAsyncOperation, FrontendValueGetter} from '../../../../types/browser/FrontendUiTypes';
import {computed, onBeforeUnmount, shallowRef, watch} from 'vue';
import {useFrontend} from '../../../app/context';
import type {useCommand} from '../../../composables/commands/command';
import {ApiFailure, ObsoleteRequestError} from '../../../app/transport/errors';
import {useEventApi} from '../api';

/** Read current consequences under the mounted command's recovery lifetime and provide one-use confirmation evidence. */
export function useEventRegistrationReview(eventId: FrontendValueGetter<string>, command: Pick<ReturnType<typeof useCommand>, 'recover'>,
    refreshOwnCancellation?: FrontendAsyncOperation) {
    const context = useFrontend();
    const api = useEventApi(context);
    const candidate = shallowRef<EventRegistrationReviewCapture>();
    let revision = 0;
    const current = computed(() => candidate.value?.eventId === eventId()
        && context.isCurrent(candidate.value.scope, true) ? candidate.value : undefined);
    watch([eventId, context.epoch, context.locale], clear, {flush: 'sync'});
    onBeforeUnmount(clear);

    /** Withdraw a previously delivered review and prevent any unfinished read from restoring it. */
    function clear(): void {
        revision++;
        candidate.value = undefined;
    }

    /** Read the caller's captured proposal and publish it only while the originating draft or row is current. */
    async function open(proposal: EventRegistrationReviewCommandContract, admitted: FrontendValueGetter<boolean>): Promise<void> {
        clear();
        const expectedRevision = revision;
        const id = eventId();

        /** Recheck actor, locale, Event and initiating action after the generated review returns. */
        async function readReview(scope: EventRegistrationReviewCapture['scope'], isCurrentRead: FrontendValueGetter<boolean>): Promise<void> {
            const ownsReview = () => revision === expectedRevision && eventId() === id && admitted()
                && isCurrentRead() && context.isCurrent(scope, true);
            try {
                const report = await api.reviewPreparedRegistration(id, proposal, scope);
                if (!ownsReview()) throw new ObsoleteRequestError();
                candidate.value = {eventId: id, command: proposal, report, scope};
            } catch (failure) {
                await readClosedCancellation(proposal, failure, ownsReview);
                throw failure;
            }
        }
        await command.recover(readReview);
    }

    /** Capture the current report once for the confirming click and retire its displayed acknowledgement immediately. */
    function take(): EventRegistrationReviewCapture | undefined {
        const result = current.value;
        clear();
        return result;
    }

    /** Send only the displayed review's explicit acknowledgement and matching command under the confirming scope. */
    async function confirm(review: EventRegistrationReviewCapture, scope: EventRegistrationReviewCapture['scope']) {
        const expectedRevision = revision;
        const ownsReview = () => revision === expectedRevision && context.isCurrent(review.scope, true) && review.eventId === eventId();
        if (!ownsReview()) throw new ObsoleteRequestError();
        const {reviewToken, prospectiveGroupIds} = review.report;
        try {
            return await api.confirmPreparedRegistration(review.eventId,
                {command: review.command, acknowledgement: {reviewToken, prospectiveGroupIds}}, scope);
        } catch (failure) {
            await readClosedCancellation(review.command, failure, ownsReview);
            throw failure;
        }
    }

    /** On the exact native cutoff denial, re-read the current ordinary Event for its blocked guidance. */
    async function readClosedCancellation(proposal: EventRegistrationReviewCommandContract, failure: unknown,
        isCurrent: FrontendValueGetter<boolean>): Promise<void> {
        if (!refreshOwnCancellation || proposal.kind !== 'cancel' || !(failure instanceof ApiFailure)
            || failure.problem?.code !== 'EVENT_CANCELLATION_CLOSED' || !isCurrent()) return;

        // A failed follow-up read must leave the original confirmed denial authoritative.
        await refreshOwnCancellation().catch(() => undefined);
    }

    return {current, open, take, confirm, clear};
}
