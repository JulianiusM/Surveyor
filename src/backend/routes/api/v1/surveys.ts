/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy at http://www.apache.org/licenses/LICENSE-2.0
 */


/**
 * Exposes the existing Survey flow through generated versioned JSON operations and shared root adapters.
 * Capture the admitted actor, validate each operation's declared input and delegate to its shared controller;
 * property/header/archive factories preserve their existing owner-only behavior. Ballot/choice acknowledgements
 * are prepared before their existing side effects, without adding atomic replacement, automatic retry or a new
 * permission model. The common guest flow owns creation, duplication, ordinary detail and explicit identity entry.
 */

import type {MutationResultContract} from '../../../../types/shared/ApiSchemas';
import {Router} from 'express';
import * as surveyApi from '../../../controller/surveyController';
import {createSurveyGuestFlowApiRouter, createGuestFlowGuestRouter} from '../../../middleware/guestFlowFactory';
import {surveyFlow} from '../../surveyFlow';

import {requireApiContext} from '../../../modules/api/session';
import {
    executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest,
} from '../../../modules/api/transport';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {createEntityHeaderUpdateRouter} from '../../../middleware/entityHeaderUpdateHandler';
import {createEntityArchiveApiRouter, createEntityPropertyApiRouter} from '../../../middleware/adminApiFactory';

const router = Router();
router.use(createSurveyGuestFlowApiRouter(surveyFlow, {
    detail: surveyApi.readSurvey,
    header: surveyApi.readSurveyHeaderPath,
    remove: surveyApi.deleteSurvey,
}));

/** Read owner-admitted settings for the requested Survey under the current Profile context, then deliver its generated projection. */
router.get('/:surveyId/settings', asyncHandler(async function getSurveySettings(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'getSurveySettings');
    sendValidatedJson(req, res, 'getSurveySettings', 200, await surveyApi.readSurveySettings(String(req.params.surveyId), actor));
}));

createEntityPropertyApiRouter<'survey'>(router, {
    entityType: 'survey', parameter: 'surveyId',
    read: {operation: 'getSurveyMetadata', requireProfile: true,
        read: ({id, actor}) => surveyApi.readSurveyMetadata(id, actor)},
    update: {operation: 'updateSurveyMetadata', requireProfile: true, delivery: 'result',
        normalize: surveyApi.normalizeSurveyMetadataPatch,
        execute: ({id, body, actor}) => surveyApi.patchSurveyMetadata(id, body, actor)},
});

/** Admit one replacement ballot and deliver only its prepared acknowledgement. */
router.put('/:surveyId/ballot', asyncHandler(async function submitSurveyBallot(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'submitSurveyBallot');

    // Preparation precedes the existing delete/save sequence; no replay is added.
    const {prepared} = await executePreparedJson(
        (result: MutationResultContract) => prepareValidatedJson(req, 'submitSurveyBallot', 200, result),
        prepare => surveyApi.submitSurveyBallot(String(req.params.surveyId), req.body, actor, prepare));
    sendPreparedJson(req, res, prepared!);
}));

/** Every admitted profile may create a recurring choice through the same owner. */
router.post('/:surveyId/combinations', asyncHandler(async function addSurveyCombination(req, res) {
    const actor = await requireApiContext(req, res, true);
    validateOperationRequest(req, 'addSurveyCombination');

    // Generated weekday/occurrence decoding precedes the shared insertion.
    const {prepared} = await executePreparedJson(
        (result: MutationResultContract) => prepareValidatedJson(req, 'addSurveyCombination', 200, result),
        prepare => surveyApi.addSurveyCombination(String(req.params.surveyId), req.body, actor, prepare));
    sendPreparedJson(req, res, prepared!);
}));

createEntityHeaderUpdateRouter(router, {
    parameter: 'surveyId', uploadOperation: 'uploadSurveyHeader', deleteOperation: 'deleteSurveyHeader',
    requireProfile: true, admitUpload: surveyApi.requireSurveyHeaderWrite,
    command: {
        receipt: 'controller',
        execute({id, file, actor}, prepare) {
            return surveyApi.setSurveyHeader(id, file, actor, prepare);
        },
    },
});

createEntityArchiveApiRouter<'survey'>(router, {
    entityType: 'survey', parameter: 'surveyId',
    archive: {operation: 'archiveSurvey', requireProfile: true, delivery: 'controller',
        async execute({id, actor}, prepare) { await surveyApi.setSurveyArchived(id, true, actor, prepare); }},
    restore: {operation: 'restoreSurvey', requireProfile: true, delivery: 'controller',
        async execute({id, actor}, prepare) { await surveyApi.setSurveyArchived(id, false, actor, prepare); }},
});

router.use(createGuestFlowGuestRouter(surveyFlow));

export default router;
