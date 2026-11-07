import type {components} from './api/v1';

/** Keep the negative compiler fixture tied only to generated wire contracts. */
export type PackingItemFullProblem = Extract<components['schemas']['Problem'], {code: 'PACKING_ITEM_FULL'}>;
