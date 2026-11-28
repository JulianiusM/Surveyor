<script setup lang="ts" generic="Pair extends NormalizedPermissionPairContract">
/** Present all admitted choices for an action under one title. The caller supplies saved or effective values. */

import type {NormalizedPermissionPairContract} from '../../../types/shared/ApiSchemas';
import type {PermissionActionSummaryProps, PermissionActionSummarySlots} from '../../../types/browser/FrontendPermissionTypes';
import {computed} from 'vue';
import {permissionResponsibilities} from '../../../common/generated/domainChoices';
import {permissionText} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';
import {permissionActionName, permissionRuleAbilities} from './permissionRuleTasks';

const props = defineProps<PermissionActionSummaryProps<Pair>>();
defineSlots<PermissionActionSummarySlots<Pair>>();
const {messages} = useFrontend();

const actions = computed(function summarizeActions() {
    const grouped = new Map<string, Pair[]>();
    for (const pair of props.pairs) {
        const action = grouped.get(pair.capability);
        if (action) action.push(pair);
        else grouped.set(pair.capability, [pair]);
    }

    // Catalogued responsibilities retain their usual reading order, with the ordinary action first when present.
    return Array.from(grouped, ([capability, pairs]) => ({
        capability,
        pairs: pairs.sort((first, second) => permissionResponsibilities.indexOf(first.responsibility)
            - permissionResponsibilities.indexOf(second.responsibility)),
    }));
});

/** Resolve the action name in the already-admitted resource context. */
function title(capability: string): string {
    const {t} = messages.value;
    return permissionActionName(capability, permissionText(capability, t, props.resourceType).label, t);
}
</script>

<template>
    <ul v-if="actions.length" class="list-group list-group-flush">
        <li v-for="{capability, pairs} in actions" :key="capability" class="list-group-item permission-summary-action px-0 bg-transparent text-break"
            :data-permission-action-summary="capability">
            <div class="permission-summary-title fw-semibold">
                <slot name="title" :capability="capability" :title="title(capability)">{{ title(capability) }}</slot>
            </div>
            <dl class="permission-summary-values small mb-0 d-grid gap-1">
                <div v-for="pair in pairs" :key="pair.responsibility" class="d-flex flex-wrap justify-content-between column-gap-2">
                    <dt class="fw-normal text-body-secondary">
                        {{ messages.t(pair.responsibility === 'use' ? 'permissions.rules.summaryUse' : permissionRuleAbilities[pair.responsibility]) }}
                    </dt>
                    <dd class="mb-0"><slot :pair="pair" /></dd>
                </div>
            </dl>
        </li>
    </ul>
</template>

<style scoped>
.permission-summary-action {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: .25rem 1rem;
}
.permission-summary-title {
    flex: 1 1 10rem;
    min-width: 0;
}
.permission-summary-values {
    flex: 2 1 18rem;
    min-width: 0;
}
</style>
