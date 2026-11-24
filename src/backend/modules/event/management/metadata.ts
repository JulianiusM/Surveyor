/**
 * Prepares finite normalized Event metadata through existing identity, property and transaction owners.
 * Current original Session generation and actor control precede the Event root lock. Each submitted field
 * requires its own catalogue Use and prerequisite Reads; current-value comparisons, existing date policy,
 * sparse persistence, stored readback and fallible receipt preparation share that one held manager.
 * One Configure Event grant covers ordinary settings. Title, description and actual allocations
 * have their own grants, and changing a limit cannot silently rewrite commitments.
 */

import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import type {EventPropertyPreparation, PermissionEventCapacityReview, PermissionEventMetadataAction, PermissionEventMetadataBaseline,
    PermissionEventMetadataContext, PermissionEventMetadataOfferingReview} from '../../../../types/server/EventTypes';
import type {EntityManager} from 'typeorm';
import {ApiProblem} from '../../api/errors';
import {requireCurrentApiSession} from '../../api/session';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {countAcceptedEventProfiles, getEventById, hasNewlyExcludedEventAttendance, withEventTransaction} from '../../database/services/EventService';
import {normalizePermissionResource} from '../../database/services/PermissionStorageService';
import {withProfileReferenceLocks} from '../../database/services/UserService';
import {captureFrontendSessionIdentity} from '../../lib/identity/frontendSession';
import {deadlineInputValue} from '../../lib/calendar';
import {capturePermissionOperationActor, assertPermissionOperationActorControl, loadPermissionAuthority} from '../../permissions/management/administration';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {prepareEventProperties, saveEventProperties} from '../linkage';
import {uuidKey} from '../../../../common/lib/uuid';

/** Enter the actual Event transaction with source-owned Session/Profile admission before its existing root locks. */
function withEventMetadata<Result>(eventId: string, input: ApiSessionAdmissionEvidence,
    operation: PermissionEventMetadataAction<Result>): Promise<Result> {
    const resource = normalizePermissionResource({resourceType: 'event', resourceId: eventId});
    const evidence = Object.freeze({...input, identity: captureFrontendSessionIdentity(input.identity)});
    const actor = capturePermissionOperationActor(evidence);
    const {session, recipient} = actor;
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
            const profiles = recipient.profileId === null ? [] : [recipient.profileId];
            return withProfileReferenceLocks(manager, profiles, async facts => {
                assertPermissionOperationActorControl(actor, facts);
                return acquireRootLocks();
            });
        });
}

/** Use the same independent field grants for the ordinary Settings entrance and the editor projection. */
export function admittedPermissionEventMetadataFields(read: PermissionEventMetadataContext['read']) {
    const title = permissionOperationAllowed(read, 'resource.title.edit');
    const description = permissionOperationAllowed(read, 'resource.description.edit');
    const configure = permissionOperationAllowed(read, 'event.configure');
    return title || description || configure ? {title, description, configure} : undefined;
}

/** Select only the fields the current Event metadata writer can accept from this actor. */
export function projectPermissionEventMetadataFields(event: PermissionEventMetadataContext['event'], read: PermissionEventMetadataContext['read']) {
    const fields = admittedPermissionEventMetadataFields(read);
    if (!fields) return undefined;
    const {title, description, configure} = fields;
    return {...(title ? {title: event.title} : {}), ...(description ? {description: event.description ?? null} : {}),
        ...(configure ? {location: event.location ?? null, startDate: event.startDate, endDate: event.endDate,
            bindingDeadline: deadlineInputValue(event.bindingDeadline, event.timezone), deadlineTz: event.timezone || 'UTC',
            maxParticipants: event.maxParticipants ?? null, allowRegDateUpdatesAfterDeadline: Boolean(event.allowRegDateUpdatesAfterDeadline),
            allowRegCancelationAfterDeadline: Boolean(event.allowRegCancelationAfterDeadline),
            requireDietaryInfo: Boolean(event.requireDietaryInfo), allowDietComment: Boolean(event.allowDietComment),
            allowRegDietUpdateAfterDeadline: Boolean(event.allowRegDietUpdateAfterDeadline)} : {})};
}

/** Project the Event's supported settings and their same-snapshot comparison. */
function baseline(context: PermissionEventMetadataContext): PermissionEventMetadataBaseline {
    const {event, read, session} = context;
    const values = projectPermissionEventMetadataFields(event, read);
    if (!values) throw new ApiProblem('FORBIDDEN');
    return {values, editToken: comparisonToken('event-metadata', uuidKey(event.id), session, values)};
}

/** Read finite editor evidence without disclosing separately owned settings, roster, files or lifecycle state. */
export function readPermissionEventMetadata(eventId: string,
    admission: ApiSessionAdmissionEvidence): Promise<PermissionEventMetadataBaseline> {
    return withEventMetadata(eventId, admission, async (_manager, context) => baseline(context));
}

/** Capture one complete sparse settings submission before any asynchronous permission or capacity reads. */
function prepareMetadataDraft(input: unknown) {
    const fields = ['title', 'description', 'location', 'startDate', 'endDate', 'maxParticipants', 'bindingDeadline', 'deadlineTz',
        'allowRegDateUpdatesAfterDeadline', 'allowRegCancelationAfterDeadline', 'requireDietaryInfo', 'allowDietComment',
        'allowRegDietUpdateAfterDeadline'];
    if (!input || typeof input !== 'object' || Array.isArray(input)
        || !Object.keys(input).length || Object.keys(input).some(field => !fields.includes(field))) {
        throw new ApiProblem('VALIDATION_FAILED');
    }
    const submitted = {...input};
    return {fields: Object.keys(submitted), prepared: prepareEventProperties(submitted)};
}

