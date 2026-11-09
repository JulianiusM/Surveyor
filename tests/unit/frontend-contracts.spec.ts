import type {
    TestUncheckedApiDispatch, FrontendContractsOnRequestRequest, FrontendContractsSchemaRequired,
} from '../../src/types/TestFrontendTypes';
import type {TestValueConsumer} from '../../src/types/TestTypes';
import type {components} from '../../src/types/api/v1';
import type {Request, RequestHandler, Response} from 'express';
import {
    normalizeListMetadataPatch as normalizePackingMetadataPatch,
} from '../../src/backend/controller/entityAdminController';
import {apiCompatibility, operationInputs} from '../../.generated/api/v1/policy.mjs';
import * as inputPolicy from '../../.generated/api/v1/policy.mjs';
import {beforeAll, describe, expect, it, vi} from 'vitest';
import {prepareFrontendInputContracts} from '../support/frontendContracts';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import * as server from '../../.generated/api/v1/server.cjs';
import * as browser from '../../.generated/api/v1/browser.mjs';
import {fieldDiagnostic} from '../../src/common/localization/inputValidation';
import {MulterError} from 'multer';
import {FrontendApi} from '../../src/frontend/app/api';
import {decodeBootstrap} from '../../src/frontend/app/serializeBootstrap';
import {createMultipartForm} from '../../src/frontend/app/transport';
import {InvalidInputError} from '../../src/frontend/app/invalidInputError';
import {ObsoleteRequestError} from '../../src/frontend/app/obsoleteRequestError';
import {DriversApi} from '../../src/frontend/features/drivers/api';
import {PackingApi} from '../../src/frontend/features/packing/api';
import {SurveysApi} from '../../src/frontend/features/surveys/api';

import {
    decodeApiMultipartData, decodeApiMultipartImage, receiveApiUpload, sendStoredApiBinary,
    validateOperationRequest,
} from '../../src/backend/modules/api/transport';
import {apiContract, contractValidator, operationContract} from '../../src/backend/modules/api/contracts';

beforeAll(() => prepareFrontendInputContracts([
    'loginIdentity',
    'setLocale',
    'getHelpPage',
    'updatePackingMetadata',
    'changePackingEvent',
    'uploadPackingHeader',
    'submitEventInvoice',
    'updateDriversMetadata',
    'updateSurveyMetadata',
    'createDriversItem',
    'createDriversList',
    'createPackingItem',
    'createPackingList',
    'updatePackingItem',
    'createSurvey',
]));

const listId = 'd506d78a-e2d7-4be9-bc95-04d83bbd22ec';
const itemId = 'f092070d-07e3-461e-94bb-84b1d828dc38';

/** An ordinary authorized read includes names, not persistence or account objects. */
function packingView(): components['schemas']['PackingListView'] {
    return {entityType: 'packing', id: listId, title: 'Camp', description: null, headerUrl: null, headerVersion: null, orderToken: '"order"',
        currentEventId: null, currentEventUrl: null, archived: false, inheritedArchived: false,
        capabilities: {editTitle: true, editDescription: false, selfAssign: true, addItem: false, reorder: false, manageSettings: true},
        counters: {participants: 1, open: 0, empty: 0},
        items: [{id: itemId, title: 'Tent', description: null, position: 0, requiredByAll: false,
            maxAssignees: 1, assignedCount: 1, selfAssigned: true, assignees: [{name: 'A participant', assignmentId: null}], editToken: '"edit-aXRlbQ"',
            capabilities: {editTitle: false, editDescription: false, editCapacity: false, showTitleEdit: false,
                showCapacityEdit: false, editRequired: false, removeItem: false, removeAssignments: false}}]};
}

/** Supply only the real transport boundary's request data; no HTTP application or database is needed. */
function packingMetadataRequest(body: unknown): Request {
    return {
        params: {listId}, query: {}, body,
        get() { return undefined; },
        is(mediaType: string) { return mediaType === 'application/json' ? 'application/json' : false; },
    } as unknown as Request;
}

