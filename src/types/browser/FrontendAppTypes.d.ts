/**
 * Owns private browser application contracts for hydration drafts, identity evidence and transport dispatch markers.
 * The mounted shell preserves native values, selection and files across hydration while retaining original DOM/control
 * identity; Query observation and route-scope records connect that lifecycle to the current app context. Generated
 * Session/Problem shapes stay shared, and symbol-keyed dispatch metadata remains local rather than entering headers
 * or becoming a second request, cache or identity authority.
 */



import type {ProblemContract, SessionViewContract} from '../shared/ApiSchemas';
import type {FrontendRequestScope} from './FrontendUiTypes';
import type {Ref} from 'vue';
import type {FrontendBootstrap} from '../shared/FrontendTypes';

/** Private frontend app contracts, kept separate from runtime implementations. */
export type FrontendApiSession = SessionViewContract;

export type FrontendApiIdentityEvidence = {
    session: Pick<FrontendApiSession, 'context'>;
} | {
    resultingContext: FrontendApiSession['context'];
};

export type HydrationDraftField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export type HydrationTextSelection = {
    start: number;
    end: number;
    direction: 'forward' | 'backward' | 'none';
};

export type HydrationDraftState = {
    kind: 'value';
    value: string;
    selection: HydrationTextSelection | null;
} | {
    kind: 'checked';
    checked: boolean;
    value: string;
} | {
    kind: 'files';
    files: FileList;
} | {
    kind: 'selection';
    multiple: boolean;
    options: HydrationOptionState[];
};

export type HydrationCapturedDraft = {
    field: HydrationDraftField;
    inputType: string | null;
    marker: string | null;
    id: string;
    name: string;
    state: HydrationDraftState;
};

export type FrontendContextRouteScope = {
    scope: FrontendRequestScope;
    route: Readonly<Ref<string>>;

    /**
     * Report whether this mounted page currently exposes a static admitted outcome for its recorded route.
     * Read live component state rather than a copied bootstrap decision; the context separately matches current actor
     * scope and destination before using true to keep that outcome readable during client startup. No arguments or
     * writes are needed, and the owner unregisters this callback when its page retires.
     */
    isStatic: () => boolean;
};

export type HydrationOptionState = {
    option: HTMLOptionElement;
    value: string;
    selected: boolean;
};

export type FrontendQueryUpdateEvent = {
    type: 'updated';
};

export type FrontendQuerySuccessAction = {
    action: {
        type: 'success';
        data: unknown;
        manual?: boolean;
    };
};

/**
 * Require one unknown-input validator for every shared bootstrap field, including optional fields when present.
 * Each callback returns or resolves whether that field's actual payload is valid; optional feature validators may
 * load asynchronously. The enclosing codec rejects missing required state, unknown fields or a false result before
 * any decoded object enters application state; this map itself does not grant feature read or command admission.
 */
export type FrontendBootstrapValidators = {
    [Field in keyof FrontendBootstrap]-?: (value: unknown) => boolean | Promise<boolean>;
};

/**
 * Check an unknown decoded HTTP body against the operation's generated shape and narrow successful data to T.
 * Return false for invalid structure; the transport then classifies response failure before publishing a value.
 * Actor headers, HTTP outcome and comparison evidence are separate checks, so a true shape predicate alone does not
 * authorize the response for a mounted observer or make a previously captured token current.
 */
export type FrontendTransportValidator<T> = (value: unknown) => value is T;

export type FrontendTransportProblem = ProblemContract;

/** Private transport keys stay at their runtime owner; contracts bind only the supplied symbol identity. */
export type FrontendDispatchRequestRecord<Key extends symbol> = {
    [Field in Key]?: FrontendDispatchRequestMetadata;
};

export type FrontendDispatchScopeRecord<Key extends symbol> = {
    [Field in Key]?: FrontendRequestScope;
};

export type FrontendDispatchRequestMetadata = {
    request?: Request;
};
