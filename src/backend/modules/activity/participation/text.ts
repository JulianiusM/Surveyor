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
 * bundle or an explicit current title decision on a held manager. Existing direct defaults, raw length
 * checks before title trimming and standalone writes retain their order; a supplied locked field keeps
 * normalized omission sparse through the same writer. This owner adds no transaction, actor lookup,
 * comparison baseline or alternative shared-text permission policy.
 */

import type {PermBundle} from '../../../../types/server/PermissionTypes';
import type {ActivityTextWriteContext} from '../../../../types/server/ActivityTypes';
import type {EntityManager} from 'typeorm';
import * as activityService from '../../database/services/ActivityService';
import {APIError} from '../../lib/errors';
import {sameUuid} from '../../../../common/lib/uuid';

/** Validate the direct shared-text defaults/lengths, trim its required title and return the saved field under the admitted plan. */
export async function createTextField(planId: string, body: any, manager?: EntityManager) {
    const {title = '', text = ''} = body;
    if (!title.trim()) throw new APIError('Title required', body, 400);
    if (title.length > 255) throw new APIError('Title too long', body, 400);
    if (text.length > 16000) throw new APIError('Text too long', body, 400);
    return await activityService.createActivityPlanTextField(planId, title.trim(), text, manager);
}

/** Validate this plan-owned text field and its optional title grant before the existing sparse write. */
export async function updateTextField(planId: string, textFieldId: string, body: any, permData?: PermBundle, context?: ActivityTextWriteContext) {

    // Resolve actual field ownership before validating content or disclosing a write result.
    const field = context?.field ?? await activityService.getActivityPlanTextFieldById(textFieldId);
    if (!sameUuid(field?.entityId, planId) || context && !sameUuid(field?.id, textFieldId)) {
        throw new APIError('Text field not found', {planId, textFieldId}, 404);
    }
    const {title, text = ''} = body;

    // The explicit held-field path preserves an omitted content column, including saved null.
    // Default callers retain the existing empty-string substitution and validation order.
    const suppliedText = context && body.text === undefined ? undefined : text;
    if (title !== undefined && title.length > 255) throw new APIError('Title too long', body, 400);
    if (suppliedText !== undefined && suppliedText.length > 16000) throw new APIError('Text too long', body, 400);

    if (title !== undefined && !(context ? context.allowTitle : permData?.entity.has('MANAGE_REQUIREMENTS'))) {
        throw new APIError('Not allowed', body, 403);
    }

    await activityService.updateActivityPlanTextField(textFieldId, suppliedText, title?.trim(), context?.manager);
    return 'Text field updated';
}

/** Remove only an information field belonging to the requested Activity plan. */
export async function deleteTextField(planId: string, textFieldId: string, context?: Pick<ActivityTextWriteContext, 'manager' | 'field'>) {

    // Reject a foreign or missing field before invoking the unchanged deletion operation.
    const field = context?.field ?? await activityService.getActivityPlanTextFieldById(textFieldId);
    if (!sameUuid(field?.entityId, planId) || context && !sameUuid(field?.id, textFieldId)) {
        throw new APIError('Text field not found', {planId, textFieldId}, 404);
    }
    await activityService.deleteActivityPlanTextField(textFieldId, context?.manager);
    return 'Text field deleted';
}
