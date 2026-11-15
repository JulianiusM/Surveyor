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
 * Owns numeric payer/beneficiary coverage evidence for Finance calculations and saved settlement presentation.
 * Current planning inputs describe unclosed pools; closed pools instead use frozen takeover pairs or
 * historical contribution attribution, retaining unknown provenance as unknown. Comparison and carried-
 * settlement helpers distinguish applied responsibility from pending edits without loading records,
 * rewriting snapshots or sending notifications. Feature operations own validation, persistence and disclosure.
 */

import type {InvoiceAppliedTakeover, InvoiceAppliedTakeoversInput, InvoiceTakeoverChanges, InvoiceSettledShareImpact} from '../../../../types/server/InvoicePoolTypes';

/**
 * Order two numeric coverage pairs by payer, then beneficiary registration ID.
 * Return the ordinary numeric comparator result for deterministic evidence normalization. Display names,
 * database takeover-row IDs and query order do not participate; no membership validation or mutation occurs.
 */
function compareInvoiceTakeovers(first: InvoiceAppliedTakeover, second: InvoiceAppliedTakeover): number {
    return first.payerRegistrationId - second.payerRegistrationId || first.beneficiaryRegistrationId - second.beneficiaryRegistrationId;
}

/**
 * Copy supplied numeric coverage pairs into a deterministic deduplicated collection.
 * Use the payer/beneficiary tuple as identity, retain each unique pair once and sort by the common
 * numeric comparator. Source objects stay unchanged; callers must supply validated identities because
 * normalization does not resolve membership, enforce one-level coverage or choose among competing payers.
 */
