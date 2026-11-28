/**
 * Owns Event component inputs, local dialog selections, section-read callbacks and feature presentation vocabulary.
 * Summary, registration, roster, links, attached-resource and settings views consume generated Event projections
 * through these browser-only contracts. Local refresh/menu/selection state remains distinct from server admission;
 * the actual finite Event-child operation type is shared, and optional read/retention callbacks preserve captured
 * actor, cancellation and mounted-section ownership without importing private server records.
 */


import type {
    ApiOperationMap,
    EntityCardContract,
    EventMetadataContract,
    EventParticipantContract,
    EventParticipantsContract,
    EventRegistrationContract,
    EventRegistrationReviewCommandContract,
    EventRegistrationLinkContract,
    EventViewContract,
    NormalizedPermissionChangeReviewContract,
    PreparedEventRegistrationLinksContract,
} from '../shared/ApiSchemas';
import type {FrontendResponseStatus} from '../shared/FrontendTypes';
import type {FrontendEditorEmits} from './FrontendComponentTypes';
import type {FrontendRequestScope} from './FrontendUiTypes';

import type {EntityMetadataValues} from './FrontendEntityTypes';

/** Event feature contracts stay outside the shared server document/bootstrap graph. */
export type FrontendEventMetadata = EventMetadataContract;

export type FrontendEventLink = EventRegistrationLinkContract | PreparedEventRegistrationLinksContract['items'][number];

export type FrontendEventParticipant = EventParticipantContract;

export type FrontendEventDetailsSelection = {kind: 'summary'} | {kind: 'participant'; id: string};

export type FrontendEventDietary = EventRegistrationContract['dietary'][number];

export type FrontendEventCard = EntityCardContract;

export type FrontendEventChildType = import('../shared/UtilityTypes').EventChildType;

export type EventBypassLinksProps = {eventId: string; active?: boolean; prepared?: boolean};

export type EventFieldsProps = {values: EntityMetadataValues; fields?: readonly string[]; prefix: string; disabled?: boolean; pending?: boolean};

export type EventMetadataFieldsProps = {eventId: string; eventTitle?: string; disabled?: boolean; busy?: boolean; active?: boolean; footerTarget?: HTMLElement | null};

/** Supply the staged one-row inspector only from the admitted organizer host. */
export interface PreparedEventContributionHost {
    contributionInspection?: import('./FrontendPermissionTypes').PreparedParticipantContributionOperations;
}

export type EventParticipantsProps = PreparedEventContributionHost
    & {eventId: string; startDate: string; endDate: string; active?: boolean;
        registrationManagement?: Pick<NonNullable<EventViewContract['participationActions']>, 'editAcceptedDates' | 'removeRegistration'>};

/** Keep an explicit attendance review with the exact command and selected browser authority that produced it. */
export interface EventRegistrationReviewCapture {
    eventId: string;
    command: EventRegistrationReviewCommandContract;
    scope: FrontendRequestScope;
    report: NormalizedPermissionChangeReviewContract;
}

/** Present only the admitted report and the existing human action label. */
export interface EventRegistrationReviewDialogProps {
    label: string;
    report: NormalizedPermissionChangeReviewContract;
    subject?: string;
}

export interface EventRegistrationReviewDialogEmits {
    confirm: [];
    close: [];
}

export type EventParticipantsCurrentDetailsAllergiesComments = Required<Pick<import('../shared/ApiSchemas').EventParticipantsContract,
    'allergies' | 'comments'>>;

/**
 * Supply the admitted Event projection and the owning page's asynchronous registration reconciliation callback.
 * refresh takes no arguments and runs through the shared command outcome lifecycle after a registration save or
 * cancellation; its Promise lets that lifecycle await the parent's dependency refresh. It does not submit a second
 * registration, and rejection is handled by that lifecycle rather than changing the supplied Event object here.
 */
export type EventRegistrationProps = {event: EventViewContract; refresh: () => Promise<void>};

export type EventSettingsProps = {eventId: string; eventTitle?: string; metadataAvailable?: boolean; preparedAccess?: boolean;
    preparedSettings?: boolean; preparedMetadata?: boolean; financeReview?: import('./FrontendPermissionTypes').PermissionFinanceReviewOperations};

export type EventSummaryProps = {event: EventViewContract; admin?: boolean};

export type EventThingsToDoProps = {eventId: string; admin?: boolean; active?: boolean};

export type EventThingsToDoDeletingChildTypeId = {type: FrontendEventChildType; id: string};

/** Exact child and controlling visit of the Event-side unlink workflow. */
export interface EventThingsToDoUnlinkVisit {
    target: ApiOperationMap['getEventConnectionUnlink']['parameters']['path'];
    scope: FrontendRequestScope;
}

/** Current comparison and report presented during organizer confirmation. */
export interface EventThingsToDoUnlinkReview extends EventThingsToDoUnlinkVisit {
    editToken: string;
    report: NormalizedPermissionChangeReviewContract;
}

/** Minimal child presentation retained while the confirmed command settles. */
export interface EventThingsToDoUnlinkPending extends EventThingsToDoUnlinkVisit {title: string;}

export type EventTotalsProps = {entries: NonNullable<EventParticipantsContract['totals']>; dates?: boolean};

/**
 * Read one Event section using the observer-captured actor scope and its AbortSignal, resolving that section's T.
 * The feature selects the endpoint/projection; the shared section owner separately rejects delivery after scope,
 * machine-key, eligibility or mount retirement. Rejection follows the established read failure/denial lifecycle;
 * invoking this callback does not itself publish the result or infer permission from another section's visibility.
 */
export type FrontendEventSectionRead<T> = (scope: import('./FrontendUiTypes').FrontendRequestScope, signal: AbortSignal) => Promise<T>;

/**
 * Decide whether a previously registered query key may supply display while the current section key reads.
 * Compare the supplied previous/current tuples using the feature's actual actor/resource/intent boundary and return
 * true only for its intended retention case. The shared cache owner still checks registration, eligibility and
 * retirement; this predicate neither copies a DTO nor grants commands from a retained older representation.
 */
export type FrontendEventSectionRetention = (previousKey: readonly unknown[], currentKey: readonly unknown[]) => boolean;

export type EventPageRefreshMode = 'dependencies' | 'access' | 'page';

export type FrontendEventNoteChoice = Extract<NonNullable<FrontendEventParticipant['dietary']>[number]['choice'], 'ALLERGIES' | 'COMMENT'>;

export type EventRegistrationPendingAction = 'save' | 'cancel';
