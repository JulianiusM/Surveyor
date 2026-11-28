/**
 * Owns the Event-finance browser HTTP boundary for pool settings, invoices, saved shares and settlement commands.
 * Personal and organizer projections keep their actual separate server grants; generated shared schemas/validators
 * define all machine bodies while the application transport admits captured actor evidence, binary uploads and
 * read recovery. Preview/revision evidence is carried into deliberate calculation/correction commands rather than
 * recomputed in the browser. Mounted dialogs and forms retain decimal drafts, proof Files, upload progress, explicit
 * confirmations and uncertainty handling; this adapter neither calculates saved balances nor automatically replays writes.
 */


import type {
    FinanceAcceptanceInputContract,
    FinanceAcceptedRejectionInputContract,
    FinanceAdjustmentInputContract,
    FinanceAssignmentsInputContract,
    FinanceBreakdownContract,
    FinanceCalculationInputContract,
    FinanceDeclineInputContract,
    FinanceInvoiceInputContract,
    FinanceOrganizerInvoiceInputContract,
    FinancePoolCreateInputContract,
    FinancePoolSettingsInputContract,
    FinancePreviewContract,
    FinanceRevisionInputContract,
    FinanceSettlementInputContract,
    FinanceSubmissionStateInputContract,
    FinanceTakeoverInputContract,
    FinanceViewContract,
} from '../../../types/shared/ApiSchemas';
import {createFeatureApiResolver} from '../../app/transport/api';

import type {FrontendRequestScope, FrontendUploadProgress} from '../../../types/browser/FrontendUiTypes';
import type {FrontendInputField} from '../../../types/browser/FrontendFeedbackTypes';
import type {FrontendApi} from '../../app/transport/api';
import {createMultipartForm, generatedInputError} from '../../app/transport/transport';
import {validateFinanceView} from '../../../../.generated/api/v1/browser/validateFinanceView.mjs';
import {validateFinanceBreakdown} from '../../../../.generated/api/v1/browser/validateFinanceBreakdown.mjs';
import {validateFinanceInvoiceInput} from '../../../../.generated/api/v1/browser/validateFinanceInvoiceInput.mjs';
import {validateFinanceRetractionInput} from '../../../../.generated/api/v1/browser/validateFinanceRetractionInput.mjs';
import {validateFinanceMutationResult} from '../../../../.generated/api/v1/browser/validateFinanceMutationResult.mjs';
import {validateFinancePoolCreateInput} from '../../../../.generated/api/v1/browser/validateFinancePoolCreateInput.mjs';
import {
    validateFinancePoolSettingsInput,
} from '../../../../.generated/api/v1/browser/validateFinancePoolSettingsInput.mjs';
import {
    validateFinanceSubmissionStateInput,
} from '../../../../.generated/api/v1/browser/validateFinanceSubmissionStateInput.mjs';
import {
    validateFinanceOrganizerInvoiceInput,
} from '../../../../.generated/api/v1/browser/validateFinanceOrganizerInvoiceInput.mjs';
import {validateFinanceAcceptanceInput} from '../../../../.generated/api/v1/browser/validateFinanceAcceptanceInput.mjs';
import {validateFinanceDeclineInput} from '../../../../.generated/api/v1/browser/validateFinanceDeclineInput.mjs';
import {validateFinanceRevisionInput} from '../../../../.generated/api/v1/browser/validateFinanceRevisionInput.mjs';
import {
    validateFinanceAcceptedRejectionInput,
} from '../../../../.generated/api/v1/browser/validateFinanceAcceptedRejectionInput.mjs';
import {
    validateFinanceAssignmentsInput,
} from '../../../../.generated/api/v1/browser/validateFinanceAssignmentsInput.mjs';
import {validateFinanceAdjustmentInput} from '../../../../.generated/api/v1/browser/validateFinanceAdjustmentInput.mjs';
import {validateFinanceTakeoverInput} from '../../../../.generated/api/v1/browser/validateFinanceTakeoverInput.mjs';
import {validateFinancePreview} from '../../../../.generated/api/v1/browser/validateFinancePreview.mjs';
import {
    validateFinanceCalculationInput,
} from '../../../../.generated/api/v1/browser/validateFinanceCalculationInput.mjs';
import {validateFinanceRollbackResult} from '../../../../.generated/api/v1/browser/validateFinanceRollbackResult.mjs';
import {
    validateFinanceNotificationResult,
} from '../../../../.generated/api/v1/browser/validateFinanceNotificationResult.mjs';
import {validateFinanceSettlementInput} from '../../../../.generated/api/v1/browser/validateFinanceSettlementInput.mjs';

