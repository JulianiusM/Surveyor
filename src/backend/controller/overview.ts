/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Coordinates the versioned Overview response for the admitted Session’s selected Profile.
 * Adapts query defaults and paging values for the shared permission discovery owner and returns the selected
 * region, with a service-unavailable response when the owner cannot supply a view.
 */

import type {ApiOperationMap} from '../../types/shared/ApiSchemas';
import type {OverviewQuery} from '../../types/server/OverviewTypes';
import {APIError} from '../modules/lib/errors';
import {readPermissionOverviewViews} from '../modules/permissions/delivery/discovery';
import type {ApiSessionAdmissionEvidence} from '../../types/server/ApiServerTypes';

/** Read the selected generated Overview region and its separate manager page on the admitted Session. */
export async function readOverview(query: ApiOperationMap['getOverview']['parameters']['query'], admission: ApiSessionAdmissionEvidence) {
    const region: OverviewQuery = {collection: query.collection, region: query.region, type: query.type ?? 'all', q: query.q ?? '',
        page: Number(query.page ?? 1), childPage: Number(query.childPage ?? 1), eventId: query.eventId};
    const [view] = await readPermissionOverviewViews({session: admission, queries: [region],
        accessPage: query.accessPage === undefined ? undefined : Number(query.accessPage)});
    if (!view) throw new APIError('Overview source unavailable', {}, 503);
    return view;
}
