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
 * Owns the existing standalone Survey choice-addition and personal ballot-replacement decisions.
 * Adapters admit the Survey/Profile first; this feature validates choice presence and every submitted answer
 * against the actual Survey choices before delegating persistence. Replacement retains the established separate
 * delete/save sequence, including its failure/concurrency limits, rather than creating an additional transaction.
 * These operations load no named-results projection and do not apply general entity administrator permissions.
 */

import type {Survey} from '../database/entities/surveys/Survey';
import type {SessionLike} from '../../../types/server/PermissionTypes';
import type {SurveyAnswer, WeekDay, WeekInMonth} from '../../../types/shared/SurveyTypes';
import * as surveyService from '../database/services/SurveyService';
import {ExpectedError} from '../lib/errors';
import type {SurveyAnswerRecord} from '../../../types/server/SurveyServerTypes';
import {surveyAnswers} from '../../../common/generated/domainChoices';

/**
 * Add the supplied weekday/occurrence to an already admitted Survey through its existing uniqueness constraint.
 * Reject a missing selection locally, then let the DBAL insert the choice and propagate native failure.
 * Canonical vocabulary decoding remains with the adapter; this feature adds no duplicate precheck or ballot write.
 */
export async function addCombination(survey: Survey, weekday: WeekDay, nth: WeekInMonth) {
    if (!weekday || !nth) throw new ExpectedError('Invalid selection', 'error', 400);
    await surveyService.addCombination(survey.id, weekday, nth);
}

/** Replace only the admitted profile's ballot through the existing delete/save
 * sequence. Validation precedes deletion; this operation deliberately retains its
 * established non-atomic persistence rather than promise concurrent replacement. */
export async function submitResponses(survey: Survey, session: SessionLike, body: any) {
    const answers: SurveyAnswerRecord = body;
    if (session.profile) {
        const gid = session.profile.id;

        // Validate every submitted choice against this survey before deleting any
        // prior answers. An omitted choice is absent from the replacement ballot.
        const combinations = await surveyService.getCombinationsBySurveyId(survey.id);
        const allowedCombinationIds = new Set(combinations.map((combination) => combination.id));
        const hasInvalidEntry = Object.entries(answers).some(([combId, answer]) => {
            const parsedId = Number(combId);
            return !Number.isInteger(parsedId)
                || !allowedCombinationIds.has(parsedId)
                || (answer ?? '') !== '' && !surveyAnswers.includes(answer as NonNullable<SurveyAnswer>);
        });
        if (hasInvalidEntry) {
            throw new ExpectedError('Invalid survey response', 'error', 400, {}, {cause: 'SURVEY_RESPONSE_INVALID'});
        }

        // Keep the persistence order and its independently saved rows.
        await surveyService.deleteResponsesByProfileId(gid, survey.id);
        for (const [combId, ans] of Object.entries(answers)) {
            await surveyService.saveResponse(survey.id, gid, Number(combId), ans);
        }
    }
}
