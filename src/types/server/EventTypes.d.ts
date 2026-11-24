/**
 * Owns private Event controller, linkage, persistence-callback and participant-export contracts.
 * Admitted page/picker projections reuse the authored API types, while raw participant sources retain ORM dietary
 * rows for canonical calculations and existing exports. Transaction callbacks carry the current manager and nullable
 * storage row; feature owners still decide absence, grants and business constraints. These server shapes do not
 * become browser payloads merely because an output renderer or versioned adapter consumes selected fields.
 */

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */


import type {
    EventDietaryChoiceContract,
    EventPickerOptionContract,
    EventPickerOptionsContract,
    EventPickerQueryContract,
    EventRegistrationDateBaselineContract,
    EventRegistrationReviewCommandContract,
    EventViewContract,
    ListSettingsContract,
    NormalizedPermissionChangeReviewContract,
    PreparedEventRegistrationLinksContract,
} from '../shared/ApiSchemas';
import type {SessionLike, PermView} from './PermissionTypes';
import type {PermissionPair, PermissionReadContext} from './PermissionTypes';
import type {ApiSessionAdmissionEvidence} from './ApiServerTypes';
import type {PermissionEventRegistrationChange} from './PermissionReviewTypes';
import type {Event} from '../../backend/modules/database/entities/event/Event';
import type {EventRegistration} from '../../backend/modules/database/entities/event/EventRegistration';
import type {EntityManager} from 'typeorm';

import type {EventRegistrationDietary} from '../../backend/modules/database/entities/event/EventRegistrationDietary';
import type {EntityType} from '../shared/UtilityTypes';

/** Test one independent saved Event information family on the already admitted reader boundary. */
export type EventInformationCapabilityCheck = (capability: PermissionPair['capability']) => boolean;

/** Event fields admitted for child Settings, with separate ordinary admission for inherited appearance. */
export interface PermissionChildSettingsEvent {
    currentEvent: ListSettingsContract['currentEvent'];
    parentReadable: boolean;
}

/** Ordinary saved facts shared by admitted Event pages, participant exports and guarded permission outputs. */
export type EventOrdinaryFacts = Readonly<Required<Pick<EventViewContract,
    'startDate' | 'endDate' | 'location' | 'bindingDeadline' | 'timezone' | 'maxParticipants'
    | 'requireDietaryInfo' | 'allowDietComment' | 'allowRegDateUpdatesAfterDeadline'
    | 'allowRegCancelationAfterDeadline' | 'allowRegDietUpdateAfterDeadline'>>>;

/** Admitted ordinary Event content, independent of file appearance and command context. */
export type EventViewContent = Pick<EventViewContract,
    'id' | 'title' | 'description' | 'startDate' | 'endDate' | 'location' | 'bindingDeadline' | 'timezone'
    | 'maxParticipants' | 'requireDietaryInfo' | 'allowDietComment' | 'allowRegDateUpdatesAfterDeadline'
    | 'allowRegCancelationAfterDeadline' | 'allowRegDietUpdateAfterDeadline' | 'registrationCount' | 'isFull' | 'registration'
    | 'information' | 'hasInvoicePools' | 'ownCancellationClosed'>;

/** Current admitted image and archival facts supplied by the existing root owner. */
export type EventViewAppearance = Pick<EventViewContract, 'headerUrl' | 'headerVersion' | 'archive'>;

/** Separately admitted action context; omission preserves a pure read projection. */
export type EventViewActions = Pick<EventViewContract, 'capabilities' | 'participationActions'>;

/** One already admitted participant row; omitted information remains absent from the actual browser representation. */
export interface EventParticipantViewSource extends EventParticipantPdfRow {
    readonly id: string | number;
    readonly profileId: string | null;
}

/** Canonical summaries are supplied only for their independently admitted output families. */
export interface EventParticipantsViewSource {
    readonly participants: readonly EventParticipantViewSource[];
    readonly hiddenParticipantCount?: number;
    readonly totals?: Readonly<Record<string, number>>;
    readonly dateTotals?: Readonly<Record<string, number>>;
    readonly allergies?: readonly string[];
    readonly comments?: readonly string[];
    readonly generatedAt: string;
}

/** Minimal direct registration context: the acting Session and optional already loaded resource, without a full Request. */
export type EventSettingsContext = {
    session: SessionLike;
    resource?: Record<string, unknown>;
};

