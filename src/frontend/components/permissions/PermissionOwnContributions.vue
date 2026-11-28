<script setup lang="ts">
/**
 * Present the current Profile's admitted retained records in a personal or Event-filtered host. The supplied
 * records already reflect source authority and optional resource opening. Overview consumes the supplied
 * entity groups and shows a separate calendar view. Organizer inspection retains its own full disclosure.
 */
import type {PermissionContributionCardGroup, PermissionContributionPresentationKey, PermissionContributionSection,
    PermissionContributionViewportAnchor, PermissionOwnContributionsProps}
    from '../../../types/browser/FrontendPermissionTypes';
import type {NormalizedPermissionOwnContributionPageContract, NormalizedPermissionReviewContributionContentContract} from '../../../types/shared/ApiSchemas';
import {hashKey} from '@tanstack/vue-query';
import {computed, nextTick, onWatcherCleanup, ref, toRaw, watch} from 'vue';
import {useFrontend} from '../../app/context';
import {formatCivilDate} from '../../../common/lib/civilDate';
import {sameUuid} from '../../../common/lib/uuid';
import {financeMoney, invoiceStatus} from '../../features/finance/presentation/presentation';
import CollectionGrid from '../navigation/CollectionGrid.vue';
import PermissionContributionDetails from './PermissionContributionDetails.vue';
import {contributionCalendarLocale, contributionKindLabels, contributionNeedsRecalculation, contributionPoolStatusLabels} from './contributionLabels';

const props = defineProps<PermissionOwnContributionsProps>();
const {messages, locale, browser, visible} = useFrontend();
const result = ref<HTMLElement>();
const deliveryKeys = new WeakMap<object, number>();
let lastDeliveryKey = 0;
const calendarLocale = computed(() => contributionCalendarLocale(locale.value));
const own = computed(() => props.contributions.scope === 'own-current-sources');
const groups = computed(groupRecords);
const sections = computed(groupSections);
const unscheduledCount = computed(() => props.scheduledFrom && props.contributions.scope === 'own-current-sources'
    ? props.contributions.unscheduledGroups?.reduce((count, group) => count + group.count, 0) ?? 0 : 0);
const clock = computed(() => new Intl.DateTimeFormat(calendarLocale.value,
    {timeZone: 'UTC', hourCycle: 'h23', hour: '2-digit', minute: '2-digit'}));
watch(() => props.contributions, retainEventViewport);

/** Retain a surviving visible row through a same-page Event response without taking over the reader's scroll. */
function retainEventViewport(current: PermissionOwnContributionsProps['contributions'], previous: PermissionOwnContributionsProps['contributions']): void {
    if (!browser || !visible.value || current.scope !== 'own-current-sources' || previous.scope !== 'own-current-sources'
        || !current.sections || !previous.sections || (current.sections === previous.sections && current.groups === previous.groups
            && current.records === previous.records)) return;
    const host = result.value;
    const document = host?.ownerDocument;
    const view = document?.defaultView;
    if (!host || !document || !view) return;

    // The keyed host has stayed on the same page. Capture the reader's current
    // focus first, followed by visible records which could survive an update.
    const {innerWidth, innerHeight} = view;
    const focus = document.activeElement;
    const anchors = Array.from(host.querySelectorAll<HTMLElement>('.list-group > article')).flatMap(visibleAnchor);
    const focused = focus instanceof view.HTMLElement && host.contains(focus) ? visibleAnchor(focus)[0] : undefined;
    if (focused) anchors.unshift(focused);
    if (!anchors.length) return;

    // Give the chosen row this update's anchor. A native anchor on another row can compensate for only part of the change.
    const scrollY = view.scrollY;
    const viewport = document.documentElement;
    viewport.classList.add('frontend-commitments-retaining-viewport');
    const lifetime = new AbortController();
    const options = {capture: true, passive: true, signal: lifetime.signal};
    for (const event of ['wheel', 'touchmove', 'pointerdown', 'keydown', 'pagehide']) view.addEventListener(event, cancel, options);
    document.addEventListener('visibilitychange', cancel, options);
    let frame: number | undefined;
    onWatcherCleanup(cancel);
    void nextTick(schedule);

    /** Capture viewport geometry only for nodes the reader can see. */
    function visibleAnchor(node: HTMLElement): PermissionContributionViewportAnchor[] {
        const rect = node.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < innerHeight && rect.height > 0 ? [{node, top: rect.top}] : [];
    }

    /** Retire one pending correction and its input listeners together. */
    function cancel(): void {
        if (lifetime.signal.aborted) return;
        lifetime.abort();
        viewport.classList.remove('frontend-commitments-retaining-viewport');
        if (frame !== undefined) view!.cancelAnimationFrame(frame);
    }

    /** Wait for children to patch their content and update their compact grid measurements. */
    function schedule(): void {
        if (!lifetime.signal.aborted) frame = view!.requestAnimationFrame(restore);
    }

    /** Compensate for the surviving node's reflow before restoring native anchoring. */
    function restore(): void {
        if (lifetime.signal.aborted) return;
        frame = undefined;
        try {
            if (!visible.value || result.value !== host || !host!.isConnected || document!.activeElement !== focus
                || view!.innerWidth !== innerWidth || view!.innerHeight !== innerHeight) return;
            const anchor = anchors.find(({node}) => host!.contains(node));
            if (!anchor) return;
            const delta = anchor.node.getBoundingClientRect().top - anchor.top;

            // Preserve movement from an ongoing drag or momentum that began before this update.
            if (Math.abs(delta) < 1 || Math.abs(view!.scrollY - scrollY) >= 1) return;
            view!.scrollBy({top: delta, behavior: 'instant'});
        } finally { cancel(); }
    }
}

