/**
 * Owns small row projections, generic callbacks and private run-input contracts shared only by test infrastructure.
 * Identifier/name/title rows describe selected observations, while callback parameters/results preserve the consuming fixture's own types.
 * These declarations implement no scheduling, persistence, cancellation or expected-value calculation.
 * Feature-specific wire fixtures reference their generated application contracts in the other test declaration owners rather than expanding this file into a competing application model.
 */

import type {Settings} from '../server/SettingsTypes';

/**
 * Select a fixture record's identifier and visible title for assertions or created-resource lookup.
 * This observation carries no entity permissions, route or persistence behavior.
 */
export interface TestTitledIdentifierRow extends TestIdentifierRow {
    title: string;
}

/**
 * Capture the identifier selected by a fixture query without importing the queried entity's full mutable graph.
 */
export type TestIdentifierRow = {id: string};

/**
 * Pair a selected identifier with its observed name for fixture lookups that need both values.
 */
export interface TestNamedIdentifierRow extends TestIdentifierRow {
    name: string;
}

/**
 * Select only the shared test row's name, including database-name observations whose queries return no identifier.
 */
export type TestNamedRow = Pick<TestNamedIdentifierRow, 'name'>;

/** Record a child command's actual closure status and captured output for test assertions. */
export interface TestChildProcessResult {
    code: number | null;
    signal: NodeJS.Signals | null;
    output: string;
}

/**
 * Describe a zero-argument synchronous fixture signal whose result is intentionally unused.
 * The implementer performs the selected release/cleanup notification; this type schedules no work or exception handling.
 * Callers retain ownership of when the signal fires and any separately pending operation.
 */
export type TestVoidCallback = () => void;

/**
 * Describe a zero-argument producer of the consuming fixture's selected Result type.
 * Result may itself be a promise; the alias neither awaits it nor changes its failure or lifetime.
 * Use this callback reference instead of redefining callable shapes at each fixture.
 */
export type TestValueFactory<Result> = () => Result;

/**
 * Describe a synchronous callback receiving the supplied Value without a return result.
 * Fixture owners use it for captured resolvers, observations and explicit control signals.
 * The type adds no validation, automatic completion or cancellation to the consuming operation.
 */
export type TestValueConsumer<Value> = (value: Value) => void;

/**
 * Describe a callback mapping one supplied Value to the fixture-selected Result.
 * Keep both generic types at the caller so real inputs and asynchronous results are not replaced by unknown casts.
 * This contract performs no scheduling, recovery or expected-value computation.
 */
export type TestValueCallback<Value, Result> = (value: Value) => Result;

/**
 * Describe a fixture callback whose Value argument may deliberately be omitted.
 * Return the caller-selected Result without imposing a default, asynchronous settlement or error translation.
 * The implementer owns the meaning of absence; required-argument callbacks use the separate required-value contract.
 */
export type TestOptionalValueCallback<Value, Result> = (value?: Value) => Result;

/**
 * Preserve a fixture callback's complete argument tuple and selected result type.
 * The Arguments tuple retains positional/optional entries when wrappers forward calls through apply or spread.
 * This declaration changes no receiver binding, promise identity or operation lifetime; the executable wrapper owns those details.
 */
export type TestRestCallback<Arguments extends unknown[], Result> = (...values: Arguments) => Result;

/** Identify an existing fixture account role; this label grants no database privileges. */
export type TestDatabaseRole = 'normal' | 'ddl';

/** Bind a test-only role to its complete credential pair without defining application settings. */
export interface TestDatabaseCredentials {
    readonly user: string;
    readonly password: string;
}

/** Identify the one externally verified disposable target admitted for the fixture run. */
export interface TestDatabaseTarget {
    readonly type: Settings['dbType'];
    readonly host: string;
    readonly port: string;
    readonly database: string;
}

/**
 * Root-owned private run input selecting existing DDL credentials for exact fixture files only.
 * Runtime admission verifies configuration agreement; these declarations prove no container ownership or privilege.
 */
export interface TestDatabaseDdlManifest {
    readonly version: 1;
    readonly repository: string;
    readonly target: Readonly<TestDatabaseTarget>;
    readonly normal: Readonly<TestDatabaseCredentials>;
    readonly ddl: Readonly<TestDatabaseCredentials>;
    readonly files: readonly string[];
}
