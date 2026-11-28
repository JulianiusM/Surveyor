/** Prepared token-free generic-link presentation and actual injected management operations. */
import type {NormalizedPermissionEditorPairContract, NormalizedPermissionLinkCreateContract,
    NormalizedPermissionLinkPatchContract, NormalizedPermissionLinkDiscontinueContract,
    NormalizedPermissionLinkPageContract, NormalizedPermissionLinkViewContract,
    NormalizedPermissionLinkClaimPreviewContract, NormalizedPermissionLinkClaimConfirmationContract, NormalizedPermissionLinkClaimResultContract,
    NormalizedPermissionResourceContract} from '../shared/ApiSchemas';
import type {FrontendMetadataSnapshot, FrontendRequestScope, FrontendValueGetter} from './FrontendUiTypes';
import type {MetadataDraft} from '../../frontend/composables/entity/metadataDraft';
import type {usePermissionLinks} from '../../frontend/composables/entity/permissionLinks';
import type {PermissionAccessEditorLabels, PermissionChangeReviewProps, PreparedAccessResource} from './FrontendPermissionTypes';

/** Finite input is deliberately empty after leaving Unlimited; no remembered historical budget is restored. */
export interface PermissionLinkMetadataValues {
    remainingUses: string;
    unlimited: boolean;
    expiresAt: string;
}
export type PermissionLinkMetadataSnapshot = FrontendMetadataSnapshot<PermissionLinkMetadataValues>;
export type PermissionLinkSelectionValues = Record<string, boolean>;
export type PermissionLinkSelectionSnapshot = FrontendMetadataSnapshot<PermissionLinkSelectionValues>;

/** A previous page's dirty values remain local presentation, without a current manageable-row claim. */
export interface PermissionLinkRowDraft {
    view: NormalizedPermissionLinkViewContract;
    present: boolean;
    draft: MetadataDraft<PermissionLinkMetadataValues, PermissionLinkMetadataSnapshot>;
}

/** Caller-supplied real adapters preserve the existing transport and secret-delivery owner; no URL is invented. */
export interface PermissionLinksSource {
    resource: NormalizedPermissionResourceContract;
    page: NormalizedPermissionLinkPageContract;
    pairs: readonly NormalizedPermissionEditorPairContract[];
    read(offset: number, scope: FrontendRequestScope): Promise<NormalizedPermissionLinkPageContract>;
    create(input: NormalizedPermissionLinkCreateContract, scope: FrontendRequestScope): Promise<NormalizedPermissionLinkViewContract>;
    edit(id: string, input: NormalizedPermissionLinkPatchContract, scope: FrontendRequestScope): Promise<NormalizedPermissionLinkViewContract>;
    discontinue(id: string, input: NormalizedPermissionLinkDiscontinueContract, scope: FrontendRequestScope): Promise<NormalizedPermissionLinkViewContract>;
    /** Fetch current backend authority, then check isCurrentDelivery immediately before external secret delivery.
     * The child/resource fence is independent of the parent command and cannot retract an already delivered secret. */
    copy(id: string, scope: FrontendRequestScope, isCurrentDelivery: FrontendValueGetter<boolean>): Promise<void>;
    blocked?(): boolean;
}

/** Localized wording comes from the actual prepared Settings host, not from symbolic identities. */
export interface PermissionLinksLabels {
    responsibilities: PermissionAccessEditorLabels['responsibilities'];
    title: string;
    create: string;
    remaining: string;
    unlimited: string;
    invalidBudget: string;
    expiry: string;
    expiryHint: string;
    save: string;
    copy: string;
    discontinue: string;
    confirmDiscontinue: string;
    revoked: string;
    review: string;
    mine: string;
    current: string;
    refresh: string;
    acknowledge: string;
    unavailable: string;
    discard: string;
    previous: string;
    next: string;
    manageable(count: number): string;
    insufficient(count: number): string;
}
export interface PermissionLinksEditorProps {
    links: ReturnType<typeof usePermissionLinks>;
    labels: PermissionLinksLabels;
    footerTarget?: HTMLElement | null;
    navigationLocked?: boolean;
}

/** The visible task owns only the exact related editor or confirmation, while link drafts remain independent. */
export type PermissionLinkEditorTask = {kind: 'create'} | {kind: 'edit' | 'discontinue'; linkId: string};

/** Bind the shared editor to the actual displayed Access resource and its current pair hints. */
export interface PreparedPermissionLinksProps {
    resource: PreparedAccessResource;
    pairs: readonly NormalizedPermissionEditorPairContract[];
    responsibilities: PermissionLinksLabels['responsibilities'];
    blocked: boolean;
    footerTarget?: HTMLElement | null;
    navigationLocked?: boolean;
}

/** A host binds both prepared operations to one offer without exposing the bearer token to the presentation. */
export interface PermissionLinkClaimSource {
    preview(scope: FrontendRequestScope): Promise<NormalizedPermissionLinkClaimPreviewContract>;
    confirm(input: NormalizedPermissionLinkClaimConfirmationContract,
        scope: FrontendRequestScope): Promise<NormalizedPermissionLinkClaimResultContract>;
}

/** Keep safe consequence navigation and localized result wording with the one receiver confirmation. */
export interface PermissionLinkClaimProps extends Pick<PermissionChangeReviewProps, 'presentation' | 'effectiveLabels' | 'responsibilityLabels'> {
    source: PermissionLinkClaimSource;
}
