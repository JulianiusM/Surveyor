/**
 * Owns the Help feature's generated HTTP read adapter for article, navigation and search projections.
 * HelpPage supplies authored query values and a captured actor/locale scope; the shared transport checks cancellation,
 * identity, response structure and cooldowns before returning content. The adapter performs no filesystem selection,
 * Markdown rendering, language-corpus fallback or identity mutation; those remain with their actual source owners.
 */

import type {HelpPageData as Help, FrontendHelpQuery as HelpQuery} from '../../../types/shared/HelpTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import type {FrontendApi} from '../../app/transport/api';
import {createFeatureApiResolver} from '../../app/transport/api';
import {validateHelpPageData} from '../../../../.generated/api/v1/browser/validateHelpPageData.mjs';

/**
 * Bind Help reads to one application/request-local FrontendApi transport.
 * The class selects the declared Help operation and generated response validator while leaving request dispatch,
 * actor/locale retirement and recovery timing with the shared transport. Constructing the adapter loads no article
 * and supplies no authority to read a filesystem source or execute a command.
 */
export class HelpApi {

    /**
     * Retain the supplied application/request-local transport for subsequent Help reads.
     * No request, cache entry or locale change is created during construction; the caller's actual FrontendApi instance
     * continues to own actor headers, response admission and request lifetime.
     */
    constructor(private readonly transport: FrontendApi) {}

    /**
     * Read the article/navigation/search projection selected by the generated query under captured scope.
     * Pass signal to the actual request and decoder, validate HelpPageData including source/fallback metadata, and fence
     * locale as well as actor before adopting the body. Return admitted data only; cancellation, schema errors and
     * server failures retain the shared transport's normal rejection and recovery behavior.
     */
    async help(query: HelpQuery, scope: FrontendRequestScope, signal?: AbortSignal): Promise<Help> {
        const transport = this.transport;

        /**
         * Dispatch this Help read's captured query, actor headers and optional cancellation signal to GET /help.
         * Disable browser HTTP caching for the private response; the enclosing help operation still owns generated decoding
         * and locale admission. This request callback neither renders Markdown nor chooses another source after failure.
         */
        function readHelp() {
            return transport.client.GET('/help', {
                params: {query, header: transport.headers(scope)}, signal, cache: 'no-store',
            });
        }

        // Admit the generated article/source metadata for the same locale and actor before HelpPage receives it.
        return (await transport.readJson(`help/${JSON.stringify(query)}`, scope, readHelp, 'getHelpPage', validateHelpPageData, signal, undefined, true)).data;
    }
}

/**
 * Resolve one Help adapter for the application/request-local transport rather than for each component wrapper.
 * Components using the same frontend context reuse its transport-bound adapter; separate SSR requests keep separate
 * instances and carry their own locale, captured actor and request cancellation instead of sharing reader state.
 */
export const useHelpApi = createFeatureApiResolver(HelpApi);
