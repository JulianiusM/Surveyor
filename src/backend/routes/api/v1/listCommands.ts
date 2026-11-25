/** Compose the canonical Packing and Drivers URLs with shared permission and command owners. */
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ListType, PermissionListMetadataBaseline, PreparedListMutationExecution, PreparedListMutationOperation} from '../../../../types/server/ListTypes';
import type {EntityCreationResultContract, EntityDescriptionBaselineContract, MutationResultContract} from '../../../../types/shared/ApiSchemas';

import {Router} from 'express';
import {deleteEntity as deleteDrivers} from '../../../controller/driversController';
import {deleteEntity as deletePacking} from '../../../controller/packingController';
import {deletePreparedList} from '../../../controller/lists/commands';
import {normalizeListMetadataPatch} from '../../../modules/entityProperties';
import {attachAssignRoutes} from '../../../middleware/assignFlowFactory';
import {createEntityArchiveApiRouter, prepareArchivalAcknowledgement} from '../../../middleware/adminApiFactory';
import {createEntityHeaderUpdateRouter} from '../../../middleware/entityHeaderUpdateHandler';
import {createGuestFlowGuestRouter, createPermissionCreationApiRouter, createPreparedOrdinaryApiRouter} from '../../../middleware/guestFlowFactory';
import {ApiProblem} from '../../../modules/api/errors';
import {captureApiSessionAdmission, requireApiContext} from '../../../modules/api/session';
import {executePreparedJson, prepareValidatedJson, sendPreparedJson, sendValidatedJson, validateOperationRequest} from '../../../modules/api/transport';
import {archivePermissionEntity, restorePermissionEntity} from '../../../modules/entityArchival';
import {readPermissionHeaderBaseline, savePermissionHeader} from '../../../modules/entityHeader';
import {asyncHandler} from '../../../modules/lib/transport/asyncHandler';
import {entityApiCollection} from '../../../modules/lib/presentation/entityCards';
import {setPermissionListSelfAssignment} from '../../../modules/lists/management/commands';
import {createPermissionListItem, deletePermissionListAssignment, deletePermissionListItem,
    patchPermissionListItem, reorderPermissionListItems} from '../../../modules/lists/management/itemCommands';
import {readPermissionListItemEditBaseline, readPermissionListOrderBaseline} from '../../../modules/lists/reading';
import {readPermissionListDescription, readPermissionListMetadata, readPermissionListSettings,
    savePermissionListDescription, savePermissionListMetadata} from '../../../modules/lists/metadata';
import {driversFlow} from '../../driversFlow';
import {packingFlow} from '../../packingFlow';

/** Require captured original Session evidence for factories configured to provide it. */
function requireOriginalSession(original: ApiSessionAdmissionEvidence | undefined): ApiSessionAdmissionEvidence {
    if (!original) throw new ApiProblem('INTERNAL_ERROR');
    return original;
}

