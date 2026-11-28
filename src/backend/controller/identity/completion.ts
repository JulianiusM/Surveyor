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
 * Coordinates stored Session completion for identity commands and document feedback.
 * Checks the captured Session on the existing DBAL transaction before invoking a caller’s preparation and
 * persisting only admitted changes. Commands fail on a superseded Session, while document feedback may omit it.
 * The Session library owns staging and store protocol, and caller workflows own the business writes.
 */

import type {IdentityCompletionPreparation, IdentityCompletionFallback, DocumentFeedbackPreparation} from '../../../types/server/UserTypes';
import type {Request} from 'express';
import type {EntityManager} from 'typeorm';
import type {Session} from '../../modules/database/entities/session/Session';
import * as userService from '../../modules/database/services/UserService';
import {createSessionStore} from '../../modules/database/services/identity/sessionStore';
import {readStoredSession, stageIdentitySession, writeStoredSession} from '../../modules/lib/identity/session';
import {readFrontendSessionMetadata, sameFrontendSessionIdentity} from '../../modules/lib/identity/frontendSession';
import type {IdentityCompletionReceipt, IdentityReviewFence} from '../../../types/server/IdentityTypes';
import {ApiProblem} from '../../modules/api/errors';

/**
 * Prepare a captured frontend identity operation on fresh locked session evidence.
 * Callbacks own business checks and completion data; DBAL owns the transaction.
 * Original request authority stays untouched until a successful adapter adopts
 * the receipt, preventing Express autosave from leaking rolled-back state.
 */
export async function commitIdentityCompletion<Result>(req: Request, context: string | null,
    prepare: IdentityCompletionPreparation<Result>,
    persistSessionState: boolean, superseded?: IdentityCompletionFallback<Result>, reviewFence?: IdentityReviewFence): Promise<IdentityCompletionReceipt<Result>> {
    const sessionId = req.sessionID;

    /** Feedback may be omitted, but its old request must never autosave over a newer identity. */
    function rejectOrOmitSuperseded(): IdentityCompletionReceipt<Result> {

        // Identity commands still reject before business writes. Only the approved
        // feedback caller supplies this no-op result; never adopt the newer actor.
        if (!superseded) throw new ApiProblem('SESSION_CONTEXT_CHANGED');
        return Object.freeze({session: stageIdentitySession(req, req.session), result: superseded()});
    }

    /** Keep every prepared write and optional completion session on the locked connection. */
    async function prepareLocked(manager: EntityManager, lockedSession: Session | null) {

        // Prepared account review holds the same owner fence before opening the consistent view.
        if (reviewFence && lockedSession) await reviewFence(manager);

        // The library remains the owner of expiry, destroyed-row and JSON
        // semantics. Recognized sessions must retain their captured authority;
        // absence is allowed only for an admitted, uninitialized server candidate.
        const store = createSessionStore(manager);
        const stored = await readStoredSession(store, sessionId);
        if (stored) {
            if (!lockedSession || !sameFrontendSessionIdentity(req.session, stored)
                || readFrontendSessionMetadata(stored, sessionId).context !== context) return rejectOrOmitSuperseded();
        } else {

            // A login/guest creation can be the browser's first session-changing
            // action. No empty row is saved before credential/business validation.
            // Previously observed, expired or destroyed authority cannot use this path.
            const original = req.session;
            if (lockedSession || req.apiSessionStored !== false || context !== null || original.auth || original.profile
                || original.tokens || original.oidc || original.frontendContext || original.frontendCsrfToken) {
                return rejectOrOmitSuperseded();
            }
        }

        // No staged authority/completion reaches request autosave on rollback.
        // Account API signup has no identity change and needs no session write.
        // Capture before staging: Cookie construction and flash consumption can
        // share nested objects with this decoded store value. Compare snapshots,
        // never two aliases after preparation has already mutated them.
        const original = stored ?? req.session;
        const originalJson = persistSessionState ? JSON.stringify(original) : undefined;
        const session = stageIdentitySession(req, original);
        const result = await prepare(manager, session);
        if (persistSessionState && JSON.stringify(session) !== originalJson) {
            await writeStoredSession(store, sessionId, session);
        }
        return Object.freeze({session, result});
    }

    // Serialization, SQL and ambiguous commit errors propagate unchanged. Only
    // an actually completed transaction may acknowledge registration success.
    return userService.withIdentitySessionTransaction(sessionId, prepareLocked, !!reviewFence);
}

/**
 * Complete document feedback on its originating generation using the existing
 * locked Session owner. Superseded feedback is omitted without changing captured
 * authority; both committed consumption and omission seal later response saves.
 */
export async function completeDocumentFeedback<Result>(req: Request,
    prepare: DocumentFeedbackPreparation<Result>): Promise<Result | undefined> {

    // For expiry feedback this is the completed logout's generation, rather than
    // the earlier captured actor. Nothing reloads or adopts another tab's actor.
    const context = readFrontendSessionMetadata(req.session, req.sessionID).context;

    /** Apply this document's feedback callback only to isolated staging on the already locked completion connection. */
    async function prepareFeedback(_manager: EntityManager, session: Request['session']): Promise<Result | undefined> {
        return prepare(session);
    }
    const completed = await commitIdentityCompletion(req, context, prepareFeedback, true, () => undefined);

    // The same staged save acknowledgement prevents Express from writing an old
    // full snapshot after this transaction or after another identity has won.
    req.session = completed.session;
    return completed.result;
}
