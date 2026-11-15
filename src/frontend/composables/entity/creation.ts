/**
 * Owns the common deliberate Create handoff for feature drafts after standalone creation admission is rechecked.
 * Features keep initialization, live field/file collection, local eligibility and destination selection.
 * This owner separates read-only admission Retry from submitting, fences preflight by actor/locale/visit,
 * collects once only after a current render decision and dispatches through the existing unknown-aware
 * command. Confirmed results mark submission complete before transferring only destination/success
 * identity to shared delivery, so failed lazy navigation cannot make Create available again. No
 * recovery path resubmits a write, clears a retained draft or silently reuses duplicate-read authority.
 */

import {computed, ref} from 'vue';
import {useRoute} from 'vue-router';
import type {FrontendCreationCollector, FrontendCreationOptions, FrontendCreationAdmissionPurpose} from '../../../types/browser/FrontendComponentTypes';
import {frontendDocumentUrl} from '../../../common/lib/frontendIdentity';
import {useActionState, useFrontend} from '../../app/context';
import {isReadDenial} from '../../app/transport/transport';
import {useCommand} from '../commands/command';
import {useReadRetry, useReadRetryAt} from '../commands/feedback';
import {useConfirmedNavigation} from '../navigation/pageEntry';

/**
 * Compose standalone creation admission, one-shot command and confirmed-destination delivery for the supplied feature options.
 * Use live dirty/eligible/read/navigation/destination callbacks without retaining another copy of
 * fields or selected bytes. Separate initiating Create versus read-only Retry presentation while
 * sharing their admission fence, cooldown and draft protection. Unknown results require review;
 * confirmed delivery failure retains submission completion instead of reopening a repeatable form.
 */
