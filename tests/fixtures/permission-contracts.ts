/**
 * Compiles the permission subsystem's public declaration boundaries without starting a runtime test worker.
 * Assertions distinguish local settings, effective winners, operation availability, incomplete source results and
 * anonymous versus identified recipients.
 * Finite information/action capability typing is checked against real catalogue declarations and independent expected
 * subsets.
 * These are declaration witnesses under tsconfig.test.json, not effective-evaluation, SQL authorization or activation
 * evidence.
 */

import type {PermissionEffectiveValue, PermissionResourceType, PermissionEvaluationRequest, PermissionPolicyTarget, PermissionPairResult, PermissionOperationAvailability, PermissionSourceLoad, PermissionEvaluationResult, PermissionRecipient, PermissionReadCapabilityId, PermissionCapabilityDefinition} from '../../src/types/server/PermissionTypes';

// Included by tsconfig.test.json; these public declaration assertions never start a Vitest worker.
import {expectTypeOf} from 'vitest';
import {PERMISSION_CAPABILITIES} from '../../src/backend/modules/permissions/catalogue/catalogue';
import type {EntityType} from '../../src/types/shared/UtilityTypes';

import type {PermissionPolicyContractsPolicyValue, PermissionPolicyContractsStatus, PermissionPolicyContractsAccountKind, TestExpectedPermissionWinningValue, TestExpectedPermissionEffectiveValue, TestHistoricalPermissionReadCapabilityId, TestRejectedPermissionReadCapabilityId} from '../../src/types/tests/TestPermissionTypes';

expectTypeOf<PermissionResourceType>().toEqualTypeOf<EntityType>();
expectTypeOf<PermissionEvaluationRequest['localPolicy']>().toEqualTypeOf<PermissionPolicyTarget | undefined>();
expectTypeOf<PermissionPairResult['localSetting']>().toEqualTypeOf<PermissionPolicyContractsPolicyValue | null>();
expectTypeOf<PermissionPairResult>().not.toHaveProperty('localValue');
expectTypeOf<PermissionEffectiveValue>().toEqualTypeOf<TestExpectedPermissionEffectiveValue>();
expectTypeOf<PermissionPairResult['winningValue']>().toEqualTypeOf<TestExpectedPermissionWinningValue>();
expectTypeOf<PermissionOperationAvailability>().not.toHaveProperty('effectiveValue');
expectTypeOf<PermissionPairResult>().not.toHaveProperty('available');
expectTypeOf<Extract<PermissionSourceLoad, PermissionPolicyContractsStatus>>().not.toHaveProperty('facts');
expectTypeOf<Extract<PermissionEvaluationResult, PermissionPolicyContractsStatus>>().not.toHaveProperty('results');
expectTypeOf<Extract<PermissionRecipient, PermissionPolicyContractsAccountKind>['profileId']>().toEqualTypeOf<null>();
expectTypeOf<Exclude<PermissionRecipient, PermissionPolicyContractsAccountKind>['profileId']>().toEqualTypeOf<string>();

expectTypeOf<Extract<PermissionReadCapabilityId, TestHistoricalPermissionReadCapabilityId>>()
    .toEqualTypeOf<TestHistoricalPermissionReadCapabilityId>();
expectTypeOf<Extract<PermissionReadCapabilityId, TestRejectedPermissionReadCapabilityId>>().toBeNever();
expectTypeOf<Extract<string, PermissionReadCapabilityId>>().toBeNever();
expectTypeOf<typeof PERMISSION_CAPABILITIES['description.read']['kind']>()
    .toEqualTypeOf<Extract<PermissionCapabilityDefinition['kind'], 'information'>>();
expectTypeOf<typeof PERMISSION_CAPABILITIES['event.attachments.read']['kind']>()
    .toEqualTypeOf<Extract<PermissionCapabilityDefinition['kind'], 'information'>>();
expectTypeOf<typeof PERMISSION_CAPABILITIES['resource.read']['kind']>()
    .toEqualTypeOf<Extract<PermissionCapabilityDefinition['kind'], 'admission'>>();
