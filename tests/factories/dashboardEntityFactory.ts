import type {DashboardEntityCase} from '../../src/types/TestDomainTypes';
import {createEntityBase, createExpectedEntity} from './entitiesFactory';

export function createDashboardEntityCase(overrides: Partial<DashboardEntityCase> = {}): DashboardEntityCase {
    const survey = createEntityBase({
        id: 'survey-1',
        title: 'Camp Survey',
        description: 'Choose dates',
        headerImg: 'survey.png',
    });
    const event = createEntityBase({
        id: 'event-1',
        title: 'Summer Camp',
    });

    const baseCase: DashboardEntityCase = {
        description: 'flattens mixed dashboard entity groups into unified cards',
        dashboardEntities: {
            surveys: [survey],
            events: [event],
        },
        expectedEntities: [
            createExpectedEntity('survey', survey),
            createExpectedEntity('event', event),
        ],
    };

    return {
        ...baseCase,
        ...overrides,
        dashboardEntities: overrides.dashboardEntities ?? baseCase.dashboardEntities,
        expectedEntities: overrides.expectedEntities ?? baseCase.expectedEntities,
    };
}
