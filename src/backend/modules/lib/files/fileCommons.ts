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
 * Owns shared disk-upload admission and image-reference/file cleanup used by existing resource workflows.
 * Uploader instances select allowed media once, check original extension and reported MIME separately,
 * enforce Multer's byte bound and optionally reserve feature-owned durable file allocation before writing.
 * Image replacement composes the caller's persistence callback with removal of rejected/new or superseded
 * files, preserving receipt-producing owners' after-commit boundary. Stored-file resolution is lexical
 * working-directory confinement only; callers still own resource authorization, streaming and file lifecycle.
 */

import type {ImagePathUpdate, ImageSwapReceipt, UploadFileAllocation} from '../../../../types/server/UtilTypes';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import {generateUniqueId} from '../identity/generation';
import {EntityBase} from '../../../../types/server/UserTypes';

import {APIError} from '../errors';
import {UploadRejectionError} from '../errors';
import {isImageMimeType, uploadFileMedia} from '../../../../common/lib/fileMedia';

/**
 * Configure one disk-backed Multer uploader rooted at dir under the process working directory.
 * Capture the image/PDF switches through the shared media descriptor, retain the ten-MiB bound, and
 * separately admit filename extension and reported MIME. An optional beforeFileWrite callback reserves
 * feature-owned allocation before the filename is accepted for streaming. This generic owner supplies
 * no DBAL, byte-content sniffing, resource grant or durable file-cleanup transaction.
 */
export function prepareFileUploader(dir: string, allowImg: boolean = true, allowPdf: boolean = false,
    beforeFileWrite?: UploadFileAllocation) {

    // Select shared media once for this uploader, without changing its destination
    // creation or original filename extension checks for each received file.
    const media = uploadFileMedia(allowImg, allowPdf);
    const proofDir = path.join(process.cwd(), dir);
    const proofStorage = multer.diskStorage({

        /**
         * Ensure this uploader's captured destination directory exists before returning it to Multer.
         * The unused request/file arguments retain Multer's disk-storage callback contract; mkdirSync recursively
         * creates the configured path, then cb receives that path. Directory errors retain normal uploader
         * failure behavior, and this callback neither chooses a client path nor decides resource authorization.
         */
        destination: function uploadDestination(_req, _file, cb) {
            fs.mkdirSync(proofDir, {recursive: true});
            cb(null, proofDir);
        },

        /**
         * Admit the received file's original suffix and allocate its opaque timestamp/UUID storage basename.
         * Lowercase/check only the extension against this uploader's captured media choices. Reject unsupported
         * suffixes through cb; otherwise optionally await feature allocation for the full destination before
         * accepting the basename. The feature owns reservation semantics, while MIME/bytes are separate Multer checks.
         */
        filename: function uploadFilename(req, file, cb) {

            // Reject the original extension before allocating a stored filename.
            const ext = path.extname(file.originalname).toLowerCase();
            if (!media.extensions.includes(ext)) {
                return cb(new UploadRejectionError('Invalid file extension'), '');
            }
            const filename = `${Date.now()}-${generateUniqueId()}${ext}`;

            // A feature may reserve durable ownership before storage opens a stream.
            // The generic uploader neither imports DBAL nor decides a file lifecycle.
            if (!beforeFileWrite) return cb(null, filename);
            beforeFileWrite(req, path.join(proofDir, filename)).then(

                /**
                 * Accept the generated basename only after this file's optional allocation promise has fulfilled.
                 * Call Multer's existing filename callback with no error and the already chosen filename. No new path,
                 * reservation or database transaction is created here; streaming and later feature completion retain
                 * their existing owners after this allocation boundary.
                 */
                function allocated() { cb(null, filename); },

                /**
                 * Reject filename acceptance when this file's feature allocation promise fails.
                 * Pass an actual Error through unchanged or use the fixed generic allocation failure for other thrown
                 * values, together with an empty filename. This callback does not retry reservation, open a stream or
                 * remove a ledger entry; the feature/uploader owners retain their established failure cleanup.
                 */
                function allocationFailed(error: unknown) { cb(error instanceof Error ? error : new Error('File allocation failed'), ''); },
            );
        },
    });

    // File size and reported MIME still pass through Multer before any controller.
    return multer({
        storage: proofStorage,
        limits: {fileSize: 10 * 1024 * 1024},

        /**
         * Admit the file's reported MIME against the image/PDF descriptor captured for this uploader.
         * Use Multer's supplied file/callback contract and return acceptance only for a declared media type;
         * otherwise report the dedicated upload rejection. This is independent of filename extension and byte
         * limits, and it neither inspects file contents nor proves permission to mutate the containing resource.
         */
        fileFilter: function uploadMimeType(_req, file, cb) {

            // The shared descriptor preserves this uploader's image/PDF switches.
            const ok = media.mimeTypes.includes(file.mimetype);
            if (ok) {
                cb(null, true);
            } else {
                cb(new UploadRejectionError("File type not allowed"));
            }
        },
    });
}

