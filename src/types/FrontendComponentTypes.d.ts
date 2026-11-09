import type {
    FrontendActionState, FrontendCheckboxChoice, FrontendEntityCardInteraction, FrontendLoadingSkeleton,
    FrontendEventPickerSelection, FrontendEventPickerSource, FrontendRequestScope, FrontendPlainMessageKey,
} from './FrontendUiTypes';
import type {components} from './api/v1';
import type {MessageKey} from './LocalizationTypes';

/** Frontend Component contracts. */

/** Private frontend component contracts, kept separate from runtime implementations. */
export type ActionButtonProps = {
    state?: FrontendActionState;
    pending?: boolean;
    disabled?: boolean;
    showSpinner?: boolean;
    unstyled?: boolean;
    variant?: string;
    type?: 'button' | 'submit';
};

export type AppAccordionButtonProps = {
    expanded: boolean;
    controls?: string;
    disabled?: boolean;
};

export type AppAccordionButtonEmits = {
    click: [
        source: MouseEvent
    ];
};

export type AppDialogProps = {
    open: boolean;
    id?: string;
    title: string;
    subtitle?: string;
    pending?: boolean;
    compact?: boolean;

    // Feature dialogs preserve geometry/type without replacing this
    // shared focus, pending-dismissal and portal owner. Defaults retain Settings.
    standard?: boolean;
    titleClass?: string;
    titleIcon?: string;
    closeClass?: string;
    contentClass?: string;
    footerClass?: string;
    fullscreenOnSmall?: boolean;
    initialFocus?: string;
};

export type AppDialogEmits = {
    close: [
    ];
};

export type AppHeaderEmits = {
    localeError: [
    ];
    localeRecovered: [
    ];
};

export type AppNavigationDropdownProps = {
    label: string;
    icon?: string;
    alignEnd?: boolean;
    navigation?: boolean;

    // Menu markup follows the caller's presentation independently of whether
    // this disclosure belongs to navigation, a card, or an ordinary filter form.
    menuTag?: 'ul' | 'div';
    triggerClass?: string;
    triggerLabel?: string;
};

export type AppTabListProps = {
    modelValue: string;
    tabs: readonly {
        key: string;
        label: string;
        id: string;
        controls: string;
        icon?: string;
    }[];
    linkClass?: string;
    variant?: 'pills' | 'tabs';
    disabled?: boolean;
};

export type AppTabListEmits = {
    'update:modelValue': [
        value: string
    ];
};

export type ChoiceCheckboxesProps<Value extends string> = {
    choices: readonly FrontendCheckboxChoice<Value>[];
    selected: readonly Value[];
    idPrefix: string;
    name: string;
    disabled?: boolean;
};

export type ChoiceCheckboxesEmits<Value extends string> = {
    change: [
        value: Value,
        checked: boolean
    ];
};

export type EntityCardProps = {
    card: components['schemas']['EntityCard'];
    interaction: FrontendEntityCardInteraction;
    disabled?: boolean;
    navigationState?: FrontendActionState;
    expansion?: boolean;
    expansionHref?: string;
    filtered?: boolean;
    readRevision?: number;
    active?: boolean;
    personalVisibility?: boolean;
};

export type EntityCardEmits = {
    visibility: [
        value: components['schemas']['EntityCard']['visibility']
    ];
    expand: [
    ];
    archive: [
        restore: boolean
    ];
    automate: [
        paused: boolean
    ];
    remove: [
    ];
};

export type EntityDescriptionProps = {
    description?: string | null;
    separator?: boolean;
    paragraphId?: string | null;
    paragraphClass?: string;
};

export type EntityDetailReadStateProps = {
    denied: boolean;
    error: Error | null;
    hasData: boolean;
    pending: boolean;
    refreshing?: boolean;
    lastUpdatedAt?: number;
    retryAt?: number;
    skeleton?: FrontendLoadingSkeleton;
};

export type EntityHeaderEmits = {
    settings: [
    ];
};

export type EventPickerProps = {
    modelValue: string | null;
    current?: FrontendEventPickerSelection | null;
    source: FrontendEventPickerSource;
    disabled?: boolean;
    prefix: string;
    inline?: boolean;
    active?: boolean;
};

export type EventPickerEmits = {
    'update:modelValue': [
        value: string | null
    ];
};

export type FileFieldProps = {
    id: string;
    name?: string;
    label: string;
    labelIcon?: string;
    labelClass?: string;
    selectedFile: File | null;
    disabled?: boolean;
    dark?: boolean;
    hydrationDraft?: boolean;
    accept?: string;
    required?: boolean;
    describedBy?: string;
};

export type FileFieldEmits = {
    choose: [
        file: File | null
    ];
};

export type FormFieldProps = {
    id: string;
    name?: string | null;
    label: string;
    labelFor?: string;
    labelClass?: string;
    requiredMarker?: boolean;
    modelValue?: string;
    checked?: boolean;
    checkboxValue?: string;
    multiline?: boolean;
    rows?: number;
    type?: string;
    lexicalNumber?: boolean;
    required?: boolean;
    maxLength?: number;
    minLength?: number;
    min?: string | number;
    max?: string | number;
    step?: string | number;
    autocomplete?: string;
    disabled?: boolean;
    pending?: boolean;
    readOnly?: boolean;
    controlClass?: string;
    placeholder?: string;
    labelIcon?: string;
    inputIcon?: string;
    largeGroup?: boolean;
    groupClass?: string;
    inputMode?: 'email' | 'text' | 'numeric' | 'decimal';
    ariaLabel?: string;
    controlData?: Record<`data-${string}`, string | number | boolean | undefined>;
    state?: 'valid' | 'invalid';
    describedBy?: string;
};