export function useCreationCommand<Result>(options: FrontendCreationOptions<Result>) {
    const context = useFrontend();
    const route = useRoute();
    const destination = useConfirmedNavigation();
    const submitted = ref(false);
    const admittingSubmission = ref(false);

    // Admission Retry and Create share their read fence, but only the initiating
    // action owns pending presentation. Create spans its admission/write handoff.
    const submissionPurpose = ref<FrontendCreationAdmissionPurpose | null>(null);
    const leavingAfterSubmission = ref(false);
    const submissionAdmissionError = ref<Error | null>(null);
    const submissionAdmittedAt = ref<number>();
    const submissionRetryAvailable = useReadRetry(() => submissionAdmissionError.value);
    const submissionRetryAt = useReadRetryAt(() => submissionAdmissionError.value, submissionRetryAvailable);
    const command = useCommand(context.refreshSession, true, {
        dirty: () => !submitted.value && !leavingAfterSubmission.value && options.dirty(),
        busy: () => admittingSubmission.value,
        unknownMessage: options.unknownMessage,
    });
    const blocked = computed(() => submitted.value || command.action.disabled.value
        || admittingSubmission.value || !submissionRetryAvailable.value);
    const submissionRetryAction = useActionState({eligible: mayAdmitSubmission,
        pending: () => admittingSubmission.value && submissionPurpose.value === 'recovery',
        blocked: () => admittingSubmission.value});
    const createAction = useActionState({eligible: mayCreate,
        pending: () => command.pending.value || submissionPurpose.value === 'submission',
        blocked: () => command.action.disabled.value || admittingSubmission.value});

    /**
     * Require an unsubmitted draft, current shared read admission and the admission failure's actual retry deadline.
     * This common predicate permits read-only recovery independently of the feature's current form
     * validity. The mounted action owner adds pending/lifecycle dispatch guards; no payload is
     * collected and no creation permission is inferred from a prior duplicate or page read.
     */
    function mayAdmitSubmission(): boolean {
        return !submitted.value && context.mayRead() && submissionRetryAvailable.value;
    }

    /**
     * Combine common submission-admission eligibility with the feature's live form/command eligibility.
     * The result controls deliberate Create, while read-only admission Retry remains available under
     * its own predicate. It reads current state only, leaving server-owned standalone admission to
     * the next preflight and preventing local validity from becoming a permission decision.
     */
    function mayCreate(): boolean { return mayAdmitSubmission() && options.eligible(); }

    /**
     * Read standalone creation admission for the captured actor/locale and current document before any payload collection.
     * A current render records its read time; a nonrender clears that receipt and follows the feature's
     * server-owned entry navigation. Submission purpose permits its deliberate login departure while
     * recovery purpose retains ordinary draft review. Current failures retain safe Error identity and
     * clear admission time on denial; obsolete completion returns false. Finally release preflight flags
     * without resetting fields, dispatching creation or automatically continuing a read-only Retry.
     */
    async function admitSubmission(purpose: FrontendCreationAdmissionPurpose): Promise<boolean> {
        if (!context.mayRead()) return false;
        const scope = context.capture();
        const expectedRoute = frontendDocumentUrl(route.fullPath);
        admittingSubmission.value = true;
        try {
            const outcome = await options.readEntry(scope, expectedRoute);
            if (!context.isCurrent(scope, true) || frontendDocumentUrl(route.fullPath) !== expectedRoute) return false;
            submissionAdmissionError.value = null;
            if (outcome.kind === 'render') {
                submissionAdmittedAt.value = Date.now();
                return true;
            }
            submissionAdmittedAt.value = undefined;

            // Submitting accepts the login journey; a read-only Retry
            // retains the ordinary whole-page draft departure decision.
            admittingSubmission.value = false;
            leavingAfterSubmission.value = purpose === 'submission';
            await options.navigateEntry(outcome, scope, expectedRoute);
            return false;
        } catch (failure) {
            if (context.isCurrent(scope, true) && frontendDocumentUrl(route.fullPath) === expectedRoute) {
                submissionAdmissionError.value = failure instanceof Error ? failure : new Error('Admission read failed');
                if (isReadDenial(failure)) submissionAdmittedAt.value = undefined;
            }
            return false;
        } finally {
            admittingSubmission.value = false;
            leavingAfterSubmission.value = false;
        }
    }

    /**
     * Retry only standalone creation admission when the mounted recovery action and shared deadline permit it.
     * Mark recovery as the initiating purpose until the read/navigation settles, then clear that flag
     * in finally. Live draft/file values remain untouched and uncollected; even successful recovery
     * requires another deliberate Create to recheck admission and submit.
     */
    async function retrySubmissionAdmission(): Promise<void> {
        if (!submissionRetryAction.isAvailable()) return;

        // Presentation identifies this read without collecting or submitting.
        submissionPurpose.value = 'recovery';
        try {
            await admitSubmission('recovery');
        } finally {
            submissionPurpose.value = null;
        }
    }

    /**
     * Run a deliberate Create only when currently admitted by the mounted action, then recheck standalone admission and feature eligibility.
     * Invoke collect once after that asynchronous preflight; an absent operation ends without a write.
     * Capture actor/origin and dispatch the returned operation once with creation-like unknown review.
     * A truthy confirmed result marks submitted before shared destination delivery and emits only that
     * owner's success notice. Rejection/unknown results preserve the draft; finally clears initiating
     * presentation, while confirmed lazy-delivery failure never reopens Create.
     */
    async function submit(collect: FrontendCreationCollector<Result>): Promise<Result | undefined> {

        // Admission may redirect or wait for another actor. Collect the mounted
        // draft only after that check, using the current feature eligibility.
        if (!createAction.isAvailable()) return;
        submissionPurpose.value = 'submission';
        try {
            if (!(await admitSubmission('submission')) || !options.eligible()) return;
            const operation = collect();
            if (!operation) return;
            const scope = context.capture();
            const origin = route.fullPath;

            // Dispatch once for the captured actor. The initiating presentation
            // spans preflight and write, without adding another command lease.
            // The destination owns the one confirmed success announcement.
            // Validation and unknown outcomes remain with this command owner.
            const result = await command.run(operation, false, undefined, {success: null});
            submissionPurpose.value = null;
            if (result) {

                // Confirmation hands off to the existing destination receipt.
                // Failed lazy delivery must not make Create available again.
                submitted.value = true;
                await destination.navigate(options.destination(result), scope, origin,
                    {kind: 'success', messageKey: options.success});
            }
            return result;
        } finally {
            submissionPurpose.value = null;
        }
    }

    /**
     * Reset local creation/admission presentation only after the caller has committed a feature-route or actor change.
     * Ask the existing command to acknowledge settled state, clear submitted and discard old admission
     * error/time. A cancelled route must not call this method; pending/unknown command protection and
     * field release remain subject to their actual command/feature lifecycle rather than this reset proving safety.
     */
    function reset(): void {
        command.acknowledge();
        submitted.value = false;
        submissionAdmissionError.value = null;
        submissionAdmittedAt.value = undefined;
    }

    return {command, destination, blocked,
        submissionAdmissionError, submissionAdmittedAt, submissionRetryAt,
        submissionRetryAction, createAction, retrySubmissionAdmission, submit, reset};
}
