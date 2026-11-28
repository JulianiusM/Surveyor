<script setup lang="ts">
/**
 * Present the seven admitted contribution families for self-view and consequence review. Existing Event and
 * finance formatters keep source wording and monetary values. The retained own host alone supplies the proof
 * destination; comparison and ordinary resource access stay with the calling views.
 */
import type {PermissionContributionDetailsProps} from '../../../types/browser/FrontendPermissionTypes';
import {computed} from 'vue';
import {useFrontend} from '../../app/context';
import {eventDietaryLabel, formatEventDate} from '../../features/event/presentation';
import {financeDate, financeMoney, financeShareStatusClass, invoiceStatus} from '../../features/finance/presentation/presentation';
import {contributionCalendarLocale, contributionKindLabels, contributionNeedsRecalculation, contributionPoolStatusLabels} from './contributionLabels';

const props = defineProps<PermissionContributionDetailsProps>();
const {messages, locale} = useFrontend();
const calendarLocale = computed(() => contributionCalendarLocale(locale.value));
const settlementNotice = computed(() => props.content.kind === 'financial-participation'
    ? props.content.settledShareNotice ?? props.content.payer?.share.settledShareNotice : undefined);

/** A pooled card can leave a share with no further details beyond its visible summary. */
const financialDetails = computed(() => {
    const content = props.content;
    if (!props.poolInCardHeader || content.kind !== 'financial-participation') return true;
    const share = content.payer?.share;
    return Boolean(content.membership || content.allocation || content.adjustments.length || content.payer?.components.length
        || share?.coveredNames.length || share?.notes.length || (content.coverageKnown && share?.coverageKnown));
});
</script>

