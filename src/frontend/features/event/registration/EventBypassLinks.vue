<script setup lang="ts">

/**
 * Owns the organizer's Event-specific registration-bypass link list and create/revoke dialog.
 * The parent supplies Event identity and active-section admission; useEventSection owns the private
 * server list, initial count and visible/expanded refresh lifetime. Local Uses/expiry input survives
 * rejected or unknown creation, while actor/resource/access retirement clears it and clipboard
 * invokers. Explicit copy builds the listed token's registration URL without consuming a Use; only
 * subsequent deliberate registration can consume it. Shared command handling protects create/revoke
 * receipts and read-only recovery. Server owners retain eligibility, expiry, authority and consumption;
 * these existing Event links are separate from the later generic permission-link workflow.
 */


import type {EventBypassLinksProps, FrontendEventLink as Link} from '../../../../types/browser/FrontendEventTypes';
import {computed, ref, useId, watch} from 'vue';
import {useActionState, useFrontend} from '../../../app/context';
import {eventKeys} from '../../../app/queries/queryKeys';
import {useCommand} from '../../../composables/commands/command';
import {useEventApi} from '../api';
import {useEventSection} from '../reading/useEventSection';
import {useEventClipboard} from './clipboard';
import {formatEventTimestamp} from '../presentation';
import ActionButton from '../../../components/feedback/ActionButton.vue';
import AppDialog from '../../../components/navigation/AppDialog.vue';
import CommandFeedback from '../../../components/feedback/CommandFeedback.vue';
import FormField from '../../../components/forms/FormField.vue';
import LoadingSkeleton from '../../../components/feedback/LoadingSkeleton.vue';
import StatusNotice from '../../../components/feedback/StatusNotice.vue';
import AppAccordionButton from '../../../components/navigation/AppAccordionButton.vue';

const props = withDefaults(defineProps<EventBypassLinksProps>(), {active: true});
const context = useFrontend();
const {messages} = context;
const api = useEventApi(context);
const id = useId();
const expanded = ref(false);
const creating = ref(false);
const expiry = ref('');
const uses = ref('1');

// A revoke belongs to one saved row. Creation and sibling link buttons remain
// disabled by the same command without claiming that row's transient focus.
const revokingId = ref<string | null>(null);

// Initial reads admit the count before disclosure. Recurring reads follow the
// expanded/visible lifetime without clearing an in-progress creation draft.
const key = computed(() => {
    const family = eventKeys.links(context.session.value?.context, props.eventId);
    return props.prepared ? [...family, 'management'] : family;
});
const section = useEventSection(key, readLinks, computed(() => props.active !== false), computed(() => expanded.value));
const command = useCommand(section.refresh, true, {dirty: () => creating.value && (!!expiry.value || String(uses.value) !== '1'), unknownMessage: 'draft.leaveUnknown'});
const clipboard = useEventClipboard();
const available = useActionState({eligible: mayUseLinks, blocked: () => command.action.disabled.value});
const mayIssue = computed(() => !props.prepared || context.session.value?.kind === 'account');
const issuanceUnavailable = computed(() => mayUseLinks() && !mayIssue.value
    ? messages.value.t('common.actorPrerequisite.fullAccount') : undefined);
const creation = useActionState({eligible: () => mayIssue.value && mayUseLinks(), blocked: () => command.action.disabled.value});
const refreshAction = useActionState({eligible: () => section.readAction.isAvailable(),
    blocked: () => command.recoveryAction.disabled.value, pending: () => section.query.isFetching.value || command.recovering.value});
watch([() => props.eventId, () => props.prepared, context.epoch, () => context.session.value?.context], retireLocalState, {flush: 'sync'});
watch(section.denied, denied => { if (denied) retireLocalState(); });

/**
 * Read this Event's private link projection using the section owner's supplied captured scope and abort signal.
 * Return the actual feature API result without creating a link, consuming Uses or writing
 * registration. Section admission/cancellation and transport validation remain with shared
 * owners; this adapter keeps no parallel saved token list.
 */
function readLinks(scope: Parameters<typeof api.links>[1], signal: AbortSignal) {
    return api.links(props.eventId, scope, signal, props.prepared);
}

/**
 * Report local control admission for an active section with delivered link data and no read denial.
 * The shared action owner combines this predicate with command blocking for create/copy/revoke.
 * It does not independently authorize server management or treat a listed token as a grant
 * to view other private Event sections.
 */
