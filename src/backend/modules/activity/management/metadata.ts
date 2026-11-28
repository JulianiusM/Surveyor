/** Finite normalized Activity root metadata over the existing property validator, date policy and sparse writer.
 * Current Session/actor and Event/sibling graph admission precede projected comparisons. Legacy adapters
 * consume this same normalizer; date changes retain complete saved-slot checks and conservative job invalidation. */
import type {ActivityPropertyPatch, PermissionActivityContext, PermissionActivityMetadataBaseline} from '../../../../types/server/ActivityTypes';
import type {ApiSessionAdmissionEvidence} from '../../../../types/server/ApiServerTypes';
import type {ApiCommandPreparation} from '../../../../types/shared/ApiTypes';
import Joi from 'joi';
import {APIError} from '../../lib/errors';
import {ApiProblem} from '../../api/errors';
import {comparisonToken, requireFieldComparison} from '../../api/transport';
import {validateCalendarDate} from '../../lib/calendar';
import {basicEntityPropertyRules} from '../../entity/properties';
import {permissionOperationAllowed} from '../../permissions/reading/reading';
import {applyActivityProperties} from '../participation/slots';
import {getActivityPlanById} from '../../database/services/activity/ActivityService';
import {withPermissionActivityAction} from './authority';
import {uuidKey} from '../../../../common/lib/uuid';

/** Preserve the existing Activity patch grammar, scalar coercion, aggregate diagnostic and empty-description clearing. */
export function normalizeActivityProperties(body: unknown): ActivityPropertyPatch {
    const date = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom(validateCalendarDate);
    const schema = Joi.object<ActivityPropertyPatch>({...basicEntityPropertyRules(), startDate: date, endDate: date})
        .min(1).unknown(false).required();
    const {error, value} = schema.validate(body, {abortEarly: false});
    if (error) throw new APIError(error.message, {}, 400);
    if (value.description === '') value.description = null;
    return value;
}

/** Project only actual currently editable values; title, containing description and paired dates have independent catalogue prerequisites. */
function baseline(context: PermissionActivityContext): PermissionActivityMetadataBaseline {
    const {plan, read, session} = context;
    const title = permissionOperationAllowed(read, 'resource.title.edit');
    const description = permissionOperationAllowed(read, 'resource.description.edit');
    const dates = permissionOperationAllowed(read, 'activity.dates.edit');
    if (!title && !description && !dates) throw new ApiProblem('FORBIDDEN');
    const values = {...(title ? {title: plan.title} : {}), ...(description ? {description: plan.description ?? null} : {}),
        ...(dates ? {startDate: plan.startDate, endDate: plan.endDate} : {})};
    return {values, editToken: comparisonToken('activity-meta', uuidKey(plan.id), session, values)};
}

/** Read a finite editor without parent/archive or roster disclosure through the original current Activity admission. */
export function readPermissionActivityMetadata(planId: string, admission: ApiSessionAdmissionEvidence): Promise<PermissionActivityMetadataBaseline> {
    return withPermissionActivityAction(planId, admission, async (_manager, context) => baseline(context));
}

/** Save a complete sparse patch atomically; every submitted field requires its own current grant and comparison before the existing writer. */
export function savePermissionActivityMetadata(planId: string, input: unknown, editToken: string | undefined,
    admission: ApiSessionAdmissionEvidence, prepare?: ApiCommandPreparation<PermissionActivityMetadataBaseline>): Promise<PermissionActivityMetadataBaseline> {
    const patch = normalizeActivityProperties(input);
    const prepareResult = prepare;
    return withPermissionActivityAction(planId, admission, async (manager, context) => {
        const current = baseline(context);
        if (Object.keys(patch).some(field => !Object.hasOwn(current.values, field))) throw new ApiProblem('FORBIDDEN');
        requireFieldComparison(editToken, current.editToken, Object.keys(patch));

        // The original feature checks the complete range/slots, invalidates existing generated work and performs its actual sparse write.
        await applyActivityProperties(context.plan.id, context.plan, patch, manager);
        const saved = await getActivityPlanById(context.plan.id, manager);
        if (!saved) throw new ApiProblem('NOT_FOUND');
        const result = baseline({...context, plan: saved});
        prepareResult?.(result);
        return result;
    });
}
