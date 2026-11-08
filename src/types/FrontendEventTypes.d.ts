import type {components} from './api/v1';
import type {EntityMetadataValues} from './FrontendEntityMetadataTypes';

/** Event feature contracts stay outside the shared server document/bootstrap graph. */
export type FrontendEventMetadata = components['schemas']['EventMetadata'];

export type FrontendEventLink = components['schemas']['EventRegistrationLink'];

export type FrontendEventParticipant = components['schemas']['EventParticipant'];

export type FrontendEventDetailsSelection = {kind: 'summary'} | {kind: 'participant'; id: string};

export type FrontendEventDietary = components['schemas']['EventRegistration']['dietary'][number];

export type FrontendEventCard = components['schemas']['EntityCard'];

export type FrontendEventChildType = 'packing' | 'activity' | 'drivers';

export type EventBypassLinksProps = {eventId: string; active?: boolean};

export type EventEntryDeniedQueriesEntryStatus = {readonly status: number};

export type EventFieldsProps = {values: EntityMetadataValues; fields?: readonly string[]; prefix: string; disabled?: boolean; pending?: boolean};

export type EventMetadataFieldsProps = {eventId: string; eventTitle?: string; disabled?: boolean; busy?: boolean; active?: boolean};

export type EventMetadataFieldsEmits = {close: []; saved: []; accessLost: []};

export type EventParticipantsProps = {eventId: string; startDate: string; endDate: string; manageRegistrations?: boolean; active?: boolean};

export type EventParticipantsCurrentDetailsAllergiesComments = {allergies: string[]; comments: string[]};

export type EventRegistrationProps = {event: components['schemas']['EventView']; refresh: () => Promise<void>};

export type EventSettingsProps = {eventId: string; eventTitle?: string; metadataAvailable?: boolean};

export type EventSummaryProps = {event: components['schemas']['EventView']; admin?: boolean};

export type EventThingsToDoProps = {eventId: string; admin?: boolean; active?: boolean};

export type EventThingsToDoDeletingChildTypeId = {type: FrontendEventChildType; id: string};

export type EventThingsToDoPendingMenuTypeId = {type: FrontendEventCard['type']; id: string};

export type EventTotalsProps = {entries: NonNullable<components['schemas']['EventParticipants']['totals']>; dates?: boolean};

/** Event section callbacks preserve their captured request, cancellation and retention boundaries. */

export type FrontendEventSectionRead<T> = (scope: import('./FrontendUiTypes').FrontendRequestScope, signal: AbortSignal) => Promise<T>;

export type FrontendEventSectionRetention = (previousKey: readonly unknown[], currentKey: readonly unknown[]) => boolean;

export type EventPageRefreshMode = 'dependencies' | 'page';

export type FrontendEventNoteChoice = Extract<NonNullable<FrontendEventParticipant['dietary']>[number]['choice'], 'ALLERGIES' | 'COMMENT'>;

export type EventRegistrationPendingAction = 'save' | 'cancel';
