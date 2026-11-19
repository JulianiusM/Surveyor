/**
 * Owns the Event browser HTTP boundary across creation, summary, registration, roster, links and attached resources.
 * Each independently admitted section uses its actual generated contract and validator rather than deriving sibling
 * access from a visible summary. Metadata/header/admin operations carry reviewed comparison evidence where declared;
 * registration and child lifecycle commands preserve their existing command semantics. The application transport
 * owns captured actor admission and error/recovery classification, while mounted sections retain drafts, token
 * context, explicit actions and current-route publication.
 */


import type {
    EntityAdministratorInputContract,
    EventCreateEntryContract,
    EventCreateInputContract,
    EventCreatedContract,
    EventCreatedRegistrationLinkContract,
    EventDuplicateContract,
    EventMetadataPatchContract,
    EventParticipantsContract,
    EventRegistrationDateBaselineContract,
    EventRegistrationDatesContract,
    EventRegistrationInputContract,
    EventRegistrationLinkInputContract,
    EventRegistrationLinksContract,
    EventRegistrationReviewCommandContract,
    EventRegistrationReviewedInputContract,
    EventResourceEntryContract,
    EventSettingsContract,
    EventThingsToDoContract,
    EventViewContract,
    GuestRegistrationInputContract,
    MutationResultContract,
    NormalizedPermissionChangeReviewContract,
    PermissionDefaultsPatchContract,
    PreparedEventRegistrationLinksContract,
} from '../../../types/shared/ApiSchemas';
import type {FrontendEventMetadata as Metadata, FrontendEventChildType} from '../../../types/browser/FrontendEventTypes';

import type {FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import type {FrontendInputField} from '../../../types/browser/FrontendFeedbackTypes';
import {createFeatureApiResolver} from '../../app/transport/api';
import {validateGuestEntry} from '../../../../.generated/api/v1/browser/validateGuestEntry.mjs';
import {
    validateEventCreatedRegistrationLink,
} from '../../../../.generated/api/v1/browser/validateEventCreatedRegistrationLink.mjs';
import {
    validateEventRegistrationLinkInput,
} from '../../../../.generated/api/v1/browser/validateEventRegistrationLinkInput.mjs';
import {validateEventRegistrationDates} from '../../../../.generated/api/v1/browser/validateEventRegistrationDates.mjs';
import {validateEventRegistrationDateBaseline} from '../../../../.generated/api/v1/browser/validateEventRegistrationDateBaseline.mjs';
import {validateEventRegistrationReviewCommand} from '../../../../.generated/api/v1/browser/validateEventRegistrationReviewCommand.mjs';
import {validateEventRegistrationReviewedInput} from '../../../../.generated/api/v1/browser/validateEventRegistrationReviewedInput.mjs';
import {validateNormalizedPermissionChangeReview} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionChangeReview.mjs';
import {validateEventRegistrationInput} from '../../../../.generated/api/v1/browser/validateEventRegistrationInput.mjs';
import {createMultipartForm, generatedInputError} from '../../app/transport/transport';
import {validateEventCreateEntry} from '../../../../.generated/api/v1/browser/validateEventCreateEntry.mjs';
import {validateEventCreateInput} from '../../../../.generated/api/v1/browser/validateEventCreateInput.mjs';
import {validateEventCreated} from '../../../../.generated/api/v1/browser/validateEventCreated.mjs';
import {validateEventDuplicate} from '../../../../.generated/api/v1/browser/validateEventDuplicate.mjs';
import {validateEventMetadata} from '../../../../.generated/api/v1/browser/validateEventMetadata.mjs';
import {validateEventMetadataPatch} from '../../../../.generated/api/v1/browser/validateEventMetadataPatch.mjs';
import {validateEventResourceEntry} from '../../../../.generated/api/v1/browser/validateEventResourceEntry.mjs';
import {validateEventSettings} from '../../../../.generated/api/v1/browser/validateEventSettings.mjs';
import {validateMutationResult} from '../../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {
    validateEntityAdministratorProfileOptions,
} from '../../../../.generated/api/v1/browser/validateEntityAdministratorProfileOptions.mjs';
import {validateEventView} from '../../../../.generated/api/v1/browser/validateEventView.mjs';
import {validateEventParticipants} from '../../../../.generated/api/v1/browser/validateEventParticipants.mjs';
import {validateEventRegistrationLinks} from '../../../../.generated/api/v1/browser/validateEventRegistrationLinks.mjs';
import {validatePreparedEventRegistrationLinks} from '../../../../.generated/api/v1/browser/validatePreparedEventRegistrationLinks.mjs';
import {validateEventThingsToDo} from '../../../../.generated/api/v1/browser/validateEventThingsToDo.mjs';
import type {EntityRouteIntent} from '../../../types/browser/FrontendEntityTypes';

