/**
 * Owns the Activity browser HTTP boundary for plan creation/detail, schedule editing and private staffing workflows.
 * Requirements, manual assignments, warning previews, recommendation workspace entry/job polling/application and
 * administration use their actual separate server operations. Generated shared contracts/validators keep machine
 * shapes aligned, while the application transport admits captured actor evidence and classifies read/command
 * failures. Mounted schedule/settings/workspace owners retain drafts, explicit acknowledgements and publication;
 * this adapter does not replace the domain scheduler, requirement analysis or recommendation coordinator.
 */


import type {
    ActivityAssignmentInputContract,
    ActivityCreateEntryContract,
    ActivityCreateInputContract,
    ActivityCreatedContract,
    ActivityDuplicateContract,
    ActivityMetadataPatchContract,
    ActivityNewSlotContract,
    ActivityOrderInputContract,
    ActivityRecommendationApplicationContract,
    ActivityRecommendationJobContract,
    ActivityRecommendationReviewContract,
    ActivityRecommendationsContract,
    ActivityRequirementsContract,
    ActivityRequirementsInputContract,
    ActivityResourceEntryContract,
    ActivityRoleAssignmentsInputContract,
    ActivitySettingsContract,
    ActivitySlotPatchContract,
    ActivityTextFieldInputContract,
    ActivityTextFieldPatchContract,
    EntityAdministratorInputContract,
    EntityEventChangeInputContract,
    GuestRegistrationInputContract,
    PermissionDefaultsPatchContract,
} from '../../../types/shared/ApiSchemas';
import type {ActivityApiList as List, ActivityApiMetadata as Metadata} from '../../../types/browser/FrontendActivityTypes';

