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
 * Owns shared Finance payer-coverage input decisions within the existing pool write transaction.
 * Organizer and participant adapters supply payer/beneficiary intent and optional management context.
 * The locked operation validates current enrollment and one-level coverage, preserves participant versus
 * organizer reassignment/status differences and writes only the necessary link diff plus revision.
 * Saved closed-pool shares/applied snapshots remain unchanged until separate recalculation; DBAL owns locks and writes.
 */

import {invoiceText, invoiceRejectionCause} from '../wording';
import type {EntityManager} from 'typeorm';
import type {EventInvoicePool} from '../../database/entities/event/EventInvoicePool';
import * as invoiceService from '../../database/services/EventInvoiceService';
import {APIError} from '../../lib/errors';
import {requireLockedPool, assertLockedParticipant, savePoolChange, withInvoicePoolOperation} from './state';
import type {InvoiceTakeoverChange, InvoiceTakeoverSaveResult, InvoiceManagementContext} from '../../../../types/server/InvoicePoolTypes';

/**
 * Save one payer's desired beneficiary set using the existing locked pool operation owner.
 * allowReassign selects organizer reassignment rules; participant intent additionally requires an open
 * pool and cannot take another payer's beneficiary. Validate every endpoint and one-level coverage,
 * then persist minimal removals/additions and advance revision only for a real diff. Return numeric
 * changes and whether planning applies immediately outside CLOSED; no applied shares or notifications
 * are changed here. Optional management context retains current Event/actor admission under the shared fence.
 */
export async function savePoolTakeovers(poolId: string, payerRegistrationId: number, beneficiaryIds: number[],
    allowReassign: boolean, management?: InvoiceManagementContext): Promise<InvoiceTakeoverSaveResult> {

    /**
     * Evaluate and persist the requested coverage mapping while DBAL holds the selected pool's lock.
     * Require the actual pool, current participant eligibility and one-level payer/beneficiary constraints
     * before computing removals/reassignments and missing additions. Reuse the same manager for link writes
     * and conditional savePoolChange; validation errors reject this enclosing transaction. Return the diff
     * and applied planning flag without creating another transaction or replacing saved financial shares.
     */
    async function updateLocked(manager: EntityManager, row: EventInvoicePool | null): Promise<InvoiceTakeoverSaveResult> {

        // Read current coverage under the root lock so competing edits cannot claim the same beneficiary.
        const pool = requireLockedPool(row);
        if (!allowReassign && pool.status !== 'OPEN') throw new APIError(invoiceText('participantTakeoversUnavailable'), {}, 409, {cause: invoiceRejectionCause('participantTakeoversUnavailable', 409)});
        const existing = await invoiceService.getTakeovers(poolId, manager);

        // Validate every endpoint against current membership before evaluating the one-level coverage rule.
        const beneficiaries = Array.from(new Set(beneficiaryIds.map(Number)));
        await assertLockedParticipant(manager, pool, payerRegistrationId);
        for (const beneficiaryId of beneficiaries) {
            if (beneficiaryId === payerRegistrationId) throw new APIError(invoiceText('participantsCannotCoverThemselves'), {}, 400, {cause: invoiceRejectionCause('participantsCannotCoverThemselves')});
            await assertLockedParticipant(manager, pool, beneficiaryId);
        }

        // Coverage is one level deep: a beneficiary cannot also be a payer. Organizers may move
        // an existing beneficiary between payers; participant requests must respect its current owner.
        if (beneficiaries.length && existing.some(takeover => takeover.beneficiaryRegistrationId === payerRegistrationId)) {
            throw new APIError(invoiceText('participantsWhoseShareIsTakenOverCannotCoverOthers'), {}, 400, {cause: invoiceRejectionCause('participantsWhoseShareIsTakenOverCannotCoverOthers')});
        }
        if (existing.some(takeover => beneficiaries.includes(takeover.payerRegistrationId))) {
            throw new APIError(invoiceText('clearAParticipantSExistingTakeoversBeforeCoveringTheir'), {}, 400, {cause: invoiceRejectionCause('clearAParticipantSExistingTakeoversBeforeCoveringTheir')});
        }
        if (!allowReassign && existing.some(takeover => beneficiaries.includes(takeover.beneficiaryRegistrationId)
            && takeover.payerRegistrationId !== payerRegistrationId)) {
            throw new APIError(invoiceText('oneOrMoreParticipantsAreAlreadyCoveredBySomeone'), {}, 409, {cause: invoiceRejectionCause('oneOrMoreParticipantsAreAlreadyCoveredBySomeone', 409)});
        }

        // Build a minimal diff: remove obsolete or reassigned links, retaining unchanged coverage records.
        const removed: InvoiceTakeoverChange[] = [];
        const added: InvoiceTakeoverChange[] = [];
        const deletedIds = new Set<number>();
        for (const takeover of existing) {
            const isPayer = takeover.payerRegistrationId === payerRegistrationId;
            const desired = beneficiaries.includes(takeover.beneficiaryRegistrationId);
            if ((isPayer && !desired) || (allowReassign && desired && !isPayer)) {
                deletedIds.add(takeover.id);
                removed.push({payerId: takeover.payerRegistrationId, beneficiaryId: takeover.beneficiaryRegistrationId});
            }
        }

        // Add only missing links after accounting for the selected removals.
        for (const beneficiaryId of beneficiaries) {
            if (!existing.some(takeover => !deletedIds.has(takeover.id) && takeover.payerRegistrationId === payerRegistrationId
                && takeover.beneficiaryRegistrationId === beneficiaryId)) {
                added.push({payerId: payerRegistrationId, beneficiaryId});
            }
        }

        // Persist allocation inputs and revision together, retaining every saved share and applied snapshot.
        // Uncalculated pools apply planning inputs immediately; a closed pool's coverage stays pending until recalculation.
        await invoiceService.deleteTakeovers(Array.from(deletedIds), manager);
        await invoiceService.insertTakeovers(poolId, added, manager);
        if (added.length || removed.length) await savePoolChange(manager, pool);
        return {added, removed, applied: pool.status !== 'CLOSED'};
    }

    // Reuse the existing DBAL lock/transaction and optional locked Event-management admission for this intent.
    return withInvoicePoolOperation(poolId, updateLocked, management);
}