describe('generated v1 contract boundaries', () => {
    it('rejects extra private fields, wrong variants and foreign error keys at bootstrap admission', async () => {
        const session: components['schemas']['SessionView'] = {
            kind: 'account', context: 'workflow-context-12345678901234567890', csrfToken: 'workflow-csrf-12345678901234567890',
            deployment: {buildId: 'fixture', apiCompatibility}, locale: 'en',
            activeProfile: {id: listId, name: 'Fixture profile'}, profiles: [{id: listId, name: 'Fixture profile'}],
            loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'fixture', imprintUrl: '/imprint',
                privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'},
        };
        const token = 'private-migration-token-1234567890';
        const preview: components['schemas']['ProfileMigrationPreview'] = {kind: 'preview', token,
            profile: {id: listId, name: 'Transferred <profile>', owner: {kind: 'account', name: 'Original owner',
                username: 'original-owner', email: 'owner@example.test'}}};
        await expect(decodeBootstrap({session, profileWorkflow: {kind: 'entry'}})).resolves.toMatchObject({profileWorkflow: {kind: 'entry'}});
        for (const profileWorkflow of [
            preview, {...preview, password: 'never admitted'}, {kind: 'entry', token},
            {...preview, profile: {...preview.profile, credential: 'never admitted'}},
            {...preview, profile: {...preview.profile, owner: {...preview.profile.owner, password: 'never admitted'}}},
            {kind: 'deactivate', value: '', error: 'profile.invalidAccountDeletion'},
            {kind: 'delete-account', value: ['not a string']},
        ]) await expect(decodeBootstrap({session, profileWorkflow})).rejects.toThrow('Invalid frontend bootstrap field: profileWorkflow');
    });

    it('publishes the input contract of every authored operation', () => {
        expect(operationInputs.map(input => [input.method, input.path, input.operationId])).toEqual(
            apiContract.operations.map(operation => [operation.method, operation.path, operation.operationId]));
    });

    it('guards every declared generic method dispatch before external I/O', async () => {
        let requests = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });

        // Runtime callers can bypass TypeScript. Every operation still has a
        // generated body/parameter admission contract before external I/O.
        const dispatch = transport.client.request as TestUncheckedApiDispatch;
        for (const method of new Set(operationInputs.map(input => input.method))) {
            const input = operationInputs.find(input => input.method === method)!;
            await expect(dispatch(method.toLowerCase(), input.path, {params: {query: {unrequested: 'value'}}}), method)
                .rejects.toBeInstanceOf(InvalidInputError);
        }
        expect(requests).toBe(0);
    });

    it('validates shell input and actual serialized query/header values without changing valid dispatch', async () => {
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        let requests = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        await expect(transport.login({username: '', password: 'password'}, scope)).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.setLocale('', scope)).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {params: {query: {q: 'x'.repeat(501)}}})).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {params: {header: {'X-Surveyor-Locale': ''}}})).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {querySerializer: () => '__proto__=unrequested'})).rejects.toBeInstanceOf(InvalidInputError);
        expect(requests).toBe(0);

        // Header spelling is case-insensitive on the actual HTTP request.
        await expect(transport.client.GET('/help', {headers: {'x-surveyor-locale': 'de'}, params: {query: {q: 'camp'}}}))
            .rejects.toThrow('Dispatched');
        await expect(transport.login({username: 'owner', password: 'password'}, scope)).rejects.toThrow('Dispatched');
        expect(requests).toBe(2);
    });

    it('invokes the existing serializer once and validates its actual wire projection', async () => {
        let serialized = 0;
        const transport = new FrontendApi(() => true, () => {}, async input => {
            const request = input as globalThis.Request;
            expect(await (request as globalThis.Request).text()).toBe('{"locale":"de"}');
            throw new Error('Dispatched');
        });
        await expect(transport.client.PUT('/locale', {body: {locale: 'en'}, bodySerializer: () => {
                serialized++;
                return JSON.stringify({locale: 'de'});
            }})).rejects.toThrow('Dispatched');
        expect(serialized).toBe(1);
    });

    it('retires canceled or superseded actors while lazy input admission is outstanding', async () => {
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        let current = true;
        let requests = 0;
        const transport = new FrontendApi(() => current, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        const login = transport.login({username: 'owner', password: 'password'}, scope);
        current = false;
        await expect(login).rejects.toBeInstanceOf(ObsoleteRequestError);
        current = true;
        const controller = new AbortController();
        const read = transport.client.GET('/help', {signal: controller.signal});
        controller.abort();
        await expect(read).rejects.toBeInstanceOf(ObsoleteRequestError);
        expect(requests).toBe(0);
    });

    it('classifies failed validator loading as local nondelivery and preserves retirement priority', async () => {
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        let current = true;
        let requests = 0;
        const transport = new FrontendApi(() => current, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        const loader = vi.spyOn(inputPolicy, 'loadInputValidator');
        try {
            loader.mockRejectedValueOnce(new TypeError('Retired validator chunk'));
            await expect(transport.client.GET('/help')).rejects.toMatchObject({messageKey: 'state.loadFailed'});
            let reject!: TestValueConsumer<Error>;
            loader.mockImplementationOnce(() => new Promise((_resolve, failed) => { reject = failed; }));
            const read = transport.client.GET('/help', {params: {header: transport.headers(scope)}});
            current = false;
            reject(new TypeError('Late retired chunk failure'));
            await expect(read).rejects.toBeInstanceOf(ObsoleteRequestError);
            expect(requests).toBe(0);
        } finally { loader.mockRestore(); }
    });

    it('binds final middleware to the declared API destination and original serialized Request', async () => {
        let requests = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        await expect(transport.client.GET('/help', {baseUrl: 'http://localhost/other'})).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {baseUrl: 'https://unrelated.invalid/api/v1'})).rejects.toBeInstanceOf(InvalidInputError);

        // A later middleware cannot replace a validated JSON body, or force the
        // guard to clone/read multipart proof streams to inspect a replacement.
        const replacement = {onRequest({request}: FrontendContractsOnRequestRequest) {
                return new globalThis.Request(request, {body: JSON.stringify({locale: 'de', unexpected: true})});
            }};
        transport.client.use(replacement);
        await expect(transport.client.PUT('/locale', {body: {locale: 'de'}})).rejects.toBeInstanceOf(InvalidInputError);
        transport.client.eject(replacement);
        await expect(transport.client.GET('/help', {middleware: [{onRequest({request}) {
                    request.headers.set('X-Surveyor-Locale', '');
                }}]})).rejects.toBeInstanceOf(InvalidInputError);
        expect(requests).toBe(0);
    });

    it('validates authored policy-header bounds while preserving optional relationship-change headers', async () => {
        let requests = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        const dispatch = transport.client.request as TestUncheckedApiDispatch;
        for (const token of [undefined, '', 'x'.repeat(4097)]) {
            await expect(dispatch('patch', '/packing-lists/{listId}/metadata', {body: {title: 'Valid title'},
                params: {path: {listId}, header: token === undefined ? {} : {'If-Match': token}}})).rejects.toBeInstanceOf(InvalidInputError);
        }
        for (const name of ['X-Surveyor-Context', 'X-CSRF-Token']) {
            await expect(dispatch('put', '/locale', {body: {locale: 'de'}, params: {header: {[name]: 'x'.repeat(257)}}}))
                .rejects.toBeInstanceOf(InvalidInputError);
        }
        expect(requests).toBe(0);

        // Requiredness and bounds come from the operation, so a conditional
        // relationship no-op still reaches its established server decision.
        for (const token of [undefined, '', 'x'.repeat(4097)]) {
            await expect(dispatch('put', '/packing-lists/{listId}/event', {body: {eventId: null, expectedEventId: null},
                params: {path: {listId}, header: token === undefined ? {} : {'If-Match': token}}})).rejects.toThrow('Dispatched');
        }
        expect(requests).toBe(3);
    });

    it('admits original multipart files once and rejects missing, forged and repeated parts before fetch or XHR', async () => {
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        let requests = 0;
        let serialized = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        const image = new File(['original bytes'], 'header.png', {type: 'image/png'});
        const form = createMultipartForm(null, image);
        const serialize = () => { serialized++; return form; };
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: image.name}, bodySerializer: serialize})).rejects.toThrow('Dispatched');
        expect(serialized).toBe(1);
        expect(form.get('image')).toBe(image);
        const unknown = createMultipartForm(null, image);
        unknown.append('__proto__', 'unrequested');
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: image.name}, bodySerializer: () => unknown})).rejects.toBeInstanceOf(InvalidInputError);
        const forged = new FormData(); forged.append('image', 'claimed.png');
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: 'claimed.png'}, bodySerializer: () => forged})).rejects.toBeInstanceOf(InvalidInputError);
        form.append('image', image);
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: image.name}, bodySerializer: () => form})).rejects.toBeInstanceOf(InvalidInputError);

        let xhr = 0;
        vi.stubGlobal('XMLHttpRequest', class { constructor() { xhr++; throw new Error('XHR constructed'); } });
        try {
            const path = `/events/${listId}/finance/pools/${itemId}/invoices`;
            const metadata = {amount: '1.00', description: 'Retain the original proof'};
            await expect(transport.uploadJson('submitEventInvoice', path, createMultipartForm(metadata, null, 'proof'),
                browser.validateFinanceInvoice, scope, () => {})).rejects.toBeInstanceOf(InvalidInputError);
            expect(xhr).toBe(0);
            const proof = new File(['original proof'], 'proof.pdf', {type: 'application/pdf'});
            const upload = createMultipartForm(metadata, proof, 'proof');
            await expect(transport.uploadJson('submitEventInvoice', path, upload, browser.validateFinanceInvoice, scope, () => {}))
                .rejects.toThrow('XHR constructed');
            expect(upload.get('proof')).toBe(proof);
            expect(xhr).toBe(1);
        } finally { vi.unstubAllGlobals(); }
        expect(requests).toBe(1);
    });

    it('rejects extra Drivers and Survey metadata fields before dispatch while retaining valid dispatch', async () => {
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        for (const Adapter of [DriversApi, SurveysApi]) {
            let requests = 0;
            const transport = new FrontendApi(() => true, () => {}, dispatched);
            const api = new Adapter(transport);

            // These are ordinary typed scalar values plus an undeclared field.
            // The generated request owner rejects locally without an HTTP side effect.
            const malformed = {title: 'Valid title', futureField: true};
            await expect(api.saveMetadata(listId, malformed, '"edit-YQ"', scope)).rejects.toBeInstanceOf(InvalidInputError);
            expect(requests).toBe(0);

            // A valid command still reaches the existing transport. The fixture
            // stops at that external I/O boundary instead of replacing its validator.
            await expect(api.saveMetadata(listId, {title: 'Valid title'}, '"edit-YQ"', scope)).rejects.toThrow('Request dispatched');
            expect(requests).toBe(1);
            async function dispatched(): Promise<never> {
                requests++;
                throw new Error('Request dispatched');
            }
        }
    });

    it('rejects quick-add and creation field bounds through the actual list adapters before delivery', async () => {
        const request = vi.fn(async () => { throw new Error('Request dispatched'); });
        const transport = new FrontendApi(() => true, () => {}, request);
        const packing = new PackingApi(transport);
        const drivers = new DriversApi(transport);
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        const item = {title: 'Lantern', description: '', maxAssignees: 1, requiredByAll: false};
        for (const kind of ['packing', 'drivers'] as const) {
            for (const [patch, label, rule, limit] of [
                [{description: 'x'.repeat(65536)}, 'packing.description', 'maxLength', 65535],
                [{maxAssignees: 2147483648}, 'packing.maxNumber', 'maximum', 2147483647],
            ] as const) {
                const operation = kind === 'packing' ? packing.addItem(listId, {...item, ...patch}, scope)
                    : drivers.addItem(listId, {title: item.title, description: item.description, maxAssignees: item.maxAssignees, ...patch}, scope);
                const failure = await operation.catch(error => error);
                expect(failure).toBeInstanceOf(InvalidInputError);
                expect(failure.diagnostic).toMatchObject({field: {label}, rule, limit});
                expect(request).not.toHaveBeenCalled();
            }
        }
        const defaults = {public: 0, guest: 0, authenticated: 0, participant: 0};
        const creation = {title: 'Weekend equipment', description: '', eventId: null, defaultPermissions: defaults};
        const driversFailure = await drivers.createDrivers({...creation, description: 'x'.repeat(65536)}, null, scope).catch(error => error);
        expect(driversFailure).toBeInstanceOf(InvalidInputError);
        expect(driversFailure.diagnostic).toMatchObject({field: {label: 'packing.description'}, rule: 'maxLength', limit: 65535});
        for (const [input, field, rule, limit] of [
            [{...creation, description: 'x'.repeat(65536), items: [item]}, {label: 'packing.description'}, 'maxLength', 65535],
            [{...creation, items: [{...item, title: 'x'.repeat(256)}]}, {label: 'packing.title', row: {label: 'packing.item', number: 2}}, 'maxLength', 255],
            [{...creation, items: [{...item, description: 'x'.repeat(65536)}]}, {label: 'packing.description', row: {label: 'packing.item', number: 2}}, 'maxLength', 65535],
            [{...creation, items: [{...item, maxAssignees: 2147483648}]}, {label: 'packing.maxNumber', row: {label: 'packing.item', number: 2}}, 'maximum', 2147483647],
        ] as const) {
            const failure = await packing.createPacking({...input, items: [...input.items]}, null, scope, [2]).catch(error => error);
            expect(failure).toBeInstanceOf(InvalidInputError);
            expect(failure.diagnostic).toMatchObject({field, rule, limit});
            expect(request).not.toHaveBeenCalled();
        }
        await expect(packing.addItem(listId, item, scope)).rejects.toThrow('Request dispatched');
        expect(request).toHaveBeenCalledTimes(1);
        await expect(drivers.createDrivers(creation, null, scope)).rejects.toThrow('Request dispatched');
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('preserves raw inline Packing capacity strings at the actual generated command boundary', async () => {
        const sent: unknown[] = [];
        const transport = new FrontendApi(() => true, () => {}, async input => {
            if (!(input instanceof globalThis.Request)) throw new Error('Expected a serialized Request');
            const request = input;
            sent.push(await request.json());
            expect(request.headers.get('If-Match')).toBe('"original"');
            throw new Error('Request dispatched');
        });
        const packing = new PackingApi(transport);
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        for (const value of ['0', '-1', '', '1.5']) {
            await expect(packing.updateItem(listId, itemId, {maxAssignees: value}, '"original"', scope))
                .rejects.toThrow('Request dispatched');
        }
        expect(sent).toEqual(['0', '-1', '', '1.5'].map(maxAssignees => ({maxAssignees})));
    });

    it('rejects empty Survey combinations with the typed actionable error before delivery', async () => {
        const request = vi.fn(async () => new Response('{}'));
        const surveys = new SurveysApi(new FrontendApi(() => true, () => {}, request));
        const scope = {context: null, csrfToken: null, epoch: 0, locale: 'en'};
        const failure = await surveys.createSurvey({title: 'Survey', description: '', combinations: []}, null, scope).catch(error => error);
        expect(failure).toBeInstanceOf(InvalidInputError);
        expect(failure).toMatchObject({messageKey: 'survey.combinationsRequired'});
        expect(request).not.toHaveBeenCalled();
    });

    it('retains generated multipart validation after decoding actual upload metadata', () => {
        const data = {title: 'Camp', startDate: '2027-06-01', endDate: '2027-06-03',
            defaultPermissions: {public: 0, guest: 0, authenticated: 0, participant: 0}};
        const file = {originalname: 'camp.png'} as Express.Multer.File;
        const req = {params: {}, query: {}, body: {data: JSON.stringify(data)},
            get() { return undefined; }, is() { return 'multipart/form-data'; }} as unknown as Request;
        validateOperationRequest(req, 'createEvent', body => decodeApiMultipartData(body, file));
        expect(req.body).toEqual({data, image: 'camp.png'});

        // Neither a claimed file nor extra multipart fields may bypass the parser/schema boundary.
        expect(() => decodeApiMultipartData({data: JSON.stringify(data), image: 'forged.png'}))
            .toThrow(expect.objectContaining({code: 'UPLOAD_INVALID'}));
        expect(() => decodeApiMultipartData({data: '{private-malformed-data'}))
            .toThrow(expect.objectContaining({code: 'INVALID_JSON'}));
        req.body = {data: JSON.stringify(data), ownerId: listId};
        expect(() => validateOperationRequest(req, 'createEvent', body => decodeApiMultipartData(body, file)))
            .toThrow(expect.objectContaining({code: 'VALIDATION_FAILED'}));
        expect(server.validateEntityHeaderUpload(decodeApiMultipartImage({unexpected: true}, file))).toBe(false);

        // Invoice proof uses the same real decoder with its own generated form
        // contract and explicit file field; no database fixture participates.
        const validateInvoice = contractValidator('FinanceInvoiceForm');
        const proof = {originalname: 'receipt.pdf'} as Express.Multer.File;
        expect(validateInvoice(decodeApiMultipartData({data: JSON.stringify({amount: '10', description: 'Proof input'})}, proof, 'proof'))).toBe(true);
        expect(validateInvoice(decodeApiMultipartData({data: JSON.stringify({amount: '10', extra: 'forged'})}, proof, 'proof'))).toBe(false);
        expect(() => decodeApiMultipartData({data: '{}', proof: 'not uploaded'}, undefined, 'proof')).toThrow();
    });

    it('waits for the selected uploader and bounds parser diagnostics', async () => {
        const req = {} as Request;
        const res = {} as Response;
        const upload: RequestHandler = (request, response, next) => {
            expect(request).toBe(req);
            expect(response).toBe(res);

            // An asynchronous callback must settle before the route consumes its uploaded file.
            void Promise.resolve().then(() => { request.file = {originalname: 'camp.png'} as Express.Multer.File; next(); });
        };
        await receiveApiUpload(req, res, upload);
        expect(req.file?.originalname).toBe('camp.png');
        for (const [error, expected] of [[new MulterError('LIMIT_FILE_SIZE'), 'PAYLOAD_TOO_LARGE'],
        [Object.assign(new Error('Private upload path'), {code: 'EACCES'}), 'INTERNAL_ERROR']] as const) {
            const rejected: RequestHandler = (_request, _response, next) => next(error);
            const failure = await receiveApiUpload(req, res, rejected).catch(error => error);
            expect(failure).toMatchObject({code: expected});
            expect(failure).not.toHaveProperty('message', 'Private upload path');
        }
    });

    it('delivers each admitted header through the same private binary boundary and confines stored references', async () => {
        const directory = await mkdtemp(path.join(tmpdir(), 'surveyor-api-transport-'));
        const file = path.join(directory, 'header.png');
        const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]);
        const req = {get() { return undefined; }, acceptsLanguages() { return ['de']; },
            apiActor: {context: 'captured-context'}} as unknown as Request;
        const result = {headers: {} as Record<string, string>, vary: [] as string[], status: 0, type: '', body: null as Buffer | null};
        const res = {
            set(name: string, value: string) { result.headers[name] = value; return this; },
            vary(name: string) { result.vary.push(name); return this; },
            status(value: number) { result.status = value; return this; },
            type(value: string) { result.type = value; return this; },
            send(value: Buffer) { result.body = value; return this; },
        } as unknown as Response;
        try {
            await writeFile(file, bytes);
            for (const operation of ['getActivityHeader', 'getSurveyHeader', 'getPackingHeader', 'getDriversHeader', 'getEventHeader'] as const) {
                expect(operationContract(operation).responseMediaTypes['200'], operation).toBe('application/octet-stream');
            }
            await sendStoredApiBinary(req, res, 'getEventHeader', 200, directory, file);
            expect(result).toMatchObject({status: 200, type: 'application/octet-stream', body: bytes,
                headers: {'Cache-Control': 'private, no-store', 'Content-Language': 'de', 'X-Surveyor-Context': 'captured-context'}});
            expect(result.vary).toEqual(expect.arrayContaining(['Cookie', 'X-Surveyor-Context', 'X-Surveyor-Locale']));

            // Outside and missing references share the safe response, without disclosing path/read errors.
            for (const storedPath of [path.join(directory, '..', 'outside.png'), path.join(directory, 'missing.png')]) {
                await expect(sendStoredApiBinary(req, res, 'getEventHeader', 200, directory, storedPath))
                    .rejects.toMatchObject({code: 'NOT_FOUND', status: 404});
            }
        } finally {
            await rm(directory, {recursive: true, force: true});
        }
    });

    it('normalizes metadata at its HTTP boundary and rejects malformed patches before a typed command can run', () => {
        const submitted = {title: '  Trimmed title  ', description: ''};
        const req = packingMetadataRequest(submitted);
        validateOperationRequest(req, 'updatePackingMetadata', normalizePackingMetadataPatch);
        expect(req.body).toEqual({title: 'Trimmed title', description: null});
        expect(submitted).toEqual({title: '  Trimmed title  ', description: ''});

        // This structural matrix previously occupied a database suite even though
        // its actual owner is the HTTP decoder plus generated request schema.
        const invalidBodies = [{}, {description: undefined}, {title: null}, {title: false}, {title: '   '},
        {description: false}, {ownerId: itemId}, {title: 'Must not save', description: 'x'.repeat(16001)}];
        for (const body of invalidBodies) {
            expect(() => validateOperationRequest(packingMetadataRequest(body), 'updatePackingMetadata', normalizePackingMetadataPatch))
                .toThrow(expect.objectContaining({code: 'VALIDATION_FAILED', status: 400}));
        }
    });

