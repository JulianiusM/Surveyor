/**
 * Builds structured message content for production email-renderer tests.
 * The default exercises headings, preheader, paragraphs, labelled details, sections, action links and a privacy notice
 * in one complete value.
 * Overrides replace selected fields without rendering or delivering the email, allowing escaping/absence/layout
 * assertions to remain independent.
 * This module creates no SMTP transport and contains only fictitious public example addresses.
 */

import type {StructuredEmailContent} from '../../src/types/server/EmailTypes';

/**
 * Build a fresh structured email input exercising each supported rendering section.
 * Optional overrides replace complete selected fields rather than merging nested sections or invoking the renderer
 * under test.
 * The returned content uses fictitious examples and causes no SMTP delivery, account lookup or saved notification.
 */
export function createStructuredEmailContent(
    overrides: Partial<StructuredEmailContent> = {},
): StructuredEmailContent {
    return {
        eyebrow: 'Event update',
        heading: 'Your event details are ready',
        preheader: 'A concise summary of your event update.',
        greeting: 'Hello Taylor,',
        paragraphs: ['Everything is ready for your upcoming event.'],
        details: [
            {label: 'Event', value: 'Summer retreat'},
            {label: 'Status', value: 'Confirmed'},
        ],
        sections: [{title: 'Next steps', items: ['Review your details', 'Contact the organizer with questions']}],
        action: {label: 'View event', url: 'https://surveyor.example/event/event-1'},
        notice: 'Keep your personal access links private.',
        ...overrides,
    };
}