/**
 * Owns browser Event operations for independently admitted detail, roster, links, settings and attached resources.
 * The application transport supplies captured actor admission, generated dispatch and read/command failure
 * classification; this adapter chooses actual Event endpoints, validators, token placement and multipart
 * serialization. It returns evidence to mounted feature owners without combining sibling permissions,
 * spending registration bypasses during reads or publishing another actor's state itself.
 */
export class EventApi {

    /**
     * Bind this feature adapter to the supplied application's transport for its whole request/app lifetime.
     * The transport supplies generated HTTP dispatch, captured actor headers, response admission and read recovery;
     * construction performs no request and creates no Event, settings or identity cache of its own.
     */
    constructor(private readonly transport: FrontendApi) {}

    /**
     * Read the identified Event's admitted root-field baseline under captured scope and optional cancellation.
     * Pass only a same-resource previous snapshot for conditional reuse; the transport admits a 304 against that
     * snapshot and current known actor scope. Require usable response comparison evidence after body validation,
     * so malformed or absent ETags cannot open an editor even when visible field data is otherwise valid.
     */
    async metadata(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<Metadata>): Promise<FrontendRead<Metadata>> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing metadata read with its eventId, captured headers and optional previous ETag.
         * Carry cancellation and disable browser caching; the enclosing metadata owner validates both the permitted
         * field projection and its comparison header rather than this callback creating a separate baseline.
         */
        function readMetadata() {
            return transport.client.GET('/events/{eventId}/metadata', {
                params: {path: {eventId}, header: transport.headers(scope, previous?.etag)}, signal, cache: 'no-store',
            });
        }
        const result = await transport.readJson(`event/${eventId}/metadata`, scope, readMetadata, 'getEventMetadata', validateEventMetadata, signal, previous);
        this.transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Submit the supplied sparse root-field patch for eventId against the etag reviewed by the editor.
     * Generated input validation fails before dispatch and maps recognized fields to their actual control labels.
     * Return validated metadata with a fresh usable ETag; server field grants, archive checks and optimistic conflict
     * remain authoritative, and saved values or a stale token never renew the draft's authority by themselves.
     */
    async saveMetadata(eventId: string, patch: EventMetadataPatchContract, etag: string,
        scope: FrontendRequestScope): Promise<FrontendRead<Metadata>> {

        // Structural validation precedes transport; business/field checks remain server-owned.
        if (!validateEventMetadataPatch(patch)) throw generatedInputError(validateEventMetadataPatch.errors, eventInputField);

        const result = this.transport.read('updateEventMetadata', await this.transport.client.PATCH('/events/{eventId}/metadata', {
            params: {path: {eventId}, header: {...this.transport.headers(scope), 'If-Match': etag}}, body: patch, cache: 'no-store',
        }), validateEventMetadata, scope);

        // Response headers use the same generated bound as every field-token body.
        this.transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Read the eventId settings projection under its own admission, captured actor scope and optional signal.
     * Validate the generated permitted-panel/token shape and retain this read family's recovery key; detail or
     * metadata visibility cannot substitute for settings permission. The mounted settings owner decides how the
     * result is published and how existing drafts react to changed grants or comparison evidence.
     */
    async settings(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<EventSettingsContract> {
        const transport = this.transport;

        /**
         * Dispatch only this captured Event's settings GET with the enclosing scope and cancellation signal.
         * Disable browser HTTP caching so grants/tokens come from current server admission; validation, cooldown and
         * result publication remain with the enclosing transport/read and mounted settings owners.
         */
        function readSettings() {
            return transport.client.GET('/events/{eventId}/settings', {
                params: {path: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/settings`, scope, readSettings, 'getEventSettings', validateEventSettings, signal)).data;
    }

    /**
     * Read Event creation-page admission under captured scope and optional cancellation for exact returnTo.
     * The requested return destination participates in the read family, while the server owns account admission
     * and bounded destination policy. Return the generated entry projection independently of copied Event
     * content; reading this surface neither creates an Event nor establishes permission from a source copy.
     */
    async createEntry(scope: FrontendRequestScope, signal?: AbortSignal,
        returnTo?: string): Promise<EventCreateEntryContract> {
        const transport = this.transport;

        /**
         * Dispatch the Event creation-entry GET with optional returnTo, captured actor headers and signal.
         * Disable browser caching and let the enclosing transport validate admission; no source Event context,
         * creation command or navigation is inferred by this request callback.
         */
        function readCreationEntry() {
            return transport.client.GET('/events/create-entry', {
                params: {query: {returnTo}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson('event/create-entry/' + (returnTo ?? ''), scope, readCreationEntry, 'getEventCreateEntry', validateEventCreateEntry, signal)).data;
    }

    /**
     * Create an Event from the supplied generated draft, optional image and captured actor scope.
     * Reject malformed input before building the existing multipart JSON/image envelope, then validate the
     * creation receipt without changing the established form-shaped parsing order. File and business admission
     * stay server-owned; loss of the response cannot prove absence or authorize a second creation POST.
     */
    async createEvent(input: EventCreateInputContract, image: File | null,
        scope: FrontendRequestScope): Promise<EventCreatedContract> {
        if (!validateEventCreateInput(input)) throw generatedInputError(validateEventCreateInput.errors, eventInputField);

        // Only structurally valid machine data reaches the established JSON-plus-image multipart envelope.
        const form = createMultipartForm(input, image);

        // Captured actor/CSRF proof covers both file delivery and response
        // classification; losing that response never authorizes a second POST.
        return this.transport.read('createEvent', await this.transport.client.POST('/events', {
            params: {header: this.transport.headers(scope)}, body: {data: input}, bodySerializer: () => form, cache: 'no-store',
        }), validateEventCreated, scope).data;
    }

    /**
     * Read eventId's route admission for explicit detail/admin/guest intent under captured scope and signal.
     * Forward optional regToken only as the authored entry query, then validate the generated entry projection;
     * the read's recovery key identifies Event and view. The server owns token/route admission, and a successful
     * entry read does not spend a registration use, register an actor or establish sibling-section permission.
     */
    async resourceEntry(eventId: string, view: EntityRouteIntent, scope: FrontendRequestScope,
        signal?: AbortSignal, regToken?: string): Promise<EventResourceEntryContract> {
        const transport = this.transport;

        /**
         * Dispatch this Event entry GET with the exact view and optional regToken query plus captured headers.
         * Retain cancellation and no-store behavior; the enclosing method validates the outcome rather than loading
         * private sibling projections or turning the bypass token into an assignment, identity or cache key.
         */
        function readResourceEntry() {
            return transport.client.GET('/events/{eventId}/entry', {
                params: {path: {eventId}, query: {view, regToken}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/entry/${view}`, scope, readResourceEntry, 'getEventResourceEntry', validateEventResourceEntry, signal)).data;
    }

    /**
     * Read the admitted copyable values of eventId under captured scope and optional cancellation.
     * Validate the generated duplication projection, which does not copy registrations, administrators or
     * header bytes into a new resource. Copied content grants no creation authority: the creation-entry and
     * explicit multipart creation operation retain account admission and their own server-side constraints.
     */
    async duplicate(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<EventDuplicateContract> {
        const transport = this.transport;

        /**
         * Dispatch this Event's duplication GET with captured headers, optional signal and no-store behavior.
         * The enclosing read validates its permitted copy surface; this callback performs no source mutation,
         * registration transfer, file copy or creation of another Event.
         */
        function readDuplicate() {
            return transport.client.GET('/events/{eventId}/duplicate', {
                params: {path: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/duplicate`, scope, readDuplicate, 'getEventDuplicate', validateEventDuplicate, signal)).data;
    }

    /**
     * Replace the selected Event's default-permission mask fields with defaults under reviewed token/scope.
     * Send the generated body and If-Match once, returning a validated mutation acknowledgement. The server owns
     * allowed mask bits, field/method grants and conflict checks; these defaults describe later feature behavior
     * and do not independently grant the acting browser a command or settings admission.
     */
    async setDefaults(eventId: string, defaults: PermissionDefaultsPatchContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('updateEventDefaults', await this.transport.client.PUT('/events/{eventId}/default-permissions', {
            params: {path: {eventId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: defaults, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Search admitted account-Profile choices for eventId using q, captured actor scope and optional signal.
     * Keep Event and query in the transport read family and validate the generated Profile-option response.
     * The server owns management discovery and filtering; displayed usernames/Profile IDs are assignment choices,
     * not a request to switch the current actor, and cancellation/recovery remain attached to this read.
     */
    async profiles(eventId: string, q: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the enclosing Event-scoped Profile search with its exact q query and captured headers.
         * Carry cancellation and no-store; the enclosing method validates the option projection and the mounted picker
         * controls publication, so this callback cannot promote a search result into identity or administrator state.
         */
        function readProfileOptions() {
            return transport.client.GET('/events/{eventId}/profiles', {
                params: {path: {eventId}, query: {q}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/profiles/${q}`, scope, readProfileOptions, 'searchEventProfiles', validateEntityAdministratorProfileOptions, signal)).data;
    }

    /**
     * Add the administrator described by input to eventId under the reviewed settings token and actor scope.
     * Send one generated command body with If-Match and return its validated acknowledgement. Profile admission,
     * mask validity and management permission stay server-owned; search visibility does not establish any grant,
     * and uncertain completion does not authorize automatically replaying administrator creation.
     */
    async addAdmin(eventId: string, input: EntityAdministratorInputContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('addEventAdmin', await this.transport.client.POST('/events/{eventId}/admins', {
            params: {path: {eventId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Set profileId's administrator mask on eventId using the caller's reviewed token and captured scope.
     * Return a validated mutation receipt after one PATCH with If-Match; the server enforces mask/grant/conflict
     * rules. This edits the selected administrator record and neither selects the acting Profile nor refreshes
     * an old draft's comparison evidence after concurrent settings changes.
     */
    async updateAdmin(eventId: string, profileId: string, mask: number, token: string, scope: FrontendRequestScope) {
        return this.transport.read('updateEventAdmin', await this.transport.client.PATCH('/events/{eventId}/admins/{profileId}', {
            params: {path: {eventId, profileId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: {mask}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove profileId's administrator membership from eventId under the reviewed token and actor scope.
     * Send If-Match and validate the acknowledgement; server policy determines whether this actor may remove
     * that membership. No local permission recalculation or Profile switch occurs here, and the mounted owner
     * refreshes admitted settings only through the existing command result/recovery lifecycle.
     */
    async removeAdmin(eventId: string, profileId: string, token: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteEventAdmin', await this.transport.client.DELETE('/events/{eventId}/admins/{profileId}', {
            params: {path: {eventId, profileId}, header: {...this.transport.headers(scope), 'If-Match': token}}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Read eventId's admitted header image as a Blob under captured scope and optional cancellation.
     * The binary transport owner retains actor admission and read recovery for this image family; HTTP/API
     * failures follow the shared error policy instead of being mistaken for image bytes. Object-URL creation,
     * revocation and current component publication belong to the caller rather than this feature adapter.
     */
    async header(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<Blob> {
        const transport = this.transport;

        /**
         * Dispatch the header GET with success decoding set to Blob and the captured headers/signal.
         * openapi-fetch retains its ordinary JSON/text decoder for error responses, so the enclosing image transport
         * can apply shared validated rejections and Retry-After behavior without a second error parser or timer.
         */
        function readHeader() {
            return transport.client.GET('/events/{eventId}/header', {
                params: {path: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store', parseAs: 'blob',
            });
        }

        return transport.readHeaderImage(`event/${eventId}/header`, scope, readHeader, signal);
    }

    /**
     * Replace eventId's header with the chosen image bytes under the file draft's captured token and scope.
     * Create the established multipart envelope separately from its generated filename placeholder and send
     * If-Match once; the controller owns file admission, locked comparison and committed cleanup. Return only
     * a validated acknowledgement, leaving draft retention and uncertain completion to the command owner.
     */
    async uploadHeader(eventId: string, image: File, token: string, scope: FrontendRequestScope) {

        // Keep the chosen bytes separate from their generated filename placeholder.
        // The serializer supplies the actual multipart body without copying upload policy.
        const form = createMultipartForm(null, image);

        // Send the token captured when this file was chosen, never a newer settings token
        // obtained while the draft was waiting. The shared command owner handles recovery.
        return this.transport.read('uploadEventHeader', await this.transport.client.PUT('/events/{eventId}/header', {
            params: {path: {eventId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: {image: image.name}, bodySerializer: () => form, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove eventId's header under the caller's reviewed comparison token and captured actor scope.
     * Send one DELETE with If-Match and return a validated mutation receipt; server permission, comparison and
     * committed file cleanup remain with the existing upload owner. The adapter neither revokes the displayed
     * Object URL nor discards a waiting file draft before its mounted command owner classifies the result.
     */
    async removeHeader(eventId: string, token: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteEventHeader', await this.transport.client.DELETE('/events/{eventId}/header', {
            params: {path: {eventId}, header: {...this.transport.headers(scope), 'If-Match': token}}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Archive eventId, or restore it when restore is true, under the supplied captured actor scope.
     * Choose the corresponding existing POST endpoint and validate its mutation acknowledgement without
     * adding comparison semantics absent from the command. Server archive/restore policy determines the result;
     * the caller reconciles displayed content, grants and drafts after confirmed or uncertain completion.
     */
    async archive(eventId: string, restore: boolean, scope: FrontendRequestScope) {
        const options = {params: {path: {eventId}, header: this.transport.headers(scope)}, cache: 'no-store' as const};
        return this.transport.read(restore ? 'restoreEvent' : 'archiveEvent', restore ? await this.transport.client.POST('/events/{eventId}/restore', options)
            : await this.transport.client.POST('/events/{eventId}/archive', options), validateMutationResult, scope).data;
    }

    /**
     * Delete eventId once under captured actor scope and validate its mutation acknowledgement.
     * Server admission and dependent cleanup determine the actual outcome; this adapter adds no unrequested
     * comparison semantics or automatic replay. The mounted command owner settles uncertainty and navigation
     * before treating the displayed Event and dependent sections as definitively retired.
     */
    async deleteEvent(eventId: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteEvent', await this.transport.client.DELETE('/events/{eventId}', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Read eventId's ordinary Event projection under captured scope and optional cancellation.
     * admin selects the explicit admin view rather than detail and participates in the read identity; validate
     * the generated Event view before returning it. Roster, links, finance and settings remain independently
     * admitted projections, so the returned summary does not establish any sibling read or command grant.
     */
    async event(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal, admin = false): Promise<EventViewContract> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing Event summary GET using its selected admin/detail query and captured headers.
         * Retain the supplied cancellation signal and no-store behavior; the enclosing Event read owns generated
         * body admission and recovery while the mounted page decides current-route publication.
         */
        function readProjection() {
            return transport.client.GET('/events/{eventId}', {
                params: {path: {eventId}, query: {view: admin ? 'admin' : 'detail'}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/${admin}`, scope, readProjection, 'getEvent', validateEventView, signal)).data;
    }

    /**
     * Read eventId's separately admitted participant/aggregate projection under captured scope and signal.
     * Validate the generated roster surface before returning it to the participant section; Event summary
     * visibility does not establish named participant, allergy/comment or management access. The caller owns
     * roster paging/filtering and publication rather than this adapter deriving rows from another section.
     */
    async participants(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<EventParticipantsContract> {
        const transport = this.transport;

        /**
         * Dispatch only the enclosing Event's participants GET with captured actor headers and cancellation.
         * Disable browser caching; generated roster admission and shared read recovery occur in the enclosing
         * method, without reading settings or broadening the ordinary Event projection.
         */
        function readProjection() {
            return transport.client.GET('/events/{eventId}/participants', {
                params: {path: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/participants`, scope, readProjection, 'getEventParticipants', validateEventParticipants, signal)).data;
    }

    /**
     * Read eventId's independently admitted registration-link roster under captured scope and optional signal.
     * Validate the generated links projection, leaving token disclosure and current management admission to the
     * server. This read does not create a link, revoke one or consume its registration bypass use; mounted
     * link controls retain current publication and explicit-command handling.
     */
    async links(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        prepared = false): Promise<EventRegistrationLinksContract | PreparedEventRegistrationLinksContract> {
        const transport = this.transport;

        /**
         * Dispatch the Event registration-links GET with captured headers, cancellation and no-store behavior.
         * The enclosing read validates the management projection and classifies failures; this callback neither
         * constructs a new secret link nor derives link admission from participant or summary visibility.
         */
        function readProjection() {
            return transport.client.GET('/events/{eventId}/links', {
                params: {path: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // The same native URL chooses one exact validated delivery shape for this admitted host.
        const validate = prepared ? validatePreparedEventRegistrationLinks : validateEventRegistrationLinks;
        const readKey = `event/${eventId}/links${prepared ? '/management' : ''}`;
        return (await transport.readJson<EventRegistrationLinksContract | PreparedEventRegistrationLinksContract>(
            readKey, scope, readProjection, 'listEventRegistrationLinks', validate, signal)).data;
    }

    /**
     * Read eventId's admitted attached-resource cards under captured scope and optional cancellation.
     * admin selects the explicit admin/detail projection and its own read identity; validate the generated
     * things-to-do surface before returning it. Card visibility does not establish child lifecycle permission
     * or access to the child's private content; the existing Event/child owners admit those operations separately.
     */
    async thingsToDo(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal, admin = false): Promise<EventThingsToDoContract> {
        const transport = this.transport;

        /**
         * Dispatch this Event's things-to-do GET using its exact admin/detail query and captured actor headers.
         * Preserve the optional signal and no-store behavior; the enclosing method validates card presentation
         * without fetching each child's private page or manufacturing child action grants.
         */
        function readProjection() {
            return transport.client.GET('/events/{eventId}/things-to-do', {
                params: {path: {eventId}, query: {view: admin ? 'admin' : 'detail'}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/things-to-do/${admin}`, scope, readProjection, 'getEventThingsToDo', validateEventThingsToDo, signal)).data;
    }

    /**
     * Save this actor's Event registration for eventId from the supplied generated registration input.
     * Validate structure before PUT and retain captured actor/CSRF evidence through response classification.
     * The server owns dates, capacity, deadline and bypass-use rules; return only the validated acknowledgement
     * while the shared command owner retains drafts and resolves uncertainty without replaying registration.
     */
    async saveRegistration(eventId: string, input: EventRegistrationInputContract, scope: FrontendRequestScope): Promise<MutationResultContract> {
        if (!validateEventRegistrationInput(input)) throw generatedInputError(validateEventRegistrationInput.errors, () => undefined);

        // The captured actor/CSRF headers remain identical through response classification.
        const result = await this.transport.client.PUT('/events/{eventId}/registration', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        });
        return this.transport.read('saveEventRegistration', result, validateMutationResult, scope).data;
    }

    /**
     * Cancel this actor's registration for eventId once under the captured actor scope.
     * Send the existing DELETE and validate its mutation acknowledgement; cancellation uses its own participant
     * admission rather than assuming registration-write permission. The mounted command owner reconciles the
     * summary/registration dependencies and uncertainty instead of the adapter removing displayed state optimistically.
     */
    async cancelRegistration(eventId: string, scope: FrontendRequestScope): Promise<MutationResultContract> {

        // The captured actor/CSRF headers remain identical through response classification.
        const result = await this.transport.client.DELETE('/events/{eventId}/registration', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('cancelEventRegistration', result, validateMutationResult, scope).data;
    }

    /** Read the exact proposed action's qualified review through the prepared Event transport. */
    async reviewPreparedRegistration(eventId: string, input: EventRegistrationReviewCommandContract,
        scope: FrontendRequestScope): Promise<NormalizedPermissionChangeReviewContract> {
        if (!validateEventRegistrationReviewCommand(input)) {
            throw generatedInputError(validateEventRegistrationReviewCommand.errors, () => undefined);
        }
        const result = await this.transport.client.POST('/events/{eventId}/registration/review', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        });
        return this.transport.read('reviewPreparedEventRegistration', result, validateNormalizedPermissionChangeReview, scope).data;
    }

    /** Send one explicitly confirmed action and its captured acknowledgement, with no fallback or replay. */
    async confirmPreparedRegistration(eventId: string, input: EventRegistrationReviewedInputContract,
        scope: FrontendRequestScope): Promise<MutationResultContract> {
        if (!validateEventRegistrationReviewedInput(input)) {
            throw generatedInputError(validateEventRegistrationReviewedInput.errors, () => undefined);
        }
        const result = await this.transport.client.PATCH('/events/{eventId}/registration/review', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        });
        return this.transport.read('confirmPreparedEventRegistration', result, validateMutationResult, scope).data;
    }

    /** Read the selected current registration dates and usable comparison evidence before opening a prepared editor. */
    async preparedRegistrationDates(eventId: string, registrationId: string, scope: FrontendRequestScope): Promise<EventRegistrationDateBaselineContract> {
        const response = await this.transport.client.GET('/events/{eventId}/registrations/{registrationId}/dates', {
            params: {path: {eventId, registrationId}, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.registrationDateReceipt(registrationId,
            this.transport.read('getPreparedEventRegistrationDates', response, validateEventRegistrationDateBaseline, scope));
    }

    /** Submit the selected full dates with their own current baseline token and return the validated new baseline. */
    async savePreparedRegistrationDates(eventId: string, registrationId: string, input: EventRegistrationDatesContract,
        editToken: string, scope: FrontendRequestScope): Promise<EventRegistrationDateBaselineContract> {
        if (!validateEventRegistrationDates(input)) throw generatedInputError(validateEventRegistrationDates.errors, () => undefined);
        const response = await this.transport.client.PATCH('/events/{eventId}/registrations/{registrationId}/dates', {
            params: {path: {eventId, registrationId}, header: {...this.transport.headers(scope), 'If-Match': editToken}},
            body: input, cache: 'no-store',
        });
        return this.registrationDateReceipt(registrationId,
            this.transport.read('updatePreparedEventRegistrationDates', response, validateEventRegistrationDateBaseline, scope));
    }

    /** Reject comparison evidence for another registration or inconsistent body and response tokens. */
    private registrationDateReceipt(registrationId: string,
        result: FrontendRead<EventRegistrationDateBaselineContract>): EventRegistrationDateBaselineContract {
        this.transport.requireComparison(result.etag === result.data.editToken && String(result.data.registrationId) === registrationId
            ? result.etag : undefined);
        return result.data;
    }

    /**
     * Update registrationId's attendance dates within eventId using the supplied generated date input.
     * Reject malformed dates structurally before PATCH and preserve captured actor evidence through result
     * validation; server roster-management permission and actual attendance rules remain authoritative.
     * Return a mutation receipt without treating the selected registration as the acting Profile or changing UI itself.
     */
    async updateRegistrationDates(eventId: string, registrationId: string, input: EventRegistrationDatesContract, scope: FrontendRequestScope): Promise<MutationResultContract> {
        if (!validateEventRegistrationDates(input)) throw generatedInputError(validateEventRegistrationDates.errors, () => undefined);

        // The captured actor/CSRF headers remain identical through response classification.
        const result = await this.transport.client.PATCH('/events/{eventId}/registrations/{registrationId}', {
            params: {path: {eventId, registrationId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        });
        return this.transport.read('updateEventRegistrationDates', result, validateMutationResult, scope).data;
    }

    /**
     * Remove the explicit registrationId from eventId under captured actor scope and validate the receipt.
     * This roster-management DELETE is distinct from cancelling the actor's own registration; the server owns
     * target identity and removal permission. Dependent roster/summary refresh and uncertain-result handling
     * belong to the mounted command owner, which must not infer success from a lost response.
     */
    async removeRegistration(eventId: string, registrationId: string, scope: FrontendRequestScope): Promise<MutationResultContract> {

        // The captured actor/CSRF headers remain identical through response classification.
        const result = await this.transport.client.DELETE('/events/{eventId}/registrations/{registrationId}', {
            params: {path: {eventId, registrationId}, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('removeEventRegistration', result, validateMutationResult, scope).data;
    }

    /**
     * Create one registration bypass link for eventId from the supplied generated settings and captured scope.
     * Validate structure before POST and admit the generated creation result, including its server-issued
     * secret presentation. Expiry, use limits and management grants remain server-owned; creating this link
     * does not spend a use or register anyone, and uncertain delivery cannot authorize automatic link recreation.
     */
    async createLink(eventId: string, input: EventRegistrationLinkInputContract, scope: FrontendRequestScope): Promise<EventCreatedRegistrationLinkContract> {
        if (!validateEventRegistrationLinkInput(input)) throw generatedInputError(validateEventRegistrationLinkInput.errors, () => undefined);

        // The captured actor/CSRF headers remain identical through response classification.
        const result = await this.transport.client.POST('/events/{eventId}/links', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        });
        return this.transport.read('createEventRegistrationLink', result, validateEventCreatedRegistrationLink, scope).data;
    }

    /**
     * Revoke linkId within eventId once under captured actor scope and validate the mutation acknowledgement.
     * The server verifies Event/link ownership and management permission; the displayed link handle identifies
     * the selected revocation target rather than a new identity. The mounted links owner controls current
     * roster refresh and confirmation, including uncertainty if the command response cannot be admitted.
     */
    async revokeLink(eventId: string, linkId: string, scope: FrontendRequestScope): Promise<MutationResultContract> {

        // The captured actor/CSRF headers remain identical through response classification.
        const result = await this.transport.client.DELETE('/events/{eventId}/links/{linkId}', {
            params: {path: {eventId, linkId}, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('revokeEventRegistrationLink', result, validateMutationResult, scope).data;
    }

    /**
     * Read eventId's public guest presentation under captured scope and optional cancellation.
     * The regToken argument is retained by this adapter signature but is not sent by this GET; the response
     * uses the Event guest read family and generated validator. Reading cannot create an identity or spend a
     * registration bypass use; the route/identity workflow retains its token context for the explicit command.
     */
    async guestEntry(eventId: string, scope: FrontendRequestScope, signal?: AbortSignal, regToken?: string) {
        const transport = this.transport;

        /**
         * Dispatch only this Event's guest-entry GET with captured headers, optional signal and no-store behavior.
         * No regToken query is attached here. The enclosing read validates public entry presentation without
         * fetching private settings, creating a guest or consuming a registration bypass.
         */
        function readGuestEntry() {
            return transport.client.GET('/events/{eventId}/guest', {
                params: {path: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`event/${eventId}/guest`, scope, readGuestEntry, 'getEventGuestEntry', validateGuestEntry, signal)).data;
    }

    /**
     * Register a guest for eventId from supplied input under captured source scope and optional regToken query.
     * Classify the result through the shared identity-transition owner so the caller settles confirmed actor
     * context and destination before publishing private state. The token remains registration context rather
     * than a use consumed by identity creation, and an uncertain registration is never automatically replayed.
     */
    async registerGuest(eventId: string, input: GuestRegistrationInputContract, scope: FrontendRequestScope, regToken?: string) {
        return this.transport.identity('registerEventGuest', await this.transport.client.POST('/events/{eventId}/guest', {
            params: {path: {eventId}, query: {regToken}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), scope);
    }

    /**
     * Set whether eventId's existing automatic-archive scheduling is paused under captured actor scope.
     * Send the explicit paused boolean and validate the acknowledgement, independently of manual archive or
     * permanent deletion. The server owns scheduler effects and admission; the mounted settings owner settles
     * confirmed/uncertain command outcomes before displaying fresh scheduling evidence.
     */
    async automate(eventId: string, paused: boolean, scope: FrontendRequestScope) {
        const result = await this.transport.client.PUT('/events/{eventId}/automatic-archive', {
            params: {path: {eventId}, header: this.transport.headers(scope)}, body: {paused}, cache: 'no-store',
        });
        return this.transport.read('setEventAutomaticArchival', result, validateMutationResult, scope).data;
    }

    /**
     * Archive, or restore when restore is true, the explicit child entityId/type within eventId.
     * admin selects the current Event view intent; captured headers and that intent accompany the existing
     * child lifecycle POST, whose mutation receipt is validated. The finite type limits actual Event children
     * while server parent/child grants and linkage remain authoritative; this does not edit personal placement.
     */
    async archiveChild(eventId: string, entityType: FrontendEventChildType, entityId: string,
        restore: boolean, scope: FrontendRequestScope, admin = false) {
        const options = {params: {path: {eventId, entityType, entityId}, query: {view: admin ? 'admin' as const : 'detail' as const},
                header: this.transport.headers(scope)}, cache: 'no-store' as const};
        const result = restore ? await this.transport.client.POST('/events/{eventId}/things-to-do/{entityType}/{entityId}/restore', options)
            : await this.transport.client.POST('/events/{eventId}/things-to-do/{entityType}/{entityId}/archive', options);
        return this.transport.read(restore ? 'restoreEventChild' : 'archiveEventChild', result, validateMutationResult, scope).data;
    }

    /**
     * Delete entityId of the finite child entityType only within eventId and the selected admin/detail intent.
     * Send captured actor evidence and validate the mutation receipt; server ownership/linkage checks and the
     * existing feature deletion/file-cleanup owner determine the actual effect. The mounted Event command
     * owner settles uncertainty and card refresh rather than treating the visible card as deletion authority.
     */
    async deleteChild(eventId: string, entityType: FrontendEventChildType, entityId: string,
        scope: FrontendRequestScope, admin = false): Promise<MutationResultContract> {
        const result = await this.transport.client.DELETE('/events/{eventId}/things-to-do/{entityType}/{entityId}', {
            params: {path: {eventId, entityType, entityId}, query: {view: admin ? 'admin' : 'detail'},
                header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('deleteEventChild', result, validateMutationResult, scope).data;
    }

    /**
     * Set paused for the explicit child entityId/type under eventId and the current admin/detail view intent.
     * Send the existing automatic-archive PUT with captured scope and validate its mutation acknowledgement.
     * This changes shared lifecycle scheduling, independently of manual archive or personal card placement;
     * the server owns current linkage/admission and the mounted command owner reconciles displayed evidence.
     */
    async automateChild(eventId: string, entityType: FrontendEventChildType, entityId: string,
        paused: boolean, scope: FrontendRequestScope, admin = false) {
        const result = await this.transport.client.PUT('/events/{eventId}/things-to-do/{entityType}/{entityId}/automatic-archive', {
            params: {path: {eventId, entityType, entityId}, query: {view: admin ? 'admin' : 'detail'}, header: this.transport.headers(scope)},
            body: {paused}, cache: 'no-store',
        });
        return this.transport.read('setEventChildAutomaticArchival', result, validateMutationResult, scope).data;
    }
}

/**
 * Map a generated Event creation/metadata JSON-pointer error path to its actual rendered field label.
 * Recognize title, description, location, dates, capacity, deadline/timezone and default-permission fields;
 * return undefined for other paths so shared diagnostics retain their fallback. Creation and saved metadata
 * keep their distinct generated constraints; mapping a label does not validate or admit the field's value.
 */
function eventInputField(path: string): FrontendInputField | undefined {
    const field = path.slice(1);
    const label = field === 'title' ? 'event.title' : field === 'description' ? 'event.description'
        : field === 'location' ? 'event.locationLabel' : field === 'startDate' ? 'event.startDateLabel'
            : field === 'endDate' ? 'event.endDateLabel' : field === 'maxParticipants' ? 'event.maxParticipantsLabel'
                : field === 'bindingDeadline' ? 'event.deadlineLabel' : field === 'deadlineTz' ? 'event.timezone' : undefined;
    if (label) return {label};
    if (path.startsWith('/defaultPermissions')) return {label: 'packing.groupPermissions'};
    return undefined;
}

/**
 * Resolve one Event adapter per application/request-local transport across mounted Event section consumers.
 * Component wrappers share that binding while separate SSR requests retain their own instances; registration
 * drafts, link secrets, child menus and admitted query projections remain with their actual feature owners.
 */
export const useEventApi = createFeatureApiResolver(EventApi);
