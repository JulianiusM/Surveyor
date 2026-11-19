<script setup lang="ts">

/**
 * Presents the admitted Event summary shared by ordinary and organizer page intents.
 * The supplied Event projection controls optional location, capacity/count, deadline and description fields,
 * while shared civil-date and escaped-description owners preserve their actual meanings. A mounted minute
 * timer updates only the visible countdown and retires on unmount; Event-zone and browser-zone deadline
 * wording represent the same instant. Organizer/detail navigation is a supplied presentation capability,
 * and neither the timer nor the link grants registration, sibling-section or command admission.
 */


import type {EventSummaryProps} from '../../../../types/browser/FrontendEventTypes';
import {computed, onBeforeUnmount, onMounted, ref} from 'vue';
import {RouterLink} from 'vue-router';
import {useFrontend} from '../../../app/context';
import {formatEventCivilDate} from '../presentation';
import EntityDescription from '../../../components/entity/EntityDescription.vue';

// Detail and organizer pages share the same bounded Event presentation. This
// countdown changes display only; registration deadlines remain server-owned.
const props = defineProps<EventSummaryProps>();
const {messages} = useFrontend();
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => { timer = setInterval(tick, 60000); });
onBeforeUnmount(() => clearInterval(timer));
const countdown = computed(deadlineCountdown);

/**
 * Refresh the local current-time sample used by this mounted summary's minute-resolution countdown.
 * The interval supplies no arguments; store Date.now without modifying Event data, refetching admission
 * or changing capability flags. Unmount clears the interval, and crossing the deadline on screen
 * does not itself accept or reject a registration command.
 */
function tick(): void { now.value = Date.now(); }

/**
 * Format the supplied Event deadline in the optional zone, or the viewer/browser default when omitted.
 * Use the current message locale with full date/time wording; no deadline returns an empty string.
 * The admitted instant and requested zone must be usable by the native formatter, whose failures
 * propagate rather than being silently rewritten; formatting never converts stored deadline policy.
 */
function deadline(zone?: string): string {
    if (!props.event.bindingDeadline) return '';

    // The selected language changes wording; an omitted zone still follows the
    // browser's existing zone rather than changing the represented instant.
    return new Date(props.event.bindingDeadline).toLocaleString(messages.value.locale, {dateStyle: 'full', timeStyle: 'full', ...(zone ? {timeZone: zone} : {})});
}

/**
 * Describe the remaining whole days/hours/minutes from the Event deadline to the local time sample.
 * No deadline yields empty text and a nonpositive difference uses closed wording; otherwise parse
 * the supplied instant and floor its displayed units without another date-validation/normalization
 * pass. This minute-refreshed presentation never grants or removes server registration eligibility.
 */
function deadlineCountdown(): string {
    if (!props.event.bindingDeadline) return '';
    const milliseconds = Date.parse(props.event.bindingDeadline) - now.value;
    if (milliseconds <= 0) return messages.value.t('event.closed');

    // The timer never grants or removes action capability at the deadline edge.
    const seconds = Math.floor(milliseconds / 1000);
    return messages.value.t('event.countdown', {days: Math.floor(seconds / 86400), hours: Math.floor((seconds % 86400) / 3600), minutes: Math.floor((seconds % 3600) / 60)});
}
</script>

<template>

    <!-- Both page intents use this same admitted summary. Optional fields
         retain their conditions; description lines render as escaped text. -->
    <div class="card mb-3 bg-dark text-white border-secondary-subtle">
        <div class="card-body">
            <div class="row">
                <div class="col-md-6">
                    <dl class="row mb-0">
                        <dt class="col-sm-4">{{ messages.t('event.dates') }}</dt>
                        <dd class="col-sm-8"><span class="me-1">{{ formatEventCivilDate(event.startDate, messages.locale) }}</span>→<span class="ms-1">{{ formatEventCivilDate(event.endDate, messages.locale) }}</span></dd>
                        <template v-if="event.location">
                            <dt class="col-sm-4">{{ messages.t('event.locationLabel') }}</dt>
                            <dd class="col-sm-8">{{ event.location }}</dd>
                        </template>
                        <template v-if="event.maxParticipants">
                            <dt class="col-sm-4">{{ messages.t('event.capacity') }}</dt>
                            <dd class="col-sm-8">{{ event.maxParticipants }}<template v-if="event.registrationCount !== undefined"> / {{ event.registrationCount }}</template></dd>
                        </template>
                        <template v-if="event.bindingDeadline">
                            <dt class="col-sm-4">{{ messages.t('event.deadlineLabel') }}</dt>
                            <dd class="col-sm-8">
                                <p>{{ messages.t('event.eventTimezone', {timezone: event.timezone || 'UTC'}) }}<span class="ms-2">{{ deadline(event.timezone || 'UTC') }}</span></p>
                                <p>{{ messages.t('event.yourTimezone') }}<span class="ms-2">{{ deadline() }}</span><span class="text-info ms-2">({{ countdown }})</span></p>
                            </dd>
                        </template>
                    </dl>
                </div>

                <div class="col-md-6" v-if="event.description">
                    <span class="form-label d-inline-block">{{ messages.t('event.descriptionLabel') }}</span>

                    <!-- Event keeps its labeled column and ordinary paragraph
                         margins; only escaped line rendering is shared with lists. -->
                    <EntityDescription :description="event.description" :paragraph-id="null" paragraph-class="" />
                </div>
            </div>

            <!-- The feature capability grants navigation presentation only;
                 the destination's own entry owner rechecks admission. -->
            <div v-if="admin || (event.participationActions?.organizer ?? event.capabilities?.admin)" class="row">
                <div class="col-12 frontend-action-row justify-content-end">
                    <RouterLink class="btn btn-primary"
                        :to="`/event/${event.id}${admin ? '' : '/admin'}`"><i class="bi me-1" :class="admin ? 'bi-calendar2-event' : 'bi-check2-circle'" aria-hidden="true"></i>{{ messages.t(admin ? 'event.eventPage' : 'event.admin') }}</RouterLink>
                </div>
            </div>
        </div>
    </div>
</template>
