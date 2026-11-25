
/**
 * Owns normalized Packing/Drivers Settings and sparse metadata operations.
 * The current writer checks held authority and submitted fields before persistence and response preparation.
 * The retained direct writer preserves its captured relationship and root-only transaction.
 */

import type {EntityDescriptionBaselineContract, EntityDescriptionPatchContract, ListSettingsContract} from '../../../types/shared/ApiSchemas';
import type {ListType, DirectListMetadataContext, ListRoot, PermissionListMetadataBaseline} from '../../../types/server/ListTypes';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {EntityManager} from 'typeorm';
import type {EntityBase} from '../../../types/server/UserTypes';

import type {BasicEntityPropertyField, BasicEntityPropertyPatch} from '../../../types/server/EntityTypes';
import type {SessionLike, PermissionAuthorityContext, PermissionReadContext} from '../../../types/server/PermissionTypes';


import {comparisonToken, requireFieldComparison} from '../api/transport';
import {ApiProblem} from '../api/errors';
import {sameUuid} from '../../../common/lib/uuid';
import {assertEntityPropertyContext} from '../event/linkage';
import {withListRootLock} from '../database/services/ListService';
import {getArchiveSnapshot} from '../database/services/EntityLifecycleService';
import {readPermissionChildReadableEvent, readPermissionChildSettingsEvent} from '../event/reading/discovery';
import {getPackingSnapshotRoot, updatePackingListProperties} from '../database/services/PackingService';
import {getDriversSnapshotRoot, updateDriversListProperties} from '../database/services/DriverService';
import {contractValidator} from '../api/contracts';
import {permissionAuthorityReadContext, withPermissionOperationAuthority} from '../permissions/management/administration';
import {permissionDuplicateAvailability, permissionOperationAllowed,
    permissionReadAllows, preparedAccessSettingsHint, readPermissionSourceContext,
    withPermissionOperationActorRead} from '../permissions/reading/reading';
import {archiveKey} from '../archive/policy';
import {getArchiveStates, projectArchiveActions} from '../entityArchival';
import {rootHeaderToken} from '../entityHeader';
import {normalizeListMetadataPatch} from '../entityProperties';
import {projectEntityHeader} from '../lib/presentation/entityCards';

const readRoot = {packing: getPackingSnapshotRoot, drivers: getDriversSnapshotRoot};
const writeProperties = {packing: updatePackingListProperties, drivers: updateDriversListProperties};

/** Qualify the ordinary Settings entry and its finite controls from one admitted list snapshot. */
export function permissionListSettingsActions(context: PermissionReadContext, ownerId: EntityBase['ownerId']) {
    const editableFields = admittedListFields(context);
    const editHeader = permissionOperationAllowed(context, 'resource.header.edit');
    const manageArchive = permissionOperationAllowed(context, 'resource.archive.manage');
    const {duplicate, duplicateRequiresAccount} = permissionDuplicateAvailability(context);
    const remove = sameUuid(ownerId, context.recipient.profileId);
    const linkEvent = !!context.recipient.profileId && permissionReadAllows(context, {capability: 'connections.read', responsibility: 'use'})
        && permissionReadAllows(context, {capability: 'connections.manage', responsibility: 'use'});
    const available = editableFields.length > 0 || editHeader || manageArchive || duplicate || duplicateRequiresAccount || remove || linkEvent;
    return {available, editableFields, editHeader, manageArchive, duplicate, duplicateRequiresAccount, remove, linkEvent};
}

