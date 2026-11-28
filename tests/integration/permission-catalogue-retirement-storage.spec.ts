/** Verifies retired catalogue evidence through the real stored-policy reader and sparse writer. */

import type {PermissionHistoricalDecision, PermissionPreparedRequest} from '../../src/types/server/PermissionTypes';
import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, expect, it, vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';
import {Event} from '../../src/backend/modules/database/entities/event/Event';
import {PermissionAudiencePolicy} from '../../src/backend/modules/database/entities/permissions/PermissionAudiencePolicy';
import {withLockedPermissionWrite} from '../../src/backend/modules/database/services/permissions/EntityAdminService';
import {permissionPreparedColumns} from '../../src/backend/modules/database/services/permissions/PermissionStorageService';
import {compilePermissionPolicy} from '../../src/backend/modules/permissions/evaluation/compilation';
import {getPreparedPermissionsOnManager} from '../../src/backend/modules/permissions/evaluation/evaluator';
import {writePermissionDecisions} from '../../src/backend/modules/permissions/management/policies';
import {persistIntegrationProfile} from '../keywords/coreDomainKeywords';
import {closeIntegrationDatabase, initializeIntegrationDatabase, withIntegrationDatabaseFixture} from '../support/database';

// The isolated file changes only declarations. The datasource, repositories, compiler and writers remain real.
vi.mock('../../src/backend/modules/permissions/catalogue/catalogue', async importOriginal => {
    const {retirementCatalogueFixture} = await import('../fixtures/permissionCatalogueRetirement.js');
    return retirementCatalogueFixture(await importOriginal<typeof import('../../src/backend/modules/permissions/catalogue/catalogue')>());
});

beforeAll(async () => { await withIntegrationDatabaseFixture(initializeIntegrationDatabase)(); }, 300_000);
afterAll(closeIntegrationDatabase);

/** Keep historical canonical cells and their bytes across a real read and an unrelated sparse policy edit. */
it('preserves retired cells in production policy storage without granting their authority', withIntegrationDatabaseFixture(async function retainedCells() {
    const owner = await persistIntegrationProfile();
    const event = await AppDataSource.getRepository(Event).save({
        id: randomUUID(), owner: {id: owner.id}, title: 'Retirement storage', startDate: '2027-06-01', endDate: '2027-06-03',
    });
    const resource = {resourceType: 'event', resourceId: event.id} as const;
    const source = {...resource, audience: 'everyone'} as const;
    const policies = AppDataSource.getRepository(PermissionAudiencePolicy);

    // Store an independent historical Allow alongside live Read and a retired Event Deny.
    const historical: PermissionHistoricalDecision[] = [
        {capability: 'resource.read', responsibility: 'use', value: 'allow'},
        {capability: 'event.attachments.read', responsibility: 'pass', value: 'deny'},
        {capability: 'retired.earlier.read', responsibility: 'historical', value: 'allow'},
    ];
    await policies.insert({...source, policyData: permissionPreparedColumns(compilePermissionPolicy('event', historical))});
    const original = await policies.findOneByOrFail(source);
    const request: PermissionPreparedRequest = {resource, recipient: {accountKind: 'anonymous', profileId: null}, context: 'ordinary'};
    const before = await AppDataSource.transaction(manager => getPreparedPermissionsOnManager(manager, request));

    // Only live Read contributes to the result. The actual source read preserves the entire physical policy.
    expect(before).toMatchObject({status: 'complete', policy: {allowed: [1], explicitDeny: []}});
    expect(await policies.findOneByOrFail(source)).toEqual(original);
    expect(original.policyData.canonical.cells).toEqual(historical.map(({capability, responsibility, value}) => [capability, responsibility, value]));
    expect(original.policyData.allow.at(125)).toBe(2);
    expect(original.policyData.deny.at(22)).toBe(128);

    // The usual locked sparse writer persists description Read without erasing the historical cells or their vectors.
    await withLockedPermissionWrite(resource, [], manager => writePermissionDecisions(manager, resource,
        {kind: 'audience', audience: 'everyone'}, [{capability: 'description.read', responsibility: 'use', value: 'allow'}]));
    const edited = await policies.findOneByOrFail(source);
    expect(edited.id).toBe(original.id);
    expect(edited.policyData.canonical.cells).toEqual([
        ['resource.read', 'use', 'allow'], ['description.read', 'use', 'allow'],
        ['event.attachments.read', 'pass', 'deny'], ['retired.earlier.read', 'historical', 'allow'],
    ]);
    const expectedAllow = Buffer.from(original.policyData.allow);
    expectedAllow[0] = 17;
    expect(edited.policyData.allow).toEqual(expectedAllow);
    expect(edited.policyData.deny).toEqual(original.policyData.deny);
    const after = await AppDataSource.transaction(manager => getPreparedPermissionsOnManager(manager, request));
    expect(after).toMatchObject({status: 'complete', policy: {allowed: [17], explicitDeny: []}});
}));
