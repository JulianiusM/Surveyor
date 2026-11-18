<script setup lang="ts">
/**
 * Present the seven admitted contribution families for self-view and consequence review. Existing Event and
 * finance formatters keep source wording and monetary values. The retained own host alone supplies the proof
 * destination; comparison and ordinary resource access stay with the calling views.
 */
import type {PermissionContributionDetailsProps} from '../../../types/browser/FrontendPermissionTypes';
import {useFrontend} from '../../app/context';
import {eventDietaryLabel, formatEventDate} from '../../features/event/presentation';
import {financeDate, financeMoney, invoiceStatus} from '../../features/finance/presentation/presentation';

defineProps<PermissionContributionDetailsProps>();
const {messages, locale} = useFrontend();

// Map finite contribution and pool kinds to the shared local wording.
const contributionLabels = {
    'packing-assignment': 'permissions.changeReview.packing',
    'drivers-offer': 'permissions.changeReview.offer',
    'drivers-passenger': 'permissions.changeReview.passenger',
    'activity-assignment': 'permissions.changeReview.activity',
    'event-registration': 'permissions.changeReview.registration',
    'own-invoice': 'permissions.changeReview.invoice',
    'financial-participation': 'permissions.changeReview.financialParticipation',
} as const;
const poolStatusLabels = {
    OPEN: 'permissions.changeReview.poolOpen',
    ORGANIZER_ONLY: 'permissions.changeReview.poolOrganizer',
    CLOSED: 'finance.closed',
} as const;
</script>

<template>
    <h5>{{ messages.t(contributionLabels[content.kind]) }}</h5>
    <template v-if="'item' in content">
        <p v-if="content.item.itemTitle">{{ content.item.itemTitle }}</p>
        <p v-if="content.item.itemDescription" class="text-break">{{ content.item.itemDescription }}</p>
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
        <p>{{ formatEventDate(content.day, locale) }} {{ content.startTime }} {{ content.endTime }}</p>
        <ul v-if="content.roles.length">
            <li v-for="(role, roleIndex) in content.roles" :key="roleIndex">
                <strong v-if="role.title">{{ role.title }}</strong>
                <p v-if="role.description" class="text-break">{{ role.description }}</p>
            </li>
        </ul>
        <template v-for="(field, fieldIndex) in content.sharedText" :key="fieldIndex">
            <strong>{{ field.title }}</strong>
            <p v-if="field.text" class="text-break">{{ field.text }}</p>
        </template>
    </template>
    <template v-if="content.kind === 'event-registration'">
        <p>{{ formatEventDate(content.startDate, locale) }} – {{ formatEventDate(content.endDate, locale) }}</p>
        <p v-if="content.location">{{ content.location }}</p>
        <p v-if="content.arrivalDate || content.departureDate">
            {{ messages.t('permissions.changeReview.attendance') }}
            {{ formatEventDate(content.arrivalDate, locale) }} – {{ formatEventDate(content.departureDate, locale) }}
        </p>
        <ul v-if="content.dietary?.length">
            <li v-for="(answer, answerIndex) in content.dietary" :key="answerIndex">
                {{ eventDietaryLabel(messages, answer.choice) }} <span v-if="answer.additionalInfo">{{ answer.additionalInfo }}</span>
            </li>
        </ul>
    </template>

    <!-- Finance formats saved evidence with the existing locale owners. It never computes a replacement allocation. -->
    <template v-if="'pool' in content">
        <p>{{ content.pool.name }} · {{ messages.t(poolStatusLabels[content.pool.status]) }}</p>
        <p v-if="content.pool.description" class="text-break">{{ content.pool.description }}</p>
        <p v-if="content.pool.needsRecalculation" class="text-warning">{{ messages.t('finance.recalculationRequired') }}</p>
    </template>
    <template v-if="content.kind === 'own-invoice'">
        <p>#{{ content.invoice.id }} · {{ financeDate(content.invoice.createdAt, locale) }}
            · {{ invoiceStatus(content.invoice.status, messages) }}</p>
        <p>{{ messages.t('finance.amount') }} {{ financeMoney(content.invoice.amount, locale) }}</p>
        <p v-if="content.invoice.description" class="text-break">{{ content.invoice.description }}</p>
        <p v-if="content.invoice.correctedAmount !== null">
            {{ messages.t('permissions.changeReview.correctedAmount') }} {{ financeMoney(content.invoice.correctedAmount, locale) }}
        </p>
        <p v-if="content.invoice.correctedDescription" class="text-break">{{ content.invoice.correctedDescription }}</p>
        <p v-if="content.invoice.rejectionReason">{{ content.invoice.rejectionReason }}</p>
        <p v-if="content.invoice.recordedByName">{{ messages.t('permissions.changeReview.recorder') }} {{ content.invoice.recordedByName }}</p>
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
        <div v-if="content.membership" class="mb-2">
            <strong>{{ messages.t(content.membership.basis === 'current' ? 'permissions.changeReview.currentMembership' : 'permissions.changeReview.savedMembership') }}</strong>
            <div>{{ messages.t('permissions.changeReview.factor') }} {{ content.membership.factor ?? messages.t('common.unknown') }}</div>
            <div>{{ messages.t('permissions.changeReview.exemption') }}
                {{ messages.t(content.membership.isExempt === null ? 'common.unknown' : content.membership.isExempt ? 'common.yes' : 'common.no') }}
            </div>
        </div>
        <div v-if="content.allocation" class="mb-2">
            <strong>{{ messages.t('permissions.changeReview.allocation') }} {{ financeMoney(content.allocation.amount, locale) }}</strong>
            <div>{{ messages.t('permissions.changeReview.factor') }} {{ content.allocation.factor }}</div>
            <div>{{ messages.t('permissions.changeReview.exemption') }} {{ messages.t(content.allocation.isExempt ? 'common.yes' : 'common.no') }}</div>
        </div>
        <ul v-if="content.adjustments.length">
            <li v-for="(adjustment, adjustmentIndex) in content.adjustments" :key="adjustmentIndex">
                {{ financeMoney(adjustment.amount, locale) }} {{ adjustment.note }}
                <small v-if="adjustment.subtractFromPool">{{ messages.t('permissions.changeReview.subtractsFromPool') }}</small>
            </li>
        </ul>
        <p v-if="content.coveredBy">{{ messages.t('finance.coveredByParticipant', {payer: content.coveredBy.name}) }}</p>
        <p v-if="!content.coverageKnown">{{ messages.t('permissions.changeReview.unknownCoverage') }}</p>
        <p v-if="content.settledShareNotice" class="text-warning">{{ content.settledShareNotice.description }}</p>
        <template v-if="content.payer">
            <p>{{ financeMoney(content.payer.share.amount, locale) }} · {{ content.payer.share.statusLabel }}</p>
            <p>{{ content.payer.share.caption }}</p>
            <ul>
                <li v-for="component in content.payer.components" :key="component.key">
                    {{ component.label }} {{ financeMoney(String(component.amount), locale) }}
                </li>
                <li v-for="(name, nameIndex) in content.payer.share.coveredNames" :key="`covered-${nameIndex}`">{{ name }}</li>
                <li v-for="(note, noteIndex) in content.payer.share.notes" :key="`note-${noteIndex}`">{{ note }}</li>
            </ul>
        </template>
    </template>
</template>
