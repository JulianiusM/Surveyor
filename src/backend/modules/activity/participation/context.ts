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
 * Qualifies the current locked Activity context shared by requirements, slots and recommendation writes.
 * DBAL acquires the established parent/root graph locks; this feature owner rejects vanished plans,
 * discovery relinks and stale caller/job date or cancellation evidence before dependent persistence.
 * It reuses the supplied transaction manager and neither opens a second transaction nor admits an actor.
 */

import type {EntityManager} from 'typeorm';
import type {ActivityRecommendationPersistenceContext} from '../../../../types/server/ActivityTypes';
import type {ActivityPlan} from '../../database/entities/activity/ActivityPlan';
import * as activityService from '../../database/services/activity/ActivityService';
import {APIError} from '../../lib/errors';
import {sameUuid} from '../../../../common/lib/uuid';

/**
 * Acquire current graph evidence on the caller's manager and return the locked plan only after context checks.
 * Reject a missing plan, relink during discovery or mismatch with optional captured Event/date/job evidence.
 * The process-local isCurrent callback detects jobs invalidated while waiting; this operation adds no actor grant.
 */
export async function requireRecommendationContext(
    manager: EntityManager, planId: string, expected?: ActivityRecommendationPersistenceContext,
): Promise<ActivityPlan> {

    // Acquire the established parent/root context locks before interpreting the
    // saved relationship; the unlocked discovery result is not current authority.
    const {initialEventId, plan} = await activityService.lockActivityContext(manager, planId);
    if (!plan) throw new APIError('Activity plan not found', {planId}, 404);

    // Check both a relink observed while locking and any caller-captured job/date
    // evidence before downstream operations can persist stale calculations.
    if (((plan.eventId ?? null) !== initialEventId && !sameUuid(plan.eventId, initialEventId)) || (expected && (expected.isCurrent?.() === false
        || ((plan.eventId ?? null) !== expected.eventId && !sameUuid(plan.eventId, expected.eventId))
        || plan.startDate !== expected.startDate || plan.endDate !== expected.endDate))) {
        throw new APIError('Activity plan context changed; reload and try again', {reason: 'activity-context-changed'}, 409, {cause: 'ACTIVITY_CONTEXT_CHANGED'});
    }
    return plan;
}