/**
 * Validate an optional new image, persist its selected path/null through updateFct, then retire the previous file.
 * The caller supplies entity identity/old reference and its actual persistence callback. A failed write
 * removes the new upload best-effort before rethrowing; success uses a receipt's actual previousImage or
 * the legacy entity reference for void callbacks. Receipt producers must resolve after commit so old-file
 * removal cannot precede their database completion. Filesystem cleanup itself supplies no durable receipt.
 */
export async function performImageSwap<T extends void | ImageSwapReceipt>(
    entity: Pick<EntityBase, 'id' | 'headerImg'>,
    updateFct: ImagePathUpdate<T>,
    file?: Express.Multer.File,
): Promise<T> {

    // Apply the existing upload-type policy before the persistence callback.
    // The checker owns immediate cleanup when this first admission fails.
    checkNewImage(file);

    let saved: T;
    try {
        saved = await updateFct(entity.id, file ? file.path : null);
    } catch (err) {
        if (file) {
            removeImage(file.path);
        }
        throw err;
    }

    // Callback resolution is the commit boundary for receipt-producing owners.
    // Callbacks returning void retain the original resource's previous reference.
    const previousImage = saved && typeof saved === 'object' ? saved.previousImage : entity.headerImg;
    if (previousImage) {
        removeImage(previousImage);
    }
    return saved;
}

/**
 * Reject and best-effort remove a supplied upload whose reported MIME is not a supported image.
 * An absent file is valid for the existing image-removal workflow. Unsupported supplied files are
 * unlinked through the common cleanup owner before the 400 API rejection; extension and size admission
 * remain with the uploader, and this guard does not authorize a resource write or inspect image bytes.
 */
export function checkNewImage(file?: Express.Multer.File) {
    const isValidImg = file ? isImageMimeType(file.mimetype) : false;
    if (!isValidImg && file) {

        // Clean up unexpected uploads immediately to avoid orphan files
        removeImage(file.path);
        throw new APIError('Unsupported image type', {}, 400);
    }
}

/**
 * Start best-effort asynchronous unlink for the path selected by its owning workflow.
 * Return without awaiting it and swallow rejection, including already missing files and other filesystem
 * failures, so cleanup cannot turn a committed business write into a failed command. This provides no
 * confirmed deletion or durable retry ledger; workflows needing those guarantees use their own lifecycle owner.
 */
export function removeImage(path: string) {
    void fs.promises.unlink(path).catch(() => undefined);
}

/**
 * Resolve storedPath only when its working-directory path passes the existing lexical directory rule.
 * Resolve directory and stored path together, reject an absolute relative result or any relative text
 * starting with two dots, then return the resolved path or null. No I/O, realpath/symlink check, regular-file
 * proof or authority is supplied; callers own authorization, status, reading/streaming and removal decisions.
 */
export function resolveStoredFile(directory: string, storedPath: string): string | null {

    // Resolve both values in the same working-directory context. Preserve the
    // established '..' prefix rule, including its treatment of sibling names;
    // realpath/symlink policy is a separate recorded decision, not this reuse.
    const root = path.resolve(process.cwd(), directory);
    const file = path.resolve(process.cwd(), storedPath);
    const relative = path.relative(root, file);
    return relative.startsWith('..') || path.isAbsolute(relative) ? null : file;
}
