// Included by tsconfig.test.json; these public declaration assertions never start a Vitest worker.
import {expectTypeOf} from 'vitest';
import {PERMISSION_CAPABILITIES} from '../../src/backend/modules/permissions/catalogue';
import type {EntityType} from '../../src/types/UtilTypes';
import type {PermissionResourceType, PermissionEvaluationRequest, PermissionPolicyTarget, PermissionPairResult, PermissionEffectiveValue, PermissionOperationAvailability, PermissionSourceLoad, PermissionEvaluationResult, PermissionRecipient, PermissionReadCapabilityId, PermissionCapabilityDefinition} from '../../src/types/PermissionPolicyTypes';
import type {PermissionPolicyContractsPolicyValue, PermissionPolicyContractsStatus, PermissionPolicyContractsAccountKind, TestExpectedPermissionEffectiveValue, TestExpectedPermissionWinningValue, TestHistoricalPermissionReadCapabilityId, TestRejectedPermissionReadCapabilityId} from '../../src/types/TestPermissionTypes';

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
    .toEqualTypeOf<Extract<PermissionCapabilityDefinition['kind'], 'action'>>();
expectTypeOf<typeof PERMISSION_CAPABILITIES['event.admin.access']['kind']>()
    .toEqualTypeOf<Extract<PermissionCapabilityDefinition['kind'], 'admission'>>();
