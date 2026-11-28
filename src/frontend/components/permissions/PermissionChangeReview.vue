<script setup lang="ts">
/**
 * Presents effective changes and the viewer's admitted retained records from the consequence report.
 * Event dates, dietary wording and finance values use their feature formatters. The caller owns confirmation
 * and may offer the report's source actions through the slot after supplying their actual qualified adapters.
 */
import type {PermissionChangeReviewProps} from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionReviewContributionActionContract} from '../../../types/shared/ApiSchemas';
import {computed, useId} from 'vue';
import {permissionAudiences} from '../../../common/generated/domainChoices';
import {sameUuid} from '../../../common/lib/uuid';
import {useFrontend} from '../../app/context';
import StatusNotice from '../feedback/StatusNotice.vue';
import PermissionContributionDetails from './PermissionContributionDetails.vue';
import PermissionReviewActions from './PermissionReviewActions.vue';

const props = defineProps<PermissionChangeReviewProps>();
const {messages} = useFrontend();
const heading = useId();
const entries = computed<Array<PermissionChangeReviewProps['report']['accessChanges'][number]
    | PermissionChangeReviewProps['report']['contributions'][number]>>(() => [...props.report.accessChanges, ...props.report.contributions]);

/** Show the qualified loss itself before the general disclosure and retention warnings. */
const pageLosses = computed(function qualifyPageLosses() {
    const losses = new Map<string, typeof entries.value[number]>();

    // A saved record can repeat the same page loss as its person's Access row. Warn once for that context.
    for (const entry of entries.value) {
        if (entry.pairs.some(({pair, before, proposed}) => pair.capability === 'resource.read' && pair.responsibility === 'use'
            && before.value === 'allow' && proposed.value !== 'allow')) {
            losses.set(JSON.stringify([entry.subjectName, entry.context.title, entry.context.resource]), entry);
        }
    }
    return [...losses.values()];
});

/** Keep each admitted person's concrete lost record actions in the primary warning. */
const recordLosses = computed(function collectRecordLosses() {

    // Gains and actions the person still has belong in the record's detailed comparison.
    return props.report.contributions.flatMap(function lostActions(entry) {

        // Emit the record once, with all its actual losses under the same person and page.
        const actions = entry.actions?.filter(action => action.before && !action.proposed) ?? [];
        return actions.length ? [{entry, actions}] : [];
    });
});

/** Group the changed settings in catalogue order without estimating an affected population. */
const audiences = computed(function collectAudienceChanges() {
    return permissionAudiences.flatMap(

        /** Include a heading only when this audience has an actual changed setting. */
        function changedAudience(audience) {
            const changes = props.report.audienceChanges?.filter(change => change.audience === audience) ?? [];
            return changes.length ? [{audience, changes}] : [];
        });
});

// Map the finite server vocabulary to user-facing text. Comparisons and storage identities stay off screen.
const sourceEffectLabels = {
    added: 'permissions.changeReview.sourceAdded',
    removed: 'permissions.changeReview.sourceRemoved',
    changed: 'permissions.changeReview.sourceChanged',
} as const;
const warningLabels = {
    'disclosure-limited': 'permissions.changeReview.limited',
    'remaining-contributions': 'permissions.changeReview.remaining',
    'no-current-controller': 'permissions.changeReview.noController',
    'registration-removal-finance': 'permissions.changeReview.registrationRemovalFinance',
} as const;
const recordActionLabels = {
    'registration-dates': 'permissions.changeReview.registrationDates',
    'registration-diet': 'permissions.changeReview.registrationDiet',
    'event-cancel-registration': 'event.registration.cancel',
    'packing-unassign': 'permissions.changeReview.leavePacking',
    'drivers-leave': 'permissions.changeReview.leaveRide',
    'drivers-remove-offer': 'permissions.changeReview.removeOffer',
    'activity-leave': 'permissions.changeReview.leaveActivity',
} as const;

/** Describe a change separately from a related action that already follows the Event's own rules. */
function recordActionOutcome(action: NormalizedPermissionReviewContributionActionContract): string {
    const {t} = messages.value;
    if (action.before !== action.proposed) return t(action.proposed ? 'permissions.changeReview.nowPossible' : 'permissions.changeReview.noLongerPossible');
    return t(action.proposed ? 'permissions.changeReview.stillPossible' : 'permissions.changeReview.alreadyClosed');
}

/** Keep admitted navigation for other affected pages. The current page already owns the review. */
function contextUrl(context: PermissionChangeReviewProps['report']['accessChanges'][number]['context']): string | undefined {
    const resource = context.resource;
    if (!context.mayOpen || !resource || resource.resourceType === props.currentResource?.resourceType
        && sameUuid(resource.resourceId, props.currentResource.resourceId)) return undefined;
    return props.presentation.openUrl(resource);
}
</script>