/** Validate the whole submitted field set against the actual held actor, before exposing capacity facts. */
function confirmMetadataFields(context: PermissionEventMetadataContext, fields: string[], editToken: string | undefined): void {
    const current = baseline(context);
    if (fields.some(field => !Object.hasOwn(current.values, field))) throw new ApiProblem('FORBIDDEN');
    requireFieldComparison(editToken, current.editToken, fields);
}

/** Refuse date edits that would require the separate accepted-offering change owner. */
async function requireSupportedOfferingChange(manager: EntityManager, context: PermissionEventMetadataContext,
    draft: EventPropertyPreparation): Promise<void> {
    const {event} = context;
    const startDate = draft.patch.startDate ?? event.startDate;
    const endDate = draft.patch.endDate ?? event.endDate;
    if (startDate > endDate) throw new ApiProblem('EVENT_START_AFTER_END');
    if ((startDate > event.startDate || endDate < event.endDate)
        && await hasNewlyExcludedEventAttendance(event.id, event, {startDate, endDate}, manager)) {
        throw new ApiProblem('PRECONDITION_FAILED');
    }
}

/** Prepare a warning only when tightening a configured limit would create or worsen current excess. */
async function capacityReview(manager: EntityManager, context: PermissionEventMetadataContext,
    draft: EventPropertyPreparation): Promise<PermissionEventCapacityReview | null> {
    const proposedLimit = draft.patch.maxParticipants;
    const currentLimit = context.event.maxParticipants ?? null;
    if (proposedLimit == null || currentLimit !== null && proposedLimit >= currentLimit) return null;

    // The held Event fences accepted registrations. The persisted workflow has no hold or application source.
    const committed = await countAcceptedEventProfiles(context.event.id, manager);
    if (committed <= proposedLimit) return null;
    const material = {currentLimit, proposedLimit, committed, draft};
    return {currentLimit, proposedLimit, committed,
        reviewToken: comparisonToken('event-capacity-review', uuidKey(context.event.id), context.session, {material})};
}

/** Read the consequence of a tightened limit without writing attendees, settings or a review record. */
export function reviewPermissionEventMetadata(eventId: string, input: unknown, editToken: string | undefined,
    admission: ApiSessionAdmissionEvidence): Promise<PermissionEventCapacityReview | null> {
    const {fields, prepared} = prepareMetadataDraft(input);
    return withEventMetadata(eventId, admission, async function reviewSettings(manager, context) {
        confirmMetadataFields(context, fields, editToken);
        await requireSupportedOfferingChange(manager, context, prepared);
        return capacityReview(manager, context, prepared);
    });
}

/** Save the complete admitted draft. A capacity warning requires fresh comparison on the original transaction. */
export function savePermissionEventMetadata(eventId: string, input: unknown, editToken: string | undefined,
    admission: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<PermissionEventMetadataBaseline>,
    capacityReviewToken?: string): Promise<PermissionEventMetadataBaseline> {
    return saveEventMetadata(eventId, input, editToken, admission, prepare, {capacityReviewToken});
}

/** Adopt normalized field permissions while retaining the current Event form's direct Save behavior. */
export function saveCurrentPermissionEventMetadata(eventId: string, input: unknown, editToken: string | undefined,
    admission: ApiSessionAdmissionEvidence, prepare: ApiCommandPreparation<PermissionEventMetadataBaseline>): Promise<PermissionEventMetadataBaseline> {
    return saveEventMetadata(eventId, input, editToken, admission, prepare);
}

/** Share the actual command transaction between the current form and the reviewed Event rework workflow. */
function saveEventMetadata(eventId: string, input: unknown, editToken: string | undefined,
    admission: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<PermissionEventMetadataBaseline>,
    reviewed?: PermissionEventMetadataOfferingReview): Promise<PermissionEventMetadataBaseline> {
    const {fields, prepared} = prepareMetadataDraft(input);
    const prepareResult = prepare;
    return withEventMetadata(eventId, admission,

        /** Compare the entire submitted field set before sparse persistence, read stored values and prepare while rollback is possible. */
        async function saveMetadata(manager, context) {
            confirmMetadataFields(context, fields, editToken);
            if (reviewed) {
                await requireSupportedOfferingChange(manager, context, prepared);
                const review = await capacityReview(manager, context, prepared);
                if (review) requireFieldComparison(reviewed.capacityReviewToken, review.reviewToken, ['material']);
                else if (reviewed.capacityReviewToken) throw new ApiProblem('PRECONDITION_FAILED');
            }

            // Reuse the locked date/zone writer, then supply only actual stored finite values to fallible reply preparation.
            await saveEventProperties(context.event.id, prepared.patch, prepared.dates, manager);
            const saved = await getEventById(context.event.id, manager);
            if (!saved) throw new ApiProblem('NOT_FOUND');
            const result = baseline({...context, event: saved});
            prepareResult?.(result);
            return result;
        });
}
