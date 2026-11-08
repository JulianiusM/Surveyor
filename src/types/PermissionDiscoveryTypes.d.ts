import type {ObjectLiteral, SelectQueryBuilder} from 'typeorm';
import type {SessionLike} from './PermissionTypes';
import type {EntityType} from './UtilTypes';
import type {OverviewQuery, OverviewReadResult} from './UserTypes';

/** Authorized identity relations are composed before feature search, grouping, totals or pagination. */
export interface PermissionOverviewRelations {
    readonly read: Readonly<Record<EntityType, SelectQueryBuilder<ObjectLiteral>>>;
    readonly description: Readonly<Record<EntityType, SelectQueryBuilder<ObjectLiteral>>>;
}

/** Captured navigation is independent of permission identity and never supplies an authorization result. */
export interface PermissionDiscoveryRequest {
    readonly session: SessionLike;
    readonly queries: readonly OverviewQuery[];
}

/** Raw lifecycle/parent sources stay inside the snapshot; omitted protected fields are not false empty values. */
export type PermissionOverviewResult = Omit<OverviewReadResult, 'archiveSnapshot' | 'visibility' | 'contextEvents'>;

/** Late display hydration retains an explicit fact only inside DBAL, never in a browser payload. */
export interface PermissionOverviewDescriptionRow {
    id: string;
    descriptionAllowed: number | string;
}

