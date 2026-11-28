<script setup lang="ts">
/** Explain fixed audience membership and local priority without calculating a person's effective access. */

import type {PermissionAudienceGuideProps} from '../../../types/browser/FrontendPermissionTypes';
import {useFrontend} from '../../app/context';

defineProps<PermissionAudienceGuideProps>();
const {messages} = useFrontend();
const descriptions = {
    everyone: 'permissions.accessEditor.audienceEveryone',
    profile: 'permissions.accessEditor.audienceProfile',
    guest: 'permissions.accessEditor.audienceGuest',
    fullAccount: 'permissions.accessEditor.audienceAccount',
    participant: 'permissions.accessEditor.audienceParticipant',
} as const;
</script>

<template>
    <div class="small d-grid gap-1" data-permission-audience-guide>
        <p class="mb-0">{{ messages.t(descriptions[selected]) }}</p>
        <p class="mb-0 text-body-secondary">{{ messages.t('permissions.accessEditor.audiencePriority') }}</p>
        <ol class="list-inline mb-0" :aria-label="messages.t('permissions.accessEditor.audienceOrder')">
            <li class="list-inline-item">{{ audiences.everyone }}</li>
            <li class="list-inline-item"><i class="bi bi-arrow-right me-1" aria-hidden="true"></i>{{ audiences.profile }}</li>
            <li class="list-inline-item">
                <i class="bi bi-arrow-right me-1" aria-hidden="true"></i>{{ audiences.guest }} {{ messages.t('permissions.accessEditor.audienceOr') }} {{ audiences.fullAccount }}
            </li>
            <li class="list-inline-item"><i class="bi bi-arrow-right me-1" aria-hidden="true"></i>{{ audiences.participant }}</li>
        </ol>
        <details>
            <summary>{{ messages.t('permissions.accessEditor.audienceExampleTitle') }}</summary>
            <p class="mt-1 mb-1">{{ messages.t('permissions.accessEditor.audienceExample') }}</p>
            <p class="mb-0">{{ messages.t('permissions.accessEditor.audienceOtherSources') }}</p>
        </details>
    </div>
</template>
