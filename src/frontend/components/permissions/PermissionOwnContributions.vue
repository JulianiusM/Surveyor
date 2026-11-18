<script setup lang="ts">
/**
 * Present the current Profile's admitted retained records in a personal or Event-filtered host. The supplied
 * records already reflect source authority and optional resource opening. Host callbacks supply ordinary and
 * protected proof destinations without exposing the enclosing Event solely for a proof link.
 */
import type {PermissionOwnContributionsProps} from '../../../types/browser/FrontendPermissionTypes';
import {useFrontend} from '../../app/context';
import PermissionContributionDetails from './PermissionContributionDetails.vue';

defineProps<PermissionOwnContributionsProps>();
const {messages} = useFrontend();
</script>

<template>
    <section data-permission-own-contributions>
        <h3>{{ messages.t('permissions.ownContributions.heading') }}</h3>
        <p v-if="!contributions.records.length">{{ messages.t('permissions.ownContributions.none') }}</p>

        <!-- Ordinary Open and proof serve independent guarded actions over their own admitted references. -->
        <article v-for="(entry, index) in contributions.records" :key="index" class="mb-3">
            <h4>{{ entry.context.title }}</h4>
            <p v-if="entry.context.ownerName">{{ messages.t('permissions.changeReview.owner') }} {{ entry.context.ownerName }}</p>
            <p v-if="entry.context.description" class="text-break">{{ entry.context.description }}</p>
            <a v-if="entry.context.mayOpen && entry.context.resource" :href="openUrl(entry.context.resource)">
                {{ messages.t('permissions.changeReview.open') }}
            </a>
            <PermissionContributionDetails :content="entry.content" :proof-url="proofUrl" />
        </article>
    </section>
</template>