/**
 * Canonical participant summary produced from a supplied Event and complete registration-row collection.
 * Retain the actual Event/rows, dietary and inclusive-date totals, deduplicated notes and ISO generation time;
 * consumers separately admit each disclosed family instead of recalculating totals from a filtered visible roster.
 */
export type EventDietaryExportData = {
    event: Event;
    participants: ParticipantRow[];
    totals: Record<string, number>;
    dateTotals: Record<string, number>;
    allergies: string[];
    comments: string[];
    generatedAt: string;
};

/** Renderer input contains admitted output only; omitted families carry no denied-field placeholder. */
export interface EventParticipantPdfRow {
    readonly name: string;
    readonly email?: string | null;
    readonly arrivalDate?: string | null;
    readonly departureDate?: string | null;
    readonly dietaryChoices?: readonly {readonly choice: DIETARY; readonly additionalInfo?: string | null}[] | null;
}

/**
 * Already admitted Event metadata, participant fields and optional summary families supplied to the PDF renderer.
 * Missing information stays omitted; the renderer chooses columns from supplied fields and does not load ORM rows
 * or infer disclosure authority. generatedAt belongs to this same prepared export snapshot.
 */
export interface EventParticipantsPdfProjection {
    readonly event: {
        readonly title: string;
        readonly description?: string | null;
        readonly location?: string | null;
        readonly startDate?: string;
        readonly endDate?: string;
        readonly bindingDeadline?: string | Date | null;
        readonly timezone?: string | null;
    };
    readonly participants: readonly EventParticipantPdfRow[];
    readonly dateTotals?: Readonly<Record<string, number>>;
    readonly totals?: Readonly<Record<string, number>>;
    readonly participantCoverageComplete?: boolean;
    readonly generatedAt: string;
}

/** Renderer column choices derived from admitted row fields, not independently grantable permission capabilities. */
export type EventParticipantPdfColumn = 'name' | 'email' | 'dates' | 'dietary' | 'information';

/** Information-only projections remain renderable; actual export metadata must come from the same admitted source. */
export type PermissionEventPdfSource = Omit<import('./PermissionTypes').PermissionEventParticipantExport, keyof EventOrdinaryFacts>
    & Partial<EventOrdinaryFacts>;

/** Minimal pdfmake layout-node view needed to distinguish header/final row borders; absent table/body remains valid. */
export type PdfTableNode = {
    table?: {
        body?: unknown[];
    };
};

/**
 * Feature operation invoked after the management adapter resolves a real Event and its current method grants.
 * Use the supplied transaction manager/Event/permission view and return the prepared result before commit;
 * rejection rejects the enclosing transaction, while the operation still owns its specific business checks.
 */
export type EventManagementAction<T> = (manager: EntityManager, event: Event, permissions: PermView) => Promise<T>;

/** Cancel stale in-process entity work when its locked Event association changes; this void callback supplies no SQL rollback. */
export type EntityContextInvalidation = (id: string) => void;

/**
 * Revalidate the versioned adapter's reviewed context on the current relationship-change transaction manager.
 * Called only for an actual change after current grants and old-parent comparison; rejection precedes persistence,
 * while an authorized unchanged choice intentionally acknowledges without invoking this comparison callback.
 */
export type ReviewedEventContextValidation = (manager: EntityManager) => Promise<void>;

/** Deadline-bypass eligibility evidence; ok/linkId identify a currently usable link, without consuming its use budget. */
export type RegistrationLinkUseResult = {
    ok: boolean;
    linkId?: string;
};

/** Qualified Event attendance values on the caller's held Event, pool and deadline-link transaction.
 * The prior ID is the latest attendance used for admission. An optional deadline link includes only
 * locked use evidence, omitting the bearer value. Persistence belongs to the Event registration owner. */
export interface EventAttendanceSavePlan {
    readonly eventId: string;
    readonly profileId: string;
    readonly priorRegistrationId: number | null;
    readonly arrivalDate: string;
    readonly departureDate: string;
    readonly dietary: readonly DIETARY[];
    readonly allergyNotes: string | null;
    readonly dietComment: string | null;
    readonly bindingDeadline: number | null;
    readonly deadlinePassed: boolean;
    readonly deadlineLink: {readonly id: string; readonly expiresAt: number | null;
        readonly usedCount: number; readonly maxUses: number} | null;
}

