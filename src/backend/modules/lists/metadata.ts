
/**
 * Owns shared Packing/Drivers root metadata projection and the existing sparse write variants.
 * Live feature controllers supply admitted direct-form, versioned mixed-property or description-only
 * commands; this owner reuses their current legacy field/method grants and shared comparison tokens.
 * Direct edits retain root-only locking and captured relationship checks. Conditional edits retain
 * parent/root coordination, current grant evaluation, exact submitted-field comparison and readback;
 * optional response preparation finishes before transaction commit. Persistence stays in existing DBAL
 * owners, with no new admission engine, permission activation or postcommit reinterpretation of a save.
 */

import type {EntityDescriptionBaselineContract, EntityDescriptionPatchContract, ListSettingsContract} from '../../../types/shared/ApiSchemas';
import type {ListType, DirectListMetadataContext, VersionedListMetadataContext, DescriptionListMetadataContext, ListMetadataContext, ListMetadataPatches, ListMetadataResult, ListMetadataViews, ListRoot, PermissionListMetadataBaseline} from '../../../types/server/ListTypes';
import type {ApiCommandPreparation} from '../../../types/shared/ApiTypes';
import type {ApiSessionAdmissionEvidence} from '../../../types/server/ApiServerTypes';
import type {EntityManager} from 'typeorm';
import type {EntityBase} from '../../../types/server/UserTypes';

import type {BasicEntityPropertyField, BasicEntityPropertyPatch, BasicEntityPropertyValues} from '../../../types/server/EntityTypes';
import type {LockedArchiveContext} from '../../../types/server/ArchiveTypes';
import type {PermEngineCaches, PermView, SessionLike, PermissionAuthorityContext, PermissionReadContext} from '../../../types/server/PermissionTypes';


import {comparisonActor, comparisonToken, requireFieldComparison} from '../api/transport';
import {ApiProblem} from '../api/errors';
import {sameUuid, uuidKey} from '../../../common/lib/uuid';
import {entityPropertyPermission} from '../permissions/legacy/declarations';
import {evaluateSubject} from '../permissions/legacy/evaluation';
import {assertEntityPropertyContext} from '../event/linkage';
import {withListRootLock} from '../database/services/ListService';
import {getArchiveSnapshot, withLockedArchiveTarget} from '../database/services/EntityLifecycleService';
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
    const patch = {...input};
    if (!contractValidator(descriptionOnly ? 'EntityDescriptionPatch' : 'BasicEntityMetadataPatch')(patch)) throw new ApiProblem('VALIDATION_FAILED');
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

/**
 * Resolve the supplied title/description field through its list family's existing property permission.
 * Read that flag from the supplied current permission view and return whether it is granted. This is
 * neither item/method admission nor a page-read decision, and it performs no permission lookup, state
 * mutation or fallback grant for a field not owned by this common root-property contract.
 */
export function mayEditListMetadataField(type: ListType, permissions: PermView, field: BasicEntityPropertyField): boolean {
    return permissions.has(entityPropertyPermission(type, field)!);
}

/**
 * Select current root metadata values and matching edit fields from the supplied list and permission view.
 * Visit title then description, disclose each value only with its direct property grant and normalize
 * an absent description to null. Preserve actual root identity, parent relationship and direct/inherited
 * archival context in the generated family-specific view. The caller owns snapshot/page admission;
 * this projection queries nothing and does not infer property grants from a visible metadata panel.
 */
export function listMetadataProjection<Type extends ListType>(type: Type, list: ListRoot,
    permissions: PermView): ListMetadataViews[Type] {
    const values: BasicEntityPropertyValues = {};
    const editableFields: BasicEntityPropertyField[] = [];

    // The metadata grant controls each value and its edit affordance together.
    for (const field of ['title', 'description'] as const) {
        if (!mayEditListMetadataField(type, permissions, field)) continue;
        editableFields.push(field);
        if (field === 'title') values.title = list.title;
        else values.description = list.description ?? null;
    }

    // Both authored feature projections have this same field shape; the caller's
    // discriminator selects its exact generated result rather than an intersection.
    return {entityType: type, id: list.id, values, editableFields, currentEventId: list.eventId ?? null,
        archived: Boolean(list.archivedAt), inheritedArchived: Boolean(list.event?.archivedAt)} as ListMetadataViews[Type];
}

