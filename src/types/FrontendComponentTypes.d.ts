import type {FrontendActionState, FrontendCheckboxChoice, FrontendEntityCardInteraction, FrontendLoadingSkeleton, FrontendEventPickerSelection, FrontendEventPickerSource} from './FrontendUiTypes';
import type {components} from './api/v1';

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
    token: string;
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
