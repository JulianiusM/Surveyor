import type {ListPersistenceType} from './ListPersistenceTypes';
import type {PermissionResourceReference} from './PermissionPolicyTypes';
import type {PermissionRecipient} from './PermissionPolicyTypes';
import type {Event} from '../backend/modules/database/entities/event/Event';
import type {EventRegistration} from '../backend/modules/database/entities/event/EventRegistration';
import type {EventInvoice} from '../backend/modules/database/entities/event/EventInvoice';
import type {DIETARY} from './EventTypes';
import type {WeekDay, WeekInMonth} from './SurveyTypes';
import type {ActivityParticipantSummary} from './ActivityTypes';
import type {components} from './api/v1';

/** A denied field is absent; null continues to mean an admitted field has no saved value. */
export interface PermissionDescriptionProjection {
    readonly description?: string | null;
}

/** Safe inputs for selectors, root displays and later guarded editor/copy prefills; no edit baseline is implied. */
export interface PermissionRootMetadata extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
}

/** The source owner supplies only its intended public row value, never a raw entity. */
export interface PermissionParticipantSource<Row> {
    readonly profileId: string;
    readonly value: Row;
}

/** INFO01 applies to this exact admitted roster, with distinct hidden Profiles and no hidden identities. */
export interface PermissionParticipantProjection<Row> {
    readonly rows: readonly Row[];
    readonly hiddenCount: number;
}

export interface PermissionLocalParticipant {
    readonly profileId: string;
    readonly name: string;
    readonly role: 'assignee' | 'driver' | 'passenger';
}

/** Contents remain separate from legacy action flags, edit tokens and private Event identity. */
export interface PermissionListItemContent {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly position: number;
    readonly maxAssignees: number | null;
    readonly assignedCount: number;
    readonly selfAssigned: boolean;
    readonly requiredByAll?: boolean;
    /** Packing Everyone rows have no participant-roster context, so this output is omitted there. */
    readonly participants?: PermissionParticipantProjection<PermissionLocalParticipant>;
}

export interface PermissionListContent extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference & {readonly resourceType: ListPersistenceType};
    readonly title: string;
    readonly items: readonly PermissionListItemContent[];
    readonly counters: {
        readonly open: number;
        readonly empty: number;
        /** This global directory total has no general hidden-count exception. */
        readonly participants?: number;
    };
}

export interface PermissionActivityTextField {
    readonly id: string;
    readonly title: string;
    readonly text: string;
}

/** No field identity, title, value or count exists in a denied shared-text output. */
export interface PermissionActivityTextProjection {
    readonly textFields?: readonly PermissionActivityTextField[];
}

/** Internal source facts, resolved on an already admitted viewer's held snapshot. Never a browser DTO. */
export interface PermissionEventInformationSource {
    readonly event: Event;
    readonly recipient: PermissionRecipient;
    readonly registrations: readonly EventRegistration[];
    readonly access: {
        readonly participants: boolean;
        readonly attendance: boolean;
        readonly contacts: boolean;
        readonly dietary: boolean;
        readonly description: boolean;
    };
}

export interface PermissionEventAttendance {
    readonly arrivalDate: string | null;
    readonly departureDate: string | null;
}

/** Authored values only: no dietary entity IDs, registration relations or tracking metadata. */
export interface PermissionEventDietaryChoice {
    readonly choice: DIETARY;
    readonly additionalInfo: string | null;
}

export interface PermissionEventParticipant {
    readonly registrationId: number;
    readonly profileId: string;
    readonly name: string;
    readonly attendance?: PermissionEventAttendance;
    readonly email?: string | null;
    readonly dietaryChoices?: readonly PermissionEventDietaryChoice[];
}

export interface PermissionEventInformation extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly participants: PermissionParticipantProjection<PermissionEventParticipant>;
    readonly dateTotals?: Readonly<Record<string, number>>;
    readonly dietary?: {
        readonly totals: Readonly<Record<string, number>>;
        readonly allergies: readonly string[];
        readonly comments: readonly string[];
    };
}

export interface PermissionActivityParticipant {
    readonly profileId: string;
    readonly name: string;
    readonly roles: readonly string[];
    readonly attendance?: PermissionEventAttendance;
}

