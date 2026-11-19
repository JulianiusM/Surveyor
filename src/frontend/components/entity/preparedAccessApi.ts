/** Deliver the existing normalized Access editor, selections and reviewed Save through one scoped HTTP family. */

import type {EntityAdministratorProfileOptionsContract, NormalizedPermissionAccessEditorContract,
    NormalizedPermissionAccessSaveContract, NormalizedPermissionAccessSaveResultContract,
    NormalizedPermissionCandidatePurposeContract, NormalizedPermissionChangeReviewContract,
    NormalizedPermissionGroupEditorContract, NormalizedPermissionPolicyBaselineContract,
    NormalizedPermissionRecipientEditorContract, NormalizedPermissionReviewAcknowledgementContract} from '../../../types/shared/ApiSchemas';
import type {FrontendTransportValidator} from '../../../types/browser/FrontendAppTypes';
import type {PreparedAccessResource} from '../../../types/browser/FrontendPermissionTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import {createFeatureApiResolver} from '../../app/transport/api';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {sameUuid} from '../../../common/lib/uuid';
import {validateEntityAdministratorProfileOptions} from '../../../../.generated/api/v1/browser/validateEntityAdministratorProfileOptions.mjs';
import {validateNormalizedPermissionAccessEditor} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionAccessEditor.mjs';
import {validateNormalizedPermissionAccessSaveResult} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionAccessSaveResult.mjs';
import {validateNormalizedPermissionChangeReview} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionChangeReview.mjs';
import {validateNormalizedPermissionGroupEditor} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionGroupEditor.mjs';
import {validateNormalizedPermissionPolicyBaseline} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionPolicyBaseline.mjs';
import {validateNormalizedPermissionRecipientEditor} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionRecipientEditor.mjs';

const route = '/access/{resourceType}/{resourceId}';

/** Bind one generated transport per current frontend application. */
class PreparedAccessApi {
    constructor(private readonly transport: FrontendApi) {}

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
    policy(resource: PreparedAccessResource, target: NormalizedPermissionPolicyBaselineContract['target'],
        scope: FrontendRequestScope): Promise<NormalizedPermissionPolicyBaselineContract> {
        return this.read(resource, scope, validateNormalizedPermissionPolicyBaseline, JSON.stringify({kind: 'policy', target}));
    }

    /** Request the independently authorized current Group and member baseline. */
    group(resource: PreparedAccessResource, groupId: string, scope: FrontendRequestScope): Promise<NormalizedPermissionGroupEditorContract> {
        return this.read(resource, scope, validateNormalizedPermissionGroupEditor, JSON.stringify({kind: 'group', groupId}));
    }

    /** Request the qualified effective values for the actual selected personal entry. */
    recipient(resource: PreparedAccessResource, profileId: string,
        scope: FrontendRequestScope): Promise<NormalizedPermissionRecipientEditorContract> {
        return this.read(resource, scope, validateNormalizedPermissionRecipientEditor, JSON.stringify({kind: 'recipient', profileId}));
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
}

export const usePreparedAccessApi = createFeatureApiResolver(PreparedAccessApi);
