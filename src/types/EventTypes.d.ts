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

import type {SessionLike, PermView} from './PermissionTypes';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {EntityManager} from 'typeorm';
import type {components} from './api/v1';
import type {EventRegistrationDietary} from '../backend/modules/database/entities/event/EventRegistrationDietary';
import type {EntityType} from './UtilTypes';

/** Ordinary saved facts shared by admitted Event pages, participant exports and guarded permission outputs. */
export interface EventOrdinaryFacts {
    readonly startDate: string;
    readonly endDate: string;
    readonly location: string | null;
    readonly bindingDeadline: string | null;
    readonly timezone: string;
    readonly maxParticipants: number | null;
    readonly requireDietaryInfo: boolean;
    readonly allowDietComment: boolean;
    readonly allowRegDateUpdatesAfterDeadline: boolean;
    readonly allowRegCancelationAfterDeadline: boolean;
    readonly allowRegDietUpdateAfterDeadline: boolean;
}

/** Admitted ordinary Event content, independent of file appearance and command context. */
export type EventViewContent = Pick<components['schemas']['EventView'],
    'id' | 'title' | 'description' | 'startDate' | 'endDate' | 'location' | 'bindingDeadline' | 'timezone'
    | 'maxParticipants' | 'requireDietaryInfo' | 'allowDietComment' | 'allowRegDateUpdatesAfterDeadline'
    | 'allowRegCancelationAfterDeadline' | 'allowRegDietUpdateAfterDeadline' | 'registrationCount' | 'isFull' | 'registration'
    | 'information' | 'hasInvoicePools'>;

/** Current admitted image and archival facts supplied by the existing root owner. */
export type EventViewAppearance = Pick<components['schemas']['EventView'], 'headerUrl' | 'headerVersion' | 'archive'>;

/** Separately admitted action context; omission preserves a pure read projection. */
export type EventViewActions = Pick<components['schemas']['EventView'], 'capabilities'>;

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

export type EventSettingsContext = {
    session: SessionLike;
    resource?: Record<string, unknown>;
};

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
    readonly hiddenParticipantCount?: number;
    readonly generatedAt: string;
}

export type EventParticipantPdfColumn = 'name' | 'email' | 'dates' | 'dietary' | 'information';

/** Information-only projections remain renderable; actual export metadata must come from the same admitted source. */
export type PermissionEventPdfSource = import('./PermissionTypes').PermissionEventInformation
    & Partial<EventOrdinaryFacts>;

export type PdfTableNode = {
    table?: {
        body?: unknown[];
    };
};

export type EventManagementAction<T> = (manager: EntityManager, event: Event, permissions: PermView) => Promise<T>;

export type EntityContextInvalidation = (id: string) => void;

export type ReviewedEventContextValidation = (manager: EntityManager) => Promise<void>;

export type RegistrationLinkUseResult = {
    ok: boolean;
    linkId?: string;
};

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

export type EventDateReference = {
    startDate: string;
    id: string;
};

export type EventRegistrationLinkPatch = {
    expiresAt?: Date | null;
    maxUses?: number;
};

export type EventStorageAction<T> = (manager: EntityManager, event: Event | null) => Promise<T>;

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

export type DIETARY = components['schemas']['EventDietaryChoice'];

/** Direct and versioned adapters share grant choices; actor/page admission stays with its existing owner. */
export type EventMethod = 'register' | 'admin' | 'participants' | 'manageRegistrations' | 'items'
    | 'manageAssignments' | 'exportParticipants' | 'managePermissions' | 'editHeader' | 'duplicate';

/** Minimal, authorized event information shared by creation and entity settings pickers. */
export interface EventLinkOption {
    id: string;
    title: string;
    description?: string | null;
    startDate: string;
    endDate: string;
    archived: boolean;
    deadlinePassed: boolean;
}

/** Date filters overlap the event window. State filters never change attachment authority. */
export interface EventLinkOptionsQuery {
    q?: string;
    from?: string;
    to?: string;
    period?: 'all' | 'upcoming' | 'ongoing' | 'ended';
    archive?: 'all' | 'active' | 'archived';
    deadline?: 'all' | 'open' | 'passed';
    cursor?: string;
    selectedId?: string;
}

export interface EventLinkOptionsResult {
    items: EventLinkOption[];
    nextCursor: string | null;

    /** Selection resolution is independent of filters and applies the same disclosure policy. */
    selected?: EventLinkOption | null;
}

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

type ParticipantRow = {
    id: string | number;
    profileId: string | null;
    name: string;
    email?: string | null;
    arrivalDate: string | null;
    departureDate: string | null;
    dietaryChoices: EventRegistrationDietary[];
};

export type EventChildType = Extract<EntityType, 'activity' | 'drivers' | 'packing'>;
