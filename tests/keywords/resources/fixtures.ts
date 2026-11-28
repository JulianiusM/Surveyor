/**
 * Owns the bounded empty-Packing cohort used to exercise Overview discovery and paging at actual persisted boundaries.
 * Read the current HTTP actor's active Profile, then use the shared admitted built-schema connection and actual Packing writer to create explicit titles in one transaction.
 * Return saved IDs only. This fixture intentionally leaves complete form/default/grant admission to the real creation journeys and performs no general database reset or permission simulation.
 */

import type {SessionViewContract} from '../../../src/types/shared/ApiSchemas';
import {expect, type APIRequestContext} from '@playwright/test';
import {withBuiltE2EDatabase} from '../../support/builtE2EDatabase';

/**
 * Prepare an Overview paging cohort using the active real Profile and explicit nonempty titles.
 * Read actual Session first, then use the guarded built Packing writer in one transaction to create empty roots under the optional Event.
 * Return actual identifiers; this faster cohort deliberately does not test form/default/grant admission, which remains covered by real creation journeys.
 */
export async function createPackingOverviewRootsForE2E(request: APIRequestContext, titles: readonly string[], eventId?: string): Promise<string[]> {

    // The HTTP actor supplies the real active Profile before any bounded built-schema fixture insertion.
    const response = await request.get('/api/v1/session');
    expect(response.status()).toBe(200);
    const session = await response.json() as SessionViewContract;
    const owner = session.activeProfile;
    if (!owner || titles.length === 0 || titles.some(title => !title)) throw new Error('Overview roots require a real active Profile and explicit titles.');

    // Keep built persistence isolated from pure API creation imports and retain one admitted connection/transaction owner.
    return withBuiltE2EDatabase(

        /**
         * Load the actual built Packing persistence owner on the already admitted datasource.
         * Run the captured explicit title cohort on one transaction and return its actual created identifiers.
         * No production creation route, permission evaluation or alternate persistence implementation is substituted.
         */
        async function createOverviewRoots(datasource, requireBuilt) {
            const packing = requireBuilt('./dist/backend/modules/database/services/lists/PackingService.js') as typeof import('../../../src/backend/modules/database/services/lists/PackingService');
            return datasource.transaction(

                /**
                 * Create one empty Packing root per explicit title with the captured active Profile and optional Event on this held manager.
                 * Preserve source order in the returned actual ID list and let a native failure roll back the whole transaction.
                 * The callback performs only bounded fixture creation, without claiming form/default admission or changing another resource.
                 */
                async function persistOverviewCohort(manager) {
                    const ids: string[] = [];
                    for (const title of titles) ids.push(await packing.createPackingListTx(owner.id, title, '', [], eventId, null, manager));
                    return ids;
                });
        });
}