<template>
    <h5 v-if="!commitment">{{ messages.t(contributionKindLabels[content.kind]) }}</h5>
    <template v-if="'item' in content">
        <p v-if="!commitment && content.item.itemTitle">{{ content.item.itemTitle }}</p>
        <p v-if="!commitment && content.item.itemDescription" class="text-break">{{ content.item.itemDescription }}</p>
    </template>
    <template v-if="content.kind === 'drivers-offer'">
        <p v-if="content.capacity !== null">{{ messages.t('permissions.changeReview.seats') }} {{ content.capacity }}</p>
        <ul v-if="content.passengers.length">
            <li v-for="(passenger, passengerIndex) in content.passengers" :key="passengerIndex">{{ passenger }}</li>
        </ul>
    </template>
    <p v-if="content.kind === 'drivers-passenger' && content.driver">
        {{ messages.t('permissions.changeReview.driver') }} {{ content.driver }}
    </p>
    <template v-if="content.kind === 'activity-assignment'">
        <p v-if="!commitment">{{ formatEventDate(content.day, calendarLocale) }} {{ content.startTime }} {{ content.endTime }}</p>
        <ul v-if="content.roles.length">
            <li v-for="(role, roleIndex) in content.roles" :key="roleIndex">
                <strong v-if="role.title">{{ role.title }}</strong>
                <p v-if="role.description" class="text-break">{{ role.description }}</p>
            </li>
        </ul>
        <template v-if="!commitment">
            <template v-for="(field, fieldIndex) in content.sharedText" :key="fieldIndex">
                <strong>{{ field.title }}</strong>
                <p v-if="field.text" class="text-break">{{ field.text }}</p>
            </template>
        </template>
    </template>
    <template v-if="content.kind === 'event-registration'">
        <p v-if="!commitment">{{ formatEventDate(content.startDate, calendarLocale) }} – {{ formatEventDate(content.endDate, calendarLocale) }}</p>
        <p v-if="content.location">{{ content.location }}</p>
        <p v-if="!commitment && (content.arrivalDate || content.departureDate)">
            {{ messages.t('permissions.changeReview.attendance') }}
            {{ formatEventDate(content.arrivalDate, calendarLocale) }} – {{ formatEventDate(content.departureDate, calendarLocale) }}
        </p>
        <ul v-if="content.dietary?.length">
            <li v-for="(answer, answerIndex) in content.dietary" :key="answerIndex">
                {{ eventDietaryLabel(messages, answer.choice) }} <span v-if="answer.additionalInfo">{{ answer.additionalInfo }}</span>
            </li>
        </ul>
    </template>

    <!-- Finance formats saved evidence with the existing locale owners. It never computes a replacement allocation. -->
    <template v-if="!poolInCardHeader && 'pool' in content">
        <p v-if="!commitment">{{ content.pool.name }} · {{ messages.t(contributionPoolStatusLabels[content.pool.status]) }}</p>
        <p v-if="commitment && content.kind === 'own-invoice'" class="small text-body-secondary">{{ messages.t(contributionPoolStatusLabels[content.pool.status]) }}</p>
        <p v-if="(!commitment || content.kind === 'own-invoice') && content.pool.description" class="text-break">{{ content.pool.description }}</p>
        <p v-if="contributionNeedsRecalculation(content)"
            class="small text-warning mt-2 mb-1">{{ messages.t('finance.recalculationRequired') }}</p>
    </template>
    <template v-if="content.kind === 'own-invoice'">
        <p>
            <template v-if="!commitment">#{{ content.invoice.id }} · </template>{{ financeDate(content.invoice.createdAt, calendarLocale) }}
            <template v-if="!commitment"> · {{ invoiceStatus(content.invoice.status, messages) }}</template>
        </p>
        <p>{{ messages.t('finance.amount') }} {{ financeMoney(content.invoice.amount, locale) }}</p>
        <p v-if="content.invoice.description" class="text-break">{{ content.invoice.description }}</p>
        <p v-if="content.invoice.correctedAmount !== null">
            {{ messages.t('permissions.changeReview.correctedAmount') }} {{ financeMoney(content.invoice.correctedAmount, locale) }}
        </p>
        <p v-if="content.invoice.correctedDescription" class="text-break">{{ content.invoice.correctedDescription }}</p>
        <p v-if="content.invoice.rejectionReason">{{ content.invoice.rejectionReason }}</p>
        <p v-if="content.invoice.recordedByName" class="text-break">{{ messages.t('permissions.changeReview.recorder') }} {{ content.invoice.recordedByName }}</p>
        <p v-else-if="content.invoice.organizerRecorded">{{ messages.t('permissions.changeReview.organizerRecorded') }}</p>
        <!-- Only the retained-own host has a qualified proof action; access is checked again on delivery. -->
        <p v-if="content.invoice.hasProof && proofUrl">
            <a :href="proofUrl({poolId: content.invoice.poolId, invoiceId: content.invoice.id})"
                :title="content.invoice.proofOriginalName || messages.t('finance.invoiceProof')" target="_blank" rel="noopener noreferrer">
                {{ messages.t('finance.viewProof') }}
            </a>
        </p>
        <p v-else-if="content.invoice.hasProof">
            <template v-if="content.invoice.proofOriginalName">{{ messages.t('finance.proof') }} {{ content.invoice.proofOriginalName }}</template>
            <template v-else>{{ messages.t('permissions.changeReview.proofAvailable') }}</template>
        </p>
    </template>
    <template v-if="content.kind === 'financial-participation'">
        <div v-if="content.payer" class="mt-2">
            <div class="d-flex flex-wrap align-items-baseline gap-2">
                <strong class="fs-5">{{ financeMoney(content.payer.share.amount, locale) }}</strong>
                <span class="badge" :class="financeShareStatusClass(content.payer.share.status)">{{ content.payer.share.statusLabel }}</span>
            </div>
            <p class="small text-body-secondary mb-1">{{ content.payer.share.caption }}</p>
        </div>
        <p v-else-if="commitment && content.allocation" class="mb-1 mt-2">
            {{ messages.t('permissions.changeReview.allocation') }} <strong>{{ financeMoney(content.allocation.amount, locale) }}</strong>
        </p>
        <p v-else-if="commitment && content.membership" class="mt-2 mb-1">{{ messages.t(content.membership.basis === 'current'
            ? 'permissions.changeReview.currentMembership' : 'permissions.changeReview.savedMembership') }}</p>
        <p v-if="content.coveredBy" class="small text-break mb-1">{{ messages.t('finance.coveredByParticipant', {payer: content.coveredBy.name}) }}</p>
        <p v-if="!content.coverageKnown" class="small text-body-secondary mb-1">{{ messages.t('permissions.changeReview.unknownCoverage') }}</p>
        <div v-if="settlementNotice" class="small text-warning text-break mb-1">
            <strong>{{ settlementNotice.label }}</strong>
            <p class="mb-0">{{ settlementNotice.description }}</p>
        </div>
        <component v-if="financialDetails" :is="commitment ? 'details' : 'div'" class="small mt-2">
            <summary v-if="commitment">{{ messages.t('permissions.ownContributions.details') }}<span class="visually-hidden"> {{ content.pool.name }}</span></summary>
            <div class="vstack gap-2" :class="{'mt-2': commitment}">
                <div v-if="commitment && !poolInCardHeader" class="text-break">
                    <p class="mb-1 text-body-secondary">{{ messages.t(contributionPoolStatusLabels[content.pool.status]) }}</p>
                    <p v-if="content.pool.description" class="mb-0">{{ content.pool.description }}</p>
                </div>
                <section v-if="content.membership">
                    <h6 class="fw-semibold mb-1">{{ messages.t(content.membership.basis === 'current'
                        ? 'permissions.changeReview.currentMembership' : 'permissions.changeReview.savedMembership') }}</h6>
                    <dl class="invoice-share-breakdown mb-0">
                        <dt>{{ messages.t('permissions.changeReview.factor') }}</dt>
                        <dd>{{ content.membership.factor ?? messages.t('common.unknown') }}</dd>
                        <dt>{{ messages.t('permissions.changeReview.exemption') }}</dt>
                        <dd>{{ messages.t(content.membership.isExempt === null ? 'common.unknown' : content.membership.isExempt ? 'common.yes' : 'common.no') }}</dd>
                    </dl>
                </section>
                <section v-if="content.allocation">
                    <h6 class="fw-semibold mb-1">{{ messages.t('permissions.changeReview.allocation') }}</h6>
                    <dl class="invoice-share-breakdown mb-0">
                        <dt>{{ messages.t('finance.amount') }}</dt><dd>{{ financeMoney(content.allocation.amount, locale) }}</dd>
                        <dt>{{ messages.t('permissions.changeReview.factor') }}</dt><dd>{{ content.allocation.factor }}</dd>
                        <dt>{{ messages.t('permissions.changeReview.exemption') }}</dt>
                        <dd>{{ messages.t(content.allocation.isExempt ? 'common.yes' : 'common.no') }}</dd>
                    </dl>
                </section>
                <section v-if="content.adjustments.length">
                    <h6 class="fw-semibold mb-1">{{ messages.t('finance.adjustments') }}</h6>
                    <ul class="ps-3 mb-0">
                        <li v-for="(adjustment, index) in content.adjustments" :key="index" class="text-break">
                            <strong>{{ financeMoney(adjustment.amount, locale) }}</strong> <span>{{ adjustment.note }}</span>
                            <small class="d-block text-body-secondary">{{ messages.t(adjustment.subtractFromPool
                                ? 'permissions.changeReview.subtractsFromPool' : 'permissions.ownContributions.adjustsShare') }}</small>
                        </li>
                    </ul>
                </section>
                <template v-if="content.payer">
                    <section v-if="content.payer.components.length">
                        <h6 class="fw-semibold mb-1">{{ messages.t('finance.calculationDetails') }}</h6>
                        <dl class="invoice-share-breakdown mb-0">
                            <template v-for="component in content.payer.components" :key="component.key">
                                <dt class="text-break">{{ component.label }}</dt>
                                <dd>{{ financeMoney(String(component.amount), locale) }}</dd>
                            </template>
                        </dl>
                    </section>
                    <section v-if="content.payer.share.coveredNames.length">
                        <h6 class="fw-semibold mb-1">{{ messages.t('finance.coveredParticipants') }}</h6>
                        <ul class="ps-3 mb-0">
                            <li v-for="(name, index) in content.payer.share.coveredNames" :key="index" class="text-break">{{ name }}</li>
                        </ul>
                    </section>
                    <p v-else-if="content.coverageKnown && content.payer.share.coverageKnown" class="mb-0">{{ messages.t('finance.ownShare') }}</p>
                    <section v-if="content.payer.share.notes.length">
                        <h6 class="fw-semibold mb-1">{{ messages.t('finance.calculationNotes') }}</h6>
                        <ul class="ps-3 mb-0">
                            <li v-for="(note, index) in content.payer.share.notes" :key="index" class="text-break">{{ note }}</li>
                        </ul>
                    </section>
                </template>
            </div>
        </component>
    </template>
</template>
