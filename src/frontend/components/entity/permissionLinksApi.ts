/** Bind current Access link management to the generated, private resource operations. */

import type {
    NormalizedPermissionLinkCreateContract, NormalizedPermissionLinkDiscontinueContract, NormalizedPermissionLinkPatchContract,
} from '../../../types/shared/ApiSchemas';
import type {PreparedAccessResource} from '../../../types/browser/FrontendPermissionTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import {createFeatureApiResolver} from '../../app/transport/api';
import {validateNormalizedPermissionLinkPage} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkPage.mjs';
import {validateNormalizedPermissionLinkView} from '../../../../.generated/api/v1/browser/validateNormalizedPermissionLinkView.mjs';
import {validatePermissionLinkCredential} from '../../../../.generated/api/v1/browser/validatePermissionLinkCredential.mjs';

const collection = '/access/{resourceType}/{resourceId}/links';
const selected = '/access/{resourceType}/{resourceId}/links/{linkId}';
const copy = '/access/{resourceType}/{resourceId}/links/{linkId}/copy';

/** Keep transport and generated decoding scoped to the invoking application and captured actor. */
class PermissionLinksApi {
    constructor(private readonly transport: FrontendApi) {}

    /** Read one freshly authorized page at the selected offset without retaining a conditional response. */
    async page(resource: PreparedAccessResource, offset: number, scope: FrontendRequestScope) {
        const transport = this.transport;

        /** Pass the captured request scope and generated query format to the shared read owner. */
        function request(signal?: AbortSignal) {
            return transport.client.GET(collection, {
                params: {path: resource, query: {offset: String(offset)}, header: transport.headers(scope)},
                cache: 'no-store', signal,
            });
        }
        return (await transport.readJson(`permission-links/${resource.resourceType}/${resource.resourceId}/${offset}`,
            scope, request, 'listPermissionLinks', validateNormalizedPermissionLinkPage, undefined, undefined, true)).data;
    }

    /** Submit the confirmed fixed pair selection and return only its token-free authored record. */
    async create(resource: PreparedAccessResource, body: NormalizedPermissionLinkCreateContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.POST(collection, {
            params: {path: resource, header: this.transport.headers(scope)}, body, cache: 'no-store',
        });
        return this.transport.read('createPermissionLink', result, validateNormalizedPermissionLinkView, scope).data;
    }

    /** Submit only selected metadata and the caller's saved current-value comparison. */
    async edit(resource: PreparedAccessResource, linkId: string, body: NormalizedPermissionLinkPatchContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.PATCH(selected, {
            params: {path: {...resource, linkId}, header: this.transport.headers(scope)}, body, cache: 'no-store',
        });
        return this.transport.read('editPermissionLink', result, validateNormalizedPermissionLinkView, scope).data;
    }

    /** Discontinue the selected definition under its comparison and decode its token-free receipt. */
    async discontinue(resource: PreparedAccessResource, linkId: string,
        body: NormalizedPermissionLinkDiscontinueContract, scope: FrontendRequestScope) {
        const result = await this.transport.client.DELETE(selected, {
            params: {path: {...resource, linkId}, header: this.transport.headers(scope)}, body, cache: 'no-store',
        });
        return this.transport.read('discontinuePermissionLink', result, validateNormalizedPermissionLinkView, scope).data;
    }

    /** Return a bearer only to the immediate delivery caller, without putting it in a query key or cached response. */
    async credential(resource: PreparedAccessResource, linkId: string, scope: FrontendRequestScope): Promise<string> {
        const result = await this.transport.client.POST(copy, {
            params: {path: {...resource, linkId}, header: this.transport.headers(scope)}, cache: 'no-store',
        });
        return this.transport.read('copyPermissionLink', result, validatePermissionLinkCredential, scope, undefined, true).data.token;
    }
}

export const usePermissionLinksApi = createFeatureApiResolver(PermissionLinksApi);
