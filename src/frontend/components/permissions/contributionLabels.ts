/** Shared wording and display facts for retained contribution cards and full contribution evidence. */
import type {NormalizedPermissionReviewContributionContentContract} from '../../../types/shared/ApiSchemas';

export const contributionKindLabels = {
    'packing-assignment': 'permissions.changeReview.packing',
    'drivers-offer': 'permissions.changeReview.offer',
    'drivers-passenger': 'permissions.changeReview.passenger',
    'activity-assignment': 'permissions.changeReview.activity',
    'event-registration': 'permissions.changeReview.registration',
    'own-invoice': 'permissions.changeReview.invoice',
    'financial-participation': 'permissions.changeReview.financialParticipation',
} as const;

export const contributionPoolStatusLabels = {
    OPEN: 'permissions.changeReview.poolOpen',
    ORGANIZER_ONLY: 'permissions.changeReview.poolOrganizer',
    CLOSED: 'finance.closed',
} as const;

/** Preserve the existing recalculation notice if either admitted Finance projection carries it. */
export function contributionNeedsRecalculation(content: NormalizedPermissionReviewContributionContentContract): boolean {
    return 'pool' in content && Boolean(content.pool.needsRecalculation
        || (content.kind === 'financial-participation' && content.payer?.share.needsRecalculation));
}

/** Commitments use a day-first calendar for the app's English catalog and each other selected locale's conventions. */
export function contributionCalendarLocale(locale: string): string {
    return locale === 'en' ? 'en-GB' : locale;
}
