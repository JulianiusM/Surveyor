/** Organize the admitted permission catalogue around practical work in Access and Permission links. */

import type {Translator} from '../../../types/shared/LocalizationTypes';

const actionNames = {
    'resource.read': 'permissions.rules.openPage',
    'resource.title.edit': 'permissions.rules.changeTitle',
    'resource.description.edit': 'permissions.rules.changeDescription',
    'resource.header.edit': 'permissions.rules.changeImage',
    'resource.delete': 'permissions.rules.deletePage',
    'resource.duplicate': 'permissions.rules.copyPage',
    'resource.export': 'permissions.rules.download',
} as const;

export const permissionRuleTasks = {
    view: 'permissions.rules.taskView',
    participate: 'permissions.rules.taskParticipate',
    organize: 'permissions.rules.taskOrganize',
    settings: 'permissions.rules.taskSettings',
} as const;

export const permissionRuleQuestions = {
    use: 'permissions.rules.useQuestion',
    share: 'permissions.rules.shareQuestion',
    appoint: 'permissions.rules.appointQuestion',
    pass: 'permissions.rules.passQuestion',
} as const;

/** Name what access enables without assuming who the reader is. */
export const permissionRuleAbilities = {
    use: 'permissions.links.grantUse',
    share: 'permissions.links.grantShare',
    appoint: 'permissions.links.grantAppoint',
    pass: 'permissions.links.grantPass',
} as const;

/** Use the same approachable title for common actions in settings, linked Event settings and links. */
export function permissionActionName(capability: string, fallback: string, translate: Translator): string {
    return Object.hasOwn(actionNames, capability) ? translate(actionNames[capability as keyof typeof actionNames]) : fallback;
}

/** Pick a display group only. The exact action and its authority stay with the supplied catalogue pair. */
export function permissionTaskForCapability(capability: string): keyof typeof permissionRuleTasks {
    if (capability.endsWith('.read') || capability === 'resource.export') return 'view';
    if (capability === 'self.contribute' || capability === 'items.add' || capability === 'items.own.manage'
        || capability === 'activity.assignments.own.manage') return 'participate';
    if (capability.startsWith('resource.') || capability === 'connections.manage' || capability === 'event.configure'
        || capability === 'activity.dates.edit') return 'settings';
    return 'organize';
}