/** Nest entity cards under the server's exact admitted Event sections. */
function groupSections(): PermissionContributionSection[] {
    const contribution = props.contributions;
    if (contribution.scope === 'own-current-sources' && unscheduledCount.value && contribution.unscheduledGroups) {
        const dated = groups.value.length ? [{key: 'dated', groups: groups.value}] : [];
        const unscheduled = entityCards(contribution.unscheduledGroups, contribution.records.slice(-unscheduledCount.value));
        return [...dated, {key: 'unscheduled', title: messages.value.t('permissions.ownContributions.noDate'), groups: unscheduled}];
    }
    if (contribution.scope !== 'own-current-sources' || !contribution.sections)
        return [{key: props.scheduledFrom ? 'dated' : 'ungrouped', groups: groups.value}];
    const keys = presentationKeys(contribution.sections, section => hashKey(['section', section.title, section.startDate]));
    let offset = 0;
    return contribution.sections.map(function admittedSection(section, index) {
        const cards = groups.value.slice(offset, offset + section.count);
        offset += section.count;
        return {key: keys[index]!, title: section.title ?? messages.value.t('permissions.ownContributions.otherCommitments'),
            startDate: section.startDate, groups: cards};
    });
}

/**
 * Render bounded entity groups as supplied, or group the actual chronological page by civil day.
 * A group never exposes a server identity. The coordinator retains its existing ungrouped records.
 */
function groupRecords(): PermissionContributionCardGroup[] {
    const from = props.scheduledFrom;
    const contribution = props.contributions;
    const records = contribution.records;
    if (contribution.scope !== 'own-current-sources') return [{key: 'participant', records}];
    if (!from) {
        if (contribution.groups) return entityCards(contribution.groups, records);
        const keys = presentationKeys(records, recordPresentationKey);
        return records.map((record, index) => ({key: keys[index]!, title: record.context.title, records: [record],
            recordKeys: [keys[index]!], openResource: record.context.mayOpen ? record.context.resource : undefined}));
    }

    const groups = new Map<string, typeof records>();
    for (const entry of records.slice(0, records.length - unscheduledCount.value)) {
        const content = entry.content;
        const arrival = content.kind === 'event-registration' ? content.arrivalDate : undefined;
        const day = content.kind === 'activity-assignment' ? content.day : arrival ? (arrival < from ? from : arrival) : '';
        const group = groups.get(day);
        if (group) group.push(entry);
        else groups.set(day, [entry]);
    }
    return [...groups].map(([day, records]) => ({key: day, day, records, recordKeys: presentationKeys(records, recordPresentationKey)}));
}

/** Consume admitted consecutive entity groups and take Open only from a retained record that has it. */
function entityCards(groups: NonNullable<NormalizedPermissionOwnContributionPageContract['groups']>,
    records: NormalizedPermissionOwnContributionPageContract['records']): PermissionContributionCardGroup[] {
    let offset = 0;
    const cards = groups.map(function entityCard(group) {

        // A group consumes only its server-declared rows, and an admitted row alone supplies its Open destination.
        const selected = records.slice(offset, offset + group.count);
        offset += group.count;
        const openResource = selected.find(record => record.context.mayOpen)?.context.resource;
        const pool = group.type === 'finance' && group.title ? sharedFinancePool(selected) : undefined;
        const first = selected[0]?.content;
        const key = pool && first && 'pool' in first ? hashKey(['pool', first.pool.id])
            : openResource?.resourceType === group.type ? hashKey([group.type, openResource.resourceId])
                : hashKey([group.type, group.title, group.eventTitle]);
        return {key, title: group.title, eventTitle: group.eventTitle, pool, openResource, records: selected,
            recordKeys: presentationKeys(selected, recordPresentationKey)};
    });
    const keys = presentationKeys(groups, (_, index) => cards[index]!.key);
    return cards.map((card, index) => ({...card, key: keys[index]!}));
}

