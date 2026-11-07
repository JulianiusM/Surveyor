import type {operations, components} from './api/v1';
import type {FrontendRequestScope} from './FrontendUiTypes';
import type {FrontendCommonPage} from './FrontendTypes';

/** Resource intent comes from the admitted router record, independently of the
 * equivalent case/trailing-slash spelling used for the current URL. */
export type EntityRouteIntent = operations['getEventResourceEntry']['parameters']['query']['view'];

/** Features select affected query families; the shared admission presentation owns
 * their cancellation/removal. Inactive copies can retire without discarding an
 * already mounted creation draft or canceling the denial-producing admission. */
export interface EntityEntryRetirement {
    families: readonly (readonly unknown[])[];
    inactiveFamilies?: readonly (readonly unknown[])[];
}

/** Matching entry policies use explicit family operations, never tuple offsets.
 * Feature additions and Event's distinct intent policy retain their own owners. */
export interface EntityEntryRetirementSource {
    status: number;
    actor: string | null | undefined;
    resource: string;
    intent: operations['getPackingResourceEntry']['parameters']['query']['view'];
    keys: {
        detailFamily(actor: string | null | undefined, resource: string): readonly unknown[];
        editors(actor: string | null | undefined, resource: string): readonly unknown[];
        entry(actor: string | null | undefined, resource: string, intent: EntityEntryRetirementSource['intent']): readonly unknown[];
        guest(actor: string | null | undefined, resource: string): readonly unknown[];
        duplicate(actor: string | null | undefined, resource: string): readonly unknown[];
    };
    additionalFamilies: readonly (readonly unknown[])[];
}

/** Resource families share an admission envelope while retaining their own reads
 * and denial invalidation. No guest capability is consumed by this presentation. */
export interface EntityEntryPageProps {
    queryKey: readonly unknown[];
    initial?: components['schemas']['EntityResourceEntry'];
    read: (scope: FrontendRequestScope, signal: AbortSignal) => Promise<components['schemas']['EntityResourceEntry']>;
    deniedQueries: (entry: {readonly status: number}, scope: FrontendRequestScope) => EntityEntryRetirement;
}

export type EntityEntryPageRetireDeniedProjectionsEntryStatus = {readonly status: number};

export type PageEntryCreateConfirmedNavigationDestinationScope = {
    destination: string;
    scope: FrontendRequestScope;
    origin: string;
    notice: components['schemas']['EntryNotice'] | null;
    owner: unknown;
    refreshSession: boolean;
    readFamilies: readonly (readonly unknown[])[];
};

export type PageEntryUsePageEntryEntry = {
    entry: components['schemas']['PageEntryOutcome'];
};

export type PageEntryUsePageEntryContextEpoch = {
    context: string | null | undefined;
    epoch: number;
    route: string;
    updatedAt?: number;
};

export type PageEntryReadCurrentEntrySignalQueryKey = {
    signal: AbortSignal;
    queryKey: readonly unknown[];
};

export type CommonPageProps = {
    page?: FrontendCommonPage;
};

export type CommonPageResolvePresentationPageRenewal = {
    page: FrontendCommonPage;
    renewal: unknown;
};