import type {FrontendEventPickerQuery, FrontendEventPickerSource, FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import type {FrontendInputField} from '../../../types/browser/FrontendFeedbackTypes';
import {createFeatureApiResolver} from '../../app/transport/api';
import {activityKeys} from '../../app/queries/queryKeys';
import {createMultipartForm, generatedInputError} from '../../app/transport/transport';
import {validateActivityView} from '../../../../.generated/api/v1/browser/validateActivityView.mjs';
import {validateActivityMetadata} from '../../../../.generated/api/v1/browser/validateActivityMetadata.mjs';
import {validateActivityMetadataPatch} from '../../../../.generated/api/v1/browser/validateActivityMetadataPatch.mjs';
import {validateActivitySettings} from '../../../../.generated/api/v1/browser/validateActivitySettings.mjs';
import {validateActivityDuplicate} from '../../../../.generated/api/v1/browser/validateActivityDuplicate.mjs';
import {validateActivityCreateInput} from '../../../../.generated/api/v1/browser/validateActivityCreateInput.mjs';
import {validateActivityCreated} from '../../../../.generated/api/v1/browser/validateActivityCreated.mjs';
import {validateActivityRoleInput} from '../../../../.generated/api/v1/browser/validateActivityRoleInput.mjs';
import {validateActivityTextFieldPatch} from '../../../../.generated/api/v1/browser/validateActivityTextFieldPatch.mjs';
import {validateActivityNewSlot} from '../../../../.generated/api/v1/browser/validateActivityNewSlot.mjs';
import {validateActivitySlotPatch} from '../../../../.generated/api/v1/browser/validateActivitySlotPatch.mjs';
import {validateEventPickerOptions} from '../../../../.generated/api/v1/browser/validateEventPickerOptions.mjs';
import {
    validateEntityEventChangeResult,
} from '../../../../.generated/api/v1/browser/validateEntityEventChangeResult.mjs';
import {
    validateEntityAdministratorProfileOptions,
} from '../../../../.generated/api/v1/browser/validateEntityAdministratorProfileOptions.mjs';
import {validateGuestEntry} from '../../../../.generated/api/v1/browser/validateGuestEntry.mjs';
import {validateActivityCreateEntry} from '../../../../.generated/api/v1/browser/validateActivityCreateEntry.mjs';
import {validateActivityResourceEntry} from '../../../../.generated/api/v1/browser/validateActivityResourceEntry.mjs';
import {validateActivityWarningPreview} from '../../../../.generated/api/v1/browser/validateActivityWarningPreview.mjs';
import {validateActivityTextFieldInput} from '../../../../.generated/api/v1/browser/validateActivityTextFieldInput.mjs';
import {validateMutationResult} from '../../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {validateActivityRequirements} from '../../../../.generated/api/v1/browser/validateActivityRequirements.mjs';
import {
    validateActivityRequirementsInput,
} from '../../../../.generated/api/v1/browser/validateActivityRequirementsInput.mjs';
import {
    validateActivityRecommendations,
} from '../../../../.generated/api/v1/browser/validateActivityRecommendations.mjs';
import {
    validateActivityRecommendationReview,
} from '../../../../.generated/api/v1/browser/validateActivityRecommendationReview.mjs';
import {
    validateActivityRecommendationApplication,
} from '../../../../.generated/api/v1/browser/validateActivityRecommendationApplication.mjs';
import {
    validateActivityRecommendationPreview,
} from '../../../../.generated/api/v1/browser/validateActivityRecommendationPreview.mjs';
import {
    validateActivityRecommendationApplyResult,
} from '../../../../.generated/api/v1/browser/validateActivityRecommendationApplyResult.mjs';
import {
    validateActivityRecommendationQueued,
} from '../../../../.generated/api/v1/browser/validateActivityRecommendationQueued.mjs';
import {
    validateActivityRecommendationJobResult,
} from '../../../../.generated/api/v1/browser/validateActivityRecommendationJobResult.mjs';
import type {RequirementPageSection} from '../../../types/shared/ActivityRequirementTypes';
import type {EntityEntryRetirementSource} from '../../../types/browser/FrontendEntityTypes';

/**
 * Owns the browser Activity boundary across schedule content, assignments, requirements and recommendation workflows.
 * The bound transport supplies generated dispatch, captured actor admission and recovery classification; this
 * adapter selects feature endpoint families, validators, multipart envelopes and reviewed token positions.
 * Requirement and recommendation visibility stay separately admitted, and no adapter call computes a replacement
 * schedule, commits an optimistic assignment or publishes into a mounted component by itself.
 */
export class ActivityApi {

    /**
     * Bind this feature adapter to the supplied application's transport for its whole request/app lifetime.
     * The transport supplies generated HTTP dispatch, captured actor headers, response admission and read recovery;
     * construction performs no request and creates no plan, settings or identity cache of its own.
     */
    constructor(private readonly transport: FrontendApi) {}

    /**
     * Read the separately admitted requirements page for planId under captured scope and optional signal.
     * page defaults to one and section defaults to stays; both select the server page and participate in the read
     * family so different role/override/stay pages do not share recovery state. Return the validated requirements
     * projection while leaving current section publication and unsaved requirement edits with the mounted owner.
     */
    async requirements(planId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        page = 1, section: RequirementPageSection = 'stays'): Promise<ActivityRequirementsContract> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing plan's requirements GET with its exact page/section query and captured headers.
         * Carry cancellation and no-store behavior; the enclosing transport validates the generated projection and
         * classifies denial/recovery without treating schedule or roster visibility as requirements admission.
         */
        function readRequirements() {
            return transport.client.GET('/activity-plans/{planId}/requirements', {
                params: {path: {planId}, header: transport.headers(scope), query: {page, section}}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/${planId}/requirements/${section}/${page}`, scope, readRequirements, 'getActivityRequirements', validateActivityRequirements, signal)).data;
    }

    /**
     * Replace planId's requirement settings with the submitted flat generated draft under captured actor scope.
     * Validate structure before dispatch, preserving zero requirements and explicit null deadline values, and
     * map failures to the actual requirement controls. Return a validated mutation receipt from one PUT; the
     * server remains responsible for requirement/business admission and the caller retains uncertainty/draft handling.
     */
    async saveRequirements(planId: string, input: ActivityRequirementsInputContract, scope: FrontendRequestScope) {

        // Zero-valued requirements and explicit nulls survive generated structural validation.
        if (!validateActivityRequirementsInput(input)) {
            throw generatedInputError(validateActivityRequirementsInput.errors, path => activityRequirementField(path, input));
        }
        return this.transport.read('updateActivityRequirements', await this.transport.client.PUT('/activity-plans/{planId}/requirements', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Enter planId's recommendation workspace deliberately under the captured actor scope.
     * This POST may perform existing maintenance and automatic dispatch, so return its validated workspace
     * projection as a command result rather than using automatic read retries. The mounted entry/explicit-refresh
     * owner invokes it; background observation and uncertain-result recovery use the separate pure read instead.
     */
    async recommendationWorkspace(planId: string, scope: FrontendRequestScope): Promise<ActivityRecommendationsContract> {

        // The caller owns page entry/explicit refresh; ordinary query refresh uses the pure read.
        return this.transport.read('enterActivityRecommendations', await this.transport.client.POST('/activity-plans/{planId}/recommendations/entry', {
            params: {path: {planId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateActivityRecommendations, scope).data;
    }

    /**
     * Observe planId's current recommendation snapshot under captured scope and optional cancellation.
     * Use the pure GET and validate its generated workspace shape without maintenance or enqueueing another job.
     * Its read family supports authority and unknown-command recovery; seeing a snapshot does not acknowledge
     * warnings, choose a batch or grant application of recommendations to the schedule.
     */
    async recommendations(planId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<ActivityRecommendationsContract> {
        const transport = this.transport;

        /**
         * Dispatch only the enclosing plan's pure recommendation GET with captured headers and cancellation.
         * Disable browser caching; the enclosing read validates the workspace while preserving the domain distinction
         * between observing current recommendations and deliberately entering or generating the workspace.
         */
        function readRecommendations() {
            return transport.client.GET('/activity-plans/{planId}/recommendations', {
                params: {path: {planId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/${planId}/recommendations`, scope, readRecommendations, 'getActivityRecommendations', validateActivityRecommendations, signal)).data;
    }

    /**
     * Preview the supplied recommendation review batch for planId under captured scope and optional signal.
     * Validate the generated batch before POST, then admit the warning-preview projection and its opaque digest.
     * The explicit review owner retains that digest for this intent; preview does not apply recommendations,
     * grant command authority or automatically acknowledge warnings that may change before the later write.
     */
    async previewRecommendations(planId: string, input: ActivityRecommendationReviewContract, scope: FrontendRequestScope, signal?: AbortSignal) {

        // The preview carries the same generated draft that application will submit.
        if (!validateActivityRecommendationReview(input)) throw generatedInputError(validateActivityRecommendationReview.errors, () => undefined);
        return this.transport.read('previewActivityRecommendations', await this.transport.client.POST('/activity-plans/{planId}/recommendations/warnings', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: input, signal, cache: 'no-store',
        }), validateActivityRecommendationPreview, scope).data;
    }

    /**
     * Apply the submitted recommendation application batch once for planId under captured actor scope.
     * Validate its generated review/acknowledgement structure before POST and return the validated application
     * result; the server rechecks current sources and warning evidence inside its existing write workflow.
     * Uncertain delivery cannot prove absence and is resolved by the command owner without automatic replay.
     */
    async applyRecommendations(planId: string, input: ActivityRecommendationApplicationContract, scope: FrontendRequestScope) {

        // The server rechecks current sources and warnings before its existing transaction writes.
        if (!validateActivityRecommendationApplication(input)) throw generatedInputError(validateActivityRecommendationApplication.errors, () => undefined);
        return this.transport.read('applyActivityRecommendations', await this.transport.client.POST('/activity-plans/{planId}/recommendations/apply', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateActivityRecommendationApplyResult, scope).data;
    }

    /**
     * Deliberately request automatic recommendations for planId under the captured actor scope.
     * Return the validated queue receipt containing the coordinator's job identity/coalescing decision, leaving
     * computation and scheduling with the domain owner. This POST is a command; polling observes its known job
     * and never becomes another generation request merely because transport delivery was uncertain.
     */
    async generateRecommendations(planId: string, scope: FrontendRequestScope) {
        return this.transport.read('generateActivityRecommendations', await this.transport.client.POST('/activity-plans/{planId}/recommendations/auto', {
            params: {path: {planId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateActivityRecommendationQueued, scope).data;
    }

    /**
     * Observe a known recommendation jobId within planId under captured scope and optional cancellation.
     * Validate the generated job-result envelope and return its job projection, preserving the domain identity
     * in the read recovery key. This method does not generate, adopt or apply recommendations; the mounted
     * workspace controls polling eligibility, cancellation and publication as the job transitions.
     */
    async recommendationJob(planId: string, jobId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<ActivityRecommendationJobContract> {
        const transport = this.transport;

        /**
         * Dispatch the exact planId/jobId status GET with the enclosing captured headers and signal.
         * Keep no-store behavior and leave envelope validation/read recovery to the transport; a successful response
         * only observes that known domain job rather than dispatching another computation or applying its batch.
         */
        function readJob() {
            return transport.client.GET('/activity-plans/{planId}/recommendations/auto/{jobId}', {
                params: {path: {planId, jobId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/${planId}/recommendations/jobs/${jobId}`, scope, readJob,
            'getActivityRecommendationJob', validateActivityRecommendationJobResult, signal)).data.job;
    }

    /**
     * Create a schedule slot in planId from the supplied generated values under captured actor scope.
     * Reject malformed fields before dispatch with the actual slot-control diagnostics, then return a validated
     * mutation receipt from one POST. The server owns slot/business admission; the caller keeps unsaved inputs
     * and resolves uncertain completion without assuming that no slot was created or replaying the command.
     */
    async addSlot(planId: string, input: ActivityNewSlotContract, scope: FrontendRequestScope) {
        if (!validateActivityNewSlot(input)) throw generatedInputError(validateActivityNewSlot.errors, path => activityInputField(path));
        return this.transport.read('addActivitySlot', await this.transport.client.POST('/activity-plans/{planId}/slots', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Patch slotId in planId with the supplied sparse values under the editor's captured token and actor scope.
     * Validate the distinct slot-patch contract before dispatch, send If-Match and return a validated receipt.
     * Generated field feedback does not renew comparison evidence or merge a concurrent schedule edit; server
     * field/command checks and the mounted draft lifecycle continue to determine the outcome.
     */
    async updateSlot(planId: string, slotId: string, input: ActivitySlotPatchContract, token: string, scope: FrontendRequestScope) {
        if (!validateActivitySlotPatch(input)) throw generatedInputError(validateActivitySlotPatch.errors, path => activityInputField(path));
        return this.transport.read('updateActivitySlot', await this.transport.client.PATCH('/activity-plans/{planId}/slots/{slotId}', {
            params: {path: {planId, slotId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Delete slotId from planId once under the captured actor scope and validate the mutation acknowledgement.
     * The server owns schedule-command admission and dependent assignment cleanup; no comparison token absent
     * from this operation is fabricated. The mounted owner classifies uncertainty and refreshes affected reads
     * before treating the displayed slot as definitively removed.
     */
    async deleteSlot(planId: string, slotId: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteActivitySlot', await this.transport.client.DELETE('/activity-plans/{planId}/slots/{slotId}', {
            params: {path: {planId, slotId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Submit the requested Activity order under planId's reviewed order token and captured actor scope.
     * Attach If-Match and include windowStart only when nonempty so a dated window keeps its actual order scope.
     * Validate the mutation receipt while leaving current slot-set, position and conflict checks to the server;
     * this adapter neither normalizes the requested order nor replaces a stale draft token after dispatch.
     */
    async reorder(planId: string, order: ActivityOrderInputContract['order'], token: string, scope: FrontendRequestScope, windowStart?: string) {
        return this.transport.read('updateActivityOrder', await this.transport.client.PUT('/activity-plans/{planId}/slot-order', {
            params: {path: {planId}, header: {...this.transport.headers(scope), 'If-Match': token}},
            body: {order, ...(windowStart ? {windowStart} : {})}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Preview this actor's assignment warnings for slotId in planId with optional cancellation and captured scope.
     * POST an empty preview body and return its validated warning projection, including any opaque review digest.
     * The preview never writes an assignment or grants permission; its explicit feature review retains evidence
     * for the later single assignment intent rather than acknowledging another slot or changed warning set.
     */
    async warnings(planId: string, slotId: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const response = await this.transport.client.POST('/activity-plans/{planId}/slots/{slotId}/warnings', {
            params: {path: {planId, slotId}, header: this.transport.headers(scope)}, body: {}, signal, cache: 'no-store',
        });
        return this.transport.read('previewActivityAssignment', response, validateActivityWarningPreview, scope).data;
    }

    /**
     * Submit the supplied self-assignment intent for slotId within planId under captured actor scope.
     * Return the validated mutation acknowledgement after one PUT; the generated input carries the caller's
     * review/acknowledgement choice and the server rechecks current warning and assignment rules. No optimistic
     * assignment or automatic uncertain-result replay occurs here; the command owner reconciles current state.
     */
    async assign(planId: string, slotId: string, input: ActivityAssignmentInputContract, scope: FrontendRequestScope) {
        return this.transport.read('setActivityAssignment', await this.transport.client.PUT('/activity-plans/{planId}/slots/{slotId}/self-assignment', {
            params: {path: {planId, slotId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove the explicit persisted assignmentId from planId under captured actor scope.
     * Return only the validated mutation receipt; the server determines removal permission and current row
     * identity. The handle identifies a selected assignment rather than a Profile switch or a guessed slot,
     * and the mounted owner settles uncertain completion before changing the displayed schedule/roster.
     */
    async removeAssignment(planId: string, assignmentId: string, scope: FrontendRequestScope) {
        return this.transport.read('removeActivityAssignment', await this.transport.client.DELETE('/activity-plans/{planId}/assignments/{assignmentId}', {
            params: {path: {planId, assignmentId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Create the named Activity role under planId and captured actor scope, returning a validated acknowledgement.
     * Validate the generated role-name bounds before POST and map a local rejection to the visible role control.
     * The caller retains its editable suggestion on failure; server business admission and uniqueness remain
     * authoritative, and an uncertain creation result cannot be automatically replayed as a fresh role intent.
     */
    async createRole(planId: string, name: string, scope: FrontendRequestScope) {

        // Role suggestions remain editable after a rejected name. Use the same
        // generated bounds as the server before dispatching this creation once.
        if (!validateActivityRoleInput({name})) {
            throw generatedInputError(validateActivityRoleInput.errors, () => ({label: 'activity.role'}));
        }
        return this.transport.read('addActivityRole', await this.transport.client.POST('/activity-plans/{planId}/roles', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: {name}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Replace the submitted role-assignment selection for slotId within planId under captured actor scope.
     * Send the generated selection once and validate its mutation acknowledgement; the server owns current
     * role/participant eligibility and schedule-command permission. This adapter performs no local assignment
     * calculation and leaves dependent schedule/roster refresh and uncertain outcomes with the mounted command owner.
     */
    async saveRoleAssignments(planId: string, slotId: string, input: ActivityRoleAssignmentsInputContract, scope: FrontendRequestScope) {
        return this.transport.read('updateActivityRoleAssignments', await this.transport.client.PUT('/activity-plans/{planId}/slots/{slotId}/role-assignments', {
            params: {path: {planId, slotId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Create an Activity text field in planId from the supplied generated input and captured actor scope.
     * Validate the distinct nonblank-label creation rules before POST and map recognized failures to rendered
     * controls; return a validated mutation receipt. The field is not allocated on local rejection, while server
     * permission/business decisions and uncertain creation recovery remain with their existing owners.
     */
    async addTextField(planId: string, input: ActivityTextFieldInputContract, scope: FrontendRequestScope) {
        if (!validateActivityTextFieldInput(input)) throw generatedInputError(validateActivityTextFieldInput.errors, path => activityInputField(path));
        return this.transport.read('addActivityTextField', await this.transport.client.POST('/activity-plans/{planId}/text-fields', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Update textFieldId within planId using its supplied generated patch and the editor's captured token/scope.
     * Validate the saved-field patch rules, which deliberately differ from nonblank creation titles, then send
     * If-Match and validate the acknowledgement. This method does not borrow creation constraints, renew stale
     * comparison evidence or discard the user's retained text after a conflict or uncertain response.
     */
    async updateTextField(planId: string, textFieldId: string, input: ActivityTextFieldPatchContract, token: string, scope: FrontendRequestScope) {

        // Saved-title edits deliberately retain their existing empty-title rule;
        // the distinct patch schema, rather than creation, owns this validation.
        if (!validateActivityTextFieldPatch(input)) throw generatedInputError(validateActivityTextFieldPatch.errors, path => activityInputField(path));
        return this.transport.read('updateActivityTextField', await this.transport.client.PUT('/activity-plans/{planId}/text-fields/{textFieldId}', {
            params: {path: {planId, textFieldId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Delete textFieldId from planId against its reviewed comparison token and captured actor scope.
     * Send one DELETE with If-Match and validate the mutation acknowledgement; server command/field admission
     * and current comparison determine the result. The mounted owner controls draft retirement and dependent
     * refresh instead of this adapter treating a transport failure as proof that the field still exists.
     */
    async deleteTextField(planId: string, textFieldId: string, token: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteActivityTextField', await this.transport.client.DELETE('/activity-plans/{planId}/text-fields/{textFieldId}', {
            params: {path: {planId, textFieldId}, header: {...this.transport.headers(scope), 'If-Match': token}}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    // The feature owns discovery authorization and cache families. The shared picker only
    // renders and selects the supplied options, so another feature can reuse its behavior.
    readonly eventPicker: FrontendEventPickerSource = {

        /**
         * Read Activity's admitted Event destinations for the supplied filter/page/selection query and actor scope.
         * Forward the optional signal to events and resolve its validated picker projection; page/filter keys below
         * keep the shared picker inside the Activity query family. Choosing an option remains a draft, while the later
         * plan-association command rechecks destination admission under its independently reviewed settings token.
         */
        search: (query, scope, signal) => this.events(query, scope, signal),
        pageKey: activityKeys.eventPage,
        filterKey: activityKeys.eventFilters,
    };

    /**
     * Read planId's admitted schedule with captured scope, optional signal and matching prior snapshot.
     * An optional nonempty windowStart selects the dated window in both query and recovery identity; previous
     * must belong to that same plan/window representation before its ETag can support admitted 304 reuse.
     * Return the validated body/ETag pair while schedule rendering, window changes and drafts remain caller-owned.
     */
    async activity(planId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<List>, windowStart?: string): Promise<FrontendRead<List>> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing Activity schedule GET with its planId, captured headers and prior ETag if present.
         * Include the dated-window query only for nonempty windowStart, retain cancellation and disable browser
         * caching. The enclosing read owns response/304 validation; this callback stores no independent schedule.
         */
        function readActivity() {
            return transport.client.GET('/activity-plans/{planId}', {
                params: {path: {planId}, header: transport.headers(scope, previous?.etag),
                    ...(windowStart ? {query: {windowStart}} : {})}, signal, cache: 'no-store',
            });
        }
        return transport.readJson(`activity/${planId}${windowStart ? '/' + windowStart : ''}`, scope,
            readActivity, 'getActivityPlan', validateActivityView, signal, previous);
    }

    /**
     * Read the identified Activity plan's admitted root-field baseline under captured scope and optional cancellation.
     * Pass only a same-resource previous snapshot for conditional reuse; the transport admits a 304 against that
     * snapshot and current known actor scope. Require usable response comparison evidence after body validation,
     * so malformed or absent ETags cannot open an editor even when visible field data is otherwise valid.
     */
    async metadata(planId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<Metadata>): Promise<FrontendRead<Metadata>> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing metadata read with its planId, captured headers and optional previous ETag.
         * Carry cancellation and disable browser caching; the enclosing metadata owner validates both the permitted
         * field projection and its comparison header rather than this callback creating a separate baseline.
         */
        function readMetadata() {
            return transport.client.GET('/activity-plans/{planId}/metadata', {
                params: {path: {planId}, header: transport.headers(scope, previous?.etag)}, signal, cache: 'no-store',
            });
        }
        const result = await transport.readJson(`activity/${planId}/metadata`, scope, readMetadata, 'getActivityMetadata', validateActivityMetadata, signal, previous);
        this.transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Submit the supplied sparse root-field patch for planId against the etag reviewed by the editor.
     * Generated input validation fails before dispatch and maps recognized fields to their actual control labels.
     * Return validated metadata with a fresh usable ETag; server field grants, archive checks and optimistic conflict
     * remain authoritative, and saved values or a stale token never renew the draft's authority by themselves.
     */
    async saveMetadata(planId: string, patch: ActivityMetadataPatchContract, etag: string,
        scope: FrontendRequestScope): Promise<FrontendRead<Metadata>> {

        // Structural validation precedes transport; business/field checks remain server-owned.
        if (!validateActivityMetadataPatch(patch)) throw generatedInputError(validateActivityMetadataPatch.errors, path => activityInputField(path));

        const result = this.transport.read('updateActivityMetadata', await this.transport.client.PATCH('/activity-plans/{planId}/metadata', {
            params: {path: {planId}, header: {...this.transport.headers(scope), 'If-Match': etag}}, body: patch, cache: 'no-store',
        }), validateActivityMetadata, scope);

        // Response headers use the same generated bound as every field-token body.
        this.transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Read the planId settings projection under its own admission, captured actor scope and optional signal.
     * Validate the generated permitted-panel/token shape and retain this read family's recovery key; detail or
     * metadata visibility cannot substitute for settings permission. The mounted settings owner decides how the
     * result is published and how existing drafts react to changed grants or comparison evidence.
     */
    async settings(planId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<ActivitySettingsContract> {
        const transport = this.transport;

        /**
         * Dispatch only this captured Activity plan's settings GET with the enclosing scope and cancellation signal.
         * Disable browser HTTP caching so grants/tokens come from current server admission; validation, cooldown and
         * result publication remain with the enclosing transport/read and mounted settings owners.
         */
        function readSettings() {
            return transport.client.GET('/activity-plans/{planId}/settings', {
                params: {path: {planId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/${planId}/settings`, scope, readSettings, 'getActivitySettings', validateActivitySettings, signal)).data;
    }

    /**
     * Read creation-page admission for the exact optional returnTo destination and Event context eventId.
     * The captured scope and optional signal belong to this read; destination and Event selection are included
     * in its recovery identity. Return the generated entry projection while leaving account/creation admission
     * and bounded return-destination policy to the server, independently of any duplicated source values.
     */
    async createEntry(scope: FrontendRequestScope, signal?: AbortSignal,
        returnTo?: string, eventId?: string): Promise<ActivityCreateEntryContract> {
        const transport = this.transport;

        /**
         * Dispatch the creation-entry GET using the enclosing returnTo/eventId query and captured headers.
         * Cancellation stays attached to the caller's read, and no-store avoids reusing admission through browser cache.
         * This callback neither creates a plan nor treats an optional Event ID as proof that linkage is allowed.
         */
        function readCreationEntry() {
            return transport.client.GET('/activity-plans/create-entry', {
                params: {query: {returnTo, eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson('activity/create-entry/' + (returnTo ?? '') + '/' + (eventId ?? ''), scope, readCreationEntry, 'getActivityCreateEntry', validateActivityCreateEntry, signal)).data;
    }

    /**
     * Read planId route admission for the explicit detail/guest view intent and captured actor scope.
     * Validate the entry projection with the optional cancellation signal and a key that includes the requested view.
     * The caller must use that server decision for its actual destination; session presence or permission on one
     * projection cannot establish admission to the other route, and no guest identity is created by this read.
     */
    async resourceEntry(planId: string, view: EntityEntryRetirementSource['intent'], scope: FrontendRequestScope,
        signal?: AbortSignal): Promise<ActivityResourceEntryContract> {
        const transport = this.transport;

        /**
         * Dispatch this Activity plan's entry GET with the exact requested view query and captured actor headers.
         * Keep the enclosing cancellation signal and no-store behavior; the enclosing method validates the route
         * projection rather than loading private detail/settings or guessing a destination in this callback.
         */
        function readResourceEntry() {
            return transport.client.GET('/activity-plans/{planId}/entry', {
                params: {path: {planId}, query: {view}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/${planId}/entry/${view}`, scope, readResourceEntry, 'getActivityResourceEntry', validateActivityResourceEntry, signal)).data;
    }

    /**
     * Read only the source planId's admitted copyable values for optional destination Event eventId.
     * Scope/signal fence the read and the destination participates in its recovery key; validated copied content
     * excludes assignments, administrators and file bytes. Source visibility and returned values do not grant
     * creation or destination linkage, which the separate entry and creation commands must still establish.
     */
    async duplicate(planId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        eventId?: string): Promise<ActivityDuplicateContract> {
        const transport = this.transport;

        /**
         * Dispatch the source duplication GET with captured headers, optional destination Event and signal.
         * Disable browser caching and leave output validation to the enclosing duplication read; no writes, grants,
         * source assignment transfer or destination selection occur in this request callback.
         */
        function readDuplicate() {
            return transport.client.GET('/activity-plans/{planId}/duplicate', {
                params: {path: {planId}, query: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/${planId}/duplicate/${eventId ?? ''}`, scope, readDuplicate, 'getActivityDuplicate', validateActivityDuplicate, signal)).data;
    }

    /**
     * Create an Activity plan from generated input, optional image and captured actor scope.
     * Validate the complete machine data before multipart dispatch, retaining source slots so error paths can
     * identify their displayed day and position. Return the validated creation receipt; file/business admission
     * stays server-owned and uncertain delivery cannot establish absence or authorize automatic creation replay.
     */
    async createActivity(input: ActivityCreateInputContract, image: File | null,
        scope: FrontendRequestScope): Promise<ActivityCreatedContract> {

        // Validate machine data before adapting it to the established multipart envelope.
        // The image is a separate part rather than a second handwritten creation schema.
        const slots = input.slots;
        if (!validateActivityCreateInput(input)) {
            throw generatedInputError(validateActivityCreateInput.errors, path => activityInputField(path, slots));
        }

        const form = createMultipartForm(input, image);

        // Preserve captured actor/CSRF context through upload and response classification.
        // A lost response cannot be treated as proof that no list was created.
        return this.transport.read('createActivityPlan', await this.transport.client.POST('/activity-plans', {
            params: {header: this.transport.headers(scope)}, body: {data: input}, bodySerializer: () => form, cache: 'no-store',
        }), validateActivityCreated, scope).data;
    }

    /**
     * Search the feature's admitted Event destinations for the supplied filter, paging and selected-ID query.
     * Carry captured scope and optional cancellation; the complete query participates in the read recovery key.
     * Return validated picker options, leaving eligibility and final association change with their server owners;
     * displayed titles and the currently selected option do not grant linkage permission.
     */
    async events(query: FrontendEventPickerQuery,
        scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the enclosing Event-option query with the same captured actor headers and signal.
         * Disable browser caching so option admission is current; the feature owns this endpoint and its key family,
         * while the reusable picker only renders the validated response and records an explicit selection.
         */
        function readEventOptions() {
            return transport.client.GET('/activity-plans/events', {
                params: {query, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/events/${JSON.stringify(query)}`, scope, readEventOptions, 'searchActivityEvents', validateEventPickerOptions, signal)).data;
    }

    /**
     * Apply the supplied Event-change input to planId against the settings token the caller reviewed.
     * Send If-Match and captured actor headers, then validate the association-change result before returning it.
     * The existing server association owner rechecks source/destination eligibility; picker discovery alone
     * cannot authorize this write and the adapter never substitutes a more recent comparison token.
     */
    async linkEvent(planId: string, input: EntityEventChangeInputContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('updateActivityEvent', await this.transport.client.PUT('/activity-plans/{planId}/event', {
            params: {path: {planId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: input, cache: 'no-store',
        }), validateEntityEventChangeResult, scope).data;
    }

    /**
     * Replace the selected Activity plan's default-permission mask fields with defaults under reviewed token/scope.
     * Send the generated body and If-Match once, returning a validated mutation acknowledgement. The server owns
     * allowed mask bits, field/method grants and conflict checks; these defaults describe later feature behavior
     * and do not independently grant the acting browser a command or settings admission.
     */
    async setDefaults(planId: string, defaults: PermissionDefaultsPatchContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('updateActivityDefaults', await this.transport.client.PUT('/activity-plans/{planId}/default-permissions', {
            params: {path: {planId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: defaults, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Search admitted account-Profile choices for planId using q, captured actor scope and optional signal.
     * Keep plan and query in the transport read family and validate the generated Profile-option response.
     * The server owns management discovery and filtering; displayed usernames/Profile IDs are assignment choices,
     * not a request to switch the current actor, and cancellation/recovery remain attached to this read.
     */
    async profiles(planId: string, q: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the enclosing list-scoped Profile search with its exact q query and captured headers.
         * Carry cancellation and no-store; the enclosing method validates the option projection and the mounted picker
         * controls publication, so this callback cannot promote a search result into identity or administrator state.
         */
        function readProfileOptions() {
            return transport.client.GET('/activity-plans/{planId}/profiles', {
                params: {path: {planId}, query: {q}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`activity/${planId}/profiles/${q}`, scope, readProfileOptions, 'searchActivityProfiles', validateEntityAdministratorProfileOptions, signal)).data;
    }

    /**
     * Add the administrator described by input to planId under the reviewed settings token and actor scope.
     * Send one generated command body with If-Match and return its validated acknowledgement. Profile admission,
     * mask validity and management permission stay server-owned; search visibility does not establish any grant,
     * and uncertain completion does not authorize automatically replaying administrator creation.
     */
    async addAdmin(planId: string, input: EntityAdministratorInputContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('addActivityAdmin', await this.transport.client.POST('/activity-plans/{planId}/admins', {
            params: {path: {planId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Set profileId's administrator mask on planId using the caller's reviewed token and captured scope.
     * Return a validated mutation receipt after one PATCH with If-Match; the server enforces mask/grant/conflict
     * rules. This edits the selected administrator record and neither selects the acting Profile nor refreshes
     * an old draft's comparison evidence after concurrent settings changes.
     */
    async updateAdmin(planId: string, profileId: string, mask: number, token: string, scope: FrontendRequestScope) {
        return this.transport.read('updateActivityAdmin', await this.transport.client.PATCH('/activity-plans/{planId}/admins/{profileId}', {
            params: {path: {planId, profileId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: {mask}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove profileId's administrator membership from planId under the reviewed token and actor scope.
     * Send If-Match and validate the acknowledgement; server policy determines whether this actor may remove
     * that membership. No local permission recalculation or Profile switch occurs here, and the mounted owner
     * refreshes admitted settings only through the existing command result/recovery lifecycle.
     */
    async removeAdmin(planId: string, profileId: string, token: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteActivityAdmin', await this.transport.client.DELETE('/activity-plans/{planId}/admins/{profileId}', {
            params: {path: {planId, profileId}, header: {...this.transport.headers(scope), 'If-Match': token}}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Read planId's admitted header image as a Blob under captured scope and optional cancellation.
     * The binary transport owner retains actor admission and read recovery for this image family; HTTP/API
     * failures follow the shared error policy instead of being mistaken for image bytes. Object-URL creation,
     * revocation and current component publication belong to the caller rather than this feature adapter.
     */
    async header(planId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<Blob> {
        const transport = this.transport;

        /**
         * Dispatch the header GET with success decoding set to Blob and the captured headers/signal.
         * openapi-fetch retains its ordinary JSON/text decoder for error responses, so the enclosing image transport
         * can apply shared validated rejections and Retry-After behavior without a second error parser or timer.
         */
        function readHeader() {
            return transport.client.GET('/activity-plans/{planId}/header', {
                params: {path: {planId}, header: transport.headers(scope)}, signal, cache: 'no-store', parseAs: 'blob',
            });
        }

        return transport.readHeaderImage(`activity/${planId}/header`, scope, readHeader, signal);
    }

    /**
     * Replace planId's header with the chosen image bytes under the file draft's captured token and scope.
     * Create the established multipart envelope separately from its generated filename placeholder and send
     * If-Match once; the controller owns file admission, locked comparison and committed cleanup. Return only
     * a validated acknowledgement, leaving draft retention and uncertain completion to the command owner.
     */
    async uploadHeader(planId: string, image: File, token: string, scope: FrontendRequestScope) {

        // Keep the chosen bytes separate from their generated filename placeholder.
        // The serializer supplies the actual multipart body without copying upload policy.
        const form = createMultipartForm(null, image);

        // Send the token captured when this file was chosen, never a newer settings token
        // obtained while the draft was waiting. The shared command owner handles recovery.
        return this.transport.read('uploadActivityHeader', await this.transport.client.PUT('/activity-plans/{planId}/header', {
            params: {path: {planId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: {image: image.name}, bodySerializer: () => form, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove planId's header under the caller's reviewed comparison token and captured actor scope.
     * Send one DELETE with If-Match and return a validated mutation receipt; server permission, comparison and
     * committed file cleanup remain with the existing upload owner. The adapter neither revokes the displayed
     * Object URL nor discards a waiting file draft before its mounted command owner classifies the result.
     */
    async removeHeader(planId: string, token: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteActivityHeader', await this.transport.client.DELETE('/activity-plans/{planId}/header', {
            params: {path: {planId}, header: {...this.transport.headers(scope), 'If-Match': token}}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Archive planId, or restore it when restore is true, under the supplied captured actor scope.
     * Choose the corresponding existing POST endpoint and validate its mutation acknowledgement without
     * adding comparison semantics absent from the command. Server archive/restore policy determines the result;
     * the caller reconciles displayed content, grants and drafts after confirmed or uncertain completion.
     */
    async archive(planId: string, restore: boolean, scope: FrontendRequestScope) {
        const options = {params: {path: {planId}, header: this.transport.headers(scope)}, cache: 'no-store' as const};
        return this.transport.read(restore ? 'restoreActivityPlan' : 'archiveActivityPlan', restore ? await this.transport.client.POST('/activity-plans/{planId}/restore', options)
            : await this.transport.client.POST('/activity-plans/{planId}/archive', options), validateMutationResult, scope).data;
    }

    /**
     * Set whether planId's existing automatic-archive scheduling is paused under captured actor scope.
     * Send the explicit paused boolean once and validate the mutation acknowledgement; this scheduler control
     * is distinct from a manual archive/restore command. Server domain rules own its effect, while the mounted
     * settings owner reconciles displayed scheduling state after confirmed or uncertain completion.
     */
    async automate(planId: string, paused: boolean, scope: FrontendRequestScope) {
        const result = await this.transport.client.PUT('/activity-plans/{planId}/automatic-archive', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: {paused}, cache: 'no-store',
        });
        return this.transport.read('setActivityAutomaticArchival', result, validateMutationResult, scope).data;
    }

    /**
     * Delete planId's Activity resource once under captured actor scope and validate the mutation receipt.
     * The server owns deletion admission and dependent cleanup, and this adapter adds no implicit comparison
     * semantics. The mounted command owner settles uncertainty, affected read retirement and navigation before
     * treating the displayed plan as definitively deleted.
     */
    async deleteActivity(planId: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteActivityPlan', await this.transport.client.DELETE('/activity-plans/{planId}', {
            params: {path: {planId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Read planId's public guest-entry presentation under captured scope and optional cancellation.
     * Validate the generated guest surface through its separate read family without fetching private detail
     * or settings. This only prepares the guest form; registering an identity and confirming its resulting
     * context/destination remain an explicit separate command owned by the identity workflow.
     */
    async guestEntry(planId: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch this Activity plan's guest-entry GET with captured headers, cancellation and no-store behavior.
         * The enclosing method validates public presentation; this callback performs no registration and does not
         * use a detail/settings projection or session presence as a substitute for guest-route admission.
         */
        function readGuestEntry() {
            return transport.client.GET('/activity-plans/{planId}/guest', {
                params: {path: {planId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson('activity/' + planId + '/guest', scope, readGuestEntry, 'getActivityGuestEntry', validateGuestEntry, signal)).data;
    }

    /**
     * Submit the supplied guest-registration input once for planId under the captured source actor scope.
     * Pass the result to the shared identity-transition classifier rather than treating it as an ordinary data
     * mutation; the caller must settle confirmed context and destination before publishing another actor's UI.
     * An uncertain registration is not automatically replayed and this method performs no navigation itself.
     */
    async registerGuest(planId: string, input: GuestRegistrationInputContract, scope: FrontendRequestScope) {
        return this.transport.identity("registerActivityGuest", await this.transport.client.POST('/activity-plans/{planId}/guest', {
            params: {path: {planId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), scope);
    }
}

/**
 * Map a generated requirements JSON-pointer error to the actual requirement control identity.
 * Use input to label a stay row by its stayDays value rather than a compacted array index; role/override
 * collections receive group labels because filtering can remove blank draft rows. Return undefined for
 * unrecognized paths so shared diagnostics keep their fallback, without changing generated validation rules.
 */
function activityRequirementField(path: string, input: ActivityRequirementsInputContract): FrontendInputField | undefined {
    if (path === '/generalRequiredShifts') return {label: 'activity.requirements.baseline'};
    if (path === '/bindingDeadline') return {label: 'activity.requirements.deadline'};
    if (path === '/assignmentMode') return {label: 'activity.requirements.mode'};
    if (path === '/roundingMode') return {label: 'activity.requirements.rounding'};
    const stay = /^\/stayRequirements\/(\d+)\//u.exec(path);
    if (stay) return {label: 'activity.requirements.requiredShifts', row: {label: 'activity.requirements.stays',
            number: input.stayRequirements[Number(stay[1])]?.stayDays ?? Number(stay[1]) + 1}};
    if (path.startsWith('/roleRequirements/')) return {label: 'activity.requirements.roles'};
    if (path.startsWith('/overrides/')) return {label: 'activity.requirements.overrides'};
    return undefined;
}

/**
 * Map a generated Activity root/slot error path to the corresponding rendered control label.
 * When source slots are supplied, label a flattened slot by its stored position plus one and its day;
 * without that context return the field label alone. Recognize Event/default-permission controls separately
 * and leave unknown paths undefined; this presentation mapping neither validates values nor exposes source IDs.
 */
function activityInputField(path: string, slots?: ActivityCreateInputContract['slots']): FrontendInputField | undefined {
    const match = /^\/slots\/(\d+)\/(\w+)$/u.exec(path);
    const field = match ? match[2] : path.slice(1);
    const label = field === 'title' ? 'packing.title' : field === 'description' ? 'packing.description' : field === 'text' ? 'activity.text'
        : field === 'startDate' || field === 'day' ? 'event.startDateLabel' : field === 'endDate' ? 'event.endDateLabel'
            : field === 'startTime' ? 'activity.startTime' : field === 'endTime' ? 'activity.endTime'
                : field === 'maxAssignees' ? 'activity.maxParticipants' : undefined;
    const slot = match ? slots?.[Number(match[1])] : undefined;
    if (label) return {label, ...(slot ? {row: {label: 'validation.slot', number: slot.position + 1, day: slot.day}} : {})};
    if (path === '/eventId') return {label: 'eventPicker.currentEvent'};
    if (path.startsWith('/defaultPermissions')) return {label: 'packing.groupPermissions'};
    return undefined;
}

/**
 * Resolve one Activity adapter for the application's transport across mounted schedule/settings/workspace consumers.
 * Component wrappers share that binding while separate SSR requests retain their own instances; requirement drafts,
 * recommendation jobs, query snapshots and acknowledgement digests stay with their actual feature owners.
 */
export const useActivityApi = createFeatureApiResolver(ActivityApi);