/** Bind the exact declared action and prepare its reply before the shared list writer commits. */
function listMutation(operation: PreparedListMutationOperation, execute: PreparedListMutationExecution) {
    return asyncHandler(async function executeListMutation(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, operation);

        // The command owners call this preparer on their held transaction. Only delivery follows commit.
        const {prepared} = await executePreparedJson(
            (result: MutationResultContract) => prepareValidatedJson(req, operation, 200, result),
            prepare => execute(req, admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        sendPreparedJson(req, res, prepared);
    });
}

/** Register both list families' item methods on their existing operation IDs and URL shapes. */
function bindListItems(router: Router, type: ListType): void {
    const name = type === 'packing' ? 'Packing' : 'Drivers';
    const item = '/:listId/items/:itemId';
    const editBaseline = `get${name}ItemEditBaseline` as const;
    const create = `create${name}Item` as const;
    const getOrder = `get${name}ItemOrderBaseline` as const;
    router.get(`${item}/edit-baseline`, asyncHandler(async function getEditBaseline(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, editBaseline);
        const result = await readPermissionListItemEditBaseline(type, String(req.params.listId), String(req.params.itemId), admission);
        sendValidatedJson(req, res, editBaseline, 200, result, result.editToken);
    }));
    router.post('/:listId/items', asyncHandler(async function createItem(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, create);

        // Preserve the existing collection location and prepare the returned ID before commit.
        const id = String(req.params.listId);
        const {operationResult, prepared} = await executePreparedJson(
            (result: EntityCreationResultContract) => prepareValidatedJson(req, create, 201, result),
            prepare => createPermissionListItem(type, id, req.body, admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        res.location(`/api/v1/${entityApiCollection(type)}/${encodeURIComponent(id)}#${encodeURIComponent(operationResult.id)}`);
        sendPreparedJson(req, res, prepared);
    }));
    router.patch(item, listMutation(`update${name}Item`, (req, admission, prepare) =>
        patchPermissionListItem(type, String(req.params.listId), String(req.params.itemId), req.body, req.get('If-Match'), admission, prepare)));
    router.delete(item, listMutation(`delete${name}Item`, (req, admission, prepare) =>
        deletePermissionListItem(type, String(req.params.listId), String(req.params.itemId), admission, prepare)));
    router.get('/:listId/item-order', asyncHandler(async function getOrderBaseline(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, getOrder);
        const result = await readPermissionListOrderBaseline(type, String(req.params.listId), admission);
        sendValidatedJson(req, res, getOrder, 200, result, result.orderToken);
    }));
    router.put('/:listId/item-order', listMutation(`reorder${name}Items`, (req, admission, prepare) =>
        reorderPermissionListItems(type, String(req.params.listId), req.body, req.get('If-Match'), admission, prepare)));
    router.delete('/:listId/assignments/:assignmentId', listMutation(`delete${name}Assignment`, (req, admission, prepare) =>
        deletePermissionListAssignment(type, String(req.params.listId), String(req.params.assignmentId), admission, prepare)));

    // Reuse the common assignment transport and preserve the original Session across admission and persistence.
    attachAssignRoutes(router, {
        path: `${item}/self-assignment`, entityParameter: 'listId', itemParameter: 'itemId',
        requireProfile: true, captureOriginalSession: true,
        assign: {operation: `assign${name}Item`, delivery: 'transaction',
            execute: ({entityId, itemId, originalSession}, prepare) =>
                setPermissionListSelfAssignment(type, entityId, itemId, true, requireOriginalSession(originalSession), prepare)},
        unassign: {operation: `unassign${name}Item`, delivery: 'transaction',
            execute: ({entityId, itemId, originalSession}, prepare) =>
                setPermissionListSelfAssignment(type, entityId, itemId, false, requireOriginalSession(originalSession), prepare)},
    });
}

/** Bind the shared current header comparison, file lifecycle and independent archive operations. */
function bindListRootCommands(router: Router, type: ListType): void {
    const name = type === 'packing' ? 'Packing' : 'Drivers';
    const deleteList = `delete${name}List` as const;
    const headerBaseline = `get${name}HeaderBaseline` as const;
    router.delete('/:listId', asyncHandler(async function deleteOwnedList(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res, true);
        validateOperationRequest(req, deleteList);

        // Prepare the invariant receipt before entering the native list deletion transaction.
        const reply = prepareValidatedJson(req, deleteList, 200, {changed: true});
        await deletePreparedList(type, String(req.params.listId), admission, type === 'packing' ? deletePacking : deleteDrivers);
        sendPreparedJson(req, res, reply);
    }));
    router.get('/:listId/header/edit-baseline', asyncHandler(async function getHeaderBaseline(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, headerBaseline);
        const result = await readPermissionHeaderBaseline(type, String(req.params.listId), admission);
        sendValidatedJson(req, res, headerBaseline, 200, result, result.editToken);
    }));
    createEntityHeaderUpdateRouter(router, {
        parameter: 'listId', uploadOperation: `upload${name}Header`, deleteOperation: `delete${name}Header`,
        requireProfile: false, captureOriginalSession: true,
        admitUpload: (id, _actor, original) => readPermissionHeaderBaseline(type, id, requireOriginalSession(original)),
        command: {receipt: 'controller', execute: ({id, file, ifMatch, originalSession}, prepare) =>
            savePermissionHeader(type, id, file, ifMatch, requireOriginalSession(originalSession), prepare)},
    });
    createEntityArchiveApiRouter<ListType>(router, {
        entityType: type, parameter: 'listId',
        archive: {operation: `archive${name}List`, requireProfile: false, captureOriginalSession: true, delivery: 'controller',
            async execute({id, originalSession}, prepare) {
                await archivePermissionEntity({type, id}, requireOriginalSession(originalSession), prepareArchivalAcknowledgement(prepare));
            }},
        restore: {operation: `restore${name}List`, requireProfile: false, captureOriginalSession: true, delivery: 'controller',
            async execute({id, originalSession}, prepare) {
                await restorePermissionEntity({type, id}, requireOriginalSession(originalSession), prepare);
            }},
    });
}

