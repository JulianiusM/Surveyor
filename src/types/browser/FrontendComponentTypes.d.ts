/**
 * Defines the browser's shared component props/events and feature adapters for form, dialog, navigation, creation and guest-entry journeys.
 * Generated API selections remain the saved-data/request owners; local Vue/DOM inputs describe rendering, lexical drafts, selected
 * Files, controlled choices and explicit intent. Actual action/read/command/identity owners supply current admission and recovery.
 * These contracts let feature forms reuse common controls and one creation/guest workflow without duplicating endpoints, persistence,
 * permission decisions or independently retained input/command state.
 */

import type {
    EntityCardContract,
    EventCreateEntryContract,
    NormalizedEventDuplicateContract,
    GuestEntryContract,
    GuestRegistrationInputContract,
    IdentityResultContract,
    PackingDuplicateItemContract,
    PageEntryOutcomeContract,
    SurveyCreateEntryContract,
    SurveyDuplicateContract,
} from '../shared/ApiSchemas';
import type {FrontendActionState, FrontendCheckboxChoice, FrontendEntityCardInteraction, FrontendLoadingSkeleton, FrontendEventPickerSelection, FrontendEventPickerSource, FrontendRequestScope, FrontendPlainMessageKey} from './FrontendUiTypes';

import type {MessageKey} from '../shared/LocalizationTypes';


/**
 * Compose an existing shared action state or explicit disabled/pending presentation with button geometry and submit semantics.
 * The control invokes the caller's handler; its local appearance never supplies request admission, command outcome or retry policy.
 */
export type ActionButtonProps = {
    state?: FrontendActionState;
    pending?: boolean;
    disabled?: boolean;

    /** Localized reason for a granted action whose actual actor prerequisite is missing. */
    unavailableReason?: string;

    /** Optional ordinary tooltip, superseded by a current prerequisite explanation. */
    title?: string;
    showSpinner?: boolean;
    unstyled?: boolean;
    variant?: string;
    type?: 'button' | 'submit';
};

/** Present one available page edge with its visible label and optional native destination or pending state. */
export interface CollectionPageControl {
    label: string;
    disabled: boolean;
    href?: string;
    pending?: boolean;
}

/** Select compact packing for unequal card heights within the same responsive collection. */
export interface CollectionGridProps {
    compact?: boolean;
}

/** Share collection paging controls while the caller owns the current page, result summary and reads. */
export interface CollectionPaginationProps {
    label: string;
    summary?: string;
    previous: CollectionPageControl;
    next: CollectionPageControl;
    links?: boolean;
    state?: FrontendActionState;
}

export type CollectionPageDirection = 'previous' | 'next';

/** Forward the chosen page edge and its originating control for caller-owned focus and navigation. */
export type CollectionPaginationEmits = {
    navigate: [direction: CollectionPageDirection, source: MouseEvent];
};

/**
 * Present the caller's current disclosure state and optional controlled region identity.
 * The shared button owns accessible trigger markup while the caller retains actual expanded state and any read lifetime.
 */
export type AppAccordionButtonProps = {
    expanded: boolean;
    controls?: string;
    disabled?: boolean;
};

/**
 * Return the deliberate accordion trigger click with its actual MouseEvent to the disclosure owner.
 */
export type AppAccordionButtonEmits = {
    click: [
        source: MouseEvent
    ];
};

/**
 * Configure the shared dialog's title, disclosure, pending dismissal and feature-specific layout classes.
 * The dialog owns portal/focus behavior while the feature keeps entered fields, command outcomes and explicit close consent.
 * Optional focus/fullscreen settings preserve the same common dialog owner across Settings and Finance workflows.
 */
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
    fallbackFocus?: () => HTMLElement | null | undefined;
};

/**
 * Reuse the presentation-only close intent handled by the feature's existing dialog workflow.
 */
export type AppDialogEmits = FrontendCloseEmits;

/** Keep one terminal action group in the active Settings footer, with an inline host fallback. */
export interface SettingsFooterActionsProps {
    target?: HTMLElement | null;
    locked?: boolean;
    hidden?: boolean;
}

/**
 * Report current locale delivery failure or recovery from the application header to the shell feedback owner.
 */
export type AppHeaderEmits = {
    localeError: [
    ];
    localeRecovered: [
    ];
};

/**
 * Configure a labeled shared disclosure menu's alignment, tag and trigger presentation.
 * The caller chooses navigation versus ordinary action/filter use; opening a menu changes no route, saved selection or authority.
 */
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

/**
 * Present the caller's selected tab and explicitly labeled accessible tab/panel identities.
 * The shared control owns keyboard/selection presentation while the feature retains the meaning and lifetime of each panel.
 */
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

    /** Keep moving focus separate from activation when entering a task can start a private read. */
    manualActivation?: boolean;
    disabled?: boolean;
};

