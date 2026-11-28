/**
 * Owns prepared normalized Activity action admission through its existing transaction and graph locks.
 * Exact stored Session generation precedes current actor control, then Event and sorted sibling Activity
 * roots fence fresh complete permission authority and ordinary Read. Slot, text and role commands consume
 * this held manager. Feature commands qualify their submitted Profile references against the admitted source.
 */

import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {PermissionActivityAction} from '../../../../types/server/ActivityTypes';
import type {ProfileReferenceFact} from '../../../../types/server/UserTypes';
import type {EntityManager} from 'typeorm';

import {ApiProblem} from '../../api/errors';
import {requireCurrentApiSession} from '../../api/session';
import {withActivityTransaction} from '../../database/services/activity/ActivityService';
import {normalizePermissionResource} from '../../database/services/permissions/PermissionStorageService';
import {withProfileReferenceLocks} from '../../database/services/UserService';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {assertPermissionOperationActorControl, capturePermissionOperationActor, loadPermissionAuthority} from '../../permissions/management/administration';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {requireRecommendationContext} from '../participation/context';

/**
 * Admit a captured operation through the existing Activity transaction and its safe lock order.
 * Detach original Session evidence before waiting, compare its exact current generation first, then
 * lock the current actor and declared Profile references before Event and sorted sibling graph locks. Resolve complete
 * permission pairs on that held manager and require ordinary Read before yielding the Profile evidence to the feature.
 */
export function withPermissionActivityAction<Result>(planId: string, input: ApiSessionAdmissionEvidence,
    action: PermissionActivityAction<Result>, referencedProfileIds: readonly string[] = [],
    candidateProfileIds: readonly string[] = []): Promise<Result> {
    const resource = normalizePermissionResource({resourceType: 'activity', resourceId: planId});
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const actor = capturePermissionOperationActor(evidence);
    const {session, recipient} = actor;
    const references = [...referencedProfileIds];
    const candidates = [...candidateProfileIds];

    /** Recheck Session before entering the existing actor and Activity graph lock owners. */
    async function runAction(manager: EntityManager): Promise<Result> {

        // Preserve exact Session spelling/generation before business UUID comparison and actor locks.
        await requireCurrentApiSession(manager, evidence);

        /** Hold current actor control while the existing Activity graph and fresh finite authority are consumed. */
        async function admitAction(facts: readonly ProfileReferenceFact[]): Promise<Result> {
            assertPermissionOperationActorControl(actor, facts);
            const plan = await requireRecommendationContext(manager, resource.resourceId);
            const current = {...resource, resourceId: plan.id};
            const authority = await loadPermissionAuthority(manager, current, recipient);
            const read = {resource: current, recipient,
                allowedPairs: authority.filter(pair => pair.effectiveValue === 'allow')
                    .map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))};
            if (!permissionOperationAllowed(read, 'resource.read')) throw new ApiProblem('FORBIDDEN');
            return action(manager, {session, read, plan}, facts);
        }
        const profileIds = recipient.profileId === null ? references : [recipient.profileId, ...references];
        return withProfileReferenceLocks(manager, profileIds, admitAction, candidates);
    }
    return withActivityTransaction(runAction);
}