/** Exact attendance removal scope. Own cancellation removes the Profile's matching rows;
 * an organizer operation targets a single numeric registration within its Event. */
export type EventRegistrationRemovalTarget = {readonly profileId: string} | {readonly registrationId: string | number};

/** Captured initiating operation. Own cancellation always uses the active Profile; only organizer
 * removal accepts a numeric target. Existing API schemas supply the input and DecimalId grammar. */
export type EventRegistrationReviewCommand = Readonly<EventRegistrationReviewCommandContract>;

/** Continue the exact attendance operation from its fresh held transaction and permitted consequence review. */
export type EventRegistrationReviewAction<Result> = (manager: EntityManager, event: Event,
    change: PermissionEventRegistrationChange, review: NormalizedPermissionChangeReviewContract) => Promise<Result>;

/**
 * Sparse internal settings update understood by EventService.updateEventMeta after feature admission.
 * Omitted fields remain unchanged and nullable fields can be cleared; existing short deadline-policy names map
 * to the Event entity's different persisted property names, so this is not the public API settings representation.
 */
export type EventSettingsPatch = {
    location?: string | null;
    bindingDeadline?: string | null;
    allowRegDateUpdateAfterDeadline?: boolean;
    allowRegCancelAfterDeadline?: boolean;
    requireDietaryInfo?: boolean;
    allowDietComment?: boolean;
    allowDietUpdateAfterDeadline?: boolean;
    maxParticipants?: number;
    timezone?: string | null;
};

/** Stable Event-picker cursor position, ordered by the saved start date then physical Event ID within its bound scope. */
export type EventDateReference = {
    startDate: string;
    id: string;
};

/** Optional creation overrides for a deadline-bypass link; omitted expiry/use budget retain that writer's existing defaults. */
export type EventRegistrationLinkPatch = {
    expiresAt?: Date | null;
    maxUses?: number;
};

/** The current selected accepted dates and comparison scope allowed for organizer correction. */
export type PermissionEventRegistrationDateBaseline = Readonly<EventRegistrationDateBaselineContract>;

/** The actual Event, selected row and Session generation retained while a date operation is prepared. */
export type PermissionEventRegistrationDateAction = (manager: EntityManager, event: Event, registration: EventRegistration,
    evidence: ApiSessionAdmissionEvidence) => Promise<PermissionEventRegistrationDateBaseline>;

/** Finite deadline-link terms visible to a current Event coordinator. */
export type PermissionEventDeadlineLinkManagement = Pick<PreparedEventRegistrationLinksContract, 'items'>;

/**
 * Callback on the Event DBAL owner's read snapshot or write transaction, including its nullable selected row.
 * Reuse the supplied manager and let the feature decide absence, admission and the result; fulfillment/rejection
 * remains part of the enclosing transaction. This shape alone does not promise a write lock or a present Event.
 */
export type EventStorageAction<T> = (manager: EntityManager, event: Event | null) => Promise<T>;

/**
 * Retained server declaration of Event creation fields with required title/date bounds and optional initial settings.
 * It contains no actor, current-value token or resulting command receipt; adapters own validation and use the
 * canonical API input at their wire boundary rather than treating this declaration as runtime admission.
 */
export type CreateEventDTO = {
    title: string;
    description?: string;
    startDate: string;
    endDate: string;
    location?: string;
    timezone?: string;
    bindingDeadline?: string | null;
    allowOverfillAfterFull?: boolean;
};

/** Admitted local deadline values retain absent, cleared and explicit-zone distinctions. */
export interface EventPropertyDateInput {
    bindingDeadline?: string | null;
    deadlineTz?: string;
}

/** Existing Event property grammar normalized before its held current-date/deadline writer. */
export interface EventPropertyPreparation {
    readonly patch: Partial<Event>;
    readonly dates: EventPropertyDateInput;
}

/** Finite ordinary Event editor with the source writer's current wall deadline and zone input. */
export type PermissionEventMetadataValues = Partial<Pick<Event,
    'title' | 'description' | 'location' | 'startDate' | 'endDate' | 'bindingDeadline' | 'maxParticipants'
    | 'allowRegDateUpdatesAfterDeadline' | 'allowRegCancelationAfterDeadline'
    | 'requireDietaryInfo' | 'allowDietComment' | 'allowRegDietUpdateAfterDeadline'>> & {deadlineTz?: string};