function normalizedInvoiceTakeovers(takeovers: readonly InvoiceAppliedTakeover[]): InvoiceAppliedTakeover[] {
    const pairs: InvoiceAppliedTakeover[] = [];
    const seen = new Set<string>();

    // Repeated pairs or query order cannot represent a change in payment responsibility.
    for (const takeover of takeovers) {
        const key = `${takeover.payerRegistrationId}:${takeover.beneficiaryRegistrationId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pairs.push({payerRegistrationId: takeover.payerRegistrationId, beneficiaryRegistrationId: takeover.beneficiaryRegistrationId});
    }
    return pairs.sort(compareInvoiceTakeovers);
}

/**
 * Report whether the supplied pool has an interpretable applied coverage source.
 * Unclosed pools use current planning inputs and need no historical baseline. Closed pools need either
 * a saved takeover array, including an empty one, or an explanation contribution array. This checks
 * source presence rather than validating every row; false keeps legacy unknown provenance distinct from empty coverage.
 */
export function invoiceHasAppliedTakeoverEvidence(pool: InvoiceAppliedTakeoversInput): boolean {

    // Uncalculated pools use their current planning inputs; no historical saved baseline is required.
    if (pool.status !== 'CLOSED') return true;
    const snapshot = pool.calculationSnapshot;

    // An explicitly stored empty list is evidence too. Missing or malformed lists may still have
    // frozen beneficiary-to-payer attribution, while an absent source must remain unknown.
    return Array.isArray(snapshot?.takeovers) || Array.isArray(snapshot?.explanation?.contributions);
}

/**
 * Select normalized coverage pairs from the supplied pool's applicable evidence source.
 * Unclosed pools use current takeover inputs. Closed pools prefer the explicit frozen pair array;
 * otherwise derive only contributions attributed to a different payer from the saved explanation.
 * Return empty when provenance is unavailable, with invoiceHasAppliedTakeoverEvidence preserving that
 * unknown distinction. Pending input edits never replace a closed pool's applied responsibility.
 */
export function invoiceAppliedTakeovers(pool: InvoiceAppliedTakeoversInput): InvoiceAppliedTakeover[] {

    // Planning uses current inputs; a closed pool must first establish that frozen evidence exists.
    if (pool.status !== 'CLOSED') return normalizedInvoiceTakeovers(pool.takeovers || []);
    if (!invoiceHasAppliedTakeoverEvidence(pool)) return [];
    const snapshot = pool.calculationSnapshot;

    // A saved list, including [], is authoritative and must never be replaced by pending edits.
    if (Array.isArray(snapshot?.takeovers)) return normalizedInvoiceTakeovers(snapshot.takeovers);
    const pairs: InvoiceAppliedTakeover[] = [];

    // Older numeric explanations can certify coverage without an explicit pair list. Select only
    // contributions attributed to another payer; a person's own contribution is never a takeover.
    for (const contribution of snapshot?.explanation?.contributions || []) {
        if (contribution.registrationId !== contribution.payerRegistrationId) {
            pairs.push({payerRegistrationId: contribution.payerRegistrationId, beneficiaryRegistrationId: contribution.registrationId});
        }
    }
    return normalizedInvoiceTakeovers(pairs);
}

/**
 * Compare current planning pairs with known applied coverage for a closed pool.
 * Return false for unclosed pools or unavailable applied provenance rather than inventing a baseline.
 * Normalize order/duplicates, then compare pair counts and identities. This pure input-staleness fact
 * does not prove broader calculation equality, persist revisions or choose notification recipients.
 */
export function invoiceHasPendingTakeovers(pool: InvoiceAppliedTakeoversInput): boolean {

    // Unknown legacy attribution cannot support a pending-versus-applied comparison.
    if (pool.status !== 'CLOSED' || !invoiceHasAppliedTakeoverEvidence(pool)) return false;
    const applied = invoiceAppliedTakeovers(pool);
    const pending = normalizedInvoiceTakeovers(pool.takeovers || []);

    // Stable numeric pair identity makes duplicate and reordered input a no-op.
    if (applied.length !== pending.length) return true;
    for (let index = 0; index < applied.length; index++) {
        if (compareInvoiceTakeovers(applied[index], pending[index]) !== 0) return true;
    }
    return false;
}

/**
 * Explain applied coverage or exemption for one registration with an active carried settlement.
 * Require a closed pool and the registration in its saved settledRegistrationIds, then prefer applied
 * beneficiary-to-payer attribution. Otherwise use the saved contribution's exemption, falling back to
 * snapshot assignments only when no contribution exists. Return covered/exempt evidence or null;
 * pending inputs and historical dates alone neither create nor clear this marker.
 */
export function invoiceSettledShareImpact(pool: InvoiceAppliedTakeoversInput, registrationId: number): InvoiceSettledShareImpact | null {

    // All retained responsibility/exemption evidence below comes from the applied calculation snapshot.
    const snapshot = pool.calculationSnapshot;

    // Active carried-settlement identity is frozen until recalculation consumes it; pending edits do not clear it.
    if (pool.status !== 'CLOSED' || !snapshot?.settledRegistrationIds?.includes(registrationId)) return null;
    const covered = invoiceAppliedTakeovers(pool).find(takeover => takeover.beneficiaryRegistrationId === registrationId);

    // Coverage identifies the current payer even if the retained participant is also exempt from their own base.
    if (covered) return {registrationId, reason: 'covered', payerRegistrationId: covered.payerRegistrationId};

    // Saved contributions are the actual allocated evidence; older snapshots may certify exemptions in assignments.
    const contribution = snapshot.explanation?.contributions.find(row => row.registrationId === registrationId);
    const isExempt = contribution ? contribution.isExempt
        : snapshot.assignments?.find(assignment => assignment.registrationId === registrationId)?.isExempt;
    return isExempt ? {registrationId, reason: 'exempt'} : null;
}

/**
 * Compare prior and current applied payer attribution and return added/removed responsibility pairs.
 * Build one payer per beneficiary from each supplied sequence, with later duplicate attribution winning
 * under Map semantics. A reassignment removes its prior payer and adds its final replacement. Return
 * numeric diffs only; callers own source validity, whether changes were applied and notification delivery.
 */
export function comparePoolTakeovers(previous: readonly InvoiceAppliedTakeover[],
    current: readonly InvoiceAppliedTakeover[]): InvoiceTakeoverChanges {
    const previousPayers = new Map<number, number>();
    const currentPayers = new Map<number, number>();

    // Each beneficiary has one payer. Duplicate saved attribution must not notify either recipient twice.
    for (const takeover of previous) previousPayers.set(takeover.beneficiaryRegistrationId, takeover.payerRegistrationId);
    for (const takeover of current) currentPayers.set(takeover.beneficiaryRegistrationId, takeover.payerRegistrationId);
    const changes: InvoiceTakeoverChanges = {added: [], removed: []};

    // Reassignment removes the prior responsibility and adds only its final replacement.
    for (const [beneficiaryId, payerId] of previousPayers) {
        if (currentPayers.get(beneficiaryId) !== payerId) changes.removed.push({payerId, beneficiaryId});
    }
    for (const [beneficiaryId, payerId] of currentPayers) {
        if (previousPayers.get(beneficiaryId) !== payerId) changes.added.push({payerId, beneficiaryId});
    }
    return changes;
}
