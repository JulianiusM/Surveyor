/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

import type {PreparedListDeletion} from '../../../types/server/ListTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import {removeImage} from '../../modules/lib/files/fileCommons';

/** Delete through the selected list's admitted feature command, then retire its private image after commit. */
export async function deletePreparedList(id: string, admission: ApiSessionAdmissionEvidence,
    remove: PreparedListDeletion): Promise<void> {
    const header = await remove({id}, admission);

    // Never retire the former image before its owning list deletion has committed.
    if (header) removeImage(header);
}
