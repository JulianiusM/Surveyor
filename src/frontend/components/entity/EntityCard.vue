<script setup lang="ts">

/**
 * Renders the common resource card used by personal Overview regions and attached Event resources.
 * The host supplies its admitted card, navigation/expansion policy and explicit lifecycle/binary operations;
 * this component presents labels, archive/personal-placement badges and only the supplied capabilities.
 * The authorized-image helper owns Blob/Object-URL lifetime when a scoped header reader exists, otherwise
 * the admitted URL is displayed directly. Emitted actions return to the host, keeping retained cards
 * navigable while fresh-write admission, deletion confirmation and command recovery stay feature-owned.
 */


import type {EntityCardProps, EntityCardEmits} from '../../../types/browser/FrontendComponentTypes';
import type {FrontendRequestScope} from '../../../types/browser/FrontendUiTypes';
import {computed, watch} from 'vue';
import {RouterLink} from 'vue-router';
import {useFrontend} from '../../app/context';
import {useAuthorizedImage} from '../../composables/entity/authorizedImage';
import {ObsoleteRequestError} from '../../app/transport/errors';
import {isOrdinaryNavigation} from '../../composables/navigation/pageEntry';
import ActionButton from '../feedback/ActionButton.vue';
import AppNavigationDropdown from '../shell/AppNavigationDropdown.vue';

// Personal Overview and Event children share this presentation. Their owning
// feature supplies navigation, lifecycle and binary-read operations explicitly.
const props = withDefaults(defineProps<EntityCardProps>(), {personalVisibility: true});
const emit = defineEmits<EntityCardEmits>();
const context = useFrontend();
const {messages} = context;

// A collection may require fresh data for writes while keeping retained cards
// navigable. Other hosts retain their existing overall disabled contract.
const writeDisabled = computed(() => props.disabled || props.interaction.writesDisabled);
const duplicateDestination = computed(() => props.interaction.clientNavigation ? props.interaction.duplicateUrl : undefined);
const duplicateUnavailable = computed(() => duplicateDestination.value && props.card.capabilities?.duplicateRequiresAccount
    ? messages.value.t('common.actorPrerequisite.fullAccount') : undefined);

// This card owns image lifetime and presentation. The region supplies the feature
// endpoint and SPA eligibility; adding a feature does not add API imports here.
const authorizedHeader = useAuthorizedImage(
    computed(() => props.card.id),
    computed(() => props.interaction.readHeader ? props.card.headerVersion : null),
    readHeader,
    computed(() => props.active !== false),
);
const image = computed(() => props.interaction.readHeader ? authorizedHeader.source.value : props.card.headerUrl);

/**
 * Delegate a card header read to the host's currently supplied scoped binary reader for id and signal.
 * If the declaration has retired, throw ObsoleteRequestError rather than using an old endpoint authority.
 * The image helper separately fences captured actor, resource/version and cancellation before installing
 * returned bytes; this delegate stores no Blob, API client or independent comparison evidence.
 */
function readHeader(id: string, scope: FrontendRequestScope, signal: AbortSignal): Promise<Blob> {
    const read = props.interaction.readHeader;
    if (!read) throw new ObsoleteRequestError();
    return read(id, scope, signal);
}

// The region owns JSON delivery. Its completion marker also advances for equal
// responses, allowing a missing binary image to recover while healthy URLs stay.
watch(() => props.readRevision, recoverHeaderAfterRead);

/**
 * Ask the authorized-image owner to recover a missing header after the host's actual JSON read revision advances.
 * Only run when a scoped header reader still exists; equal successful representations can then restore
 * missing bytes without replacing a healthy URL. This callback performs no JSON read or permission change
 * and leaves image cancellation/cooldown/resource fencing with the existing helper.
 */
function recoverHeaderAfterRead(): void {
    if (props.interaction.readHeader) void authorizedHeader.refresh();
}

/**
 * Handle only an ordinary primary navigation click as an in-place host expansion request.
 * Keep modified/separate-document clicks on their native href path; for ordinary clicks prevent default
 * and emit expand only while the card and optional navigation action remain available. The host owns
 * expansion state and read admission, so a visible link or retained card does not itself open private children.
 */