/**
 * Return the deliberately selected tab key to the caller's existing local model.
 */
export type AppTabListEmits = {
    'update:modelValue': [
        value: string
    ];
};

/**
 * Render the feature's finite checkbox choices and selected values under its control identity.
 * Choice input spelling can differ from domain value; the controlled component creates no separate draft or saved selection.
 */
export type ChoiceCheckboxesProps<Value extends string> = {
    choices: readonly FrontendCheckboxChoice<Value>[];
    selected: readonly Value[];
    idPrefix: string;
    name: string;
    disabled?: boolean;
};

/**
 * Return the selected generic choice value and its requested checked state to the owning form.
 */
export type ChoiceCheckboxesEmits<Value extends string> = {
    change: [
        value: Value,
        checked: boolean
    ];
};

/**
 * Present an admitted generated card through explicit feature interaction/image/navigation bindings.
 * Disabled/pending/expansion/visibility context belongs to the containing collection; this component neither discovers hidden parent
 * data nor chooses an API endpoint from a resource kind or visible action.
 */
export type EntityCardProps = {
    card: EntityCardContract;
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

/**
 * Report the admitted card's deliberate visibility, expansion, lifecycle or permanent-removal intent to its collection.
 * The caller retains captured actor/resource evidence and actual command admission; these events change no saved row.
 */
export type EntityCardEmits = {
    visibility: [
        value: EntityCardContract['visibility']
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

/**
 * Render an admitted optional nullable description with caller-selected paragraph identity/separation.
 * Absent and empty values retain presentation meaning without inferring read authority or supplying arbitrary markup.
 */
export type EntityDescriptionProps = {
    description?: string | null;
    separator?: boolean;
    paragraphId?: string | null;
    paragraphClass?: string;
};

/**
 * Present the actual detail owner's denial/error/cold/pending/freshness state and optional retry/skeleton inputs.
 * The shared view selects readable stale versus unavailable presentation without owning a query, retry timer or current permission.
 */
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

/**
 * Request opening the selected resource's existing Settings workflow from its header.
 */
export type EntityHeaderEmits = {
    settings: [
    ];
};

/**
 * Present the parent's nullable local Event ID, independently admitted current label and actual discovery source.
 * The shared chooser owns bounded search/navigation presentation while the parent retains the relationship draft, active lifetime and Save.
 */
export type EventPickerProps = {
    modelValue: string | null;
    current?: FrontendEventPickerSelection | null;
    source: FrontendEventPickerSource;
    disabled?: boolean;
    prefix: string;
    inline?: boolean;
    active?: boolean;
};

/**
 * Return the deliberately chosen or cleared Event ID to the actual form draft without persisting an association.
 */
export type EventPickerEmits = {
    'update:modelValue': [
        value: string | null
    ];
};

/**
 * Present the caller-owned selected File with label, upload constraints and current disabled/hydration context.
 * The common field observes/reconciles actual input selection without retaining another byte copy or deciding upload admission.
 */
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

/**
 * Return the selected File reference or explicit null release to its feature-owned draft.
 */
export type FileFieldEmits = {
    choose: [
        file: File | null
    ];
};

/**
 * Configure the common text/checkbox/textarea control's value, accessible labeling and existing HTML constraints.
 * Lexical number mode preserves entered text while feature collection owns conversion/defaults. The actual control can expose its
 * reference for shared pending-focus handling without moving form values, validation policy or command ownership into this wrapper.
 */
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

/**
 * Return local text/checked model edits and focus/blur presentation events to the actual form owner.
 * The wrapper does not persist values, collect sibling fields or translate a DOM event into server permission.
 */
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

/**
 * Supply one admitted field's saved value/comparison token and captured Save callback to the shared inline draft.
 * Editable affordance and optional writeAdmission remain distinct; the feature supplies actual admission and input constraints.
 * The cell retains entered text through conflict/uncertainty and settles only from its existing confirmed boolean Save result.
 */
export type InlineCellProps = {
    value: string | number | null;
    token?: string;
    editable: boolean;
    unavailableReason?: string;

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

    /**
     * Submit this cell's captured entered string and original field comparison token through the feature's existing command.
     * Return true only for confirmed completion so the cell can settle its local draft; false preserves the existing failed/unknown handling.
     * The callback owns actual field/scope admission and sparse payload selection, without collecting sibling draft values.
     */
    save: (value: string, token: string) => Promise<boolean>;
};

/**
 * Report inline editing lifetime and an observed unavailable-authority gesture to the containing feature.
 * The optional source Event supports focus/presentation handling while actual field/read/write authority keeps its original owner.
 */
export type InlineCellEmits = {
    editing: [
        active: boolean
    ];
    denied: [
        source?: Event
    ];
};

/**
 * Describe public loading geometry and accessible/decorative labeling independently of protected data or permission.
 * The common skeleton renders caller-selected widths/page shape without inferring records, counts or action availability.
 */
export type LoadingSkeletonProps = {
    label?: string;
    page?: boolean;
    decorative?: boolean;
    fieldWidths?: readonly number[];
};

/**
 * Present an existing read action state and optional visible label through the common Refresh control.
 * The read owner retains dispatch, backoff and successful-read evidence.
 */
export type RefreshButtonProps = {
    state: FrontendActionState;
    showLabel?: boolean;
    variant?: ActionButtonProps['variant'];
};

/**
 * Return an explicit Refresh gesture to the actual read/recovery owner without dispatching a request here.
 */
export type RefreshButtonEmits = {
    refresh: [
    ];
};

/**
 * Present the parent's zone search, complete/common option lists and current selection with its label resolver.
 * The shared options view owns layout and emitted intent; the caller retains timezone validity, date interpretation and saved draft.
 */
export type TimezoneOptionsProps = {
    id: string;
    search: string;
    zones: string[];
    common: string[];
    selected: string;

    /**
     * Resolve the supplied timezone identity to the caller's current display label.
     * The parent chooses reference/locale wording while the options view retains the real zone value for selection.
     * This getter changes no date, saved zone or available option set.
     */
    label: (zone: string) => string;
    disabled?: boolean;
};

/**
 * Return local search text or an explicitly chosen timezone identity to the timezone picker owner.
 */
export type TimezoneOptionsEmits = {
    'update:search': [
        value: string
    ];
    choose: [
        zone: string
    ];
};

/**
 * Bind the parent's saved/local timezone value to the existing inline or modal picker presentation.
 * Optional reference context informs labels only; the shared control does not change an Event's dates or persist settings.
 */
export type TimezonePickerProps = {
    modelValue: string;
    id: string;
    disabled?: boolean;
    reference?: string | null;
    mode?: 'inline' | 'modal';
};


/**
 * Bind one known application root to its landing-page creation destination and icon.
 * The page's exhaustive root-keyed adapter owns these presentation values and their existing display order.
 * A destination is navigation input only; the destination feature/server retain creation admission and persistence.
 */
export interface FrontendLandingCreationTarget {
    url: string;
    icon: string;
}

/**
 * Inject a feature's live draft eligibility, standalone admission read/navigation and confirmed destination into common Create handling.
 * The feature retains fields, selected bytes and collection rules; the shared command collects once after a current render decision.
 * Confirmed delivery recovery repeats only read/navigation, while rejection or uncertainty preserves entered input.
 */
export interface FrontendCreationOptions<Result> {

    /**
     * Return whether the feature currently owns entered input or selected bytes requiring ordinary departure review.
     * The shared creation owner consults the live draft instead of keeping another payload snapshot.
     * The predicate persists nothing and cannot prove that an uncertain creation failed.
     */
    dirty(): boolean;

    /**
     * Return the feature's current form/command eligibility for a deliberate Create gesture.
     * The shared owner rechecks this after asynchronous standalone admission before collecting the request once.
     * Local validity supplements actual server admission and does not independently authorize a resource or Event association.
     */
    eligible(): boolean;

    /**
     * Read standalone creation admission for the captured scope and exact current returnTo document.
     * Return the generated page-entry outcome so the common owner can fence actor/locale/visit before collecting or navigating.
     * This read creates nothing and cannot borrow submission permission from an admitted duplicate-source projection.
     */
    readEntry(scope: FrontendRequestScope, returnTo: string): Promise<PageEntryOutcomeContract>;

    /**
     * Follow the supplied nonrender entry outcome for the captured scope and origin through the existing page-entry navigation owner.
     * Return whether its actual navigation was adopted; cancelled or obsolete delivery retains the current draft and owner.
     * The common creation workflow distinguishes submission departure from read-only recovery and never dispatches creation here.
     */
    navigateEntry(outcome: PageEntryOutcomeContract, scope: FrontendRequestScope, origin: string): Promise<boolean>;

    /**
     * Resolve this feature's confirmed Result to its established destination URL.
     * The common creation owner marks submission complete before handing that target to confirmed navigation delivery.
     * The resolver performs no read/write and destination failure must not make confirmed creation repeatable.
     */
    destination(result: Result): string;
    success: FrontendPlainMessageKey;
    unknownMessage: FrontendPlainMessageKey;
}

/**
 * Collect the feature's current intended request only after fresh standalone admission and current eligibility.
 * Return one captured scoped asynchronous operation, or undefined after local validation presents its existing issue.
 * The common command classifies actual persistence/delivery without collecting twice, releasing the draft on dispatch or replaying an unknown write.
 */
export type FrontendCreationCollector<Result> = () => ((scope: FrontendRequestScope) => Promise<Result>) | undefined;

/**
 * Present the actual admission read owner's current failure, successful-read time, deadline and existing retry action.
 * Stale/kind distinguish its selected warning presentation without using the local draft as authority or freshness evidence.
 */
export interface FrontendCreationAdmissionNotice {
    error: Error | null | undefined;
    lastUpdatedAt?: number;
    retryAt?: number;
    action: FrontendActionState;
    stale?: boolean;
    kind?: 'warning' | 'danger';
}

/**
 * Compose only ordinary entry/copy-read and separate submission-preflight warning presentations for a creation form.
 * Page denial, mutation errors, unknown delivery and confirmed navigation retain their existing independent placement/owners.
 */
export interface FrontendCreationAdmissionNoticesProps {
    read: FrontendCreationAdmissionNotice;
    submission: FrontendCreationAdmissionNotice;
}

/**
 * Extend the generated Event creation entry with optional selected copy values and source identity for initial form composition.
 * The local editor initializes once from admitted data; background reads cannot overwrite its entered fields or confirm creation.
 */
export type EventCreation = EventCreateEntryContract & {values?: NormalizedEventDuplicateContract['values']; sourceId?: string | null};

/**
 * Adapt a generated copyable Packing row into a keyed lexical creation draft.
 * Description/capacity become editable strings while the saved copy contract retains other field identities; conversion occurs only at explicit collection.
 */
export type PackingRow = Omit<PackingDuplicateItemContract, 'maxAssignees' | 'description'>
    & {key: number; maxAssignees: string; description: string};

/**
 * Extend the generated Survey creation entry with optional admitted duplicate values and source identity.
 * The Survey form owns its independent local combinations and submission lifecycle after initialization.
 */
export type SurveysCreation = SurveyCreateEntryContract & {values?: SurveyDuplicateContract; sourceId?: string | null};

/**
 * Distinguish a deliberate Create preflight from read-only admission recovery.
 * Recovery can renew definitions/navigation but never automatically continue a mutation or replay retained creation intent.
 */

export type FrontendCreationAdmissionPurpose = 'submission' | 'recovery';

/**
 * Return explicit ordinary-read Retry or submission-admission Retry intent to their existing owners.
 * Neither event collects payloads nor submits a creation without another deliberate Create gesture.
 */
export type CreationAdmissionNoticesEmits = {
    retryRead: [
    ];
    retrySubmission: [
    ];
};


/**
 * Inject a feature's real guest-entry read/registration operation, admitted initial label and canonical destination into shared identity choices.
 * The common page owns repeated local name/contact/credential presentation, while the feature/server retains resource admission and
 * identity transaction completion. Query keys and contextual Event wording introduce no grant or token consumption by a read.
 */
interface FrontendGuestIdentityProps {
    destination: string;
    titleKey: MessageKey;

    /**
     * Submit the generated guest-registration input through the feature's existing operation under captured scope.
     * Return the actual generated identity result so shared identity adoption/delivery can retain its confirmed or uncertain outcome.
     * The server owns uniqueness, resource admission, Session/Profile completion and mail; the shared page creates no second identity engine.
     */
    registerGuest: (input: GuestRegistrationInputContract, scope: FrontendRequestScope) => Promise<IdentityResultContract>;
}

/** Resource entries read their own public title. A private offer keeps identity admission in its current document. */
export type FrontendGuestEntryProps = FrontendGuestIdentityProps & ({
    presentation?: 'generic' | 'event';
    entry?: GuestEntryContract;
    resourceId: string;
    queryKey: readonly unknown[];

    /** Read the feature's public entry on the captured scope without changing identity. */
    readEntry: (scope: FrontendRequestScope, signal?: AbortSignal) => Promise<GuestEntryContract>;
} | {
    presentation: 'permission-link';
    entry?: never;
    resourceId?: never;
    queryKey?: never;
    readEntry?: never;
});

/**
 * Report a shared editor's explicit close, confirmed Save or observed loss of current access to its parent workflow.
 * The owning command/read decides each outcome; these events contain no entered values or replacement authority.
 */
export type FrontendEditorEmits = {
    close: [];
    saved: [cause?: 'access'];
    accessLost: [];
};

/**
 * Report presentation-only close intent to the owning feature.
 * The handler retains its pending/dirty/uncertain departure rules; this event performs no mutation or permission change.
 */
export type FrontendCloseEmits = {
    close: [];
};