/** A fresh read keeps an exact admitted invoice or pool record. Other rows keep only an unchanged visible record. */
function recordPresentationKey(record: NormalizedPermissionOwnContributionPageContract['records'][number]): string {

    // Use only facts the current projector supplies. Owner and general-description metadata
    // does not identify this viewer's visible records and stays outside its presentation key.
    const {content, context} = record;
    if (content.kind === 'own-invoice') return hashKey([content.kind, content.pool.id, content.invoice.id]);
    if (content.kind === 'financial-participation') return hashKey([content.kind, content.pool.id, content.payer?.share.id]);
    return hashKey([context.title, context.mayOpen ? context.resource : undefined, content]);
}

/** Keep current DOM keys across refresh or reorder only where the presentation has an unambiguous match. */
function presentationKeys<T extends object>(items: readonly T[], keyFor: PermissionContributionPresentationKey<T>): (string | number)[] {

    // Identical-looking rows can represent different sources. Only a retained Query object
    // can preserve their position locally. A newly delivered ambiguous row starts closed.
    const keys = items.map(keyFor);
    const counts = new Map<string, number>();
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
    return items.map(function resolveKey(item, index) {
        const key = keys[index]!;
        if (counts.get(key) === 1) return key;
        const object = toRaw(item);
        const saved = deliveryKeys.get(object);
        if (saved !== undefined) return saved;
        const assigned = ++lastDeliveryKey;
        deliveryKeys.set(object, assigned);
        return assigned;
    });
}

/** Combine the consistent pool facts of a server-grouped card while keeping each financial record unchanged. */
function sharedFinancePool(records: NormalizedPermissionOwnContributionPageContract['records']): PermissionContributionCardGroup['pool'] {
    const first = records[0]?.content;
    if (!first || !('pool' in first)) return;
    const {id, description, status} = first.pool;
    if (!records.every(({content}) => 'pool' in content && sameUuid(content.pool.id, id)
        && content.pool.description === description && content.pool.status === status)) return;
    return {description, status, needsRecalculation: records.some(({content}) => contributionNeedsRecalculation(content))};
}

/** Format a saved calendar day in the selected locale without assuming a numeric US date. */
function commitmentDate(day: string): string | null {
    return formatCivilDate(day, calendarLocale.value, {dateStyle: 'medium'});
}

/** Format each saved wall clock in the selected locale without shifting the underlying slot time. */
function commitmentTimeRange(start: string | null, end: string | null): string {
    const first = formatClockTime(start);
    const last = formatClockTime(end);
    if (first && last) return `${first}–${last}`;
    if (first) return messages.value.t('permissions.ownContributions.startsAt', {time: first});
    if (last) return messages.value.t('permissions.ownContributions.endsAt', {time: last});
    return '';

    /** Use UTC only to carry the saved wall clock into the locale formatter. */
    function formatClockTime(value: string | null): string | null {
        if (!value) return null;
        const parsed = new Date(`2000-01-01T${value}Z`);
        return Number.isFinite(parsed.getTime()) ? clock.value.format(parsed) : null;
    }
}

/** Expand only supplementary details. An admitted item instruction is already visible in the row. */
function hasDetails(content: NormalizedPermissionReviewContributionContentContract): boolean {
    switch (content.kind) {
        case 'packing-assignment': return false;
        case 'drivers-offer': return content.capacity !== null || content.passengers.length > 0;
        case 'drivers-passenger': return !!content.driver;
        case 'activity-assignment': return content.roles.some(role => !!role.title || !!role.description);
        case 'event-registration': return !!content.location || !!content.dietary?.length;
        default: return true;
    }
}
</script>

