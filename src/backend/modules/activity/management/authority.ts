/**
 * Owns prepared normalized Activity action admission through its existing transaction and graph locks.
 * Exact stored Session generation precedes current actor control, then Event and sorted sibling Activity
 * roots fence fresh complete permission authority and ordinary Read. Slot, text and role commands consume
 * this held manager; this owner adds no target Profile gate, transaction nesting, legacy fallback or live activation.
 */

import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionActivityAction} from '../../../../types/server/ActivityTypes';
import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';
import type {EntityManager} from 'typeorm';

import {ApiProblem} from '../../api/errors';
import {requireCurrentApiSession} from '../../api/session';
import {withActivityTransaction} from '../../database/services/ActivityService';
import {normalizePermissionResource} from '../../database/services/PermissionStorageService';
import {withProfileReferenceLocks} from '../../database/services/UserService';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {
    assertPermissionAdministrationControl, capturePermissionAdministrationSession, loadPermissionAuthority,
    permissionAdministrationRecipient,
} from '../../permissions/management/administration';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {requireRecommendationContext} from '../participation/context';

/**
 * Admit a captured operation through the existing Activity transaction and its safe lock order.
 * Detach original Session evidence before waiting, compare its exact current generation first, then
 * require current actor control and declared actual FK-write references before Event and sorted sibling graph locks. Resolve fresh complete
 * permission pairs on that held manager and require ordinary Read before feature content is consumed.
 * No target permission/namespace qualification, generic root-first wrapper, nested transaction or late lock is added.
 */
export function withPermissionActivityAction<Result>(planId: string, input: ApiSessionAdmissionEvidence,
    action: PermissionActivityAction<Result>, referencedProfileIds: readonly string[] = []): Promise<Result> {
    const resource = normalizePermissionResource({resourceType: 'activity', resourceId: planId});
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const session = capturePermissionAdministrationSession(evidence.identity);
    const recipient = permissionAdministrationRecipient(session);
    const references = [...referencedProfileIds];

    /** Recheck Session before entering the existing actor and Activity graph lock owners. */
    async function runAction(manager: EntityManager): Promise<Result> {

        // Preserve exact Session spelling/generation before business UUID comparison and actor locks.
        await requireCurrentApiSession(manager, evidence);

        /** Hold current actor control while the existing Activity graph and fresh finite authority are consumed. */
        async function admitAction(facts: readonly ProfileReferenceFact[]): Promise<Result> {
            assertPermissionAdministrationControl(session, facts);
            const plan = await requireRecommendationContext(manager, resource.resourceId);
            const current = {...resource, resourceId: plan.id};
            const authority = await loadPermissionAuthority(manager, current, recipient);
            const read = {resource: current, recipient,
                allowedPairs: authority.filter(pair => pair.effectiveValue === 'allow')
                    .map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))};
            if (!permissionOperationAllowed(read, 'resource.read')) throw new ApiProblem('FORBIDDEN');
            return action(manager, {session, read, plan});
        }
        return withProfileReferenceLocks(manager, [recipient.profileId!, ...references], admitAction);
    }
    return withActivityTransaction(runAction);
}
