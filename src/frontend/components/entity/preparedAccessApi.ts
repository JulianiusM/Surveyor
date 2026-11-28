/** Deliver the existing normalized Access editor, selections and reviewed Save through one scoped HTTP family. */

import type {ApiOperationMap, EntityAdministratorProfileOptionsContract, NormalizedPermissionAccessEditorContract,
    NormalizedPermissionAssociationChangeContract,
    NormalizedPermissionAccessSaveContract, NormalizedPermissionAccessSaveResultContract,
    NormalizedPermissionCandidatePurposeContract, NormalizedPermissionChangeReviewContract,
    NormalizedPermissionGroupEditorContract, NormalizedPermissionPolicyBaselineContract,
    NormalizedPermissionInheritanceChangeContract,
    NormalizedPermissionRecipientEditorContract, NormalizedPermissionReviewAcknowledgementContract,
    NormalizedPermissionReviewItemRemedyContract, NormalizedPermissionReviewRegistrationRemedyContract} from '../../../types/shared/ApiSchemas';
import type {FrontendTransportValidator} from '../../../types/browser/FrontendAppTypes';
import type {PermissionItemRemedyOperations, PreparedAccessResource} from '../../../types/browser/FrontendPermissionTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import {createFeatureApiResolver} from '../../app/transport/api';
import {ObsoleteRequestError, UnconfirmedResponseError} from '../../app/transport/errors';
import {sameUuid} from '../../../common/lib/uuid';
import {permissionAccessTargetKey} from '../../composables/entity/permissionAccessDraft';
import {validateEntityAdministratorProfileOptions} from '../../../../.generated/api/v1/browser/validateEntityAdministratorProfileOptions.mjs';
import {validateNormalizedPermissionAccessEditor} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionAccessEditor.mjs';
import {validateNormalizedPermissionAccessSaveResult} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionAccessSaveResult.mjs';
import {validateNormalizedPermissionChangeReview} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionChangeReview.mjs';
import {validateNormalizedPermissionGroupEditor} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionGroupEditor.mjs';
import {validateNormalizedPermissionPolicyBaseline} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionPolicyBaseline.mjs';
import {validateNormalizedPermissionRecipientEditor} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionRecipientEditor.mjs';
import {validateNormalizedPermissionRemedyPresence} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionRemedyPresence.mjs';
import {validateNormalizedPermissionRemedyResult} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionRemedyResult.mjs';
import {validateMutationResult} from '../../../../.generated/api/v1/browser/validateMutationResult.mjs';
import {validateNormalizedPermissionAssociationBaseline} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionAssociationBaseline.mjs';
import {validateNormalizedPermissionAssociationChange} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionAssociationChange.mjs';
import {validateNormalizedPermissionAssociationResult} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionAssociationResult.mjs';
import {validateNormalizedPermissionInheritanceBaseline} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionInheritanceBaseline.mjs';

const route = '/access/{resourceType}/{resourceId}';
const remedyRoute = '/access/contribution-remedies';
const associationRoute = '/access/{resourceType}/{resourceId}/association';
const inheritanceRoute = '/access/{resourceType}/{resourceId}/inheritance';
const eventUnlinkRoute = '/access/events/{eventId}/connections/{resourceType}/{resourceId}';

/** Bind one generated transport per current frontend application. */
class PreparedAccessApi {
    constructor(private readonly transport: FrontendApi) {}

    /** Bind native item and registration remedies for any review host; Finance keeps its own adapter. */
    remedies(finance?: PermissionItemRemedyOperations['finance']): PermissionItemRemedyOperations {
        return {finance, apply: this.applyItemRemedy.bind(this), inspect: this.remedyPresence.bind(this), registration: {
            review: this.reviewRegistrationRemedy.bind(this), apply: this.applyRegistrationRemedy.bind(this), inspect: this.remedyPresence.bind(this),
        }};
    }

    /** Read only the comparison for one child the Event caller already knows. */
    async eventUnlink(resource: ApiOperationMap['getEventConnectionUnlink']['parameters']['path'], scope: FrontendRequestScope) {
        const result = await this.transport.client.GET(eventUnlinkRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('getEventConnectionUnlink', result, validateNormalizedPermissionAssociationChange, scope, undefined, true).data;
    }

    /** Review the exact fixed Event-side unlink with its protected comparison. */
    async reviewEventUnlink(resource: ApiOperationMap['getEventConnectionUnlink']['parameters']['path'], editToken: string, scope: FrontendRequestScope) {
        const result = await this.transport.client.POST(eventUnlinkRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, body: {editToken}, cache: 'no-store',
        });
        return this.transport.read('reviewEventConnectionUnlink', result, validateNormalizedPermissionChangeReview, scope, undefined, true).data;
    }

