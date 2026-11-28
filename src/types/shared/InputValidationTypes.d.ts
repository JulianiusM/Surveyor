/**
 * Owns safe field identities, generated rule diagnostics and scalar-decoding outcomes used by both runtimes.
 * Server validation adapters and browser pre-dispatch checks pass the same catalog keys and numeric limits
 * into shared localized feedback. Submitted values, parser messages and executable validation schemas remain
 * at their admission owners and never become diagnostic display data through these types.
 */

import type {FieldDiagnosticContract} from './ApiSchemas';
import type {MessageKey} from './LocalizationTypes';


/** Finite wire metadata is authored once in the generated API contract. */
export type FieldDiagnostic = FieldDiagnosticContract;

/** Display identities only: values, parser prose and schemas stay with their
 * validation owner. Feature callers may retain a visible row/day identity. */
export interface InputFieldIdentity<Key extends MessageKey = MessageKey> {
    label: Key;
    row?: {label: Key; number: number; day?: string};
}

/** Shared presentation accepts generated rule metadata without duplicating a
 * validation constraint or changing how a submitted value is normalized. */
export interface InputDiagnostic {
    field: InputFieldIdentity;
    rule: string;
    limit?: number;
    type?: string;
}

/** Scalar transport syntax is shared by browser admission and server decoding. */
export type ScalarParameterResult = {valid: true; value: string | number | boolean} | {valid: false};

/**
 * Translate an admitted parameter-free catalog label into plain localized input-diagnostic wording.
 * The caller supplies a generated MessageKey after checking that no parameters are needed, with a safe fallback otherwise.
 * The returned string is display text only; submitted values, parser prose and validation behavior remain outside this callback.
 */
export type InputDiagnosticTranslator = (key: MessageKey) => string;