/**
 * Bind the Event-finance operation surface to one application/request-local transport.
 * Methods select authored participant/organizer endpoints, generated validators and the existing multipart upload
 * boundary; transport owns actor/HTTP admission and failure classification. The adapter stores no financial review,
 * invoice proof, balance or settlement snapshot, leaving those lifetimes with the mounted feature and backend owners.
 */
export class FinanceApi {

    /**
     * Retain the supplied application transport for subsequent finance reads and explicit commands.
     * Construction performs no request, calculation or upload and creates no second financial cache. Separate SSR
     * requests receive their own bound transport, while components within one app reuse its captured actor and recovery
     * owners without implicitly gaining the other finance audience's admission.
     */
    constructor(private readonly transport: FrontendApi) {}

    /**
     * Read a fresh saved-input review for poolId within eventId under captured scope and optional cancellation.
     * Validate the preview using a locale-specific read identity and the transport's fresh-read option; each dialog
     * retains the returned captured revision for its own explicit calculation intent. This read commits no shares
     * and does not reuse a cached financial approval, even when the same pool's ordinary finance page is already warm.
     */
    async preview(eventId: string, poolId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<FinancePreviewContract> {
        const transport = this.transport;

        /**
         * Dispatch the selected pool's preview GET with captured actor headers, optional signal and no-store behavior.
         * The enclosing transport validates the generated preview and fences actor/locale retirement while decoding;
         * this callback starts no calculation and stores no independent review or revision that another dialog could reuse.
         */
        function readPreview() {
            return transport.client.GET('/events/{eventId}/finance/pools/{poolId}/preview', {
                params: {path: {eventId, poolId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // Cancellation/locale fencing belongs inside transport too: a retired
        // response cannot publish identity/cooldown effects while decoding.
        return (await transport.readJson(`event/${eventId}/finance/${poolId}/preview/${scope.locale}`, scope, readPreview, 'previewEventFinancePool', validateFinancePreview, signal, undefined, true)).data;
    }

    /**
     * Close or recalculate poolId within eventId using the supplied reviewed calculation input and captured scope.
     * Validate the generated revision/confirmation body before dispatch; recalculate chooses its distinct endpoint,
     * otherwise use close, and validate the finance mutation receipt. The backend calculation owner rechecks current
     * evidence; an uncertain response requires inspection through existing recovery instead of automatic recalculation replay.
     */
    async calculate(eventId: string, poolId: string, input: FinanceCalculationInputContract, recalculate: boolean, scope: FrontendRequestScope) {
        if (!validateFinanceCalculationInput(input)) throw generatedInputError(validateFinanceCalculationInput.errors, financeInputField);
        const options = {params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store' as const};

        // Explicit generated operations preserve the distinct close/recalculate
        // lifecycle while sharing transport and the backend calculation owner.
        const result = recalculate ? await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/recalculate', options)
            : await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/close', options);
        return this.transport.read(recalculate ? 'recalculateEventFinancePool' : 'closeEventFinancePool',
            result, validateFinanceMutationResult, scope).data;
    }

    /**
     * Restore poolId's last calculated local input settings within eventId under captured actor scope.
     * Return the validated rollback result from one deliberate POST; the backend retains the distinction between
     * restoring calculation inputs and reversing saved shares, transfers, attendance or invoice changes. The mounted
     * owner reconciles the returned evidence and uncertainty without treating rollback as financial settlement reversal.
     */
    async rollback(eventId: string, poolId: string, scope: FrontendRequestScope) {
        return this.transport.read('rollbackEventFinancePool', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/rollback', {
            params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateFinanceRollbackResult, scope).data;
    }

    /**
     * Request the existing saved-settlement emails for poolId within eventId once under captured actor scope.
     * Validate the notification result, whose recipient counts describe the server's eligible notification workflow
     * rather than guaranteed external delivery. This sends an explicit command, so mounted confirmation/uncertainty
     * handling must not automatically replay notifications after a response cannot be admitted.
     */
    async notify(eventId: string, poolId: string, scope: FrontendRequestScope) {
        return this.transport.read('notifyEventFinancePool', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/notify', {
            params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateFinanceNotificationResult, scope).data;
    }

    /**
     * Record or reverse the selected saved shareId's complete settlement in eventId/poolId under captured scope.
     * Validate the generated settlement input before dispatch and admit the finance mutation receipt. The existing
     * server owner checks current pool/share scope and admission, toggling paid state while retaining the saved signed
     * share amount; this adapter does not calculate a partial
     * payment, edit a payer balance locally or conflate invoice lifecycle closure with settlement.
     */
    async settlement(eventId: string, poolId: string, shareId: string, input: FinanceSettlementInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceSettlementInput(input)) throw generatedInputError(validateFinanceSettlementInput.errors, financeInputField);
        return this.transport.read('settleEventFinanceShare', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/shares/{shareId}/settlement', {
            params: {path: {eventId, poolId, shareId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Create one finance pool for eventId from the supplied generated input and captured actor scope.
     * Validate machine fields before POST and return its validated finance mutation receipt, mapping recognized input
     * errors to the actual pool controls. Server finance admission and business rules remain authoritative; uncertain
     * creation is reconciled by reading current pools rather than automatically replaying a possibly completed create.
     */
    async createPool(eventId: string, input: FinancePoolCreateInputContract, scope: FrontendRequestScope) {
        if (!validateFinancePoolCreateInput(input)) throw generatedInputError(validateFinancePoolCreateInput.errors, financeInputField);
        return this.transport.read('createEventFinancePool', await this.transport.client.POST('/events/{eventId}/finance/pools', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Save the editable settings of poolId within eventId from supplied generated input and captured scope.
     * Reject structural errors before POST and validate the mutation acknowledgement; server business/revision rules
     * remain with the existing pool owner. Saving these source settings does not itself calculate shares or settle
     * payers, and the mounted settings draft retains confirmation and uncertainty handling after the request.
     */
    async settings(eventId: string, poolId: string, input: FinancePoolSettingsInputContract, scope: FrontendRequestScope) {
        if (!validateFinancePoolSettingsInput(input)) throw generatedInputError(validateFinancePoolSettingsInput.errors, financeInputField);
        return this.transport.read('updateEventFinanceSettings', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/settings', {
            params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Change poolId's submission access within eventId using the supplied state/revision input and captured scope.
     * Validate the generated finite submission-state contract before POST and admit its mutation receipt. This
     * operation has its own revision and controls who may submit; it neither closes/calculates saved shares nor gains
     * a new status by inferring it from a broader pool lifecycle vocabulary.
     */
    async submissionState(eventId: string, poolId: string, input: FinanceSubmissionStateInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceSubmissionStateInput(input)) throw generatedInputError(validateFinanceSubmissionStateInput.errors, financeInputField);
        return this.transport.read('changeEventFinanceSubmissionState', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/submission-state', {
            params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Record an organizer invoice in eventId/poolId from generated input, optional proof and captured actor scope.
     * Reject malformed machine fields before adapting JSON and optional proof to the established multipart envelope.
     * Return the upload transport's validated finance result while progress reports bytes separately from confirmation;
     * server invoice/file admission remains authoritative and the mounted form retains its File/draft on uncertainty.
     */
    async record(eventId: string, poolId: string, input: FinanceOrganizerInvoiceInputContract, proof: File | null,
        scope: FrontendRequestScope, progress: FrontendUploadProgress) {
        if (!validateFinanceOrganizerInvoiceInput(input)) throw generatedInputError(validateFinanceOrganizerInvoiceInput.errors, financeInputField);

        // Share serialization with participant invoices and image consumers;
        // this operation alone decides that its proof is optional.
        const form = createMultipartForm(input, proof, 'proof');
        return this.transport.uploadJson('recordEventOrganizerInvoice', `/events/${encodeURIComponent(eventId)}/finance/pools/${encodeURIComponent(poolId)}/invoices/organizer`,
            form, validateFinanceMutationResult, scope, progress);
    }

    /**
     * Accept invoiceId in eventId/poolId using the supplied acceptance/revision input and captured actor scope.
     * Validate the operation-specific optional correction fields before POST and use their explicit correction labels
     * for diagnostics, then admit the finance mutation receipt. The server keeps submitted evidence separate from
     * organizer corrections; this adapter neither edits the original proof nor treats acceptance as payer settlement.
     */
    async approve(eventId: string, poolId: string, invoiceId: string, input: FinanceAcceptanceInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceAcceptanceInput(input)) {
            throw generatedInputError(validateFinanceAcceptanceInput.errors, financeAcceptanceField);
        }
        return this.transport.read('approveEventFinanceInvoice', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/approve', {
            params: {path: {eventId, poolId, invoiceId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Decline the selected unreviewed invoiceId in eventId/poolId under captured actor scope.
     * Validate the generated decline input and map recognized fields before POST, returning the validated receipt.
     * The existing server lifecycle retains invoice history and proof rather than deleting evidence; the mounted review
     * owner decides current publication and uncertainty handling instead of locally removing the invoice as confirmed.
     */
    async decline(eventId: string, poolId: string, invoiceId: string, input: FinanceDeclineInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceDeclineInput(input)) throw generatedInputError(validateFinanceDeclineInput.errors, financeInputField);
        return this.transport.read('declineEventFinanceInvoice', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/decline', {
            params: {path: {eventId, poolId, invoiceId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Close invoiceId through the organizer-specific operation within eventId/poolId under captured scope.
     * Return the validated finance mutation receipt; its independent server method grant remains distinct from the
     * participant close endpoint and payer settlement. No amount, saved share or payment status is inferred or changed
     * in this adapter, and the mounted command owner settles uncertain completion before refreshing the review surface.
     */
    async organizerClose(eventId: string, poolId: string, invoiceId: string, scope: FrontendRequestScope) {
        return this.transport.read('closeEventOrganizerInvoice', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/organizer-close', {
            params: {path: {eventId, poolId, invoiceId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Revise accepted costs for invoiceId in eventId/poolId from the supplied reviewed input and captured scope.
     * Validate the generated correction/confirmation/revision body before POST and admit the finance mutation receipt.
     * The server owns current pool comparison and retained evidence rules; the editor's explicit review is not replaced
     * by a newer revision here, and an uncertain correction must be reconciled without automatic replay.
     */
    async revise(eventId: string, poolId: string, invoiceId: string, input: FinanceRevisionInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceRevisionInput(input)) throw generatedInputError(validateFinanceRevisionInput.errors, financeInputField);
        return this.transport.read('reviseEventFinanceInvoice', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/revise', {
            params: {path: {eventId, poolId, invoiceId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Remove invoiceId's accepted cost from future calculation within eventId/poolId under captured scope.
     * Validate the generated rejection/revision input before POST and return a validated mutation receipt. Existing
     * server behavior retains original evidence and distinguishes this accepted-cost change from initial decline;
     * the mounted confirmation owner retains review/uncertainty rather than recalculating saved shares in the browser.
     */
    async rejectAccepted(eventId: string, poolId: string, invoiceId: string, input: FinanceAcceptedRejectionInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceAcceptedRejectionInput(input)) throw generatedInputError(validateFinanceAcceptedRejectionInput.errors, financeInputField);
        return this.transport.read('rejectAcceptedEventFinanceInvoice', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/reject-accepted', {
            params: {path: {eventId, poolId, invoiceId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Save the complete generated participant/factor/exemption assignment inputs for eventId/poolId.
     * Validate their structure before POST with captured actor scope and return a validated finance mutation receipt.
     * The backend retains its saved settlement snapshot until the explicit calculation workflow changes it; these
     * source edits neither settle balances nor permit the browser to synthesize a replacement financial result.
     */
    async assignments(eventId: string, poolId: string, input: FinanceAssignmentsInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceAssignmentsInput(input)) throw generatedInputError(validateFinanceAssignmentsInput.errors, financeInputField);
        return this.transport.read('updateEventFinanceAssignments', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/assignments', {
            params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Add the explicit signed adjustment and redistribution choice to poolId within eventId under captured scope.
     * Validate the generated input before POST and admit the finance mutation receipt, using the existing control
     * labels for amount, note and participant fields. Server sign/beneficiary/business decisions stay authoritative;
     * the mounted adjustment form retains its draft and resolves uncertainty without automatically creating a duplicate.
     */
    async addAdjustment(eventId: string, poolId: string, input: FinanceAdjustmentInputContract, scope: FrontendRequestScope) {
        if (!validateFinanceAdjustmentInput(input)) throw generatedInputError(validateFinanceAdjustmentInput.errors, financeInputField);
        return this.transport.read('addEventFinanceAdjustment', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/adjustments', {
            params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Remove the identified surchargeId adjustment from poolId within eventId under captured actor scope.
     * Use the existing idempotent removal endpoint and validate the finance acknowledgement, leaving permission and
     * current adjustment ownership with the backend. The adapter does not recalculate saved balances or introduce
     * automatic command replay; the mounted owner refreshes admitted source/review evidence after classifying the result.
     */
    async removeAdjustment(eventId: string, poolId: string, surchargeId: string, scope: FrontendRequestScope) {
        return this.transport.read('removeEventFinanceAdjustment', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/adjustments/{surchargeId}/remove', {
            params: {path: {eventId, poolId, surchargeId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Save the generated payer-coverage selection for poolId within eventId under captured actor scope.
     * Validate input before dispatch; organizer selects the independently granted manage endpoint, while false uses
     * the participant self-payer endpoint. Return a validated mutation receipt without the reusable chooser inferring
     * authority, promoting selected Profiles to acting identity or recomputing saved settlement shares locally.
     */
    async takeovers(eventId: string, poolId: string, input: FinanceTakeoverInputContract, organizer: boolean, scope: FrontendRequestScope) {
        if (!validateFinanceTakeoverInput(input)) throw generatedInputError(validateFinanceTakeoverInput.errors, financeInputField);

        // The generated paths remain explicit; the backend independently enforces the selected operation's method grant.
        const options = {params: {path: {eventId, poolId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store' as const};
        const result = organizer
            ? await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/takeovers/manage', options)
            : await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/takeovers', options);
        return this.transport.read(organizer ? 'updateEventOrganizerFinanceTakeovers' : 'updateEventParticipantFinanceTakeovers',
            result, validateFinanceMutationResult, scope).data;
    }

    /**
     * Read eventId's finance projection for the explicit admin audience under captured scope and optional signal.
     * admin chooses organizer, false chooses participant, with audience and locale in the fresh read identity.
     * Validate the generated view while keeping each endpoint's independent server admission; a participant page never
     * requests the organizer representation merely because its current actor might possess another management grant.
     */
    async read(eventId: string, admin: boolean, scope: FrontendRequestScope, signal?: AbortSignal): Promise<FinanceViewContract> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing audience's Event-finance GET using captured headers, optional signal and no-store.
         * Choose the explicit organizer or participant endpoint once; the enclosing transport validates the response
         * and fresh-read fencing, while mounted finance sections decide current publication without broadening sibling access.
         */
        async function readFinance() {
            const options = {params: {path: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store' as const};

            // Never request the organizer representation on a participant page.
            const result = admin ? await transport.client.GET('/events/{eventId}/finance/organizer', options)
                : await transport.client.GET('/events/{eventId}/finance', options);
            return result;
        }
        return (await transport.readJson(`event/${eventId}/finance/${admin}/${scope.locale}`, scope, readFinance, admin ? 'getEventOrganizerFinance' : 'getEventFinance', validateFinanceView, signal, undefined, true)).data;
    }

    /**
     * Read the saved explanation for shareId within eventId/poolId under captured scope and optional signal.
     * admin selects the organizer audience query, otherwise participant; include audience, row and locale in the
     * fresh read identity and validate the breakdown before returning it. This lazily observes one saved row without
     * running preview, recalculation or a new balance computation, and the mounted dialog owns current publication.
     */
    async breakdown(eventId: string, poolId: string, shareId: string, admin: boolean, scope: FrontendRequestScope, signal?: AbortSignal): Promise<FinanceBreakdownContract> {
        const transport = this.transport;

        /**
         * Dispatch the selected saved-share GET with its explicit organizer/participant audience and captured headers.
         * Carry cancellation and no-store behavior; the enclosing transport validates the breakdown and fences stale
         * delivery. This callback does not substitute another row, calculate a projection or acquire financial review authority.
         */
        function readBreakdown() {
            return transport.client.GET('/events/{eventId}/finance/pools/{poolId}/shares/{shareId}', {
                params: {path: {eventId, poolId, shareId}, query: {audience: admin ? 'organizer' : 'participant'}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/finance/${admin}/${poolId}/${shareId}/${scope.locale}`, scope, readBreakdown, 'getEventFinanceBreakdown', validateFinanceBreakdown, signal, undefined, true)).data;
    }

    /**
     * Submit one participant invoice to eventId/poolId using the supplied generated values and required proof File.
     * Validate machine fields before building the shared JSON/proof multipart envelope, retaining captured scope
     * and reporting upload progress separately from a validated finance result. The mounted participant form owns
     * File/draft lifetime, and an uncertain upload response cannot establish absence or authorize automatic resubmission.
     */
    async submit(eventId: string, poolId: string, input: FinanceInvoiceInputContract, proof: File,
        scope: FrontendRequestScope, progress: FrontendUploadProgress) {
        if (!validateFinanceInvoiceInput(input)) throw generatedInputError(validateFinanceInvoiceInput.errors, financeInputField);

        // Required participant proof retains its generated validation and draft
        // lifetime while sharing the existing multipart serialization owner.
        const form = createMultipartForm(input, proof, 'proof');
        return this.transport.uploadJson('submitEventInvoice', `/events/${encodeURIComponent(eventId)}/finance/pools/${encodeURIComponent(poolId)}/invoices`,
            form, validateFinanceMutationResult, scope, progress);
    }

    /**
     * Retract invoiceId in eventId/poolId using the revision captured by the participant's explicit review.
     * Build the generated confirmed=true/expectedRevision input, validate it before POST and admit the mutation
     * acknowledgement under captured actor scope. The server owns current invoice admission/comparison; this adapter
     * does not silently renew stale revision evidence or interpret transport uncertainty as a confirmed retraction.
     */
    async retract(eventId: string, poolId: string, invoiceId: string, revision: number, scope: FrontendRequestScope) {
        const input = {confirmed: true as const, expectedRevision: revision};
        if (!validateFinanceRetractionInput(input)) throw generatedInputError(validateFinanceRetractionInput.errors, financeInputField);
        return this.transport.read('retractEventInvoice', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/retract', {
            params: {path: {eventId, poolId, invoiceId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }

    /**
     * Close the selected participant invoiceId within eventId/poolId under captured actor scope.
     * Send the existing participant close POST and validate its finance mutation receipt, leaving current lifecycle
     * and ownership checks with the server. Closing an invoice does not settle a payer balance; the mounted owner
     * classifies uncertainty and refreshes its admitted invoice surface rather than changing financial totals locally.
     */
    async close(eventId: string, poolId: string, invoiceId: string, scope: FrontendRequestScope) {
        return this.transport.read('closeEventInvoice', await this.transport.client.POST('/events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/close', {
            params: {path: {eventId, poolId, invoiceId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateFinanceMutationResult, scope).data;
    }
}

/**
 * Map a generated finance JSON-pointer error path to the actual visible operation-specific control label.
 * Recognize pool/invoice amounts, descriptions, states, settlement/email choices and assignment groups while
 * returning undefined for revisions, unknown paths or identifiers with no public field label. This names feedback
 * without exposing validator text or changing each generated contract's decimal and description constraints.
 */
function financeInputField(path: string): FrontendInputField | undefined {
    if (path === '/name') return {label: 'finance.poolName2'};
    if (path === '/amount') return {label: 'finance.amount'};
    if (path === '/correctedAmount') return {label: 'finance.amount'};
    if (path === '/description') return {label: 'finance.description'};
    if (path === '/correctedDescription') return {label: 'finance.description'};
    if (path === '/rejectionReason') return {label: 'finance.rejectionReason'};
    if (path === '/note') return {label: 'finance.note'};
    if (path === '/distribution') return {label: 'finance.shareDistributionMode'};
    if (path === '/status') return {label: 'finance.poolSubmissionState'};
    if (path === '/isPaid') return {label: 'validation.fields.settlementStatus'};
    if (path === '/sendEmails') return {label: 'finance.emailParticipantsAfterThisCalculation'};
    if (path === '/registrationId') return {label: 'finance.participant5'};
    if (path === '/payerId') return {label: 'finance.payer'};
    if (path.startsWith('/participantFactors/')) return {label: 'finance.shareFactor'};
    if (path.startsWith('/registrations') || path.startsWith('/exemptions') || path.startsWith('/beneficiaries'))
        return {label: 'finance.participantsFactors'};
    return undefined;
}

/**
 * Map initial invoice-acceptance errors to the explicit optional correction labels the review form renders.
 * correctedAmount and correctedDescription use correction-specific wording; every other path delegates to the
 * shared finance control mapping. Later accepted-cost revision retains its ordinary editable amount/description
 * labels, and this projection does not alter generated validation or the stored submitted evidence.
 */
function financeAcceptanceField(path: string): FrontendInputField | undefined {
    if (path === '/correctedAmount') return {label: 'finance.correctedAmount2'};
    if (path === '/correctedDescription') return {label: 'finance.correctedDescription2'};
    return financeInputField(path);
}

/**
 * Resolve one Finance adapter per application/request-local transport for mounted Event-finance consumers.
 * Component wrappers share the binding while separate SSR requests retain separate instances; pool reviews,
 * revision confirmations, proof Files, progress and saved-row dialog state remain with their actual owners.
 */
export const useFinanceApi = createFeatureApiResolver(FinanceApi);