function mayUseLinks(): boolean { return props.active !== false && !!section.data.value && !section.denied.value; }

/**
 * Release this actor/resource's link-creation modal, Uses/expiry input and clipboard invokers.
 * Reset only local creation presentation to its existing defaults; the section owns saved
 * private query data and the command owns persistence outcomes. Retirement neither revokes
 * a saved link nor proves an uncertain creation failed.
 */
function retireLocalState(): void {
    creating.value = false;
    expiry.value = '';
    uses.value = '1';
    clipboard.reset();
}

/**
 * Open the local link-creation dialog only while the shared link action is currently available.
 * Retain any existing local Uses/expiry draft for that opening and perform no request.
 * Actual server management permission remains checked on creation, and merely opening
 * this form neither allocates a token nor consumes registration eligibility.
 */
function openCreate(): void { if (creation.isAvailable()) creating.value = true; }

/**
 * Dismiss link creation only when no pending/recovering command blocks the shared departure decision.
 * An accepted dirty/unknown departure releases this dialog's local fields and clipboard
 * state; cancellation keeps them mounted. This handler revokes no token and never retries
 * a creation whose response was lost.
 */
function closeCreate(): void { if (!command.pending.value && !command.recovering.value && command.mayLeave()) retireLocalState(); }

/**
 * Build the opt-in registration URL from the supplied actual server token and current Event ID.
 * Encode path/query components under the current browser origin. Constructing or copying
 * this string sends no request and consumes no Use; eligibility and token consumption
 * remain with the separate deliberate registration operation.
 */
function registrationUrl(token: string): string {
    return `${location.origin}/event/${encodeURIComponent(props.eventId)}?regToken=${encodeURIComponent(token)}`;
}

/**
 * Copy the supplied listed link's registration URL only while local actions are available and status is active.
 * Use its saved row ID for the shared clipboard interaction/feedback lifetime. Clipboard
 * failure remains presentation feedback and never creates, revokes or consumes the link;
 * the server still determines actual token eligibility on later registration.
 */
async function copyLink(link: Link): Promise<void> {
    if (available.isAvailable() && link.status === 'active' && link.token) await clipboard.copy(link.id, registrationUrl(link.token));
}

/**
 * Create one Event registration link after current local action and native form validity checks.
 * Capture Uses through the existing minimum-one number conversion and optional browser-local
 * expiry as an ISO instant, then dispatch once with shared creation-review semantics.
 * Confirmed persistence releases the form; rejection or unknown delivery retains input
 * for deliberate list inspection rather than automatic creation replay.
 */
async function createLink(event: Event): Promise<void> {
    if (!creation.isAvailable()) return;
    const form = event.target as HTMLFormElement;
    if (!form.reportValidity()) return;

    // The local datetime control represents a browser-local instant.
    const input = {maxUses: Math.max(1, Number(uses.value || 1)),
        ...(expiry.value ? {expiresAt: new Date(expiry.value).toISOString()} : {})};
    const created = await command.run(scope => api.createLink(props.eventId, input, scope), true, true,
        {success: 'event.organizer.linkCreated'});
    if (!created) return;

    // Release only this confirmed creation's local fields; the refreshed saved list remains section-owned.
    creating.value = false;
    expiry.value = '';
    uses.value = '1';
}

/**
 * Request revocation for the supplied saved link after current action/status checks and explicit confirmation.
 * Retain only that row's pending-focus identity through the shared desired-state command
 * and release it in finally. The server owns authority/consumption/expiry state; failure
 * or uncertainty does not optimistically replace the listed saved status.
 */
async function revoke(link: Link): Promise<void> {
    if (!available.isAvailable() || link.status === 'revoked') return;
    if (!window.confirm(messages.value.t('event.organizer.revokeConfirm'))) return;

    // A desired-state revoke may reconcile through a fresh authorized list read.
    revokingId.value = link.id;
    try {
        await command.run(scope => api.revokeLink(props.eventId, link.id, scope), true, false,
            {success: 'event.organizer.linkRevoked'});
    } finally { revokingId.value = null; }
}

/**
 * Deliberately reconcile link data through the section's actual read and shared recovery admission.
 * When uncertain creation remains after a successful read, require explicit human
 * acknowledgement before releasing its receipt and local creation form. Read or clipboard
 * failures never repeat creation; a fresh list alone cannot prove noncompletion.
 */