/** Keep independently granted description reads and sparse saves on their existing narrow transport. */
function bindListDescription(router: Router, type: ListType): void {
    const name = type === 'packing' ? 'Packing' : 'Drivers';
    const read = `get${name}Description` as const;
    const update = `update${name}Description` as const;
    router.get('/:listId/description', asyncHandler(async function getDescription(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, read);
        const result = await readPermissionListDescription(type, String(req.params.listId), admission);
        sendValidatedJson(req, res, read, 200, result, result.editToken);
    }));
    router.patch('/:listId/description', asyncHandler(async function saveDescription(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, update, normalizeListMetadataPatch);

        // Prepare the result on the held metadata writer and deliver its matching ETag after commit.
        const {operationResult, prepared} = await executePreparedJson(
            (result: EntityDescriptionBaselineContract) => prepareValidatedJson(req, update, 200, result),
            prepare => savePermissionListDescription(type, String(req.params.listId), req.body, req.get('If-Match'), admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        res.set('ETag', operationResult.editToken);
        sendPreparedJson(req, res, prepared);
    }));
}

/** Bind general settings and conditional field editing. */
function bindListSettings(router: Router, type: ListType): void {
    const name = type === 'packing' ? 'Packing' : 'Drivers';
    const read = `get${name}Metadata` as const;
    const update = `update${name}Metadata` as const;
    const settings = `get${name}Settings` as const;
    router.get('/:listId/settings', asyncHandler(async function getSettings(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, settings);
        sendValidatedJson(req, res, settings, 200, await readPermissionListSettings(type, String(req.params.listId), admission));
    }));
    router.get('/:listId/metadata', asyncHandler(async function getMetadata(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, read);
        const baseline = await readPermissionListMetadata(type, String(req.params.listId), admission);
        sendValidatedJson(req, res, read, 200, baseline.view, baseline.editToken);
    }));
    router.patch('/:listId/metadata', asyncHandler(async function saveMetadata(req, res) {
        const admission = captureApiSessionAdmission(req);
        await requireApiContext(req, res);
        validateOperationRequest(req, update, normalizeListMetadataPatch);

        // Validate the exact result while the held field write can still roll back.
        const {operationResult, prepared} = await executePreparedJson(
            (result: PermissionListMetadataBaseline) => prepareValidatedJson(req, update, 200, result.view),
            prepare => savePermissionListMetadata(type, String(req.params.listId), req.body, req.get('If-Match'), admission, prepare));
        if (!prepared) throw new ApiProblem('INTERNAL_ERROR');
        res.set('ETag', operationResult.editToken);
        sendPreparedJson(req, res, prepared);
    }));
}

/** Compose both canonical list families through the same normalized transport. */
export function createPreparedListApiRouter(type: ListType): Router {
    const router = Router();
    bindListItems(router, type);
    bindListRootCommands(router, type);
    bindListDescription(router, type);
    bindListSettings(router, type);

    // The same host configuration owns guest identity, ordinary entry, action-bearing detail and the actual header bytes.
    if (type === 'packing') router.use(createPermissionCreationApiRouter(packingFlow),
        createGuestFlowGuestRouter(packingFlow), createPreparedOrdinaryApiRouter(packingFlow));
    else router.use(createPermissionCreationApiRouter(driversFlow),
        createGuestFlowGuestRouter(driversFlow), createPreparedOrdinaryApiRouter(driversFlow));
    return router;
}
