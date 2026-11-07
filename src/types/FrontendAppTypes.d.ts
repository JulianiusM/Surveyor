import type {components} from './api/v1';
import type {FrontendRequestScope} from './FrontendUiTypes';
import type {Ref} from 'vue';
import type {FrontendBootstrap} from './FrontendTypes';

/** Private frontend app contracts, kept separate from runtime implementations. */
export type FrontendApiSession = components['schemas']['SessionView'];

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

export type FrontendBootstrapValidators = {
    [Field in keyof FrontendBootstrap]-?: (value: unknown) => boolean | Promise<boolean>;
};

export type FrontendTransportValidator<T> = (value: unknown) => value is T;

export type FrontendTransportProblem = components['schemas']['Problem'];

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