async function refresh(): Promise<void> {
    if (!refreshAction.isAvailable()) return;
    const read = await command.reconcileSafely(section.refresh);
    if (read && command.uncertain.value && window.confirm(messages.value.t('draft.leaveUnknown'))) {

        // Accepted departure reveals the fresh list instead of leaving the
        // previous creation draft ready to submit again behind its modal.
        command.acknowledge();
        retireLocalState();
    }
}

/**
 * Map the supplied saved link status to its existing active/consumed/revoked/remaining badge color.
 * This is display presentation over the server projection, not an expiry or use-budget
 * calculation. Selecting a class changes no link state and supplies no permission to copy,
 * revoke or consume the token.
 */
function statusClass(status: Link['status']): string {
    return status === 'active' ? 'text-bg-success' : status === 'consumed' ? 'text-bg-warning'
        : status === 'revoked' ? 'text-bg-danger' : 'text-bg-secondary';
}
</script>

<template>

    <!-- Organizer admission belongs to the page/controller. This feature owns its
         private link list, local expiry draft and explicit create/revoke commands. -->

    <section class="reg-links text-bg-dark border border-secondary rounded-2 py-1 my-2" data-entity-section>

        <!-- Durable recovery remains next to its active controls. Confirmed and
             rejected receipts have one persistent renderer in the dialog below. -->
        <div v-if="!creating">
            <CommandFeedback :feedback="command.feedback" part="uncertain"
                :action="{state: refreshAction, label: messages.t('common.refresh')}" @action="refresh" />
        </div>

        <div class="accordion accordion-flush">
            <div class="accordion-item bg-dark border-secondary">
                <h2 class="accordion-header">
                    <AppAccordionButton class="text-light bg-dark"
                        :expanded="expanded" :controls="`${id}-links`" @click="expanded = !expanded">
                        <i class="bi bi-link-45deg me-2" aria-hidden="true"></i>{{ messages.t('event.organizer.links') }}<span class="badge bg-secondary ms-2">{{ section.data.value ? section.data.value.items.length : messages.t('common.unknown') }}</span>
                    </AppAccordionButton>
                </h2>
                <div v-show="expanded" :id="`${id}-links`" class="accordion-collapse">
                    <div class="accordion-body bg-dark">
                        <LoadingSkeleton v-if="section.loading.value" variant="table" :columns="5" :rows="3" />
            <StatusNotice v-if="section.query.error.value" kind="warning" :read-error="section.query.error.value"
                            :action="{state: refreshAction, label: messages.t('common.retry')}"
                            :retry-at="section.retryAt.value" @action="refresh">{{ section.failure.value ?? messages.t('state.stale') }}</StatusNotice>

                        <!-- Link management remains independent from participant
                             access. The controller supplies every private token. -->
                        <div class="d-flex justify-content-between align-items-center gap-2 mb-3">
                            <small class="text-secondary">{{ messages.t('event.organizer.linksHelp') }}</small>
                            <div class="frontend-action-row">
                                <ActionButton v-if="mayIssue || issuanceUnavailable" class="btn-sm" variant="outline-light" :state="creation"
                                    :unavailable-reason="issuanceUnavailable"
                                    @click="openCreate"><i class="bi bi-plus-circle me-1" aria-hidden="true"></i>{{ messages.t('event.organizer.createLink') }}</ActionButton>
                            </div>
                        </div>

                        <div v-if="section.data.value" class="table-responsive">
                            <table class="table table-dark table-striped table-bordered align-middle mb-0">
                                <thead>
                                    <tr>
                                        <th>{{ messages.t('event.organizer.token') }}</th>
                                        <th>{{ messages.t('event.organizer.created') }}</th>
                                        <th v-if="prepared">{{ messages.t('event.organizer.remainingUses') }}</th>
                                        <th>{{ messages.t('event.organizer.expires') }}</th>
                                        <th>{{ messages.t('event.organizer.status') }}</th>
                                        <th class="text-end">{{ messages.t('event.organizer.actions') }}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-for="link in section.data.value.items" :key="link.id"
                                        :data-link-id="link.id">
                                        <td>
                                            <code class="text-wrap">{{ link.token }}</code>
                                        </td>
                                        <td>{{ formatEventTimestamp(link.createdAt, messages.locale) }}</td>
                                        <td v-if="'remainingUses' in link">{{ link.remainingUses }}</td>
                                        <td>{{ formatEventTimestamp(link.expiresAt, messages.locale) }}</td>
                                        <td>
                                            <span class="badge text-uppercase" :class="statusClass(link.status)">{{ messages.t(`event.organizer.${link.status}`) }}</span>
                                        </td>
                                        <td class="text-end">
                                            <div class="btn-group btn-group-sm">
                                                <ActionButton variant="outline-light" :state="available"
                                                    :pending="clipboard.pending.has(link.id)"
                                                    :disabled="link.status !== 'active' || !link.token || clipboard.pending.has(link.id)"
                                                    @click="copyLink(link)"><i class="bi bi-clipboard me-1" aria-hidden="true"></i>{{ messages.t('event.organizer.copy') }}</ActionButton>
                                                <ActionButton variant="outline-danger" :state="available"
                                                    :pending="command.pending.value && revokingId === link.id"
                                                    :disabled="link.status === 'revoked'"
                                                    @click="revoke(link)"><i class="bi bi-x-circle me-1" aria-hidden="true"></i>{{ messages.t('event.organizer.revoke') }}</ActionButton>
                                            </div>
                                        </td>
                                    </tr>
                                    <tr v-if="!section.data.value.items.length">
                                        <td :colspan="prepared ? 6 : 5">
                                            <div class="text-secondary small">{{ messages.t('event.organizer.noLinks') }}</div>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Uses and expiry are creation input, retained after rejected or unknown
             delivery. A list refresh never resubmits this non-idempotent operation. -->
        <AppDialog :open="creating" :title="messages.t('event.organizer.createLinkTitle')" compact title-class="fs-5"
            content-class="text-light border border-secondary"
            :pending="command.pending.value || command.recovering.value" :fullscreen-on-small="false"
            @close="closeCreate">
            <template #feedback>
                <CommandFeedback :feedback="command.feedback"
                    :part="command.uncertain.value ? 'error' : 'all'" />
            </template>
            <div>
                <CommandFeedback :feedback="command.feedback" part="uncertain"
                    :action="{state: refreshAction, label: messages.t('common.refresh')}" @action="refresh" />
            </div>
            <form :id="`${id}-create-form`" @submit.prevent="createLink">
                <div class="row g-3">

                    <!-- Shared labels wrap the existing directives; Uses
                         retains number coercion and expiry retains its local draft. -->
                    <FormField :id="`${id}-uses`" class="col-md-6" :label="messages.t('event.organizer.uses')"
                        label-icon="bi-hash" label-class="" :required-marker="false"
                        :pending="command.pending.value && !revokingId">
                        <template #control="{controlRef}">
                            <input :id="`${id}-uses`" :ref="controlRef" v-model="uses" class="form-control text-bg-dark" type="number"
                                min="1" step="1" placeholder="1" :disabled="command.action.disabled.value" />
                        </template>
                        <small class="text-secondary d-block">{{ messages.t('event.organizer.singleUse') }}</small>
                    </FormField>
                    <FormField :id="`${id}-expires`" class="col-md-6" :label="messages.t('event.organizer.expiresLocal')"
                        label-icon="bi-calendar2-event" label-class="" :required-marker="false"
                        :pending="command.pending.value && !revokingId">
                        <template #control="{controlRef}">
                            <input :id="`${id}-expires`" :ref="controlRef" v-model="expiry" class="form-control text-bg-dark"
                                type="datetime-local" :disabled="command.action.disabled.value" />
                        </template>
                        <small class="text-secondary d-block">{{ messages.t('event.organizer.expiresHelp') }}</small>
                    </FormField>
                </div>
            </form>
            <template #footer>
                <ActionButton variant="outline-secondary"
                    :disabled="command.pending.value || command.recovering.value" @click="closeCreate">{{ messages.t('common.cancel') }}</ActionButton>

                <!-- Creation and revocation share command admission, while only
                     this form's operation owns its original pending spinner. -->
                <ActionButton type="submit" :form="`${id}-create-form`" :state="creation"
                    :pending="command.pending.value && !revokingId">{{ messages.t('event.organizer.create') }}</ActionButton>
            </template>
        </AppDialog>
    </section>
</template>
