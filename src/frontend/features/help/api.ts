import type {HelpPageData as Help, FrontendHelpQuery as HelpQuery} from '../../../types/HelpTypes';
import type {FrontendRequestScope} from '../../../types/FrontendUiTypes';
import type {FrontendApi} from '../../app/api';
import {createFeatureApiResolver} from '../../app/api';
import {validateHelpPageData} from '../../../../.generated/api/v1/browser/validateHelpPageData.mjs';

// The authored operation remains the single owner of both accepted query fields.

/** Feature operations own their generated validators; transport and actor admission are shared. */
export class HelpApi {
    constructor(private readonly transport: FrontendApi) {}

    /** Help bodies belong to the captured interface locale as well as the actor.
     * Validate both before adoption, including visible fallback/source metadata;
     * the shared transport owns cancellation and this query's recovery deadline. */
    async help(query: HelpQuery, scope: FrontendRequestScope, signal?: AbortSignal): Promise<Help> {
        const transport = this.transport;
        function readHelp() {
            return transport.client.GET('/help', {
                params: {query, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }
        return (await transport.readJson(`help/${JSON.stringify(query)}`, scope, readHelp, 'getHelpPage', validateHelpPageData, signal, undefined, true)).data;
    }
}

// The transport is application/request-local and survives each component's useFrontend wrapper.

/** Reuse this feature adapter for its application-local transport. */
export const useHelpApi = createFeatureApiResolver(HelpApi);