/** Build the canonical settings drawer from the current list snapshot and independent capability checks. */
export function readPermissionListSettings(type: ListType, id: string,
    admission: ApiSessionAdmissionEvidence): Promise<ListSettingsContract> {
    return withPermissionOperationActorRead(admission, async (manager, recipient, session) => {
        const context = await readPermissionSourceContext(manager, {resourceType: type, resourceId: id}, recipient);
        const root = requireRoot(await readRoot[type](manager, context.resource.resourceId));
        const reference = {type, id: root.id};
        const {available, editableFields, editHeader, manageArchive, duplicate, duplicateRequiresAccount, remove, linkEvent} =
            permissionListSettingsActions(context, root.ownerId);
        if (!available) throw new ApiProblem('FORBIDDEN');

        // Only an independently readable parent contributes identity or inherited lifecycle information.
        const snapshot = await getArchiveSnapshot([reference], manager);
        const state = (await getArchiveStates([reference], snapshot)).get(archiveKey(reference));
        if (!state) throw new ApiProblem('NOT_FOUND');
        const {currentEvent, parentReadable} = await readPermissionChildSettingsEvent(manager, root, context, linkEvent);
        const actions = projectArchiveActions(state, manageArchive);
        return {id: root.id, title: root.title, ...projectEntityHeader(type, root), editableFields,
            settingsToken: rootHeaderToken(type, root.id, root.headerImg, session), currentEvent, access: null,
            capabilities: {editHeader, linkEvent, managePermissions: preparedAccessSettingsHint(context).preparedAccess === true,
                duplicate, ...(duplicateRequiresAccount ? {duplicateRequiresAccount: true as const} : {}),
                remove, manageArchive, archive: actions.canArchive,
                restore: actions.canRestore && parentReadable},
            archive: {direct: state.directArchived, inherited: parentReadable && !!state.inheritedFromEventId,
                archivedAt: snapshot.get(archiveKey(reference))?.root.archivedAt?.toISOString() ?? null, autoArchivePaused: state.autoArchivePaused,
                eventUrl: currentEvent?.url ?? null}};
    });
}

/** Choose only the field permissions used by the shared metadata baseline and Settings hint. */
function admittedListFields(context: PermissionReadContext): BasicEntityPropertyField[] {
    const fields: BasicEntityPropertyField[] = [];
    if (permissionOperationAllowed(context, 'resource.title.edit')) fields.push('title');
    if (permissionOperationAllowed(context, 'resource.description.edit')) fields.push('description');
    return fields;
}

/**
 * Project only normalized title/description fields admitted by their actual catalogue Reads and Uses.
 * The caller already holds current actor/root authority; source metadata supplies no additional grant.
 * The conditional response binds its readable parent and archive facts, while the sparse writer
 * compares only submitted properties. The independent description has no sibling or parent evidence.
 */
async function permissionListMetadataBaseline(manager: EntityManager, context: PermissionAuthorityContext, root: ListRoot,
    descriptionOnly = false): Promise<PermissionListMetadataBaseline> {
    const read = permissionAuthorityReadContext(context);
    const editableFields = admittedListFields(read).filter(field => !descriptionOnly || field === 'description');
    if (!editableFields.length) throw new ApiProblem('FORBIDDEN');
    const values = {...(editableFields.includes('title') ? {title: root.title} : {}),
        ...(editableFields.includes('description') ? {description: root.description ?? null} : {})};
    const parent = descriptionOnly ? null : await readPermissionChildReadableEvent(manager, root, read);
    const entityType = context.resource.resourceType as ListType;
    const inheritedArchived = !!parent?.archivedAt;
    const view = {id: root.id, values, editableFields, currentEventId: parent?.id ?? null,
        archived: !!root.archivedAt || inheritedArchived, inheritedArchived};
    const representation = descriptionOnly ? values : {...values, currentEventId: view.currentEventId,
        archived: view.archived, inheritedArchived: view.inheritedArchived};
    return {values, editToken: comparisonToken(`${entityType}-meta`, root.id, context.session, representation),
        view: entityType === 'packing' ? {entityType, ...view} : {entityType, ...view}};
}

/**
 * Read a staged normalized list metadata baseline after current actor and coordinated root admission.
 * Exact finite field authority controls both values and comparison material; ordinary Read alone cannot
 * expose an editor, and a description editor without description Read receives no description value.
 */
export function readPermissionListMetadata(type: ListType, id: string,
    session: SessionLike | ApiSessionAdmissionEvidence): Promise<PermissionListMetadataBaseline> {
    return withPermissionOperationAuthority({resourceType: type, resourceId: id}, session, [], async (manager, context) => {

        // Reuse the actual family snapshot owner only after fresh current admission, without returning its parent graph.
        const root = requireRoot(await readRoot[type](manager, context.resource.resourceId));
        return permissionListMetadataBaseline(manager, context, root);
    });
}

/**
 * Save an already normalized sparse title/description patch under fresh normalized field authority.
 * Detach and validate the closed shared input before admission can wait. Every submitted field must be
 * permitted and match its current baseline; existing sparse DBAL and family readback remain the sole
 * writer/presenter source. Fallible reply preparation finishes before this same transaction commits.
 */