/**
 * Pair the supplied root's admitted metadata projection with its actor-bound comparison token.
 * Use the existing family metadata domain and root identity, hashing projected values plus relationship
 * and archival presentation context for conditional reads. Sparse writes later select only submitted
 * fields from this evidence; creating a token here performs no write, grants no field and saves no revision.
 */
export function listMetadataResult<Type extends ListType>(type: Type, list: ListRoot,
    permissions: PermView, session: SessionLike): ListMetadataResult<Type> {

    // Conditional reads include disclosed values and their parent/archive context; writes compare selected fields separately.
    const data = listMetadataProjection(type, list, permissions);
    const etag = comparisonToken(`${type}-meta`, list.id, session, {...data.values,
        currentEventId: data.currentEventId, archived: data.archived, inheritedArchived: data.inheritedArchived});
    return {data, etag};
}

/**
 * Select only the supplied root's nullable description and its existing family metadata comparison token.
 * Bind description evidence to root identity and session without adding parent/archive facts or other
 * property values. Description-method callers independently authorize this field before disclosure or
 * comparison; this helper neither admits a page read nor performs persistence.
 */
export function listDescriptionBaseline(type: ListType, list: EntityBase,
    session: SessionLike): EntityDescriptionBaselineContract {

    // The independent description method uses no parent/archive or sibling-property evidence in its token.
    const description = list.description ?? null;
    return {description, editToken: comparisonToken(`${type}-meta`, list.id, session, {description})};
}

/**
 * Validate the parent/root evidence returned by the established archive-context lock owner.
 * Reject a missing root as NOT_FOUND, or a changed parent UUID/missing locked parent as ENTITY_CONTEXT_CHANGED.
 * Compare UUID values through the common identity helper without changing their physical stored spelling.
 * This guard acquires no lock and grants no list method; callers invoke it before their scoped read/write.
 */
export function assertListContext(context: LockedArchiveContext): void {

    // Missing or moved roots cannot reuse an earlier parent lock; UUID spelling itself is not movement.
    if (!context.root) throw new ApiProblem('NOT_FOUND');
    if (context.initialEventId !== context.root.eventId && !sameUuid(context.initialEventId, context.root.eventId)
        || (context.root.eventId && !context.parents.has(uuidKey(context.root.eventId)))) throw new ApiProblem('ENTITY_CONTEXT_CHANGED');
}

/**
 * Evaluate the supplied current list root under its existing legacy permission owner on manager's snapshot.
 * Require the comparison actor first, then pass list family, physical ID, owner and current parent plus
 * optional caches to evaluateSubject. Return the actual permission view without adding page/profile
 * admission or a normalized fallback; no permission or root data is persisted here.
 */
export function listPermissions(type: ListType, manager: EntityManager, list: EntityBase,
    session: SessionLike, caches?: PermEngineCaches): Promise<PermView> {

    // Actor admission precedes the one actual legacy evaluation on this caller-held manager.
    comparisonActor(session);
    return evaluateSubject({kind: 'entity', entity: {entityType: type, entityId: list.id,
            ownerId: list.ownerId, eventId: list.eventId}}, session, caches, manager);
}

/**
 * Apply the supplied direct title/description patch after its controller has performed current admission.
 * The captured expectedEventId retains that caller's relationship fence while the existing root-only
 * transaction runs. Return no projection or token and acquire no new parent lock; missing or changed
 * context rejects before the feature DBAL writes. Input normalization remains with the direct adapter.
 */
export function saveListMetadata<Type extends ListType>(type: Type, id: string,
    patch: BasicEntityPropertyPatch, context: DirectListMetadataContext): Promise<void>;

/**
 * Apply one validated generated mixed-metadata patch using the supplied session and reviewed If-Match token.
 * Coordinate current parent/root locks, re-evaluate each submitted property's grant and compare only
 * those fields before the shared sparse write. Return the generated family projection and token after
 * readback; optional preparation runs on the same transaction before commit and can still roll it back.
 */
export function saveListMetadata<Type extends ListType>(type: Type, id: string,
    patch: ListMetadataPatches[Type], context: VersionedListMetadataContext<Type>): Promise<ListMetadataResult<Type>>;