/** PV02 permits these results, never the complete requirement/override inputs used to calculate them. */
export type PermissionActivityWorkload = Pick<ActivityParticipantSummary,
    'assignedShifts' | 'requiredShifts' | 'remainingShifts' | 'source' | 'assignmentMode'>;

export interface PermissionActivityWorkloadParticipant extends PermissionActivityParticipant {
    readonly workload: PermissionActivityWorkload;
    /** This derived Event attendance output shares its source information gate. */
    readonly attendanceDays?: number;
}

export interface PermissionActivitySlotContent {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly day: string;
    readonly startTime: string | null;
    readonly endTime: string | null;
    readonly maxAssignees: number | null;
    readonly assignedCount: number;
    readonly participants: PermissionParticipantProjection<PermissionActivityParticipant>;
}

export interface PermissionActivityContent extends PermissionDescriptionProjection, PermissionActivityTextProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly slots: readonly PermissionActivitySlotContent[];
    /** Local participants plus independently qualified Event candidates; slot ownership grants no peer workload. */
    readonly participants: PermissionParticipantProjection<PermissionActivityWorkloadParticipant>;
    readonly requirementProgress?: PermissionActivityWorkload;
}

export interface PermissionEventAttachmentCard extends PermissionDescriptionProjection {
    readonly resource: PermissionResourceReference;
    readonly title: string;
}

/** Retained own-invoice output, independent of general Event entry and organizer finance authority. */
export interface PermissionOwnInvoiceContent {
    readonly id: number;
    readonly amount: string;
    readonly description: string | null;
    readonly correctedAmount: string | null;
    readonly correctedDescription: string | null;
    readonly status: string;
    readonly rejectionReason: string | null;
    readonly recordedByName: string | null;
    readonly participant: {
        readonly registrationId: number;
        readonly name: string;
        readonly email?: string | null;
    };
}

/** Internal verified finance-owned source graph; never returned as a browser or document payload. */
export interface PermissionOwnInvoiceSource {
    readonly event: Event;
    readonly invoice: EventInvoice;
    readonly registration: EventRegistration;
}

export type PermissionFinanceParticipant = Omit<components['schemas']['FinanceParticipant'], 'email'> & {
    readonly email?: string | null;
};

export type PermissionFinanceInvoice = Omit<components['schemas']['FinanceInvoice'], 'participantEmail'> & {
    readonly participantEmail?: string | null;
};

export type PermissionFinancePool = Omit<components['schemas']['FinancePool'], 'coverageChoices'> & {
    readonly coverageChoices?: readonly PermissionFinanceParticipant[];
};

/** Financial audience and complete calculation output are admitted by the existing finance owner first. */
export type PermissionFinanceInformation = Omit<components['schemas']['FinanceView'], 'participants' | 'invoices' | 'pools'> & {
    readonly participants?: readonly PermissionFinanceParticipant[];
    readonly invoices: readonly PermissionFinanceInvoice[];
    readonly pools: readonly PermissionFinancePool[];
};

/** Actual saved own registration facts are independently retained; no other registration enters page facts. */
export interface PermissionEventOwnRegistration {
    readonly registrationId: number;
    readonly arrivalDate: string;
    readonly departureDate: string;
    readonly dietaryChoices: readonly PermissionEventDietaryChoice[];
}

/** Ordinary saved facts shared by admitted page and participant-export projections. */
export interface PermissionEventOrdinaryFacts {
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

/** Ordinary Event facts use complete capacity inputs, without exposing a denied whole-directory total. */
export interface PermissionEventContent extends PermissionRootMetadata, PermissionEventOrdinaryFacts {
    readonly isFull: boolean;
    readonly registrationCount?: number;
    readonly registration: PermissionEventOwnRegistration | null;
}

/** The same source Event supplies ordinary export metadata and separately protected participant information. */
export interface PermissionEventParticipantExport extends PermissionEventInformation, PermissionEventOrdinaryFacts {}

export interface PermissionSurveyCombination {
    readonly id: number;
    readonly weekday: WeekDay;
    readonly nthWeek: WeekInMonth;
}

/** Structural ordinary Read supplies no ballot/respondent authority or fabricated empty results. */
export interface PermissionSurveyContent extends PermissionRootMetadata {
    readonly combinations: readonly PermissionSurveyCombination[];
}