export type FormFieldEmits = {
    'update:modelValue': [
        value: string
    ];
    'update:checked': [
        value: boolean
    ];
    focus: [
    ];
    blur: [
    ];
};

export type InlineCellProps = {
    value: string | number | null;
    token?: string;
    editable: boolean;

    // Field affordance can be broader than its browser write guard.
    // The feature supplies that distinction; this component derives no grants.
    writeAdmission?: boolean;
    label: string;
    numeric?: boolean;

    // Input presentation does not define a feature's accepted values. Callers opt
    // into constraints only where their editor already enforces them.
    required?: boolean;
    maxLength?: number;
    disabled?: boolean;
    tag?: string;
    multiline?: boolean;
    rows?: number;
    placeholder?: string;
    save: (value: string, token: string) => Promise<boolean>;
};

export type InlineCellEmits = {
    editing: [
        active: boolean
    ];
    denied: [
        source?: Event
    ];
};

export type LoadingSkeletonProps = {
    label?: string;
    page?: boolean;
    decorative?: boolean;
    fieldWidths?: readonly number[];
};

export type RefreshButtonProps = {
    state: FrontendActionState;
    showLabel?: boolean;
};

export type RefreshButtonEmits = {
    refresh: [
    ];
};

export type TimezoneOptionsProps = {
    id: string;
    search: string;
    zones: string[];
    common: string[];
    selected: string;
    label: (zone: string) => string;
    disabled?: boolean;
};

export type TimezoneOptionsEmits = {
    'update:search': [
        value: string
    ];
    choose: [
        zone: string
    ];
};

export type TimezonePickerProps = {
    modelValue: string;
    id: string;
    disabled?: boolean;
    reference?: string | null;
    mode?: 'inline' | 'modal';
};

/** Frontend Creation contracts. */

/** Creation features retain their fields and collection rules. This contract
 * supplies only admission, command delivery and the confirmed destination. */
export interface FrontendCreationOptions<Result> {
    dirty(): boolean;
    eligible(): boolean;
    readEntry(scope: FrontendRequestScope, returnTo: string): Promise<components['schemas']['PageEntryOutcome']>;
    navigateEntry(outcome: components['schemas']['PageEntryOutcome'], scope: FrontendRequestScope, origin: string): Promise<boolean>;
    destination(result: Result): string;
    success: FrontendPlainMessageKey;
    unknownMessage: FrontendPlainMessageKey;
}

/** Collect only after fresh admission. A feature can report local validation and
 * return no operation without creating an uncertain command or releasing input. */
export type FrontendCreationCollector<Result> = () => ((scope: FrontendRequestScope) => Promise<Result>) | undefined;

/** Admission feedback is presentation supplied by the actual read owner. A
 * successful receipt and retry state never come from the form's local draft. */
export interface FrontendCreationAdmissionNotice {
    error: Error | null | undefined;
    lastUpdatedAt?: number;
    retryAt?: number;
    action: FrontendActionState;
    stale?: boolean;
    kind?: 'warning' | 'danger';
}

/** Root forms share only these two warnings. Page denial, ordinary command
 * errors, uncertainty and confirmed navigation retain their own placement. */
export interface FrontendCreationAdmissionNoticesProps {
    read: FrontendCreationAdmissionNotice;
    submission: FrontendCreationAdmissionNotice;
}

export type EventCreation = components['schemas']['EventCreateEntry'] & {values?: components['schemas']['EventCreateInput']; sourceId?: string | null};

export type PackingRow = Omit<components['schemas']['PackingDuplicateItem'], 'maxAssignees' | 'description'>
    & {key: number; maxAssignees: string; description: string};

export type SurveysCreation = components['schemas']['SurveyCreateEntry'] & {values?: components['schemas']['SurveyDuplicate']; sourceId?: string | null};

/** Admission can qualify a new submission or an explicit recovery read, never replay it. */

export type FrontendCreationAdmissionPurpose = 'submission' | 'recovery';

export type CreationAdmissionNoticesEmits = {
    retryRead: [
    ];
    retrySubmission: [
    ];
};

/** Frontend Guest Entry contracts. */

/** A feature owns admission, query identity and canonical destination. The shared
 * guest page owns only the repeated identity choices, draft and presentation. */
export interface FrontendGuestEntryProps {
    entry?: components['schemas']['GuestEntry'];
    resourceId: string;
    destination: string;
    titleKey: MessageKey;

    /** Select contextual guidance and confirmation; features still own admission and commands. */
    presentation?: 'generic' | 'event';
    queryKey: readonly unknown[];
    readEntry: (scope: FrontendRequestScope, signal?: AbortSignal) => Promise<components['schemas']['GuestEntry']>;
    registerGuest: (input: components['schemas']['GuestRegistrationInput'], scope: FrontendRequestScope) => Promise<components['schemas']['IdentityResult']>;
}

/** Shared editor lifecycle: closing, confirmed saving and loss of current access. */
export type FrontendEditorEmits = {
    close: [];
    saved: [];
    accessLost: [];
};

/** A presentation-only close event carries no mutation or permission state. */
export type FrontendCloseEmits = {
    close: [];
};
