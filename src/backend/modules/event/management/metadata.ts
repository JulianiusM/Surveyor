/**
 * Prepares finite normalized Event metadata through existing identity, property and transaction owners.
 * Current original Session generation and actor control precede the Event root lock. Each submitted field
 * requires its own catalogue Use and prerequisite Reads; current-value comparisons, existing date policy,
 * sparse persistence, stored readback and fallible receipt preparation share that one held manager.
 * Deadline, dietary, Event creation/defaults and live-route adoption remain at their separate owners.
 */

import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {PermissionEventMetadataAction, PermissionEventMetadataBaseline,
    PermissionEventMetadataContext} from '../../../../types/server/EventTypes';
import {ApiProblem} from '../../api/errors';
import {requireCurrentApiSession} from '../../api/session';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {getEventById, withEventTransaction} from '../../database/services/EventService';
import {normalizePermissionResource} from '../../database/services/PermissionStorageService';
import {withProfileReferenceLocks} from '../../database/services/UserService';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {capturePermissionAdministrationSession, assertPermissionAdministrationControl,
    permissionAdministrationRecipient, loadPermissionAuthority} from '../../permissions/management/administration';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {prepareEventProperties, saveEventProperties} from '../linkage';
import {uuidKey} from '../../../../common/lib/uuid';

/** Enter the actual Event transaction with source-owned Session/Profile admission before its existing root locks. */
function withEventMetadata<Result>(eventId: string, input: ApiSessionAdmissionEvidence,
    operation: PermissionEventMetadataAction<Result>): Promise<Result> {
    const resource = normalizePermissionResource({resourceType: 'event', resourceId: eventId});
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const session = capturePermissionAdministrationSession(evidence.identity);
    const recipient = permissionAdministrationRecipient(session);
    return withEventTransaction(

        /** Resolve complete current authority only after the original Session/Profile entry and the actual Event lock. */
        async function readMetadataResource(manager, event) {
            if (!event) throw new ApiProblem('NOT_FOUND');
            const current = {...resource, resourceId: event.id};
            const authority = await loadPermissionAuthority(manager, current, recipient);
            const read = {resource: current, recipient, allowedPairs: authority.filter(pair => pair.effectiveValue === 'allow')
                .map(pair => ({capability: pair.capability, responsibility: pair.responsibility}))};
            if (!permissionOperationAllowed(read, 'resource.read')) throw new ApiProblem('FORBIDDEN');
            return operation(manager, {event, read, session});
        }, resource.resourceId,

        /** Retain source-owned Session generation and current actor control before this transaction acquires its Event. */
        async function admitMetadataResource(manager, acquireRootLocks) {
            await requireCurrentApiSession(manager, evidence);
            return withProfileReferenceLocks(manager, [recipient.profileId!], async facts => {
                assertPermissionAdministrationControl(session, facts);
                return acquireRootLocks();
            });
        });
}

/** Project only currently editable finite values; paired dates share their exact Event capability. */
function baseline(context: PermissionEventMetadataContext): PermissionEventMetadataBaseline {
    const {event, read, session} = context;
    const title = permissionOperationAllowed(read, 'resource.title.edit');
    const description = permissionOperationAllowed(read, 'resource.description.edit');
    const location = permissionOperationAllowed(read, 'event.location.edit');
    const dates = permissionOperationAllowed(read, 'event.dates.edit');
    const capacity = permissionOperationAllowed(read, 'event.capacity.edit');
    if (!title && !description && !location && !dates && !capacity) throw new ApiProblem('FORBIDDEN');
    const values = {...(title ? {title: event.title} : {}), ...(description ? {description: event.description ?? null} : {}),
        ...(location ? {location: event.location ?? null} : {}),
        ...(dates ? {startDate: event.startDate, endDate: event.endDate} : {}),
        ...(capacity ? {maxParticipants: event.maxParticipants ?? null} : {})};
    return {values, editToken: comparisonToken('event-metadata', uuidKey(event.id), session, values)};
}

/** Read finite editor evidence without disclosing separately owned settings, roster, files or lifecycle state. */
export function readPermissionEventMetadata(eventId: string,
    admission: ApiSessionAdmissionEvidence): Promise<PermissionEventMetadataBaseline> {
    return withEventMetadata(eventId, admission, async (_manager, context) => baseline(context));
}

/** Save the whole sparse submitted field set using the shared property grammar and held current Event writer. */
export function savePermissionEventMetadata(eventId: string, input: unknown, editToken: string | undefined,
    admission: ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<PermissionEventMetadataBaseline>): Promise<PermissionEventMetadataBaseline> {
    const fields = ['title', 'description', 'location', 'startDate', 'endDate', 'maxParticipants'];
    if (!input || typeof input !== 'object' || Array.isArray(input)
        || !Object.keys(input).length || Object.keys(input).some(field => !fields.includes(field))) {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    const submitted = {...input};
    const {patch, dates} = prepareEventProperties(submitted);
    const prepareResult = prepare;
    return withEventMetadata(eventId, admission,

        /** Compare the entire submitted field set before sparse persistence, read stored values and prepare while rollback is possible. */
        async function saveMetadata(manager, context) {
            const current = baseline(context);
            if (Object.keys(submitted).some(field => !Object.hasOwn(current.values, field))) throw new ApiProblem('FORBIDDEN');
            requireFieldComparison(editToken, current.editToken, Object.keys(submitted));

            // Reuse the locked date/zone writer, then supply only actual stored finite values to fallible reply preparation.
            await saveEventProperties(context.event.id, patch, dates, manager);
            const saved = await getEventById(context.event.id, manager);
            if (!saved) throw new ApiProblem('NOT_FOUND');
            const result = baseline({...context, event: saved});
            prepareResult?.(result);
            return result;
        });
}