it('shares the exact local registration name bound across server and browser contracts', () => {
        const input = {username: 'Account', displayname: 'Account name', email: 'account@example.invalid',
            password: 'a'.repeat(15), password_repeat: 'a'.repeat(15)};

        // Exercise complete valid commands so another invalid field cannot hide
        // a missing bound. Supplementary characters occupy two UTF-16 units but
        // count once in the authored schema and shared business validator.
        for (const validators of [server, browser]) {
            for (const field of ['username', 'displayname']) {
                expect(validators.validateRegistrationInput({...input, [field]: '😀'.repeat(50)})).toBe(true);
                expect(validators.validateRegistrationInput({...input, [field]: '😀'.repeat(51)})).toBe(false);
                expect(validators.validateRegistrationInput({...input, [field]: ''})).toBe(false);
            }
            expect(validators.validateLocalRegistrationName('😀'.repeat(50))).toBe(true);
            expect(validators.validateLocalRegistrationName('😀'.repeat(51))).toBe(false);
            expect(validators.validateLocalRegistrationName('a'.repeat(50))).toBe(true);
            expect(validators.validateLocalRegistrationName('a'.repeat(51))).toBe(false);
            expect(validators.validateLoginInput({username: 'a'.repeat(100), password: 'existing'})).toBe(true);
        }
    });

    it('keeps standalone recovery unbounded while retaining native account and guest form field bounds', () => {
        const username = `no-existing-account-${'x'.repeat(100)}`;
        const email = `no-existing-guest@${'subdomain.'.repeat(9)}example.invalid`;

        // Both standalone native recovery forms permit these values and intentionally
        // complete normally when no account matches. Registration inputs remain bounded.
        for (const validators of [server, browser]) {
            expect(validators.validateUsernameInput({username})).toBe(true);
            expect(validators.validateEmailInput({email})).toBe(true);
            expect(validators.validateUsernameInput({username: ''})).toBe(false);
            expect(validators.validateEmailInput({email: 'invalid-email'})).toBe(false);
            expect(validators.validateGuestEmailLookupInput({email})).toBe(false);
            expect(validators.validateGuestEmailLookupInput({email: 'guest@example.invalid'})).toBe(true);
            expect(validators.validateGuestRegistrationInput({username: 'Guest', email})).toBe(false);
            expect(validators.validateRegistrationInput({username: 'Account', displayname: 'Account',
                email, password: 'Password1234', password_repeat: 'Password1234'})).toBe(false);
            expect(validators.validateEmailInput({email, privateData: 'unrequested'})).toBe(false);
        }
    });

    it('shares Unicode code-point and UTF-8-byte password limits in both standalone runtimes', () => {
        const valid = ['😀'.repeat(15), '😀'.repeat(18)];
        const invalid = ['😀'.repeat(14), '😀'.repeat(19)];
        const registration = {username: 'Account', displayname: 'Account', email: 'account@example.invalid',
            password: 'a'.repeat(15), password_repeat: 'a'.repeat(15)};
        const reset = {token: 'Current-token', password: 'a'.repeat(15), confirmPassword: 'a'.repeat(15)};

        for (const password of valid) {
            for (const validators of [server, browser]) {
                expect(validators.validateRegistrationInput({...registration, password, password_repeat: password})).toBe(true);
                expect(validators.validateResetInput({...reset, password, confirmPassword: password})).toBe(true);
            }
        }

        // Test each repetition separately: a valid primary password must not hide an
        // invalid confirmation. Non-string values still fail the ordinary type rule.
        for (const password of invalid) {
            for (const validators of [server, browser]) {
                expect(validators.validateRegistrationInput({...registration, password})).toBe(false);
                expect(validators.validateRegistrationInput({...registration, password_repeat: password})).toBe(false);
                expect(validators.validateResetInput({...reset, password})).toBe(false);
                expect(validators.validateResetInput({...reset, confirmPassword: password})).toBe(false);
            }
        }
        for (const validators of [server, browser]) {

            // Credential compatibility and field/type closure stay at the real
            // schema boundary; the exhaustive secret corpus has one pure owner.
            expect(validators.validateLoginInput({username: 'Account', password: 'A1'.repeat(501)})).toBe(true);
            expect(validators.validateLoginInput({username: 'Account', password: ''})).toBe(false);
            expect(validators.validateLoginInput({username: 'Account', password: 12345678})).toBe(false);
            expect(validators.validateRegistrationInput({...registration, username: 'x'.repeat(101)})).toBe(false);
            expect(validators.validateRegistrationInput({...registration, privileged: true})).toBe(false);
            expect(validators.validateRegistrationInput({...registration, password: 12345678})).toBe(false);
            expect(validators.validateResetInput({...reset, confirmPassword: 12345678})).toBe(false);
            expect(validators.validateResetInput({...reset, password: ' '.repeat(15), confirmPassword: ' '.repeat(15)})).toBe(true);
            expect(validators.validateBasicEntityMetadataPatch({title: '😀'.repeat(255)})).toBe(true);
            expect(validators.validateBasicEntityMetadataPatch({title: '😀'.repeat(256)})).toBe(false);
            expect(validators.validateRegistrationInput({...registration, password: '😀'.repeat(19)})).toBe(false);
            expect(validators.validateRegistrationInput.errors).toEqual(expect.arrayContaining([
                expect.objectContaining({keyword: 'x-surveyor-max-utf8-bytes', instancePath: '/password', params: {limit: 72}}),
            ]));
            const byteFailure = validators.validateRegistrationInput.errors?.find(error => error.keyword === 'x-surveyor-max-utf8-bytes');
            expect(byteFailure && fieldDiagnostic(byteFailure)).toEqual({field: 'password', rule: 'invalid', limit: 72});
        }
    });

    it('validates nullable new-item descriptions and closed page-entry outcomes', () => {
        const item = {title: 'Tent', maxAssignees: 1, requiredByAll: false, description: null};
        expect(server.validatePackingNewItem(item)).toBe(true);
        expect(server.validatePageEntryOutcome({kind: 'denied', status: 400, messageKey: 'packing.eventRegistrationRequired'})).toBe(true);
        expect(server.validatePageEntryOutcome({kind: 'redirect', url: '/users/login', notice: null})).toBe(true);
        expect(server.validatePageEntryOutcome({kind: 'render', url: '/unrequested'})).toBe(false);
    });

    it('rejects unknown server output while accepting additive response fields in the browser', () => {
        const view = packingView();
        expect(server.validatePackingListView(view)).toBe(true);
        expect(browser.validatePackingListView(view)).toBe(true);
        const laterVersion = {...view, futureReadField: true,
            items: view.items.map(item => ({...item, futureItemField: 'new'}))};
        expect(server.validatePackingListView(laterVersion)).toBe(false);
        expect(browser.validatePackingListView(laterVersion)).toBe(true);
        expect(laterVersion.items[0]).toHaveProperty('futureItemField', 'new');
    });

    it('does not coerce values, insert defaults, or remove malformed mutation fields', () => {
        for (const validate of [server.validateBasicEntityMetadataPatch, browser.validateBasicEntityMetadataPatch]) {
            expect(validate({title: 'A new title'})).toBe(true);
            expect(validate({description: null})).toBe(true);
            expect(validate({description: ''})).toBe(true);
            expect(validate({})).toBe(false);
            expect(validate({title: '   '})).toBe(false);
            expect(validate({title: 7})).toBe(false);
            expect(validate({title: 'x'.repeat(256)})).toBe(false);
            const forged = {title: 'Allowed', archived: false};
            expect(validate(forged)).toBe(false);
            expect(forged).toEqual({title: 'Allowed', archived: false});
        }
    });

    it('keeps reused nested multipart inputs strict while accepting nested additive response fields', () => {
        const defaults = {public: 0, guest: 0, authenticated: 0, participant: 0};
        const data = {title: 'Packing', description: null, eventId: null, defaultPermissions: defaults,
            items: [{title: 'Tent', description: null, maxAssignees: 1, requiredByAll: false}]};
        expect(browser.validatePackingCreateForm({data, image: 'tent.png'})).toBe(true);
        const longText = 'x'.repeat(20000);
        expect(server.validatePackingCreateForm({data: {...data, description: longText, items: [{...data.items[0], description: longText}]}})).toBe(true);
        expect(server.validatePackingItemPatch({description: longText})).toBe(true);
        expect(server.validateBasicEntityMetadataPatch({description: longText})).toBe(false);
        expect(browser.validatePackingCreateForm({data: {...data, ownerId: listId}})).toBe(false);
        expect(browser.validatePackingCreateForm({data: {...data, defaultPermissions: {...defaults, future: 1}}})).toBe(false);

        // PermissionDefaults is also a mutation body, but its read occurrence remains additive.
        const context = {defaults: {...defaults, future: 1}, permissions: [], presets: []};
        expect(browser.validateEntityCreationContext(context)).toBe(true);
        expect(server.validateEntityCreationContext(context)).toBe(false);
    });

    it('preserves false, null and legacy read capacities while rejecting bad identifiers and missing fields', () => {
        const view = packingView();
        view.items[0].maxAssignees = -1;
        expect(server.validatePackingListView(view)).toBe(true);
        view.items[0].maxAssignees = null;
        expect(server.validatePackingListView(view)).toBe(true);
        expect(server.validatePackingListView({...view, id: 'not-a-uuid'})).toBe(false);
        const missing: Record<string, unknown> = {...view};
        delete missing.capabilities;
        expect(browser.validatePackingListView(missing)).toBe(true);
        delete missing.title;
        expect(browser.validatePackingListView(missing)).toBe(false);
        expect(browser.validatePackingListView({...view, archived: 'false'})).toBe(false);
    });

    it('preserves existing capacity edit transport without weakening the separate positive new-item policy', () => {

        // These are native number-control drafts, not claimed persisted values. The
        // actual signed integer column owns rounding and invalid/overflow failures;
        // this isolated test protects the authored request distinction in both runtimes.
        const drafts = [0, 1.5, null, '2147483648', 'not-a-number'];
        const newItem = {title: 'Tent', description: null, maxAssignees: 1, requiredByAll: false};
        for (const validators of [server, browser]) {
            for (const maxAssignees of drafts) {
                expect(validators.validatePackingItemPatch({maxAssignees})).toBe(true);
            }
            for (const maxAssignees of [true, false, {}, []]) {
                expect(validators.validatePackingItemPatch({maxAssignees})).toBe(false);
            }
            expect(validators.validatePackingItemPatch({})).toBe(false);
            expect(validators.validatePackingItemPatch({maxAssignees: '1.5', ownerId: listId})).toBe(false);
            expect(validators.validatePackingNewItem(newItem)).toBe(true);
            for (const maxAssignees of [0, -1, 1.5, null, '1', '']) {
                expect(validators.validatePackingNewItem({...newItem, maxAssignees})).toBe(false);
            }
        }
    });

    it('retains native cleared item titles in edits and duplicate reads while creation and root metadata stay required', () => {
        const item = {title: '', description: null, maxAssignees: 1, requiredByAll: false};
        const duplicate = {title: '', description: null, eventId: null, items: [item],
            defaultPermissions: {public: 0, guest: 0, authenticated: 0, participant: 0},
            formContext: {defaults: {public: 0, guest: 0, authenticated: 0, participant: 0}, permissions: [], presets: []}, selectedEvent: null};
        for (const validators of [server, browser]) {
            expect(validators.validatePackingItemPatch({title: ''})).toBe(true);
            expect(validators.validatePackingItemPatch({title: null})).toBe(false);
            expect(validators.validatePackingItemPatch({title: 'x'.repeat(256)})).toBe(false);
            expect(validators.validatePackingDuplicate(duplicate)).toBe(true);
            expect(validators.validatePackingDuplicate({...duplicate, formContext: undefined})).toBe(false);

            // Context is additive and only requested by a new caller. Existing
            // duplicate responses remain valid during a compatible release change.
            expect(validators.validatePackingDuplicate({...duplicate, selectedEvent: undefined})).toBe(true);
            expect(validators.validatePackingNewItem(item)).toBe(false);
            expect(validators.validatePackingCreateInput({title: 'New list', description: null, eventId: null,
                items: [item], defaultPermissions: duplicate.defaultPermissions})).toBe(false);
            expect(validators.validateBasicEntityMetadataPatch({title: ''})).toBe(false);
        }
    });

    it('correlates problem code, status, key and parameters and permits safe display of a newer error', () => {
        const problem = {type: 'about:blank', title: 'Conflict', detail: 'The item is full.', requestId: 'request-1',
            code: 'PACKING_ITEM_FULL', messageKey: 'api:errors.PACKING_ITEM_FULL', status: 409, params: {itemId}};
        expect(server.validateProblem(problem)).toBe(true);
        expect(browser.validateProblem(problem)).toBe(true);
        expect(server.validateProblem({...problem, status: 400})).toBe(false);
        expect(server.validateProblem({...problem, params: {}})).toBe(false);
        expect(browser.validateProblem({...problem, params: {itemId, malicious: 'extra'}})).toBe(false);
        expect(server.validateProblem({...problem, messageKey: 'api:errors.FORBIDDEN'})).toBe(false);
        for (const validators of [server, browser]) {
            for (const field of ['code', 'status', 'messageKey', 'params']) {
                expect(validators.validateProblem({...problem, [field]: null}), field).toBe(false);
            }
            expect(validators.validateProblem({...problem, code: 'UNKNOWN_ERROR'})).toBe(false);
            expect(validators.validateProblem({...problem, messageKey: 'api:errors.UNKNOWN_ERROR'})).toBe(false);
            expect(validators.validateProblem({...problem, params: {unexpected: true}})).toBe(false);
            expect(validators.validateProblem({...problem, fieldErrors: [{pointer: '/input', code: 'invalid'}]})).toBe(true);
        }
        const newer = {...problem, code: 'FUTURE_ERROR', messageKey: 'api:errors.FUTURE_ERROR', future: true};
        expect(browser.validateProblem(newer)).toBe(false);
        expect(browser.validateSafeProblemDetails(newer)).toBe(true);
        expect(browser.validateSafeProblemDetails({...newer, status: 200})).toBe(false);
    });

    it('validates every authored problem branch without accepting another code, status or parameter shape', function validatesEveryProblemBranch() {

        // Generated dispatch must preserve the full authored error inventory. The
        // current required parameters are item UUIDs; derive their field names
        // from the same manifest instead of copying an inventory of error codes.
        for (const contract of apiContract.problems) {
            const schema = contract.paramsSchema as FrontendContractsSchemaRequired;
            const params = Object.fromEntries((schema.required ?? []).map(name => [name, itemId]));
            const problem = {type: 'about:blank', title: 'Rejected', detail: 'Synthetic rejection', requestId: 'all-problems',
                code: contract.code, status: contract.status, messageKey: contract.messageKey, params};

            // Both standalone runtimes keep the same accept/reject boundary even
            // when the generator selects a unique code branch more efficiently.
            for (const validators of [server, browser]) {
                expect(validators.validateProblem(problem), contract.code).toBe(true);
                expect(validators.validateProblem({...problem, status: 200})).toBe(false);
            }
        }
    });

    it('enforces anonymous session privacy without requiring an active profile for an existing account', () => {
        const session = {kind: 'anonymous', deployment: {buildId: 'fixture', apiCompatibility}, context: 'opaque-context', csrfToken: 'opaque-csrf', locale: 'en',
            activeProfile: null, profiles: [], loginUrl: '/users/login', logoutUrl: null,
            shell: {version: 'test', imprintUrl: '/imprint', privacyPolicyUrl: '/privacy', localLoginEnabled: true,
                oidcEnabled: false, oidcName: 'Single sign-on'}};
        expect(server.validateSessionView(session)).toBe(true);
        expect(server.validateSessionView({...session, activeProfile: {id: listId, name: 'Unexpected'}})).toBe(false);
        expect(server.validateSessionView({...session, kind: 'account', logoutUrl: '/users/logout'})).toBe(true);
        expect(server.validateSessionView({...session, token: 'must-not-be-projected'})).toBe(false);
        expect(server.validateSessionView({...session, shell: {...session.shell, oidcClientSecret: 'must-not-be-projected'}})).toBe(false);
        expect(server.validateSessionView({...session, shell: {...session.shell, localLoginEnabled: 'true'}})).toBe(false);
    });

    it('derives business parameter validation while leaving precondition and session policy to transport', () => {
        expect(server.validateGetPackingMetadataParameters({path: {listId}, query: {}, header: {}})).toBe(true);
        expect(server.validateUpdatePackingMetadataParameters({path: {listId}, query: {}, header: {}})).toBe(true);
        expect(server.validateGetPackingListParameters({path: {listId: 'invalid'}, query: {}, header: {}})).toBe(false);
        expect(server.validateGetHelpPageParameters({path: {}, query: {doc: '../private'}, header: {}})).toBe(false);
        expect(server.validateGetHelpPageParameters({path: {}, query: {q: 'x'.repeat(101)}, header: {}})).toBe(false);
        expect(server.validateGetHelpPageParameters({path: {}, query: {q: ['a', 'b']}, header: {}})).toBe(false);
    });

    it('shares the authored comparison bound across requests and emitted field tokens', function sharedComparisonBound() {

        // Metadata has several independent field hashes, so its ordinary edit tag is longer
        // than a single resource digest. The read boundary must accept the tags it returns.
        const parameters = {path: {listId}, query: {}, header: {'If-None-Match': `"edit-${'a'.repeat(700)}"`}};
        expect(server.validateGetPackingMetadataParameters(parameters)).toBe(true);
        expect(server.validateGetPackingMetadataParameters({...parameters,
            header: {'If-None-Match': 'a'.repeat(4096)}})).toBe(true);
        expect(server.validateGetPackingMetadataParameters({...parameters,
            header: {'If-None-Match': 'a'.repeat(4097)}})).toBe(false);

        // Full metadata/settings baselines carry several hashes, so valid tokens
        // exceed the old request-only limit. Both standalone runtimes must admit
        // the same finite wire values without compiling schemas at runtime.
        const settingsToken = `"edit-${'a'.repeat(787)}"`;
        const largestFieldToken = `"edit-${'a'.repeat(4089)}"`;
        for (const validators of [server, browser]) {
            expect(validators.validateComparisonToken(settingsToken)).toBe(true);
            expect(validators.validateFieldComparisonToken(settingsToken)).toBe(true);
            expect(validators.validateComparisonToken(largestFieldToken)).toBe(true);
            expect(validators.validateFieldComparisonToken(largestFieldToken)).toBe(true);
            expect(validators.validateComparisonToken(`${largestFieldToken}a`)).toBe(false);
            expect(validators.validateFieldComparisonToken(`W/${settingsToken}`)).toBe(false);
            expect(validators.validateComparisonToken('')).toBe(false);
        }

        // Only the explicitly approved event no-op makes header presence
        // conditional. Real changed-event admission still invokes its controller
        // comparison; the generated business-parameter validator does not own it.
        const requiredHeader = operationContract('updatePackingMetadata').parameters.find(parameter => parameter.name === 'If-Match');
        const eventHeader = operationContract('changePackingEvent').parameters.find(parameter => parameter.name === 'If-Match');
        expect(requiredHeader?.required).toBe(true);
        expect(eventHeader?.required).toBe(false);

        // Event header admission is conditional on an actual change. No-op requests
        // ignore even malformed supplied evidence; the changed command validates it.
        expect(eventHeader?.schema).toEqual({type: 'string'});
    });

    it('accepts every native overview entity type and only explicit allowed filters', () => {
        const card = {id: listId, type: 'survey', title: 'Trip dates', description: null, url: `/survey/${listId}`,
            headerUrl: null, headerVersion: null, eventContext: null, visibility: 'default', overviewHidden: false,
            archived: false, inheritedArchived: false, capabilities: {archive: false, restore: false, duplicate: false, remove: false},
            children: null};
        const query = {collection: 'owner', region: 'main'};
        expect(server.validateGetOverviewParameters({path: {}, query, header: {}})).toBe(true);
        for (const type of ['activity', 'drivers', 'event', 'packing', 'survey'] as const) {
            for (const validators of [server, browser]) expect(validators.validateOverviewCard({...card, type})).toBe(true);
            expect(server.validateGetOverviewParameters({path: {}, query: {...query, type}, header: {}})).toBe(true);
            expect(server.validateSetOverviewVisibilityParameters({path: {entityType: type, entityId: listId}, query: {}, header: {}})).toBe(true);
        }
        expect(server.validateGetOverviewParameters({path: {}, query: {...query, type: 'all'}, header: {}})).toBe(true);
        expect(server.validateGetOverviewParameters({path: {}, query: {...query, type: 'private'}, header: {}})).toBe(false);
        expect(server.validateGetOverviewParameters({path: {}, query: {...query, profileId: listId}, header: {}})).toBe(false);
        expect(browser.validateOverviewCard({...card, type: 'private'})).toBe(false);
    });
});
