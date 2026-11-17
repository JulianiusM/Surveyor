/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

/**
 * Owns shared Activity text-field validation and scoped create/update/delete business operations.
 * Controller adapters supply admitted plan identities and, for title edits, their current permission
 * bundle. Existing defaults, raw length checks before title trimming and standalone DBAL writes retain
 * their order; saved field ownership is checked before update/removal. This owner adds no transaction,
 * actor lookup, comparison baseline or alternative shared-text permission policy.
 */

import type {PermBundle} from '../../../../types/server/PermissionTypes';
import * as activityService from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {sameUuid} from '../../../../common/lib/uuid';

/** Validate the direct shared-text defaults/lengths, trim its required title and return the saved field under the admitted plan. */
export async function createTextField(planId: string, body: any) {
    const {title = '', text = ''} = body;
    if (!title.trim()) throw new APIError('Title required', body, 400);
    if (title.length > 255) throw new APIError('Title too long', body, 400);
    if (text.length > 16000) throw new APIError('Text too long', body, 400);
    return await activityService.createActivityPlanTextField(planId, title.trim(), text);
}

/** Validate this plan-owned text field and its optional title grant before the existing sparse write. */
export async function updateTextField(planId: string, textFieldId: string, body: any, permData?: PermBundle) {

    // Resolve actual field ownership before validating content or disclosing a write result.
    const field = await activityService.getActivityPlanTextFieldById(textFieldId);
    if (!sameUuid(field?.entityId, planId)) {
        throw new APIError('Text field not found', {planId, textFieldId}, 404);
    }
    const {title, text = ''} = body;
    if (title !== undefined && title.length > 255) throw new APIError('Title too long', body, 400);
    if (text.length > 16000) throw new APIError('Text too long', body, 400);

    if (title !== undefined && !permData?.entity.has('MANAGE_REQUIREMENTS')) {
        throw new APIError('Not allowed', body, 403);
    }

    await activityService.updateActivityPlanTextField(textFieldId, text, title?.trim());
    return 'Text field updated';
}

/** Remove only an information field belonging to the requested Activity plan. */
export async function deleteTextField(planId: string, textFieldId: string) {

    // Reject a foreign or missing field before invoking the unchanged deletion operation.
    const field = await activityService.getActivityPlanTextFieldById(textFieldId);
    if (!sameUuid(field?.entityId, planId)) {
        throw new APIError('Text field not found', {planId, textFieldId}, 404);
    }
    await activityService.deleteActivityPlanTextField(textFieldId);
    return 'Text field deleted';
}