<template>
    <section class="mt-3 vstack gap-3" :aria-labelledby="heading" data-permission-consequence-review>
        <header>
            <h3 :id="heading" class="h5 mb-1">{{ messages.t('permissions.changeReview.heading') }}</h3>
            <p v-if="mixedPersonal" class="text-body-secondary mb-0">{{ messages.t('permissions.changeReview.mixedPersonal') }}</p>
            <p v-else-if="informational && !audiences.length" class="text-body-secondary mb-0">{{ messages.t('permissions.changeReview.pointInTime') }}</p>
        </header>
        <StatusNotice v-if="pageLosses.length || recordLosses.length" kind="danger" no-margin data-permission-review-loss>
            <h4 class="h6 mb-2">{{ messages.t('permissions.changeReview.lossHeading') }}</h4>
            <ul class="mb-0 ps-3">
                <li v-for="entry in pageLosses" :key="JSON.stringify([entry.subjectName, entry.context])">
                    {{ messages.t('permissions.changeReview.pageLoss', {name: entry.subjectName, page: entry.context.title}) }}
                </li>
                <li v-for="({entry, actions}, index) in recordLosses" :key="index">
                    {{ messages.t('permissions.changeReview.actionLoss', {name: entry.subjectName, page: entry.context.title}) }}
                    <ul class="ps-3 mb-0">
                        <li v-for="action in actions" :key="action.action">{{ messages.t(recordActionLabels[action.action]) }}</li>
                    </ul>
                </li>
            </ul>
        </StatusNotice>
        <StatusNotice v-if="report.warnings.length" kind="warning" no-margin>
            <ul class="mb-0 ps-3">
                <li v-for="warning in report.warnings" :key="warning">{{ messages.t(warningLabels[warning]) }}</li>
            </ul>
        </StatusNotice>
        <template v-if="audiences.length && audienceLabels">
            <div>
                <h4 class="h6 mb-1">{{ messages.t('permissions.changeReview.audienceHeading') }}</h4>
                <p class="text-body-secondary mb-1">{{ messages.t('permissions.changeReview.audienceEffects') }}</p>
                <p class="text-body-secondary mb-0">{{ messages.t('permissions.changeReview.audienceCommitments') }}</p>
            </div>
            <section v-for="{audience, changes} in audiences" :key="audience" class="card bg-dark border-secondary">
                <div class="card-body">
                    <h5 class="h6 mb-0">{{ audienceLabels.audiences[audience] }}</h5>
                    <PermissionReviewActions :changes="changes" :resource-type="audienceResourceType"
                        :effective-labels="effectiveLabels" :audience-values="audienceLabels.values" />
                </div>
            </section>
        </template>
        <p v-if="report.status === 'no-affected-contributions'" class="text-body-secondary mb-0">{{ messages.t('permissions.changeReview.none') }}</p>
        <p v-else-if="!audiences.length && report.status !== 'informational' && report.disclosure === 'limited'
            && !report.accessChanges.length && !report.contributions.length" class="text-body-secondary mb-0">
            {{ messages.t('permissions.changeReview.noneVisible') }}
        </p>

        <!-- Both lists carry the same viewer-qualified context and effective pairs. Only retained records have source content. -->
        <article v-for="(entry, index) in entries" :key="index" class="card bg-dark border-secondary">
            <div class="card-body vstack gap-2">
                <div class="d-flex flex-wrap align-items-start justify-content-between gap-2">
                    <div>
                        <h4 class="h6 mb-1 text-break">{{ entry.context.title }}</h4>
                        <p class="text-body-secondary small mb-0">{{ entry.subjectName }}</p>
                        <p v-if="entry.context.ownerName" class="text-body-secondary small mb-0">
                            {{ messages.t('permissions.changeReview.owner') }} {{ entry.context.ownerName }}
                        </p>
                    </div>
                    <a v-if="contextUrl(entry.context)" class="btn btn-outline-light btn-sm" :href="contextUrl(entry.context)"
                        :aria-label="messages.t('permissions.changeReview.openNamed', {title: entry.context.title})">{{ messages.t('overview.open') }}</a>
                </div>
                <p v-if="entry.context.description" class="small text-body-secondary text-break mb-0">{{ entry.context.description }}</p>
                <PermissionReviewActions :changes="entry.pairs" :effective-labels="effectiveLabels"
                    :resource-type="entry.context.mayOpen ? entry.context.resource?.resourceType : undefined" />

                <template v-if="'content' in entry">
                    <p v-if="entry.sourceEffect" class="fw-semibold mb-0">{{ messages.t(sourceEffectLabels[entry.sourceEffect]) }}</p>
                    <div v-if="entry.actions?.length" class="border rounded p-2">
                        <p class="fw-semibold mb-2">{{ messages.t('permissions.changeReview.recordStays') }}</p>
                        <dl class="mb-0">
                            <div v-for="action in entry.actions" :key="action.action" class="d-flex flex-wrap justify-content-between gap-2">
                                <dt class="fw-normal">{{ messages.t(recordActionLabels[action.action]) }}</dt>
                                <dd class="fw-semibold mb-0" :class="{'text-danger-emphasis': action.before && !action.proposed}">
                                    {{ recordActionOutcome(action) }}
                                </dd>
                            </div>
                        </dl>
                    </div>
                    <details v-if="entry.previousContent">
                        <summary>{{ messages.t('permissions.changeReview.current') }}</summary>
                        <PermissionContributionDetails :content="entry.previousContent" />
                    </details>
                    <PermissionContributionDetails :content="entry.content" />
                    <StatusNotice v-if="entry.warnings.length" kind="warning" no-margin>
                        <ul class="mb-0 ps-3">
                            <li v-for="warning in entry.warnings" :key="warning">{{ messages.t(warningLabels[warning]) }}</li>
                        </ul>
                    </StatusNotice>
                    <slot name="remedies" :options="entry.remedies" />
                </template>
            </div>
        </article>
    </section>
</template>