/** Same-snapshot finite values and their actor/resource current-value evidence, without parent or roster context. */
export interface PermissionEventMetadataBaseline {
    readonly values: Readonly<PermissionEventMetadataValues>;
    readonly editToken: string;
}

/** The separately prepared offering workflow can carry its approved capacity receipt. */
export interface PermissionEventMetadataOfferingReview {
    readonly capacityReviewToken?: string;
}

/** Capacity-rule warning for the currently supported accepted-registration count. */
export interface PermissionEventCapacityReview {
    readonly currentLimit: number | null;
    readonly proposedLimit: number;
    readonly committed: number;
    readonly reviewToken: string;
}

/** Actual held Event and fresh permission inputs for its finite editor projection. */
export interface PermissionEventMetadataContext {
    readonly event: Event;
    readonly session: SessionLike;
    readonly read: PermissionReadContext;
}

/** Finite editor work retained within its original Event transaction and current identity admission. */
export type PermissionEventMetadataAction<Result> = (manager: EntityManager,
    context: PermissionEventMetadataContext) => Promise<Result>;

/** Canonical authored dietary-choice vocabulary shared with Event API consumers and persisted dietary rows. */
export type DIETARY = EventDietaryChoiceContract;

/** Direct and versioned adapters share grant choices; actor/page admission stays with its existing owner. */
export type EventMethod = 'register' | 'admin' | 'participants' | 'manageRegistrations' | 'items'
    | 'manageAssignments' | 'exportParticipants' | 'managePermissions' | 'editHeader' | 'duplicate';

/** Minimal, authorized event information shared by creation and entity settings pickers. */
export type EventLinkOption = EventPickerOptionContract
    & Required<Pick<EventPickerOptionContract, 'startDate' | 'endDate' | 'archived' | 'deadlinePassed'>>;

/** Date filters overlap the event window. State filters never change attachment authority. */
export type EventLinkOptionsQuery = EventPickerQueryContract;

/**
 * Internal Event discovery page using the canonical continuation cursor and fully populated selectable options.
 * Optional selected evidence is resolved only for a supplied selectedId; selection state does not grant attachment
 * authority, and the adapter still projects the permitted picker representation.
 */
export type EventLinkOptionsResult = Pick<EventPickerOptionsContract, 'nextCursor'> & {
    items: EventLinkOption[];

    /** Legacy full-detail discovery resolves selection only when a caller actually supplied selectedId. */
    selected?: EventLinkOption | null;
};

/** Creation callers may seed only a saved ID/title; remote options fill in other details. */
export interface EntityPickerOption {
    id: string | number;
    title?: string;
    description?: string | null;
    dateIso?: string;
    name?: string;
    startDate?: string;
    endDate?: string;
    archived?: boolean;
    deadlinePassed?: boolean;
}

/**
 * Retained document-picker field configuration, separate from current API discovery results and Vue input state.
 * Presentation, selected value and inline/modal mode remain optional; the endpoint distinguishes ordinary Event
 * discovery from explicit local-only selection. This declaration performs no loading or selection authorization.
 */
export interface EntityPickerOptions {
    id?: string;
    label?: string;
    value?: string | number | null;
    required?: boolean;
    class?: string;
    help?: string;
    placeholderLabel?: string;
    mode?: 'inline' | 'modal';

    /** Omit to use event discovery; null retains local-only selection for other callers. */
    endpoint?: string | null;
}

/**
 * Canonical server participant source projected from an Event registration and its Profile/dietary relations.
 * Nullable contact/dates retain actual source values, and dietaryChoices carries private ORM rows for shared
 * attendance/finance/export calculations. Output admission uses separate projections instead of publishing this row wholesale.
 */
type ParticipantRow = {
    id: string | number;
    profileId: string | null;
    name: string;
    email?: string | null;
    arrivalDate: string | null;
    departureDate: string | null;
    dietaryChoices: EventRegistrationDietary[];
};

/** Child-kind vocabulary owned by the canonical shared Event operation contract, reused by server linkage and routing. */
export type EventChildType = import('../shared/UtilityTypes').EventChildType;