function expand(event: MouseEvent): void {
    if (!isOrdinaryNavigation(event)) return;
    event.preventDefault();
    if (!props.disabled && props.navigationState?.isAvailable() !== false) emit('expand');
}
</script>
<template>
    <article
        class="card h-100 bg-secondary-subtle border-secondary js-item"
        :data-id="card.id"
        :data-type="card.type"
    >
        <component
            :is="interaction.clientNavigation ? RouterLink : 'a'"
            v-if="image"
            :to="card.url"
            :href="card.url"
            ><img
                class="card-img-top"
                :src="image"
                :alt="card.title"
                style="object-fit: cover; height: 200px"
                loading="lazy"
        /></component>
        <component
            :is="interaction.clientNavigation ? RouterLink : 'a'"
            class="card-body text-decoration-none"
            :to="card.url"
            :href="card.url"
            ><h4 class="card-title mb-1 text-break">{{ card.title }}</h4>
            <p v-if="card.description" class="card-text small mb-2 text-truncate" style="max-width: 100%">
                {{ card.description }}
            </p></component
        >
        <div class="card-footer">
            <p v-if="card.eventContext" class="small mb-2">
                <i class="bi bi-calendar-event me-1" aria-hidden="true"></i
                ><RouterLink :to="card.eventContext.url">{{ card.eventContext.title }}</RouterLink>
            </p>
            <div class="d-flex flex-wrap gap-2 align-items-center mb-2">
                <span class="badge bg-primary">{{
                    messages.t(`overview.types.${card.type}`)
                }}</span
                ><span v-if="card.archived" class="badge text-bg-secondary"
                    ><i class="bi bi-archive me-1" aria-hidden="true"></i
                    >{{ messages.t('common.archived') }}</span
                ><span v-if="personalVisibility && card.visibility !== 'default'" class="badge text-bg-info">{{
                    messages.t(card.visibility === 'hidden' ? 'overview.hiddenBadge' : 'overview.shown')
                }}</span>
            </div>
            <div class="frontend-action-row">
                <AppNavigationDropdown v-if="personalVisibility || (interaction.lifecycle ?? interaction.clientNavigation) && (card.capabilities?.archive || card.capabilities?.restore || card.automation?.canManage)" :navigation="false" :label="messages.t('common.archival')"
                    trigger-class="btn btn-sm btn-outline-light dropdown-toggle"
                    :trigger-label="messages.t('overview.archiveMenu', {title: card.title})">

                        <!-- Native menus close after a choice. Retain this same
                             card's command progress on the visible trigger. -->
                        <template #trigger>
                            {{ messages.t('common.archival') }}
                            <span v-if="interaction.menuPending" class="frontend-card-action-progress d-inline-flex align-items-center gap-1 ms-1" role="status">
                                <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                                {{ messages.t('common.pending') }}
                            </span>
                        </template>
                        <template
                            v-if="
                                (interaction.lifecycle ?? interaction.clientNavigation) &&
                                (card.capabilities?.archive || card.capabilities?.restore || card.automation?.canManage)
                            "
                            ><h6 class="dropdown-header">{{ messages.t('overview.forEveryone') }}</h6>
                            <button
                                type="button"
                                v-if="card.capabilities?.archive"
                                class="dropdown-item"
                                :disabled="writeDisabled"
                                @click="emit('archive', false)"
                            >
                                {{ messages.t('common.archive') }}</button
                            ><button
                                type="button"
                                v-if="card.capabilities?.restore"
                                class="dropdown-item"
                                :disabled="writeDisabled"
                                @click="emit('archive', true)"
                            >
                                {{ messages.t('common.restore') }}
                            </button>
                            <button v-if="card.automation?.canManage" type="button" class="dropdown-item" :disabled="writeDisabled"
                                @click="emit('automate', !card.automation.paused)">{{ messages.t(card.automation.paused ? 'event.organizer.resumeAutomation' : 'event.organizer.pauseAutomation') }}</button>
                            <hr v-if="personalVisibility" class="dropdown-divider"
                        /></template>
                        <template v-if="personalVisibility">
                        <h6 class="dropdown-header">{{ messages.t('overview.onlyOverview') }}</h6>
                        <button
                            type="button"
                            v-if="card.visibility !== 'hidden'"
                            class="dropdown-item"
                            :disabled="writeDisabled"
                            @click="emit('visibility', 'hidden')"
                        >
                            {{ messages.t('overview.hide') }}
                        </button>
                        <button
                            type="button"
                            v-if="card.visibility !== 'shown'"
                            class="dropdown-item"
                            :disabled="writeDisabled"
                            @click="emit('visibility', 'shown')"
                        >
                            {{ messages.t('overview.show') }}</button
                        ><button
                            type="button"
                            v-if="card.visibility !== 'default'"
                            class="dropdown-item"
                            :disabled="writeDisabled"
                            @click="emit('visibility', 'default')"
                        >
                            {{ messages.t('overview.follow') }}
                        </button>
                        </template>
                </AppNavigationDropdown>
                <div
                    v-if="duplicateUnavailable || card.capabilities?.duplicate || card.capabilities?.remove"
                    class="d-inline btn-group"
                >
                    <ActionButton
                        v-if="duplicateUnavailable"
                        class="btn-sm"
                        variant="info"
                        :unavailable-reason="duplicateUnavailable"
                        ><i class="bi bi-files me-1" aria-hidden="true"></i
                        >{{ messages.t('common.duplicate') }}</ActionButton
                    >
                    <RouterLink
                        v-else-if="duplicateDestination && card.capabilities?.duplicate"
                        class="btn btn-sm btn-info"
                        :to="duplicateDestination"
                        ><i class="bi bi-files me-1" aria-hidden="true"></i
                        >{{ messages.t('common.duplicate') }}</RouterLink
                    >
                    <ActionButton
                        v-if="interaction.clientNavigation && card.capabilities?.remove"
                        class="btn-sm"
                        variant="danger"
                        :disabled="writeDisabled || interaction.removeDisabled"
                        :pending="interaction.removePending"
                        @click="emit('remove')"
                        ><i class="bi bi-trash me-1" aria-hidden="true"></i
                        >{{ messages.t('overview.delete') }}</ActionButton
                    >
                </div>
            </div>
            <a
                v-if="expansion && card.children"
                class="btn btn-sm mt-2 btn-outline-primary"
                :aria-label="messages.t('overview.showLinked', {title: card.title})"
                :href="expansionHref"
                :aria-disabled="disabled || navigationState?.disabled.value"
                :data-overview-event="card.id"
                @click="expand"
                ><i class="bi bi-collection me-1" aria-hidden="true"></i
                >{{
                    filtered
                        ? messages.t('overview.linkedFiltered', {
                              matching: card.children.matching,
                              total: card.children.total,
                          })
                        : messages.t('overview.linkedTotal', {total: card.children.total})
                }}</a
            >
        </div>
        <div v-if="$slots.default" class="card-body border-top entity-overview-children"><slot /></div>
    </article>
</template>