    /** Complete only the reviewed Event-side unlink and decode its change receipt. */
    async saveEventUnlink(resource: ApiOperationMap['getEventConnectionUnlink']['parameters']['path'], editToken: string,
        acknowledgement: NormalizedPermissionReviewAcknowledgementContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.PATCH(eventUnlinkRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, body: {editToken, acknowledgement}, cache: 'no-store',
        });
        return this.transport.read('saveEventConnectionUnlink', result, validateMutationResult, scope).data;
    }

    /** Read only the accepted optional pairs and their protected comparison evidence. */
    async inheritance(resource: ApiOperationMap['getResourceInheritance']['parameters']['path'], scope: FrontendRequestScope) {
        const result = await this.transport.client.GET(inheritanceRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('getResourceInheritance', result, validateNormalizedPermissionInheritanceBaseline, scope, undefined, true).data;
    }

    /** Review the proposed optional set without issuing any relationship writes. */
    async reviewInheritance(resource: ApiOperationMap['getResourceInheritance']['parameters']['path'],
        draft: NormalizedPermissionInheritanceChangeContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.POST(inheritanceRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, body: draft, cache: 'no-store',
        });
        return this.transport.read('reviewResourceInheritance', result, validateNormalizedPermissionChangeReview, scope, undefined, true).data;
    }

    /** Submit the reviewed set once and decode the identity-free receipt. */
    async saveInheritance(resource: ApiOperationMap['getResourceInheritance']['parameters']['path'],
        draft: NormalizedPermissionInheritanceChangeContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope) {
        const result = await this.transport.client.PATCH(inheritanceRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, body: {draft, acknowledgement}, cache: 'no-store',
        });
        return this.transport.read('saveResourceInheritance', result, validateMutationResult, scope).data;
    }

    /** Read the current connection token through independent connection admission. */
    async association(resource: ApiOperationMap['getResourceAssociation']['parameters']['path'], scope: FrontendRequestScope) {
        const result = await this.transport.client.GET(associationRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('getResourceAssociation', result, validateNormalizedPermissionAssociationBaseline, scope, undefined, true).data;
    }

    /** Review the submitted child-side draft without changing either resource. */
    async reviewAssociation(resource: ApiOperationMap['getResourceAssociation']['parameters']['path'],
        draft: NormalizedPermissionAssociationChangeContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.POST(associationRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, body: draft, cache: 'no-store',
        });
        return this.transport.read('reviewResourceAssociation', result, validateNormalizedPermissionChangeReview, scope, undefined, true).data;
    }

    /** Save the exact reviewed draft once; the caller owns delivery recovery. */
    async saveAssociation(resource: ApiOperationMap['getResourceAssociation']['parameters']['path'],
        draft: NormalizedPermissionAssociationChangeContract, acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope) {
        const result = await this.transport.client.PATCH(associationRoute, {
            params: {path: resource, header: this.transport.headers(scope)}, body: {draft, acknowledgement}, cache: 'no-store',
        });
        return this.transport.read('saveResourceAssociation', result, validateNormalizedPermissionAssociationResult, scope).data;
    }
    /** Read the exact resource editor snapshot without an ordinary resource or legacy Settings read. */
    async editor(resource: PreparedAccessResource, scope: FrontendRequestScope,
        signal?: AbortSignal): Promise<NormalizedPermissionAccessEditorContract> {
        const snapshot = await this.read(resource, scope, validateNormalizedPermissionAccessEditor, undefined, signal);
        if (snapshot.resource.resourceType !== resource.resourceType || !sameUuid(snapshot.resource.resourceId, resource.resourceId)) {
            throw new ObsoleteRequestError();
        }
        return snapshot;
    }

    /** Read a current policy baseline for the editor's deliberate selection. */
    async policy(resource: PreparedAccessResource, target: NormalizedPermissionPolicyBaselineContract['target'],
        scope: FrontendRequestScope): Promise<NormalizedPermissionPolicyBaselineContract> {
        const expectedTarget = permissionAccessTargetKey(target);
        const baseline = await this.read(resource, scope, validateNormalizedPermissionPolicyBaseline, JSON.stringify({kind: 'policy', target}));
        if (permissionAccessTargetKey(baseline.target) !== expectedTarget) throw new UnconfirmedResponseError();
        return baseline;
    }

    /** Request the independently authorized current Group and member baseline. */
    async group(resource: PreparedAccessResource, groupId: string, scope: FrontendRequestScope): Promise<NormalizedPermissionGroupEditorContract> {
        const baseline = await this.read(resource, scope, validateNormalizedPermissionGroupEditor, JSON.stringify({kind: 'group', groupId}));
        if (!sameUuid(baseline.groupId, groupId)) throw new UnconfirmedResponseError();
        return baseline;
    }

    /** Request the qualified effective values for the actual selected personal entry. */
    async recipient(resource: PreparedAccessResource, profileId: string,
        scope: FrontendRequestScope): Promise<NormalizedPermissionRecipientEditorContract> {
        const result = await this.read(resource, scope, validateNormalizedPermissionRecipientEditor, JSON.stringify({kind: 'recipient', profileId}));
        if (!sameUuid(result.profile.id, profileId)) throw new UnconfirmedResponseError();
        return result;
    }

    /** Read one selected existing projection with captured identity and its exact generated decoder. */
    private async read<Result>(resource: PreparedAccessResource, scope: FrontendRequestScope, validate: FrontendTransportValidator<Result>,
        selection?: string, signal?: AbortSignal): Promise<Result> {
        const transport = this.transport;

        /** Carry a finite selection in a private request header without changing the resource URL. */
        function request() {
            const header = {...transport.headers(scope), ...(selection === undefined ? {} : {'X-Surveyor-Access-Selection': selection})};
            return transport.client.GET(route, {params: {path: resource, header}, cache: 'no-store', signal});
        }

        const key = `access/${resource.resourceType}/${resource.resourceId}`;
        return (await transport.readJson(key, scope, request, 'getPreparedResourceAccess', validate, signal, undefined, true)).data;
    }

    /** Search only the current selected policy purpose, keeping its proposed changes and search text out of the URL. */
    async candidates(resource: PreparedAccessResource, purpose: NormalizedPermissionCandidatePurposeContract, query: string,
        scope: FrontendRequestScope): Promise<EntityAdministratorProfileOptionsContract> {
        const result = await this.transport.client.POST(route, {
            params: {path: resource, header: this.transport.headers(scope)}, body: {kind: 'candidates', purpose, query}, cache: 'no-store',
        });
        return this.transport.read('reviewPreparedResourceAccess', result, validateEntityAdministratorProfileOptions, scope, undefined, true).data;
    }

    /** Review the current complete Access draft before the explicit confirmation gesture. */
    async review(resource: PreparedAccessResource, draft: NormalizedPermissionAccessSaveContract,
        scope: FrontendRequestScope): Promise<NormalizedPermissionChangeReviewContract> {
        const result = await this.transport.client.POST(route, {
            params: {path: resource, header: this.transport.headers(scope)}, body: draft, cache: 'no-store',
        });
        return this.transport.read('reviewPreparedResourceAccess', result, validateNormalizedPermissionChangeReview, scope, undefined, true).data;
    }

    /** Submit one unchanged reviewed draft and its explicit acknowledgement to the atomic Access owner. */
    async save(resource: PreparedAccessResource, draft: NormalizedPermissionAccessSaveContract,
        acknowledgement: NormalizedPermissionReviewAcknowledgementContract,
        scope: FrontendRequestScope): Promise<NormalizedPermissionAccessSaveResultContract> {
        const result = await this.transport.client.PATCH(route, {
            params: {path: resource, header: this.transport.headers(scope)}, body: {draft, acknowledgement}, cache: 'no-store',
        });
        return this.transport.read('savePreparedResourceAccess', result, validateNormalizedPermissionAccessSaveResult, scope).data;
    }

    /** Recover only the current actor's own source presence; this POST never replay a source mutation. */
    async remedyPresence(remedy: NormalizedPermissionReviewItemRemedyContract | NormalizedPermissionReviewRegistrationRemedyContract,
        scope: FrontendRequestScope): Promise<boolean> {
        const result = await this.transport.client.POST(remedyRoute, {params: {header: this.transport.headers(scope)},
            body: {kind: 'inspect', remedy}, cache: 'no-store'});
        return this.transport.read('inspectAccessContributionRemedy', result, validateNormalizedPermissionRemedyPresence,
            scope, undefined, true).data.present;
    }

    /** Read the exact registration cancellation's separately permitted consequences. */
    async reviewRegistrationRemedy(remedy: NormalizedPermissionReviewRegistrationRemedyContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.POST(remedyRoute, {params: {header: this.transport.headers(scope)},
            body: {kind: 'review', remedy}, cache: 'no-store'});
        return this.transport.read('inspectAccessContributionRemedy', result, validateNormalizedPermissionChangeReview, scope, undefined, true).data;
    }

    /** Apply the already confirmed item action through its original guarded writer. */
    async applyItemRemedy(remedy: NormalizedPermissionReviewItemRemedyContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.PATCH(remedyRoute, {params: {header: this.transport.headers(scope)},
            body: remedy, cache: 'no-store'});
        return this.transport.read('applyAccessContributionRemedy', result, validateNormalizedPermissionRemedyResult, scope).data;
    }

    /** Confirm the independent registration review without affecting the initiating Access draft. */
    async applyRegistrationRemedy(remedy: NormalizedPermissionReviewRegistrationRemedyContract,
        acknowledgement: NormalizedPermissionReviewAcknowledgementContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.PATCH(remedyRoute, {params: {header: this.transport.headers(scope)},
            body: {remedy, acknowledgement}, cache: 'no-store'});
        return this.transport.read('applyAccessContributionRemedy', result, validateMutationResult, scope).data;
    }
}

export const usePreparedAccessApi = createFeatureApiResolver(PreparedAccessApi);