/**
 * Apply only the supplied description through its independently authorized method and reviewed field token.
 * Keep existing parent/root coordination, re-evaluate the session's method grant using mayPerform and
 * compare only description evidence before writing. Return the nullable description baseline; optional
 * preparation runs before commit. This overload adds no page/profile requirement or mixed-field grant.
 */
export function saveListMetadata<Type extends ListType>(type: Type, id: string,
    patch: EntityDescriptionPatchContract, context: DescriptionListMetadataContext): Promise<EntityDescriptionBaselineContract>;

/**
 * Apply one caller-selected direct, mixed-metadata or description-only patch through shared list owners.
 * Direct commands keep their captured parent check and root-only transaction. Conditional commands use
 * the established parent/root lock owner, re-evaluate current authority and compare only the submitted
 * field set or independent description domain. Write through the existing feature DBAL, read back the
 * result when required and run optional preparation before commit. Failures propagate for rollback;
 * the caller retains input validation/profile admission and this method introduces no second writer.
 */
export async function saveListMetadata<Type extends ListType>(type: Type, id: string,
    patch: BasicEntityPropertyPatch, context: ListMetadataContext<Type>): Promise<void | ListMetadataResult<Type>
        | EntityDescriptionBaselineContract> {

    /**
     * Interpret the supplied locked root and manager according to the enclosing metadata command variant.
     * For direct input check the caller's captured relationship; for conditional input load current grants,
     * enforce exactly its field/method authority and compare the original reviewed token. Persist the sparse
     * patch against the actual physical root ID. Conditional paths then read back their own projection and
     * invoke optional preparation on the same transaction; direct input returns no projection. Any failure
     * propagates before commit rather than turning response preparation into a later save rejection.
     */
    async function persistMetadata(manager: EntityManager, row: EntityBase | null) {

        // Select the caller's established admission/comparison variant before the shared physical write.
        let permissions: PermView | undefined;
        if (context.kind === 'direct') {
            assertEntityPropertyContext(row, context.expectedEventId);
        } else {
            const list = requireRoot(row);
            permissions = await listPermissions(type, manager, list, context.session);

            // Independently granted description and mixed property editing retain
            // their separate method/field and disclosure/comparison contracts.
            if (context.kind === 'description') {
                if (!context.mayPerform(permissions, 'editDescription')) throw new ApiProblem('FORBIDDEN');
                requireFieldComparison(context.ifMatch, listDescriptionBaseline(type, list, context.session).editToken, ['description']);
            } else {
                for (const field of Object.keys(patch) as BasicEntityPropertyField[]) {
                    if (!mayEditListMetadataField(type, permissions, field)) throw new ApiProblem('FORBIDDEN');
                }

                // Mixed metadata comparison/results carry inherited archival state. Description-only
                // tokens/results omit parent/archive fields; their locking and permission evaluation still use parent context.
                requireFieldComparison(context.ifMatch, listMetadataResult(type, list, permissions, context.session).etag, Object.keys(patch));
            }
        }

        // Keep the exact existing write/readback order on this manager. The direct
        // path has no result read; a prepared Drivers response may still roll back.
        const physical = requireRoot(row).id;
        await writeProperties[type](physical, patch, manager);
        if (context.kind !== 'direct') {
            const saved = requireRoot(await readRoot[type](manager, physical));
            if (context.kind === 'description') {
                const result = listDescriptionBaseline(type, saved, context.session);
                context.prepare?.(result);
                return result;
            }
            const result = listMetadataResult(type, saved, permissions!, context.session);
            context.prepare?.(result);
            return result;
        }
    }
    if (context.kind === 'direct') return withListRootLock(type, id, persistMetadata);

    /**
     * Continue the enclosing conditional metadata command only after validating its supplied locked context.
     * Use the held root's physical ID for the feature snapshot lookup, then invoke the same persistMetadata
     * operation on that manager. The shared lock owner retains transaction/parent ordering; this callback
     * adds no nested transaction, permission fallback or independent metadata persistence path.
     */
    async function updateLocked(manager: EntityManager, locked: LockedArchiveContext) {

        // Interpret the lock owner's current relationship before looking up or mutating its physical root.
        assertListContext(locked);
        return persistMetadata(manager, await readRoot[type](manager, locked.root!.id));
    }
    return withLockedArchiveTarget({type, id}, updateLocked);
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
