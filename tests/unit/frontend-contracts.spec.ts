/**
 * Exercises the generated v1 contract at actual browser transport, server decoding and bootstrap admission boundaries.
 * Real validators and feature adapters distinguish strict mutation/server-output schemas from additive browser read
 * projections, preserving authored field bounds, identities and known Problem correlations.
 * Controlled fetch/XHR delivery stops commands at external I/O while real serialization, lazy admission, cancellation,
 * middleware fencing and multipart file identity remain observable.
 * Small Express callback/response facades expose decoder/upload/private-binary behavior, and a private temporary file
 * supplies real bytes without starting an HTTP server or database. These fixtures grant no domain authority and
 * replace no business validator.
 */


import type {
    PackingListViewContract,
    ProfileMigrationPreviewContract,
    SessionViewContract,
} from '../../src/types/shared/ApiSchemas';
import type {TestUncheckedApiDispatch, FrontendContractsOnRequestRequest, FrontendContractsSchemaRequired} from '../../src/types/tests/TestFrontendTypes';
import type {TestValueConsumer} from '../../src/types/tests/TestTypes';

import type {Request, RequestHandler, Response} from 'express';
import { normalizeListMetadataPatch as normalizePackingMetadataPatch } from '../../src/backend/controller/entity/properties';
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
import {FrontendApi} from '../../src/frontend/app/transport/api';
import {decodeBootstrap} from '../../src/frontend/app/hydration/serializeBootstrap';
import {createMultipartForm} from '../../src/frontend/app/transport/transport';
import {InvalidInputError} from '../../src/frontend/app/transport/errors';
import {ObsoleteRequestError} from '../../src/frontend/app/transport/errors';
import {DriversApi} from '../../src/frontend/features/drivers/api';
import {PackingApi} from '../../src/frontend/features/packing/api';
import {SurveysApi} from '../../src/frontend/features/surveys/api';

import {
    decodeApiMultipartData, decodeApiMultipartImage, receiveApiUpload, sendStoredApiBinary,
    validateOperationRequest,
} from '../../src/backend/modules/api/transport';
import {apiContract, contractValidator, operationContract} from '../../src/backend/modules/api/contracts';

/**
 * Preload only the listed real input validators so cases can observe admission/delivery ordering
 * deterministically.
 */
