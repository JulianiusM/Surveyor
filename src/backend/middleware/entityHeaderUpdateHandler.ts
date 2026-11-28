/*
 * Copyright 2026 Julian Malovanij
 * Licensed under the Apache License, Version 2.0.
 */

import type {EntityHeaderCommitCallback, EntityHeaderCommand, EntityHeaderCommandInput, EntityHeaderDeleteOperation, EntityHeaderMutationResult, EntityHeaderUpdateConfig, EntityHeaderUploadOperation} from '../../types/server/EntityTypes';
import type {Request, Response, Router} from 'express';

/**
 * Composes the existing feature header-image routes and request-owned upload lifetime.
 * Configured feature callbacks own authorization, replacement and response timing; this middleware
 * admits transport before disk allocation and tracks acknowledged controller completion for cleanup.
 * A successful controller return retains the upload through later HTTP delivery failure; rejection
 * does not itself prove that persistence rolled back.
 */

import {ApiProblem} from '../modules/api/errors';
import {captureApiSessionAdmission, requireApiContext} from '../modules/api/session';
import {
    decodeApiMultipartImage, executePreparedJson, prepareValidatedJson, receiveApiUpload, sendPreparedJson,
    sendValidatedJson, validateOperationRequest,
} from '../modules/api/transport';
import {asyncHandler} from '../modules/lib/transport/asyncHandler';
import {prepareFileUploader, removeImage} from '../modules/lib/files/fileCommons';
import settings from '../modules/settings';

/** Execute an existing feature image operation with its original receipt timing.
 * Upload ownership transfers on controller success, before response delivery;
 * this helper performs no new authorization, read, write or session operation. */
async function executeHeaderCommand(req: Request, res: Response,
    operation: EntityHeaderUploadOperation | EntityHeaderDeleteOperation,
    input: EntityHeaderCommandInput, command: EntityHeaderCommand, committed?: EntityHeaderCommitCallback): Promise<void> {

    // Packing and Event retain their actual-result validation after the original
    // operation completes. A serialization failure must not discard saved bytes.
    if (command.receipt === 'after-write') {
        const result = await command.execute(input);
        committed?.();
        sendValidatedJson(req, res, operation, 200, result);
        return;
    }

    const {prepared} = await executePreparedJson(
        (result: EntityHeaderMutationResult) => prepareValidatedJson(req, operation, 200, result),
        function executeHeader(prepare) {
            if (command.receipt === 'before-write') {

                // Activity prepares its invariant acknowledgement before its
                // unchanged operation, without adding a transaction.
                prepare({changed: true});
                return command.execute(input);
            }

            // Drivers and Survey retain the controller-selected preparation point:
            // under the transaction or before the existing image swap, respectively.
            return command.execute(input, prepare);
        });

    // Delivery only consumes the prepared bytes. Preserve the existing controller
    // contract that its preparation callback runs before successful completion.
    committed?.();
    sendPreparedJson(req, res, prepared!);
}

/** Register the common PUT/DELETE header routes for a feature's existing router.
 * Context and upload preflight precede disk writes; generated decoding/validation
 * precedes the feature controller. On exit without controller acknowledgement,
 * this adapter removes the request upload; the image-swap owner retains persistence
 * and old-file cleanup. The local flag is not proof of rollback after rejection. */
export function createEntityHeaderUpdateRouter(router: Router, config: EntityHeaderUpdateConfig): void {
    const route = `/:${config.parameter}/header`;
    const upload = prepareFileUploader(settings.value.headerImgDir).single('image');

    /** Receive one admitted image and apply request-upload cleanup on exit without acknowledged controller completion. */
    async function uploadEntityHeader(req: Request, res: Response): Promise<void> {
        const originalSession = config.captureOriginalSession ? captureApiSessionAdmission(req) : undefined;
        const actor = await requireApiContext(req, res, config.requireProfile);
        const id = String(req.params[config.parameter]);

        // The feature preflight rejects forbidden callers before accepting bytes;
        // its command still performs its existing current-authority checks.
        await config.admitUpload(id, actor, originalSession);
        let committed = false;
        try {
            await receiveApiUpload(req, res, upload);
            validateOperationRequest(req, config.uploadOperation, body => decodeApiMultipartImage(body, req.file));
            if (!req.file) throw new ApiProblem('UPLOAD_INVALID');

            await executeHeaderCommand(req, res, config.uploadOperation,
                {id, actor, file: req.file, ifMatch: req.get('If-Match'), originalSession}, config.command,
                function retainCommittedUpload() { committed = true; });
        } finally {

            // Successful controller return preserves this upload through delivery.
            // Until that acknowledgement, cleanup selects this request's path;
            // a rejected/uncertain operation is not evidence of database rollback.
            if (!committed && req.file) removeImage(req.file.path);
        }
    }

    /** Remove a header through its existing operation without accepting bytes. */
    async function deleteEntityHeader(req: Request, res: Response): Promise<void> {
        const originalSession = config.captureOriginalSession ? captureApiSessionAdmission(req) : undefined;
        const actor = await requireApiContext(req, res, config.requireProfile);

        // Removal has no upload preflight; retain its original validation and
        // controller authority rather than adding an extra read or grant check.
        validateOperationRequest(req, config.deleteOperation);
        await executeHeaderCommand(req, res, config.deleteOperation,
            {id: String(req.params[config.parameter]), actor, file: undefined, ifMatch: req.get('If-Match'), originalSession},
            config.command);
    }

    router.put(route, asyncHandler(uploadEntityHeader));
    router.delete(route, asyncHandler(deleteEntityHeader));
}
