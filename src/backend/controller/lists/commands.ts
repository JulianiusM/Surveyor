/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

import type {ListType, PreparedListDeletion} from '../../../types/server/ListTypes';
import {ApiProblem} from '../../modules/api/errors';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import {requireLockedArchiveRoot} from '../../modules/entityArchival';
import {removeImage} from '../../modules/lib/files/fileCommons';
import {permissionAuthorityOwner, withPermissionOperationAuthority} from '../../modules/permissions/management/administration';

/** Delete the actual owned list through its feature writer, then release the returned private image after commit. */
export async function deletePreparedList(type: ListType, id: string, admission: ApiSessionAdmissionEvidence,
    remove: PreparedListDeletion): Promise<void> {
    const header = await withPermissionOperationAuthority({resourceType: type, resourceId: id}, admission, [],
        async function deleteHeldList(manager, context) {
            const root = requireLockedArchiveRoot(context.write);
            if (!permissionAuthorityOwner(context.authority)) throw new ApiProblem('FORBIDDEN');

            // The native writer and its permission cleanup share this manager and the existing ownership boundary.
            return remove(root, context.session, manager);
        });

    // Never retire the former image before its owning list deletion has committed.
    if (header) removeImage(header);
}
