/**
 * Owns the Drivers browser HTTP boundary across list creation/detail, item and assignment commands, and settings.
 * Generated shared contracts/validators define the request and response shapes; the application transport owns
 * captured actor admission, read recovery, identity transitions and error classification. This adapter supplies
 * feature endpoint/key families, reviewed comparison tokens, multipart images and control-label diagnostics,
 * while mounted Drivers views retain draft publication, navigation and command outcome decisions.
 */


import type {
    DriversAdminInputContract,
    DriversCreateEntryContract,
    DriversCreateInputContract,
    DriversCreatedContract,
    DriversDuplicateContract,
    DriversEventChangeContract,
    DriversItemPatchContract,
    DriversMetadataPatchContract,
    DriversNewItemContract,
    DriversResourceEntryContract,
    DriversSettingsContract,
    GuestRegistrationInputContract,
    PermissionDefaultsPatchContract,
} from '../../../types/shared/ApiSchemas';
import type {DriversApiList as List, DriversApiMetadata as Metadata, DriversApiAssignment as Assignment} from '../../../types/browser/FrontendListTypes';

import type {FrontendEventPickerQuery, FrontendEventPickerSource, FrontendRead, FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import type {FrontendInputField} from '../../../types/browser/FrontendFeedbackTypes';
import {createFeatureApiResolver} from '../../app/transport/api';
import {driversKeys} from '../../app/queries/queryKeys';
import {createMultipartForm, generatedInputError} from '../../app/transport/transport';
import {validateDriversListView} from '../../../../.generated/api/v1/browser/validateDriversListView.mjs';
import {validateDriversMetadata} from '../../../../.generated/api/v1/browser/validateDriversMetadata.mjs';
import {validateDriversMetadataPatch} from '../../../../.generated/api/v1/browser/validateDriversMetadataPatch.mjs';
import {
    validateDriversAssignmentResult,
} from '../../../../.generated/api/v1/browser/validateDriversAssignmentResult.mjs';
import {validateDriversSettings} from '../../../../.generated/api/v1/browser/validateDriversSettings.mjs';
import {validateDriversDuplicate} from '../../../../.generated/api/v1/browser/validateDriversDuplicate.mjs';
import {validateDriversCreateInput} from '../../../../.generated/api/v1/browser/validateDriversCreateInput.mjs';
import {validateDriversCreated} from '../../../../.generated/api/v1/browser/validateDriversCreated.mjs';
import {validateDriversNewItem} from '../../../../.generated/api/v1/browser/validateDriversNewItem.mjs';
import {validateDriversItemPatch} from '../../../../.generated/api/v1/browser/validateDriversItemPatch.mjs';
import {validateMutationResult} from '../../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {validateEventPickerOptions} from '../../../../.generated/api/v1/browser/validateEventPickerOptions.mjs';
import {validateDriversEventChanged} from '../../../../.generated/api/v1/browser/validateDriversEventChanged.mjs';
import {validateDriversProfileOptions} from '../../../../.generated/api/v1/browser/validateDriversProfileOptions.mjs';
import {validateGuestEntry} from '../../../../.generated/api/v1/browser/validateGuestEntry.mjs';
import {validateDriversCreateEntry} from '../../../../.generated/api/v1/browser/validateDriversCreateEntry.mjs';
import {validateDriversResourceEntry} from '../../../../.generated/api/v1/browser/validateDriversResourceEntry.mjs';
import type {EntityEntryRetirementSource} from '../../../types/browser/FrontendEntityTypes';

/**
 * Owns the browser's generated Drivers HTTP operations for detail, items, membership and administration.
 * The bound application transport admits captured actor scope, validates results and owns read recovery,
 * while this adapter selects actual Drivers endpoints, validators and optimistic-token positions. Methods
 * return evidence to mounted read/command owners; construction stores no list state or independent authority.
 */
export class DriversApi {

    /**
     * Bind this feature adapter to the supplied application's transport for its whole request/app lifetime.
     * The transport supplies generated HTTP dispatch, captured actor headers, response admission and read recovery;
     * construction performs no request and creates no list, settings or identity cache of its own.
     */
    constructor(private readonly transport: FrontendApi) {}

    // The feature owns discovery authorization and cache families. The shared picker only
    // renders and selects the supplied options, so another feature can reuse its behavior.
    readonly eventPicker: FrontendEventPickerSource = {

        /**
         * Read Drivers' admitted Event options for the supplied filter/page/selection query and captured scope.
         * Forward the optional signal to events and resolve its validated picker projection; the matching page/filter
         * keys below keep ride-list discovery in the Drivers family. Selection remains a picker draft and actual list
         * association still requires the independently admitted settings command and its reviewed token.
         */
        search: (query, scope, signal) => this.events(query, scope, signal),
        pageKey: driversKeys.eventPage,
        filterKey: driversKeys.eventFilters,
    };

    /**
     * Read listId's Drivers detail with captured scope, optional signal and a same-resource prior snapshot.
     * Supply that snapshot's ETag for conditional transport admission; a 304 can reuse only the caller-owned
     * matching list family. Return the validated body/ETag pair while leaving mounted-page publication, local
     * drafts and assignment-control availability to the Drivers view and its separately supplied capabilities.
     */
    async drivers(listId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<List>): Promise<FrontendRead<List>> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing Drivers detail GET with listId, captured headers and prior ETag, if present.
         * Carry the caller's signal and no-store setting; this callback only obtains the response so the enclosing
         * transport can validate actor scope, body or 304 reuse without retaining an independent list snapshot.
         */
        function readDrivers() {
            return transport.client.GET('/drivers-lists/{listId}', {
                params: {path: {listId}, header: transport.headers(scope, previous?.etag)}, signal, cache: 'no-store',
            });
        }
        return transport.readJson(`drivers/${listId}`, scope, readDrivers, 'getDriversList', validateDriversListView, signal, previous);
    }

    /**
     * Read the identified list's admitted root-field baseline under captured scope and optional cancellation.
     * Pass only a same-resource previous snapshot for conditional reuse; the transport admits a 304 against that
     * snapshot and current known actor scope. Require usable response comparison evidence after body validation,
     * so malformed or absent ETags cannot open an editor even when visible field data is otherwise valid.
     */
    async metadata(listId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        previous?: FrontendRead<Metadata>): Promise<FrontendRead<Metadata>> {
        const transport = this.transport;

        /**
         * Dispatch the enclosing metadata read with its listId, captured headers and optional previous ETag.
         * Carry cancellation and disable browser caching; the enclosing metadata owner validates both the permitted
         * field projection and its comparison header rather than this callback creating a separate baseline.
         */
        function readMetadata() {
            return transport.client.GET('/drivers-lists/{listId}/metadata', {
                params: {path: {listId}, header: transport.headers(scope, previous?.etag)}, signal, cache: 'no-store',
            });
        }
        const result = await transport.readJson(`drivers/${listId}/metadata`, scope, readMetadata, 'getDriversMetadata', validateDriversMetadata, signal, previous);
        this.transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Submit the supplied sparse root-field patch for listId against the etag reviewed by the editor.
     * Generated input validation fails before dispatch and maps recognized fields to their actual control labels.
     * Return validated metadata with a fresh usable ETag; server field grants, archive checks and optimistic conflict
     * remain authoritative, and saved values or a stale token never renew the draft's authority by themselves.
     */
    async saveMetadata(listId: string, patch: DriversMetadataPatchContract, etag: string,
        scope: FrontendRequestScope): Promise<FrontendRead<Metadata>> {

        // Structural validation precedes transport; business/field checks remain server-owned.
        if (!validateDriversMetadataPatch(patch)) throw generatedInputError(validateDriversMetadataPatch.errors, driversInputField);

        const result = this.transport.read('updateDriversMetadata', await this.transport.client.PATCH('/drivers-lists/{listId}/metadata', {
            params: {path: {listId}, header: {...this.transport.headers(scope), 'If-Match': etag}}, body: patch, cache: 'no-store',
        }), validateDriversMetadata, scope);

        // Response headers use the same generated bound as every field-token body.
        this.transport.requireComparison(result.etag);
        return result;
    }

    /**
     * Set this actor's assignment to itemId within listId: assigned selects PUT, false selects DELETE.
     * Use captured scope and validate the resulting assignment projection before returning it to the row owner.
     * Capacity, membership and command admission remain server checks; this method sends one command and neither
     * optimistically changes the roster nor interprets an uncertain response as proof of assignment state.
     */
    async assign(listId: string, itemId: string, assigned: boolean, scope: FrontendRequestScope): Promise<Assignment> {

        // The requested self-membership state selects one command; no optimistic roster is mutated here.
        const options = {params: {path: {listId, itemId}, header: this.transport.headers(scope)}, cache: 'no-store' as const};
        const result = assigned
            ? await this.transport.client.PUT('/drivers-lists/{listId}/items/{itemId}/self-assignment', options)
            : await this.transport.client.DELETE('/drivers-lists/{listId}/items/{itemId}/self-assignment', options);
        return this.transport.read(assigned ? 'assignDriversItem' : 'unassignDriversItem', result, validateDriversAssignmentResult, scope).data;
    }

    /**
     * Read the listId settings projection under its own admission, captured actor scope and optional signal.
     * Validate the generated permitted-panel/token shape and retain this read family's recovery key; detail or
     * metadata visibility cannot substitute for settings permission. The mounted settings owner decides how the
     * result is published and how existing drafts react to changed grants or comparison evidence.
     */
    async settings(listId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<DriversSettingsContract> {
        const transport = this.transport;

        /**
         * Dispatch only this captured list's settings GET with the enclosing scope and cancellation signal.
         * Disable browser HTTP caching so grants/tokens come from current server admission; validation, cooldown and
         * result publication remain with the enclosing transport/read and mounted settings owners.
         */
        function readSettings() {
            return transport.client.GET('/drivers-lists/{listId}/settings', {
                params: {path: {listId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`drivers/${listId}/settings`, scope, readSettings, 'getDriversSettings', validateDriversSettings, signal)).data;
    }

    /**
     * Read creation-page admission for the exact optional returnTo destination and Event context eventId.
     * The captured scope and optional signal belong to this read; destination and Event selection are included
     * in its recovery identity. Return the generated entry projection while leaving account/creation admission
     * and bounded return-destination policy to the server, independently of any duplicated source values.
     */
    async createEntry(scope: FrontendRequestScope, signal?: AbortSignal,
        returnTo?: string, eventId?: string): Promise<DriversCreateEntryContract> {
        const transport = this.transport;

        /**
         * Dispatch the creation-entry GET using the enclosing returnTo/eventId query and captured headers.
         * Cancellation stays attached to the caller's read, and no-store avoids reusing admission through browser cache.
         * This callback neither creates a list nor treats an optional Event ID as proof that linkage is allowed.
         */
        function readCreationEntry() {
            return transport.client.GET('/drivers-lists/create-entry', {
                params: {query: {returnTo, eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson('drivers/create-entry/' + (returnTo ?? '') + '/' + (eventId ?? ''), scope, readCreationEntry, 'getDriversCreateEntry', validateDriversCreateEntry, signal)).data;
    }

    /**
     * Read listId route admission for the explicit detail/guest view intent and captured actor scope.
     * Validate the entry projection with the optional cancellation signal and a key that includes the requested view.
     * The caller must use that server decision for its actual destination; session presence or permission on one
     * projection cannot establish admission to the other route, and no guest identity is created by this read.
     */
    async resourceEntry(listId: string, view: EntityEntryRetirementSource['intent'], scope: FrontendRequestScope,
        signal?: AbortSignal): Promise<DriversResourceEntryContract> {
        const transport = this.transport;

        /**
         * Dispatch this list's entry GET with the exact requested view query and captured actor headers.
         * Keep the enclosing cancellation signal and no-store behavior; the enclosing method validates the route
         * projection rather than loading private detail/settings or guessing a destination in this callback.
         */
        function readResourceEntry() {
            return transport.client.GET('/drivers-lists/{listId}/entry', {
                params: {path: {listId}, query: {view}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`drivers/${listId}/entry/${view}`, scope, readResourceEntry, 'getDriversResourceEntry', validateDriversResourceEntry, signal)).data;
    }

    /**
     * Read only the source listId's admitted copyable values for optional destination Event eventId.
     * Scope/signal fence the read and the destination participates in its recovery key; validated copied content
     * excludes assignments, administrators and file bytes. Source visibility and returned values do not grant
     * creation or destination linkage, which the separate entry and creation commands must still establish.
     */
    async duplicate(listId: string, scope: FrontendRequestScope, signal?: AbortSignal,
        eventId?: string): Promise<DriversDuplicateContract> {
        const transport = this.transport;

        /**
         * Dispatch the source duplication GET with captured headers, optional destination Event and signal.
         * Disable browser caching and leave output validation to the enclosing duplication read; no writes, grants,
         * source assignment transfer or destination selection occur in this request callback.
         */
        function readDuplicate() {
            return transport.client.GET('/drivers-lists/{listId}/duplicate', {
                params: {path: {listId}, query: {eventId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`drivers/${listId}/duplicate/${eventId ?? ''}`, scope, readDuplicate, 'getDriversDuplicate', validateDriversDuplicate, signal)).data;
    }

    /**
     * Create a Drivers list from generated input, optional image and captured actor scope, returning its validated receipt.
     * Validate machine fields before building the established JSON-plus-image multipart envelope; file admission
     * and account/Event permission remain server-owned. The optional image is not a second handwritten data
     * shape, and uncertain delivery never proves absence or authorizes replaying this non-idempotent creation.
     */
    async createDrivers(input: DriversCreateInputContract, image: File | null,
        scope: FrontendRequestScope): Promise<DriversCreatedContract> {

        // Validate machine data before adapting it to the established multipart envelope.
        // The image is a separate part rather than a second handwritten creation schema.
        if (!validateDriversCreateInput(input)) throw generatedInputError(validateDriversCreateInput.errors, driversInputField);

        const form = createMultipartForm(input, image);

        // Preserve captured actor/CSRF context through upload and response classification.
        // A lost response cannot be treated as proof that no list was created.
        return this.transport.read('createDriversList', await this.transport.client.POST('/drivers-lists', {
            params: {header: this.transport.headers(scope)}, body: {data: input}, bodySerializer: () => form, cache: 'no-store',
        }), validateDriversCreated, scope).data;
    }

    /**
     * Create one item under listId from the supplied generated quick-add input and captured actor scope.
     * Reject malformed fields before dispatch with control-specific diagnostics, then return only the validated
     * creation receipt. These quick-add bounds remain distinct from bulk creation and item-edit rules; the caller
     * retains its draft on failure and must resolve uncertain delivery without replaying a possibly completed add.
     */
    async addItem(listId: string, input: DriversNewItemContract, scope: FrontendRequestScope) {
        if (!validateDriversNewItem(input)) throw generatedInputError(validateDriversNewItem.errors, driversInputField);
        return this.transport.read('createDriversItem', await this.transport.client.POST('/drivers-lists/{listId}/items', {
            params: {path: {listId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), validateDriversCreated, scope).data;
    }

    /**
     * Patch the identified existing item under listId using the editor's captured comparison token.
     * Validate the sparse generated patch before dispatch, attach token as If-Match and return a validated mutation
     * receipt. Field-specific feedback does not merge conflicting drafts, refresh the token or establish server
     * permission; those outcomes return through the shared command/editor lifecycle.
     */
    async updateItem(listId: string, itemId: string, patch: DriversItemPatchContract, token: string,
        scope: FrontendRequestScope) {
        if (!validateDriversItemPatch(patch)) throw generatedInputError(validateDriversItemPatch.errors, driversInputField);
        return this.transport.read('updateDriversItem', await this.transport.client.PATCH('/drivers-lists/{listId}/items/{itemId}', {
            params: {path: {listId, itemId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: patch, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Delete itemId from listId once under the supplied captured actor scope and return a validated receipt.
     * The server owns command permission and dependent-assignment cleanup; this adapter sends no optimistic row
     * removal and does not add an unrequested comparison header. An uncertain result must be handled by the
     * existing command owner before the displayed list is refreshed or another destructive action is attempted.
     */
    async deleteItem(listId: string, itemId: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteDriversItem', await this.transport.client.DELETE('/drivers-lists/{listId}/items/{itemId}', {
            params: {path: {listId, itemId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Replace the list's item order with itemIds under the supplied reviewed order token and actor scope.
     * Send the identities in their requested order with If-Match, then admit the generated mutation receipt.
     * The server checks the current item set, grants and conflict state; this adapter does not normalize IDs,
     * repair a stale reorder draft or silently acquire a newer token after the user reviewed the order.
     */
    async reorder(listId: string, itemIds: string[], token: string, scope: FrontendRequestScope) {
        return this.transport.read('reorderDriversItems', await this.transport.client.PUT('/drivers-lists/{listId}/item-order', {
            params: {path: {listId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: {itemIds}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove the explicit assignmentId from listId under captured scope and validate the mutation receipt.
     * The handle identifies the displayed persisted assignment, not a selected Profile or the acting identity;
     * String conversion only supplies its path spelling. Server command admission and cleanup determine the
     * result, while the caller retains responsibility for current-page publication and uncertainty recovery.
     */
    async removeAssignment(listId: string, assignmentId: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteDriversAssignment', await this.transport.client.DELETE('/drivers-lists/{listId}/assignments/{assignmentId}', {
            params: {path: {listId, assignmentId: String(assignmentId)}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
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
            return transport.client.GET('/drivers-lists/events', {
                params: {query, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`drivers/events/${JSON.stringify(query)}`, scope, readEventOptions, 'searchDriversEvents', validateEventPickerOptions, signal)).data;
    }

    /**
     * Apply the supplied Event-change input to listId against the settings token the caller reviewed.
     * Send If-Match and captured actor headers, then validate the association-change result before returning it.
     * The existing server association owner rechecks source/destination eligibility; picker discovery alone
     * cannot authorize this write and the adapter never substitutes a more recent comparison token.
     */
    async linkEvent(listId: string, input: DriversEventChangeContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('changeDriversEvent', await this.transport.client.PUT('/drivers-lists/{listId}/event', {
            params: {path: {listId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: input, cache: 'no-store',
        }), validateDriversEventChanged, scope).data;
    }

    /**
     * Replace the selected list's default-permission mask fields with defaults under reviewed token/scope.
     * Send the generated body and If-Match once, returning a validated mutation acknowledgement. The server owns
     * allowed mask bits, field/method grants and conflict checks; these defaults describe later feature behavior
     * and do not independently grant the acting browser a command or settings admission.
     */
    async setDefaults(listId: string, defaults: PermissionDefaultsPatchContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('updateDriversDefaults', await this.transport.client.PUT('/drivers-lists/{listId}/default-permissions', {
            params: {path: {listId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: defaults, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Search admitted account-Profile choices for listId using q, captured actor scope and optional signal.
     * Keep list and query in the transport read family and validate the generated Profile-option response.
     * The server owns management discovery and filtering; displayed usernames/Profile IDs are assignment choices,
     * not a request to switch the current actor, and cancellation/recovery remain attached to this read.
     */
    async profiles(listId: string, q: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch the enclosing list-scoped Profile search with its exact q query and captured headers.
         * Carry cancellation and no-store; the enclosing method validates the option projection and the mounted picker
         * controls publication, so this callback cannot promote a search result into identity or administrator state.
         */
        function readProfileOptions() {
            return transport.client.GET('/drivers-lists/{listId}/profiles', {
                params: {path: {listId}, query: {q}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`drivers/${listId}/profiles/${q}`, scope, readProfileOptions, 'searchDriversProfiles', validateDriversProfileOptions, signal)).data;
    }

    /**
     * Add the administrator described by input to listId under the reviewed settings token and actor scope.
     * Send one generated command body with If-Match and return its validated acknowledgement. Profile admission,
     * mask validity and management permission stay server-owned; search visibility does not establish any grant,
     * and uncertain completion does not authorize automatically replaying administrator creation.
     */
    async addAdmin(listId: string, input: DriversAdminInputContract, token: string, scope: FrontendRequestScope) {
        return this.transport.read('addDriversAdmin', await this.transport.client.POST('/drivers-lists/{listId}/admins', {
            params: {path: {listId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: input, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Set profileId's administrator mask on listId using the caller's reviewed token and captured scope.
     * Return a validated mutation receipt after one PATCH with If-Match; the server enforces mask/grant/conflict
     * rules. This edits the selected administrator record and neither selects the acting Profile nor refreshes
     * an old draft's comparison evidence after concurrent settings changes.
     */
    async updateAdmin(listId: string, profileId: string, mask: number, token: string, scope: FrontendRequestScope) {
        return this.transport.read('updateDriversAdmin', await this.transport.client.PATCH('/drivers-lists/{listId}/admins/{profileId}', {
            params: {path: {listId, profileId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: {mask}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove profileId's administrator membership from listId under the reviewed token and actor scope.
     * Send If-Match and validate the acknowledgement; server policy determines whether this actor may remove
     * that membership. No local permission recalculation or Profile switch occurs here, and the mounted owner
     * refreshes admitted settings only through the existing command result/recovery lifecycle.
     */
    async removeAdmin(listId: string, profileId: string, token: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteDriversAdmin', await this.transport.client.DELETE('/drivers-lists/{listId}/admins/{profileId}', {
            params: {path: {listId, profileId}, header: {...this.transport.headers(scope), 'If-Match': token}}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Read listId's admitted header image as a Blob under captured scope and optional cancellation.
     * The binary transport owner retains actor admission and read recovery for this image family; HTTP/API
     * failures follow the shared error policy instead of being mistaken for image bytes. Object-URL creation,
     * revocation and current component publication belong to the caller rather than this feature adapter.
     */
    async header(listId: string, scope: FrontendRequestScope, signal?: AbortSignal): Promise<Blob> {
        const transport = this.transport;

        /**
         * Dispatch the header GET with success decoding set to Blob and the captured headers/signal.
         * openapi-fetch retains its ordinary JSON/text decoder for error responses, so the enclosing image transport
         * can apply shared validated rejections and Retry-After behavior without a second error parser or timer.
         */
        function readHeader() {
            return transport.client.GET('/drivers-lists/{listId}/header', {
                params: {path: {listId}, header: transport.headers(scope)}, signal, cache: 'no-store', parseAs: 'blob',
            });
        }

        return transport.readHeaderImage(`drivers/${listId}/header`, scope, readHeader, signal);
    }

    /**
     * Replace listId's header with the chosen image bytes under the file draft's captured token and scope.
     * Create the established multipart envelope separately from its generated filename placeholder and send
     * If-Match once; the controller owns file admission, locked comparison and committed cleanup. Return only
     * a validated acknowledgement, leaving draft retention and uncertain completion to the command owner.
     */
    async uploadHeader(listId: string, image: File, token: string, scope: FrontendRequestScope) {

        // Keep the chosen bytes separate from their generated filename placeholder.
        // The serializer supplies the actual multipart body without copying upload policy.
        const form = createMultipartForm(null, image);

        // Send the token captured when this file was chosen, never a newer settings token
        // obtained while the draft was waiting. The shared command owner handles recovery.
        return this.transport.read('uploadDriversHeader', await this.transport.client.PUT('/drivers-lists/{listId}/header', {
            params: {path: {listId}, header: {...this.transport.headers(scope), 'If-Match': token}}, body: {image: image.name}, bodySerializer: () => form, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Remove listId's header under the caller's reviewed comparison token and captured actor scope.
     * Send one DELETE with If-Match and return a validated mutation receipt; server permission, comparison and
     * committed file cleanup remain with the existing upload owner. The adapter neither revokes the displayed
     * Object URL nor discards a waiting file draft before its mounted command owner classifies the result.
     */
    async removeHeader(listId: string, token: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteDriversHeader', await this.transport.client.DELETE('/drivers-lists/{listId}/header', {
            params: {path: {listId}, header: {...this.transport.headers(scope), 'If-Match': token}}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Archive listId, or restore it when restore is true, under the supplied captured actor scope.
     * Choose the corresponding existing POST endpoint and validate its mutation acknowledgement without
     * adding comparison semantics absent from the command. Server archive/restore policy determines the result;
     * the caller reconciles displayed content, grants and drafts after confirmed or uncertain completion.
     */
    async archive(listId: string, restore: boolean, scope: FrontendRequestScope) {
        const options = {params: {path: {listId}, header: this.transport.headers(scope)}, cache: 'no-store' as const};
        return this.transport.read(restore ? 'restoreDriversList' : 'archiveDriversList', restore ? await this.transport.client.POST('/drivers-lists/{listId}/restore', options)
            : await this.transport.client.POST('/drivers-lists/{listId}/archive', options), validateMutationResult, scope).data;
    }

    /**
     * Delete listId's Drivers resource once under captured actor scope and validate the mutation receipt.
     * The server owns deletion admission and dependent cleanup; no comparison header or automatic retry is
     * introduced here. The mounted command owner settles uncertainty and navigation before retiring the
     * currently displayed resource, so a transport failure alone is not treated as confirmed deletion.
     */
    async deleteDrivers(listId: string, scope: FrontendRequestScope) {
        return this.transport.read('deleteDriversList', await this.transport.client.DELETE('/drivers-lists/{listId}', {
            params: {path: {listId}, header: this.transport.headers(scope)}, cache: 'no-store',
        }), validateMutationResult, scope).data;
    }

    /**
     * Read listId's public guest-entry presentation under captured scope and optional cancellation.
     * Validate the generated guest surface through its separate read family without fetching private detail
     * or settings. This only prepares the guest form; registering an identity and confirming its resulting
     * context/destination remain an explicit separate command owned by the identity workflow.
     */
    async guestEntry(listId: string, scope: FrontendRequestScope, signal?: AbortSignal) {
        const transport = this.transport;

        /**
         * Dispatch this list's guest-entry GET with captured headers, cancellation and no-store behavior.
         * The enclosing method validates public presentation; this callback performs no registration and does not
         * use a detail/settings projection or session presence as a substitute for guest-route admission.
         */
        function readGuestEntry() {
            return transport.client.GET('/drivers-lists/{listId}/guest', {
                params: {path: {listId}, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson('drivers/' + listId + '/guest', scope, readGuestEntry, 'getDriversGuestEntry', validateGuestEntry, signal)).data;
    }

    /**
     * Submit the supplied guest-registration input once for listId under the captured source actor scope.
     * Pass the result to the shared identity-transition classifier rather than treating it as an ordinary data
     * mutation; the caller must settle confirmed context and destination before publishing another actor's UI.
     * An uncertain registration is not automatically replayed and this method performs no navigation itself.
     */
    async registerGuest(listId: string, input: GuestRegistrationInputContract, scope: FrontendRequestScope) {
        return this.transport.identity("registerDriversGuest", await this.transport.client.POST('/drivers-lists/{listId}/guest', {
            params: {path: {listId}, header: this.transport.headers(scope)}, body: input, cache: 'no-store',
        }), scope);
    }
}

/**
 * Map a generated JSON-pointer error path to the existing Drivers creation/item control label.
 * Recognize title, description, capacity, Event and default-permission paths; return undefined for all
 * other paths so shared validation feedback retains its fallback. The reused packing catalog labels are
 * the actual rendered controls' labels and this mapping does not replace generated constraint validation.
 */
function driversInputField(path: string): FrontendInputField | undefined {
    if (path === '/title') return {label: 'packing.title'};
    if (path === '/description') return {label: 'packing.description'};
    if (path === '/maxAssignees') return {label: 'packing.maxNumber'};
    if (path === '/eventId') return {label: 'eventPicker.currentEvent'};
    if (path.startsWith('/defaultPermissions')) return {label: 'packing.groupPermissions'};
    return undefined;
}

/**
 * Resolve one Drivers adapter per application/request-local transport for mounted ride-list consumers.
 * Component wrappers reuse that binding while distinct SSR requests keep separate instances; ride snapshots,
 * passenger drafts, comparison tokens and picker selections remain with their query/component owners.
 */
export const useDriversApi = createFeatureApiResolver(DriversApi);