export function savePermissionListMetadata(type: ListType, id: string, input: BasicEntityPropertyPatch,
    editToken: string | undefined, session: SessionLike | ApiSessionAdmissionEvidence,
    prepare?: ApiCommandPreparation<PermissionListMetadataBaseline>): Promise<PermissionListMetadataBaseline> {
    return savePermissionListFields(type, id, input, editToken, session, false, prepare);
}

/** Read only the independently editable description and its narrow comparison scope. */
export function readPermissionListDescription(type: ListType, id: string,
    admission: ApiSessionAdmissionEvidence): Promise<EntityDescriptionBaselineContract> {
    return withPermissionOperationAuthority({resourceType: type, resourceId: id}, admission, [], async (manager, context) => {
        const root = requireRoot(await readRoot[type](manager, context.resource.resourceId));

        // The independent description method never returns or hashes a sibling field or parent value.
        return descriptionBaseline(await permissionListMetadataBaseline(manager, context, root, true));
    });
}

/** Save the independent description through the same field writer and held comparison as mixed metadata. */
export async function savePermissionListDescription(type: ListType, id: string, input: EntityDescriptionPatchContract,
    editToken: string | undefined, admission: ApiSessionAdmissionEvidence,
    prepare: ApiCommandPreparation<EntityDescriptionBaselineContract>): Promise<EntityDescriptionBaselineContract> {
    const result = await savePermissionListFields(type, id, input, editToken, admission, true,
        baseline => prepare(descriptionBaseline(baseline)));
    return descriptionBaseline(result);
}

/** Translate a description-only baseline to the established narrow wire shape. */
function descriptionBaseline(baseline: PermissionListMetadataBaseline): EntityDescriptionBaselineContract {
    return {description: baseline.values.description ?? null, editToken: baseline.editToken};
}

/** Apply a complete sparse patch to either the metadata or independent description field scope. */
function savePermissionListFields(type: ListType, id: string, input: BasicEntityPropertyPatch,
    editToken: string | undefined, session: SessionLike | ApiSessionAdmissionEvidence,
    descriptionOnly: boolean, prepare?: ApiCommandPreparation<PermissionListMetadataBaseline>): Promise<PermissionListMetadataBaseline> {
    const submitted = {...input};
    if (!contractValidator(descriptionOnly ? 'EntityDescriptionPatch' : 'BasicEntityMetadataPatch')(submitted)) throw new ApiProblem('VALIDATION_FAILED');
    const patch = normalizeListMetadataPatch(submitted);
    return withPermissionOperationAuthority({resourceType: type, resourceId: id}, session, [], async (manager, context) => {

        // Whole submitted-field authority and current comparison precede any sparse persistence.
        const root = requireRoot(await readRoot[type](manager, context.resource.resourceId));
        const baseline = await permissionListMetadataBaseline(manager, context, root, descriptionOnly);
        if (Object.keys(patch).some(field => !Object.hasOwn(baseline.values, field))) throw new ApiProblem('FORBIDDEN');
        requireFieldComparison(editToken, baseline.editToken, Object.keys(patch));
        await writeProperties[type](root.id, patch, manager);
        const result = await permissionListMetadataBaseline(manager, context, requireRoot(await readRoot[type](manager, root.id)), descriptionOnly);
        prepare?.(result);
        return result;
    });
}

/** Save the retained direct patch after checking its captured relationship on the root-only transaction. */
export function saveListMetadata(type: ListType, id: string, patch: BasicEntityPropertyPatch,
    context: DirectListMetadataContext): Promise<void> {
    return withListRootLock(type, id, async function persistMetadata(manager, row) {
        assertEntityPropertyContext(row, context.expectedEventId);
        await writeProperties[type](row.id, patch, manager);
    });
}

/**
 * Require a nonmissing root from the supplied feature DBAL result and preserve its actual object.
 * Raise the existing NOT_FOUND feature Problem for null instead of asking pure DBAL to choose an HTTP
 * rejection. This helper performs no lookup, comparison, permission admission or row mutation.
 */
function requireRoot(row: EntityBase | null): EntityBase {
    if (!row) throw new ApiProblem('NOT_FOUND');
    return row;
}