beforeAll(() => prepareFrontendInputContracts([
    'loginIdentity',
    'setLocale',
    'getHelpPage',
    'updatePackingMetadata',
    'reviewResourceAssociation',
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

/**
 * Construct a complete controlled Packing read projection with one assigned item and explicit capability fields.
 * Use named public values and finite saved tokens without embedding persistence entities or account credentials.
 * Each call returns fresh input for real server/browser validators and compatible-response mutation cases.
 */
function packingView(): PackingListViewContract {
    return {entityType: 'packing', id: listId, title: 'Camp', description: null, headerUrl: null, headerVersion: null, orderToken: '"order"',
        currentEventId: null, currentEventUrl: null, archived: false, inheritedArchived: false,
        capabilities: {editTitle: true, editDescription: false, selfAssign: true, addItem: false, reorder: false, manageSettings: true},
        counters: {participants: 1, open: 0, empty: 0},
        items: [{id: itemId, title: 'Tent', description: null, position: 0, requiredByAll: false,
            maxAssignees: 1, assignedCount: 1, selfAssigned: true, assignees: [{name: 'A participant', assignmentId: null}], editToken: '"edit-aXRlbQ"',
            capabilities: {editTitle: false, editDescription: false, editCapacity: false, showTitleEdit: false,
                showCapacityEdit: false, editRequired: false, removeItem: false, removeAssignments: false}}]};
}

/**
 * Build the minimal controlled Express request for the actual Packing metadata decoder/schema boundary.
 * Supply the selected resource ID, caller-owned body, empty query/header evidence and JSON media-type recognition.
 * Return a request facade without HTTP routing, Session admission or persistence; production transport performs
 * normalization and validation.
 */
function packingMetadataRequest(body: unknown): Request {
    return {
        params: {listId}, query: {}, body,

        /**
         * Report absence for every requested header on this metadata-boundary fixture.
         * The case supplies business body/path input while leaving independent precondition and Session policy outside
         * this controlled request.
         * No browser header claim or real Express lookup is fabricated.
         */
        get() { return undefined; },

        /**
         * Recognize only application/json for this controlled metadata request.
         * Return the Express-style matching media type or false for other candidates.
         * The real operation decoder still owns body normalization and generated schema admission.
         */
        is(mediaType: string) { return mediaType === 'application/json' ? 'application/json' : false; },
    } as unknown as Request;
}

/** Exercise generated admission and compatibility through real browser/server adapters with controlled delivery. */
describe('generated v1 contract boundaries', () => {

    /** Compare valid workflow entry bootstrap with private, wrong-variant and foreign-message runtime payloads. */
    it('rejects extra private fields, wrong variants and foreign error keys at bootstrap admission', async () => {
        const session: SessionViewContract = {
            kind: 'account', context: 'workflow-context-12345678901234567890', csrfToken: 'workflow-csrf-12345678901234567890',
            deployment: {buildId: 'fixture', apiCompatibility}, locale: 'en',
            activeProfile: {id: listId, name: 'Fixture profile'}, profiles: [{id: listId, name: 'Fixture profile'}],
            loginUrl: '/users/login', logoutUrl: '/users/logout', shell: {version: 'fixture', imprintUrl: '/imprint',
                privacyPolicyUrl: '/privacy', localLoginEnabled: true, oidcEnabled: false, oidcName: 'Provider'},
        };
        const token = 'private-migration-token-1234567890';
        const preview: ProfileMigrationPreviewContract = {kind: 'preview', token,
            consequences: {status: 'limited', disclosure: 'limited', accessChanges: [], contributions: [],
                warnings: ['disclosure-limited'], prospectiveGroupIds: [], reviewToken: '"edit-unit-comparison"'},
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

    /** Compare generated method/path/operation inventory with the authored API manifest. */
    it('publishes the input contract of every authored operation', () => {
        expect(operationInputs.map(input => [input.method, input.path, input.operationId])).toEqual(
            apiContract.operations.map(operation => [operation.method, operation.path, operation.operationId]));
    });

    /** Bypass static dispatch typing for each declared HTTP method and require local refusal before fetch. */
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

    /** Contrast invalid logical/wire inputs with admitted case-insensitive headers and valid shell delivery. */
    it('validates shell input and actual serialized query/header values without changing valid dispatch', async () => {
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        let requests = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        await expect(transport.login({username: '', password: 'password'}, scope)).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.setLocale('', scope)).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {params: {query: {q: 'x'.repeat(501)}}})).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {params: {header: {'X-Surveyor-Locale': ''}}})).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {

            /**
             * Return a serialized query containing an unrequested prototype-like key despite an otherwise admitted
             * request.
             * This deliberate wire-level mutation exercises the actual transport's validation after its serializer has
             * run.
             * No request should reach the delivery sentinel, and this serializer performs no dispatch itself.
             */
            querySerializer: () => '__proto__=unrequested'})).rejects.toBeInstanceOf(InvalidInputError);
        expect(requests).toBe(0);

        // Header spelling is case-insensitive on the actual HTTP request.
        await expect(transport.client.GET('/help', {headers: {'x-surveyor-locale': 'de'}, params: {query: {q: 'camp'}}}))
            .rejects.toThrow('Dispatched');
        await expect(transport.login({username: 'owner', password: 'password'}, scope)).rejects.toThrow('Dispatched');
        expect(requests).toBe(2);
    });

    /** Serialize a different valid locale once and inspect those exact request bytes at the delivery boundary. */
    it('invokes the existing serializer once and validates its actual wire projection', async () => {
        let serialized = 0;

        /**
         * Read the actual serialized locale body at the fetch boundary, then stop without returning a server
         * response.
         */
        const transport = new FrontendApi(() => true, () => {}, async input => {
            const request = input as globalThis.Request;
            expect(await (request as globalThis.Request).text()).toBe('{"locale":"de"}');
            throw new Error('Dispatched');
        });
        await expect(transport.client.PUT('/locale', {body: {locale: 'en'},

            /**
             * Count this serialization and replace the admitted English locale input with valid German wire JSON.
             * Return the exact serialized body for the real client to validate and deliver once.
             * The external delivery sentinel independently reads those bytes and stops dispatch without contacting a
             * server.
             */
            bodySerializer: () => {
                serialized++;
                return JSON.stringify({locale: 'de'});
            }})).rejects.toThrow('Dispatched');
        expect(serialized).toBe(1);
    });

    /**
     * Supersede one actor and abort one request before lazy admission finishes, requiring zero delivery
     * attempts.
     */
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

    /**
     * Fail validator loading directly and after actor retirement to distinguish local loading failure from
     * obsolescence.
     */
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

            // Hold the next validator load so actor retirement precedes its eventual chunk failure.
            loader.mockImplementationOnce(() => new Promise((_resolve, failed) => { reject = failed; }));
            const read = transport.client.GET('/help', {params: {header: transport.headers(scope)}});
            current = false;
            reject(new TypeError('Late retired chunk failure'));
            await expect(read).rejects.toBeInstanceOf(ObsoleteRequestError);
            expect(requests).toBe(0);
        } finally { loader.mockRestore(); }
    });

    /**
     * Change destination, request identity or final headers through middleware and require refusal before
     * delivery.
     */
    it('binds final middleware to the declared API destination and original serialized Request', async () => {
        let requests = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        await expect(transport.client.GET('/help', {baseUrl: 'http://localhost/other'})).rejects.toBeInstanceOf(InvalidInputError);
        await expect(transport.client.GET('/help', {baseUrl: 'https://unrelated.invalid/api/v1'})).rejects.toBeInstanceOf(InvalidInputError);

        // A later middleware cannot replace a validated JSON body, or force the
        // guard to clone/read multipart proof streams to inspect a replacement.
        const replacement = {

            /**
             * Replace the serialized locale Request with a new body carrying an undeclared field.
             * Preserve the supplied request's other construction settings so the real final middleware fence observes
             * the replacement.
             * The case expects local invalid-input rejection before external delivery; this fixture deliberately
             * supplies no valid command.
             */
            onRequest({request}: FrontendContractsOnRequestRequest) {
                return new globalThis.Request(request, {body: JSON.stringify({locale: 'de', unexpected: true})});
            }};
        transport.client.use(replacement);
        await expect(transport.client.PUT('/locale', {body: {locale: 'de'}})).rejects.toBeInstanceOf(InvalidInputError);
        transport.client.eject(replacement);
        await expect(transport.client.GET('/help', {middleware: [{

            /**
             * Set an explicitly invalid empty locale header on the actual serialized Request in this per-call
             * middleware fixture.
             * Return no replacement object and let the real final admission guard inspect the mutated wire request.
             * The expected outcome is local refusal before the controlled fetch boundary.
             */
            onRequest({request}) {
                request.headers.set('X-Surveyor-Locale', '');
            }}]})).rejects.toBeInstanceOf(InvalidInputError);
        expect(requests).toBe(0);
    });

    /** Exercise actual transport validation for required metadata headers and optional association evidence. */
    it('validates metadata and context headers and optional Packing association review evidence', async () => {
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

        // A no-op may omit comparison evidence. Supplied evidence uses the emitted field-token format.
        const associationPath = '/access/{resourceType}/{resourceId}/association' as const;
        const associationParams = {path: {resourceType: 'packing' as const, resourceId: listId}};
        const unchanged = {eventId: null, expectedEventId: null};
        for (const editToken of ['', 'W/"edit-YQ"', `"edit-${'a'.repeat(4090)}"`]) {
            await expect(transport.client.POST(associationPath, {params: associationParams,
                body: {...unchanged, editToken}})).rejects.toBeInstanceOf(InvalidInputError);
        }
        expect(requests).toBe(0);
        for (const body of [unchanged, {...unchanged, eventId: itemId, editToken: '"edit-YQ"'}]) {
            await expect(transport.client.POST(associationPath, {params: associationParams, body})).rejects.toThrow('Dispatched');
        }
        expect(requests).toBe(2);
    });

    /**
     * Preserve original File identity and one serialization while rejecting forged/duplicate/missing multipart
     * input.
     */
    it('admits original multipart files once and rejects missing, forged and repeated parts before fetch or XHR', async () => {
        const scope = {context: 'captured-context', csrfToken: 'captured-csrf', epoch: 1, locale: 'en'};
        let requests = 0;
        let serialized = 0;
        const transport = new FrontendApi(() => true, () => {}, async () => { requests++; throw new Error('Dispatched'); });
        const image = new File(['original bytes'], 'header.png', {type: 'image/png'});
        const form = createMultipartForm(null, image);

        /**
         * Count invocation of the supplied multipart serializer and return the original controlled FormData object.
         * The actual client must admit its original File identity without reconstructing or consuming a replacement
         * upload.
         * No fetch/XHR dispatch occurs in this helper; the separate delivery sentinel records that boundary.
         */
        const serialize = () => { serialized++; return form; };
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: image.name}, bodySerializer: serialize})).rejects.toThrow('Dispatched');
        expect(serialized).toBe(1);
        expect(form.get('image')).toBe(image);
        const unknown = createMultipartForm(null, image);
        unknown.append('__proto__', 'unrequested');
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: image.name},

            /**
             * Return multipart data containing the original File plus an unrequested prototype-like field.
             * This invalid serialized projection must be refused locally by the actual transport despite its valid
             * logical body.
             * The callback neither removes the extra field nor fabricates a file-validation result.
             */
            bodySerializer: () => unknown})).rejects.toBeInstanceOf(InvalidInputError);
        const forged = new FormData(); forged.append('image', 'claimed.png');
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: 'claimed.png'},

            /**
             * Return multipart data whose image entry is text rather than an actual File.
             * The claimed filename intentionally resembles the logical body while lacking original upload evidence.
             * The real transport must reject this forged serializer result before external I/O.
             */
            bodySerializer: () => forged})).rejects.toBeInstanceOf(InvalidInputError);
        form.append('image', image);
        await expect(transport.client.PUT('/packing-lists/{listId}/header', {params: {path: {listId}, header: {...transport.headers(scope), 'If-Match': '"edit-YQ"'}},
            body: {image: image.name},

            /**
             * Return the original multipart form after the case has appended a duplicate image entry.
             * Keep both File values intact so the real serialized-body admission must reject the duplicate field.
             * The callback performs no normalization, upload or replacement of the independent invalid-input
             * expectation.
             */
            bodySerializer: () => form})).rejects.toBeInstanceOf(InvalidInputError);

        let xhr = 0;
        vi.stubGlobal('XMLHttpRequest',

            /**
             * Observe the real upload adapter reaching browser XHR construction after generated admission.
             * This controlled class exposes no network methods: construction counts delivery intent and rejects.
             * Invalid multipart input must fail before this sentinel is constructed at all.
             */
            class {

                /**
                 * Count the attempted upload delivery and stop at its first external browser-I/O boundary.
                 * Throw the same sentinel error without creating a connection, response or progress event.
                 * The enclosing assertions distinguish local invalid-input refusal from this admitted handoff.
                 */
                constructor() { xhr++; throw new Error('XHR constructed'); }
            });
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

    /** Send malformed and valid metadata through each actual feature adapter and count only admitted handoffs. */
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

            /**
             * Count one actual adapter handoff to the controlled external-delivery boundary and reject with the
             * sentinel error.
             * The enclosing case requires malformed inputs never to reach this callback while a valid command reaches
             * it once.
             * No network response, validator result or server mutation is simulated.
             */
            async function dispatched(): Promise<never> {
                requests++;
                throw new Error('Request dispatched');
            }
        }
    });

    /**
     * Compare actionable scalar/row diagnostics for list drafts, then admit valid commands to the fetch
     * sentinel.
     */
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

        // Creation inputs share the scalar limits but retain row-aware diagnostics and their own valid handoffs.
        const creation = {title: 'Weekend equipment', description: '', eventId: null, permissions: {policies: [], groups: []}};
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

    /**
     * Capture serialized native number-control strings and their original comparison token at the real adapter
     * handoff.
     */
    it('preserves raw inline Packing capacity strings at the actual generated command boundary', async () => {
        const sent: unknown[] = [];

        /**
         * Capture the actual serialized body and comparison header, then reject at the controlled delivery
         * boundary.
         */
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

    /**
     * Require the Survey adapter's actionable empty-combination rejection without invoking the delivery
     * callback.
     */
    it('rejects empty Survey combinations with the typed actionable error before delivery', async () => {
        const request = vi.fn(async () => new Response('{}'));
        const surveys = new SurveysApi(new FrontendApi(() => true, () => {}, request));
        const scope = {context: null, csrfToken: null, epoch: 0, locale: 'en'};
        const failure = await surveys.createSurvey({title: 'Survey', description: '', combinations: []}, null, scope).catch(error => error);
        expect(failure).toBeInstanceOf(InvalidInputError);
        expect(failure).toMatchObject({messageKey: 'survey.combinationsRequired'});
        expect(request).not.toHaveBeenCalled();
    });

    /**
     * Decode controlled multipart metadata/file descriptors before applying each operation's generated strict
     * form.
     */
    it('retains generated multipart validation after decoding actual upload metadata', () => {
        const data = {title: 'Camp', startDate: '2027-06-01', endDate: '2027-06-03',
            permissions: {policies: [], groups: []}};
        const file = {originalname: 'camp.png'} as Express.Multer.File;
        const req = {params: {}, query: {}, body: {data: JSON.stringify(data)},

            /**
             * Report no explicit request header for this controlled Express transport fixture.
             * The surrounding case supplies its actual media type or negotiated language through separate fixture
             * methods.
             * This callback performs no request mutation, authentication or header normalization.
             */
            get() { return undefined; },

            /**
             * Report multipart/form-data for this controlled decoded-upload request.
             * The real metadata/image decoder and operation schema still validate supplied fields and actual file
             * evidence.
             * This method supplies only Express media-type observation and never certifies an upload.
             */
            is() { return 'multipart/form-data'; }} as unknown as Request;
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

    /**
     * Observe asynchronous uploader completion and distinguish safe size versus unexpected parser/filesystem
     * errors.
     */
    it('waits for the selected uploader and bounds parser diagnostics', async () => {
        const req = {} as Request;
        const res = {} as Response;

        /**
         * Receive the exact controlled request/response from the actual upload adapter and assert their identity.
         * Complete the existing middleware callback asynchronously after attaching one controlled uploaded-file
         * descriptor.
         * This tests callback ordering without opening multipart streams, substituting generated admission or writing
         * uploaded data.
         */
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

            /**
             * Deliver the enclosing controlled parser/filesystem error through the upload middleware's next callback.
             * The actual adapter must classify and bound that failure without exposing private details.
             * No file, success result or HTTP response is supplied by this sentinel.
             */
            const rejected: RequestHandler = (_request, _response, next) => next(error);
            const failure = await receiveApiUpload(req, res, rejected).catch(error => error);
            expect(failure).toMatchObject({code: expected});
            expect(failure).not.toHaveProperty('message', 'Private upload path');
        }
    });

    /**
     * Check five declared media types and one actual Event-header byte delivery, including missing/escaping
     * references.
     */
    it('delivers each admitted header through the same private binary boundary and confines stored references', async () => {
        const directory = await mkdtemp(path.join(tmpdir(), 'surveyor-api-transport-'));
        const file = path.join(directory, 'header.png');
        const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]);
        const req = {

            /**
             * Report no explicit request header for this controlled Express transport fixture.
             * The surrounding case supplies its actual media type or negotiated language through separate fixture methods.
             * This callback performs no request mutation, authentication or header normalization.
             */
            get() { return undefined; },

            /**
             * Return the controlled German accepted-language list to the actual private-binary response adapter.
             * Explicit locale headers are absent through this request's separate get callback.
             * Shared production locale negotiation chooses the response language; this fixture opens no HTTP connection.
             */
            acceptsLanguages() { return ['de']; },
            apiActor: {context: 'captured-context'}} as unknown as Request;
        const result = {headers: {} as Record<string, string>, vary: [] as string[], status: 0, type: '', body: null as Buffer | null};
        const res = {

            /**
             * Record the exact response header name/value selected by production binary delivery.
             * Return this same controlled response facade to retain Express chaining.
             * The method sends no bytes and invents no cache, locale or actor-context policy.
             */
            set(name: string, value: string) { result.headers[name] = value; return this; },

            /**
             * Record one Vary field selected by production binary delivery in call order.
             * Return this response facade so the actual adapter can continue its ordinary chain.
             * Assertions inspect the recorded fields rather than a second implementation of header merging.
             */
            vary(name: string) { result.vary.push(name); return this; },

            /**
             * Record the status selected by the actual binary response adapter.
             * Return this controlled response object for Express chaining without ending a network response.
             * The method supplies no independent admission or missing-file classification.
             */
            status(value: number) { result.status = value; return this; },

            /**
             * Record the media type selected by production binary delivery.
             * Return this controlled response facade without transforming the supplied value or file bytes.
             * The operation contract and real adapter remain responsible for binary response selection.
             */
            type(value: string) { result.type = value; return this; },

            /**
             * Capture the actual Buffer handed to this controlled response by production binary delivery.
             * Return the same response facade and leave the Buffer unchanged for exact-byte assertions.
             * No network transmission or replacement file read is performed by this observer.
             */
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

    /** Normalize a copied HTTP metadata body and reject malformed shapes without running a persistence command. */
    it('normalizes metadata at its HTTP boundary and rejects malformed patches before a typed command can run', () => {
        const submitted = {title: '  Trimmed title  ', description: ''};
        const req = packingMetadataRequest(submitted);
        validateOperationRequest(req, 'updatePackingMetadata', normalizePackingMetadataPatch);
        expect(req.body).toEqual({title: 'Trimmed title', description: null});
        expect(submitted).toEqual({title: '  Trimmed title  ', description: ''});

        // Exercise malformed HTTP body shapes against the actual decoder and
        // generated request schema before any typed command can reach persistence.
        const invalidBodies = [{}, {description: undefined}, {title: null}, {title: false}, {title: '   '},
        {description: false}, {ownerId: itemId}, {title: 'Must not save', description: 'x'.repeat(16001)}];
        for (const body of invalidBodies) {
            expect(() => validateOperationRequest(packingMetadataRequest(body), 'updatePackingMetadata', normalizePackingMetadataPatch))
                .toThrow(expect.objectContaining({code: 'VALIDATION_FAILED', status: 400}));
        }
    });

    /**
     * Compare complete registration/name boundaries by Unicode code points in both generated standalone
     * runtimes.
     */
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

    /**
     * Contrast standalone recovery schema admission with separately bounded registration and guest lookup
     * fields.
     */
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

    /**
     * Exercise primary/confirmation Unicode and byte limits separately while retaining login compatibility and
     * type closure.
     */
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

    /** Admit the nullable item field and declared entry variants while rejecting an extra field on render. */
    it('validates nullable new-item descriptions and closed page-entry outcomes', () => {
        const item = {title: 'Tent', maxAssignees: 1, requiredByAll: false, description: null};
        expect(server.validatePackingNewItem(item)).toBe(true);
        expect(server.validatePageEntryOutcome({kind: 'denied', status: 400, messageKey: 'packing.eventRegistrationRequired'})).toBe(true);
        expect(server.validatePageEntryOutcome({kind: 'redirect', url: '/users/login', notice: null})).toBe(true);
        expect(server.validatePageEntryOutcome({kind: 'render', url: '/unrequested'})).toBe(false);
    });

    /**
     * Add top-level and nested read fields to one valid projection to compare strict server and additive
     * browser policy.
     */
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

    /**
     * Compare valid sparse edits with malformed/extra fields and require validators to leave rejected input
     * intact.
     */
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

    /**
     * Compare nested input/read uses of shared definitions and their distinct extra-field and description
     * bounds.
     */
    it('keeps reused nested multipart inputs strict while accepting nested additive response fields', () => {
        const permissions = {policies: [], groups: []};
        const data = {title: 'Packing', description: null, eventId: null, permissions,
            items: [{title: 'Tent', description: null, maxAssignees: 1, requiredByAll: false}]};
        expect(browser.validatePackingCreateForm({data, image: 'tent.png'})).toBe(true);
        const longText = 'x'.repeat(20000);
        expect(server.validatePackingCreateForm({data: {...data, description: longText, items: [{...data.items[0], description: longText}]}})).toBe(true);
        expect(server.validatePackingItemPatch({description: longText})).toBe(true);
        expect(server.validateBasicEntityMetadataPatch({description: longText})).toBe(false);
        expect(browser.validatePackingCreateForm({data: {...data, ownerId: listId}})).toBe(false);
        expect(browser.validatePackingCreateForm({data: {...data, permissions: {...permissions, future: 1}}})).toBe(false);

        // The normalized starter shares policy fields with writes while the browser read is additive.
        const context = {resourceType: 'packing', completeness: 'complete', policies: [], pairs: [], unresolved: [],
            mandatoryPairs: [], optionalPairs: [], future: 1};
        expect(browser.validateNormalizedPermissionCreationContext(context)).toBe(true);
        expect(server.validateNormalizedPermissionCreationContext(context)).toBe(false);
    });

    /**
     * Vary legacy capacity and optional capability fields independently from required identity/title and
     * boolean types.
     */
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

    /**
     * Compare permissive native edit drafts with positive integer new-item admission without asserting database
     * coercion.
     */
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

    /**
     * Distinguish cleared saved-item edit/duplicate values from required new-item/root metadata and form
     * context.
     */
    it('retains native cleared item titles in edits and duplicate reads while creation and root metadata stay required', () => {
        const item = {title: '', description: null, maxAssignees: 1, requiredByAll: false};
        const duplicate = {title: '', description: null, eventId: null, items: [item],
            formContext: {resourceType: 'packing', completeness: 'complete', policies: [], pairs: [], unresolved: [],
                mandatoryPairs: [], optionalPairs: []}, selectedEvent: null};
        for (const validators of [server, browser]) {
            expect(validators.validatePackingItemPatch({title: ''})).toBe(true);
            expect(validators.validatePackingItemPatch({title: null})).toBe(false);
            expect(validators.validatePackingItemPatch({title: 'x'.repeat(256)})).toBe(false);
            expect(validators.validateNormalizedPackingDuplicate(duplicate)).toBe(true);
            expect(validators.validateNormalizedPackingDuplicate({...duplicate, formContext: undefined})).toBe(false);

            // Context is additive and only requested by a new caller. Existing
            // duplicate responses remain valid during a compatible release change.
            expect(validators.validateNormalizedPackingDuplicate({...duplicate, selectedEvent: undefined})).toBe(true);
            expect(validators.validatePackingNewItem(item)).toBe(false);
            expect(validators.validateNormalizedPackingCreateInput({title: 'New list', description: null, eventId: null,
                items: [item], permissions: {policies: [], groups: []}})).toBe(false);
            expect(validators.validateBasicEntityMetadataPatch({title: ''})).toBe(false);
        }
    });

    /**
     * Corrupt known Problem correlations, then distinguish strict known-code admission from safe newer-error
     * display.
     */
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

    it('validates every authored problem branch without accepting another code, status or parameter shape',

        /**
         * Exercise each actual manifest Problem branch in both generated standalone validator runtimes.
         * Provide its required parameter names with independent UUID fixture values and require its declared status
         * while rejecting status200.
         * This checks generated dispatch against the authored inventory without copying an error-code registry or
         * substituting validator output.
         */
        function validatesEveryProblemBranch() {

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

    /** Vary anonymous/account Session shape and private shell fields at the generated schema boundary. */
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

    /**
     * Validate business path/query fields independently of transport-owned comparison and Session header
     * policy.
     */
    it('derives business parameter validation while leaving precondition and session policy to transport', () => {
        expect(server.validateGetPackingMetadataParameters({path: {listId}, query: {}, header: {}})).toBe(true);
        expect(server.validateUpdatePackingMetadataParameters({path: {listId}, query: {}, header: {}})).toBe(true);
        expect(server.validateGetPackingListParameters({path: {listId: 'invalid'}, query: {}, header: {}})).toBe(false);
        expect(server.validateGetHelpPageParameters({path: {}, query: {doc: '../private'}, header: {}})).toBe(false);
        expect(server.validateGetHelpPageParameters({path: {}, query: {q: 'x'.repeat(101)}, header: {}})).toBe(false);
        expect(server.validateGetHelpPageParameters({path: {}, query: {q: ['a', 'b']}, header: {}})).toBe(false);
    });

    it('shares the authored comparison bound across requests and emitted field tokens',

        /**
         * Compare ordinary and field comparison-token admission against the shared authored maximum in both runtimes.
         * Use valid long edit tokens, exact boundary values and malformed/weak forms. Verify both runtimes accept
         * an omitted association token and enforce the same bound when a draft includes one.
         */
        function sharedComparisonBound() {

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
            const association = {eventId: null, expectedEventId: null};
            const changedAssociation = {eventId: itemId, expectedEventId: null};
            for (const validators of [server, browser]) {
                expect(validators.validateComparisonToken(settingsToken)).toBe(true);
                expect(validators.validateFieldComparisonToken(settingsToken)).toBe(true);
                expect(validators.validateComparisonToken(largestFieldToken)).toBe(true);
                expect(validators.validateFieldComparisonToken(largestFieldToken)).toBe(true);
                expect(validators.validateComparisonToken(`${largestFieldToken}a`)).toBe(false);
                expect(validators.validateFieldComparisonToken(`W/${settingsToken}`)).toBe(false);
                expect(validators.validateComparisonToken('')).toBe(false);
                expect(validators.validateNormalizedPermissionAssociationChange(association)).toBe(true);
                expect(validators.validateNormalizedPermissionAssociationChange({...changedAssociation, editToken: largestFieldToken})).toBe(true);
                expect(validators.validateNormalizedPermissionAssociationChange({...association, editToken: `${largestFieldToken}a`})).toBe(false);
                expect(validators.validateNormalizedPermissionAssociationChange({...association, editToken: ''})).toBe(false);
            }

            // Metadata retains If-Match. Association review and confirmation carry evidence in their bodies.
            const requiredHeader = operationContract('updatePackingMetadata').parameters.find(parameter => parameter.name === 'If-Match');
            expect(requiredHeader?.required).toBe(true);
            for (const operation of ['reviewResourceAssociation', 'saveResourceAssociation'] as const) {
                expect(operationContract(operation).parameters.some(parameter => parameter.name === 'If-Match')).toBe(false);
            }
        });

    /**
     * Compare all native card/filter/visibility entity kinds while rejecting private filters and unsupported
     * types.
     */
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
