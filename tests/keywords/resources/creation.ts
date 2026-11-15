/**
 * Owns real versioned resource creation from existing historical form-shaped E2E inputs and subsequent integrated browser loading checks.
 * Translate feature fields and explicit audience overrides against the actual create-context catalogue/defaults, submit multipart API data and retain the returned saved identity/path/title.
 * The loading assertion waits for actual document success and frontend hydration. This owner loads no ORM fixture connection and supplies no retired document POST or synthetic successful bootstrap.
 */

import type {EntityCreationContextContract} from '../../../src/types/shared/ApiSchemas';
import type {TestIdentifierRow} from '../../../src/types/tests/TestTypes';
import type {CreatedResource, E2ECreateCase, E2ECreateForm} from '../../../src/types/tests/TestDomainTypes';
import {expect, type APIRequestContext, type Page} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {waitForFrontendHydration} from '../frontendDynamicKeywords';
import {commandHeadersForE2E} from '../transport/http';

/**
 * Translate the supplied historical native-form fixture into its real versioned creation command and return the saved resource handle.
 * Select the actual collection, read current creation defaults/catalogue for non-Survey families, override only explicitly supplied audiences and adapt feature-specific indexed/serialized fields.
 * Submit one multipart data command with current actor evidence and require its 201 identifier. This does not submit a retired document POST, invent permission bits or bypass production creation admission.
 */
export async function createResourceViaForm(request: APIRequestContext, testCase: E2ECreateCase<E2ECreateForm>): Promise<CreatedResource> {

    // Historical fixture factories describe user inputs. Serialize them through
    // the current production command, including its actual permission catalog,
    // instead of keeping retired document POST adapters alive for test setup.
    const form = testCase.form as unknown as Record<string, unknown>;
    const url = new URL(testCase.createPath, 'http://fixture.test');
    const family = url.pathname.split('/')[1]!;
    const collections: Record<string, string> = {packing: 'packing-lists', drivers: 'drivers-lists',
        activity: 'activity-plans', survey: 'surveys', event: 'events'};
    const collection = collections[family];
    if (!collection) throw new Error(`Unsupported fixture family: ${family}`);
    const fields: Record<string, unknown> = {title: form.title, description: form.description ?? ''};

    // Survey retains its indexed combination adapter; other feature families obtain the actual creation catalogue/defaults.
    if (family === 'survey') {
        fields.combinations = Object.keys(form).filter(key => /^combinations\[\d+\]\[weekday\]$/u.test(key))
            .map(key => ({weekday: form[key], nthWeek: form[key.replace('[weekday]', '[week]')]}));
    } else {
        const contextResponse = await request.get(`/api/v1/${collection}/create-context`, {
            headers: await commandHeadersForE2E(request),
        });
        expect(contextResponse.status(), await contextResponse.text()).toBe(200);
        const context = await contextResponse.json() as EntityCreationContextContract;

        // Omitted audiences retain the admitted context defaults; only explicit historical checkbox fields replace a mask.
        const defaults = {...context.defaults};
        for (const audience of Object.keys(defaults) as Array<keyof typeof defaults>) {
            const keys = Object.keys(form).filter(key => key.startsWith(`defaultPerms[${audience}][`));
            if (keys.length) defaults[audience] = keys.reduce(

                /**
                 * Resolve this explicit historical checkbox key through the actual admitted permission catalogue.
                 * Combine its known bit with the accumulated audience mask, rejecting unknown fixture vocabulary before creation.
                 * Context defaults remain intact for audiences with no submitted override; this callback supplies no permission evaluator.
                 */
                (mask, key) => {

                    // Actual context entries own bit allocation; a miss must never silently become an empty grant.
                    const permission = context.permissions.find(candidate => candidate.key === form[key]);
                    if (!permission) throw new Error(`Unknown fixture permission: ${String(form[key])}`);
                    return mask | permission.bit;
                }, 0);
        }
        fields.defaultPermissions = defaults;
        if (family !== 'event') fields.eventId = form.eventId || form.event_id || url.searchParams.get('eventId') || null;
        if (family === 'packing') fields.items = JSON.parse(String(form.items));
        if (family === 'activity') {

            // Historical fixtures group slots by civil day and call order `pos`.
            // The authored command carries a flat, closed slot shape instead.
            const groups = JSON.parse(String(form.slots)) as Record<string, Array<Record<string, unknown>>>;
            const slots = Object.entries(groups).flatMap(([day, entries]) => entries.map((slot, index) => ({
                id: slot.id ?? randomUUID(), day: slot.day ?? day, position: slot.pos ?? index,
                title: slot.title, description: slot.description ?? '', startTime: slot.startTime ?? null,
                endTime: slot.endTime ?? null, maxAssignees: slot.maxAssignees ?? 1,
            })));
            Object.assign(fields, {startDate: form.startDate, endDate: form.endDate, slots});
        }

        // Native Event controls carry lexical values and checked on/true spelling into the existing canonical request adapter.
        if (family === 'event') {
            for (const key of ['startDate', 'endDate', 'location', 'bindingDeadline', 'deadlineTz', 'maxParticipants'])
                if (form[key] !== undefined) fields[key] = form[key];
            for (const key of ['requireDietaryInfo', 'allowDietComment', 'allowRegDateUpdatesAfterDeadline',
                'allowRegCancelationAfterDeadline', 'allowRegDietUpdateAfterDeadline']) fields[key] = form[key] === 'on' || form[key] === true;
        }
    }

    // Send one actual multipart creation and keep only its returned persisted handle after a successful receipt.
    const response = await request.post(`/api/v1/${collection}`, {headers: await commandHeadersForE2E(request),
        multipart: {data: JSON.stringify(fields)}});
    expect(response.status(), await response.text()).toBe(201);
    const {id} = await response.json() as TestIdentifierRow;
    expect(id, `${testCase.title} should have a persisted resource id`).toBeTruthy();
    return {title: testCase.title, path: `/${family}/${id}`, id};
}

/**
 * Navigate the supplied Playwright page to the actual created resource in English and require a successful document response.
 * Wait for the real frontend hydration marker, then require every caller-supplied expected string in main content.
 * This checks integrated saved-field delivery without manufacturing initial bootstrap state or repeating creation.
 */
export async function expectCreatedResourceLoaded(page: Page, resource: CreatedResource, expectedTexts: string[]): Promise<void> {

    // The canonical document initially carries a loading skeleton. A useful
    // system canary proves that the integrated client loaded persisted fields.
    const response = await page.goto(resource.path + '?locale=en');
    expect(response?.status(), `${resource.title} should load successfully`).toBe(200);
    await waitForFrontendHydration(page);
    for (const expected of expectedTexts) await expect(page.locator('main')).toContainText(expected);
}
