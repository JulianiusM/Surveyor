<script setup lang="ts">
/**
 * Presents effective changes and the viewer's admitted retained records from the consequence report.
 * Event dates, dietary wording and finance values use their feature formatters. The caller owns confirmation
 * and may offer the report's source actions through the slot after supplying their actual qualified adapters.
 */
import type {PermissionChangeReviewProps} from '../../../types/browser/FrontendPermissionTypes';
import {computed} from 'vue';
import {permissionAudiences} from '../../../common/generated/domainChoices';
import {useFrontend} from '../../app/context';
import PermissionCapabilityText from './PermissionCapabilityText.vue';
import PermissionContributionDetails from './PermissionContributionDetails.vue';

const props = defineProps<PermissionChangeReviewProps>();
const {messages} = useFrontend();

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
</script>

<template>
    <section class="mt-3" data-permission-consequence-review>
        <h3>{{ messages.t('permissions.changeReview.heading') }}</h3>
        <p v-if="mixedPersonal">{{ messages.t('permissions.changeReview.mixedPersonal') }}</p>
        <p v-else-if="informational && !audiences.length">{{ messages.t('permissions.changeReview.pointInTime') }}</p>
        <template v-if="audiences.length && audienceLabels">
            <h4>{{ messages.t('permissions.changeReview.audienceHeading') }}</h4>
            <p>{{ messages.t('permissions.changeReview.audienceEffects') }}</p>
            <p>{{ messages.t('permissions.changeReview.audienceCommitments') }}</p>
            <section v-for="{audience, changes} in audiences" :key="audience" class="mb-3">
                <h5>{{ audienceLabels.audiences[audience] }}</h5>
                <ul class="mb-0">
                    <li v-for="change in changes" :key="`${change.pair.capability}:${change.pair.responsibility}`">
                        <PermissionCapabilityText :capability="change.pair.capability" :resource-type="audienceResourceType"
                            :responsibility-label="responsibilityLabels[change.pair.responsibility]" />
                        <div>{{ messages.t('permissions.changeReview.audienceValue', {
                            before: audienceLabels.values[change.before], proposed: audienceLabels.values[change.proposed],
                        }) }}</div>
                    </li>
                </ul>
            </section>
        </template>
        <p v-if="report.status === 'no-affected-contributions'">{{ messages.t('permissions.changeReview.none') }}</p>
        <p v-else-if="!audiences.length && report.status !== 'informational' && report.disclosure === 'limited'
            && !report.accessChanges.length && !report.contributions.length">{{ messages.t('permissions.changeReview.noneVisible') }}</p>
        <ul v-if="report.warnings.length" class="text-warning">
            <li v-for="warning in report.warnings" :key="warning">{{ messages.t(warningLabels[warning]) }}</li>
        </ul>

        <!-- Both lists carry the same viewer-qualified context and effective pairs. Only retained records have source content. -->
        <article v-for="(entry, index) in [...report.accessChanges, ...report.contributions]" :key="index" class="mb-3">
            <h4>{{ entry.context.title }}</h4>
            <p v-if="entry.context.ownerName">{{ messages.t('permissions.changeReview.owner') }} {{ entry.context.ownerName }}</p>
            <p v-if="entry.context.description" class="text-break">{{ entry.context.description }}</p>
            <a v-if="entry.context.mayOpen && entry.context.resource" :href="presentation.openUrl(entry.context.resource)">{{ messages.t('permissions.changeReview.open') }}</a>
            <p>{{ entry.subjectName }}</p>
            <ul v-if="entry.pairs.length">
                <li v-for="change in entry.pairs" :key="`${change.pair.capability}:${change.pair.responsibility}`">
                    <PermissionCapabilityText :capability="change.pair.capability"
                        :resource-type="entry.context.mayOpen ? entry.context.resource?.resourceType : undefined"
                        :responsibility-label="responsibilityLabels[change.pair.responsibility]" />
                    <div>{{ messages.t('permissions.changeReview.current') }} {{ effectiveLabels[change.before.value] }}
                        <small v-if="change.before.protectedOwner">{{ messages.t('permissions.changeReview.protectedOwner') }}</small>
                    </div>
                    <div>{{ messages.t('permissions.changeReview.proposed') }} {{ effectiveLabels[change.proposed.value] }}
                        <small v-if="change.proposed.protectedOwner">{{ messages.t('permissions.changeReview.protectedOwner') }}</small>
                    </div>
                </li>
            </ul>

            <template v-if="'content' in entry">
                <p v-if="entry.sourceEffect">{{ messages.t(sourceEffectLabels[entry.sourceEffect]) }}</p>
                <details v-if="entry.previousContent" class="mb-2">
                    <summary>{{ messages.t('permissions.changeReview.current') }}</summary>
                    <PermissionContributionDetails :content="entry.previousContent" />
                </details>
                <PermissionContributionDetails :content="entry.content" />
                <ul v-if="entry.warnings.length" class="text-warning">
                    <li v-for="warning in entry.warnings" :key="warning">{{ messages.t(warningLabels[warning]) }}</li>
                </ul>
                <slot name="remedies" :options="entry.remedies" />
            </template>
        </article>
    </section>
</template>