<template>
    <section ref="result" data-permission-own-contributions>
        <p v-if="!contributions.records.length">{{ messages.t('permissions.ownContributions.none') }}</p>

        <template v-else>
            <component :is="section.title ? 'section' : 'div'" v-for="section in sections" :key="section.key"
                :class="{'mb-4': section.title}">
                <header v-if="section.title" class="mb-3">
                    <h3 class="h5 mb-0 text-break">{{ section.title }}</h3>
                    <time v-if="section.startDate" :datetime="section.startDate" class="small text-body-secondary">{{ commitmentDate(section.startDate) }}</time>
                </header>
                <component :is="own ? CollectionGrid : 'div'" :compact="own && (!scheduledFrom || !!section.title)"
                    :class="{'align-items-start mx-0': own && scheduledFrom && !section.title}">
                    <div v-for="group in section.groups" :key="group.key" :class="{col: own}">
                        <div :class="{'card bg-dark border-secondary': own}">
                            <header v-if="group.title" class="card-header py-3 text-break">
                                <component :is="section.title ? 'h4' : 'h3'" class="h6 mb-0">{{ group.title }}</component>
                                <p v-if="group.eventTitle && group.eventTitle !== group.title && group.eventTitle !== section.title"
                                    class="text-body-secondary small mt-1 mb-0">
                                    {{ messages.t('permissions.ownContributions.eventContext', {title: group.eventTitle}) }}
                                </p>
                                <template v-if="group.pool">
                                    <p class="small text-body-secondary mt-1 mb-0">{{ messages.t(contributionPoolStatusLabels[group.pool.status]) }}</p>
                                    <p v-if="group.pool.description" class="own-instruction small mt-1 mb-0">{{ group.pool.description }}</p>
                                    <p v-if="group.pool.needsRecalculation" class="small text-warning mt-1 mb-0">{{ messages.t('finance.recalculationRequired') }}</p>
                                </template>
                            </header>
                            <h3 v-else-if="scheduledFrom" class="card-header h6 py-3">
                                <i class="bi bi-calendar3 me-2" aria-hidden="true"></i>
                                <time v-if="group.day" :datetime="group.day">{{
                                    formatCivilDate(group.day, calendarLocale, {dateStyle: 'full'})
                                }}</time>
                                <template v-else>{{ messages.t('permissions.ownContributions.noDate') }}</template>
                            </h3>
                            <div :class="{'list-group list-group-flush': own}">
                                <!-- Ordinary Open and proof serve independent guarded actions over their own admitted references. -->
                                <article v-for="(entry, index) in group.records" :key="group.recordKeys?.[index] ?? index"
                                    :class="own ? 'list-group-item bg-transparent text-reset p-3' : 'mb-3'">
                                    <h4 v-if="!own">{{ entry.context.title }}</h4>
                                    <template v-if="own">
                                        <div class="fw-semibold text-break">
                                            <component :is="section.title ? 'h5' : 'h4'" class="h6 fw-semibold mb-0">
                                                <template v-if="'item' in entry.content && entry.content.item.itemTitle">{{ entry.content.item.itemTitle }}</template>
                                                <template v-else>{{ group.title ? messages.t(contributionKindLabels[entry.content.kind]) : entry.context.title }}</template>
                                            </component>
                                            <span v-if="!group.title || 'item' in entry.content || entry.content.kind === 'event-registration' || entry.content.kind === 'own-invoice'"
                                                class="d-block small fw-normal text-body-secondary">
                                                <template v-if="!group.title && 'item' in entry.content && entry.content.item.itemTitle && entry.content.item.itemTitle !== entry.context.title">
                                                    {{ entry.context.title }} ·
                                                </template>
                                                <template v-if="!group.title || ('item' in entry.content && entry.content.item.itemTitle)">
                                                    {{ messages.t(contributionKindLabels[entry.content.kind]) }}
                                                </template>
                                                <template v-if="entry.content.kind === 'activity-assignment'">
                                                    <template v-if="!scheduledFrom"> · {{ commitmentDate(entry.content.day) }}</template>
                                                    <template v-if="!scheduledFrom && (entry.content.startTime || entry.content.endTime)">
                                                        · <span class="text-nowrap">{{ commitmentTimeRange(entry.content.startTime, entry.content.endTime) }}</span>
                                                    </template>
                                                </template>
                                                <template v-else-if="!scheduledFrom && entry.content.kind === 'event-registration' && entry.content.arrivalDate">
                                                    <template v-if="!group.title"> · </template>{{ commitmentDate(entry.content.arrivalDate) }}
                                                    <template v-if="entry.content.departureDate && entry.content.departureDate !== entry.content.arrivalDate">
                                                        · {{ messages.t('permissions.ownContributions.stayUntil', {date: commitmentDate(entry.content.departureDate) ?? ''}) }}
                                                    </template>
                                                </template>
                                                <template v-else-if="entry.content.kind === 'own-invoice'">
                                                    {{ financeMoney(entry.content.invoice.correctedAmount ?? entry.content.invoice.amount, locale) }} ·
                                                    {{ invoiceStatus(entry.content.invoice.status, messages) }}
                                                </template>
                                            </span>
                                            <span v-if="scheduledFrom && entry.content.kind === 'activity-assignment'"
                                                class="d-block small fw-normal mt-1" :class="entry.content.startTime || entry.content.endTime ? 'text-info' : 'text-body-secondary'">
                                                <i class="bi bi-clock me-1" aria-hidden="true"></i>
                                                <span v-if="entry.content.startTime || entry.content.endTime" class="text-nowrap">{{
                                                    commitmentTimeRange(entry.content.startTime, entry.content.endTime)
                                                }}</span>
                                                <template v-else>{{ messages.t('permissions.ownContributions.noTime') }}</template>
                                            </span>
                                            <span v-if="scheduledFrom && entry.content.kind === 'event-registration' && entry.content.arrivalDate
                                                && (entry.content.arrivalDate < scheduledFrom || entry.content.departureDate !== entry.content.arrivalDate)"
                                                class="d-block small fw-normal text-info mt-1">
                                                <i class="bi bi-calendar-range me-1" aria-hidden="true"></i>
                                                <template v-if="entry.content.arrivalDate < scheduledFrom">{{
                                                    messages.t('permissions.ownContributions.inProgress')
                                                }}</template>
                                                <template v-if="entry.content.departureDate && entry.content.departureDate !== entry.content.arrivalDate">
                                                    <template v-if="entry.content.arrivalDate < scheduledFrom"> · </template>
                                                    {{ messages.t('permissions.ownContributions.stayUntil', {date: commitmentDate(entry.content.departureDate) ?? ''}) }}
                                                </template>
                                            </span>
                                        </div>
                                        <p v-if="'item' in entry.content && entry.content.item.itemDescription" class="text-break own-instruction mt-2 mb-0">
                                            {{ entry.content.item.itemDescription }}
                                        </p>
                                        <PermissionContributionDetails v-if="entry.content.kind === 'financial-participation'" :content="entry.content"
                                            :pool-in-card-header="!!group.pool" commitment />
                                        <details v-else-if="hasDetails(entry.content)" class="own-contribution-details mt-2">
                                            <summary class="small">
                                                {{ messages.t('permissions.ownContributions.details') }}<span class="visually-hidden"> {{
                                                    'item' in entry.content ? entry.content.item.itemTitle || entry.context.title : entry.context.title
                                                }}</span>
                                            </summary>
                                            <PermissionContributionDetails :content="entry.content" :proof-url="proofUrl" :pool-in-card-header="!!group.pool" commitment />
                                        </details>
                                    </template>
                                    <template v-else>
                                        <p v-if="entry.context.ownerName">{{ messages.t('permissions.changeReview.owner') }} {{ entry.context.ownerName }}</p>
                                        <p v-if="entry.context.description" class="text-break">{{ entry.context.description }}</p>
                                        <a v-if="entry.context.mayOpen && entry.context.resource" :href="openUrl(entry.context.resource)">
                                            {{ messages.t('permissions.changeReview.open') }}
                                        </a>
                                        <PermissionContributionDetails :content="entry.content" :proof-url="proofUrl" />
                                    </template>
                                    <a v-if="own && !group.title && entry.context.mayOpen && entry.context.resource" :href="openUrl(entry.context.resource)"
                                        class="btn btn-sm btn-outline-light mt-2">
                                        {{ messages.t('permissions.changeReview.open') }}<span class="visually-hidden"> {{ entry.context.title }}</span>
                                    </a>
                                </article>
                            </div>
                            <div v-if="group.openResource" class="card-footer">
                                <a :href="openUrl(group.openResource)" class="btn btn-sm btn-outline-light">
                                    {{ messages.t('permissions.changeReview.open') }}<span class="visually-hidden"> {{
                                        group.openResource.resourceType === 'event' ? group.eventTitle ?? group.title : group.title
                                    }}</span>
                                </a>
                            </div>
                        </div>
                    </div>
                </component>
            </component>
        </template>
    </section>
</template>

<style scoped>
:global(html.frontend-commitments-retaining-viewport) {
    overflow-anchor: none;
}

.own-instruction, .own-contribution-details :deep(.text-break) {
    white-space: pre-line;
}
</style>
