export interface TestTitledIdentifierRow extends TestIdentifierRow {
    title: string;
}

export type TestIdentifierRow = {id: string};

export interface TestNamedIdentifierRow extends TestIdentifierRow {
    name: string;
}

export type TestNamedRow = Pick<TestNamedIdentifierRow, 'name'>;

/** Mechanical callback contracts shared by test fixtures without changing their runtime ownership. */
export type TestVoidCallback = () => void;

export type TestValueFactory<Result> = () => Result;

export type TestValueConsumer<Value> = (value: Value) => void;

export type TestValueCallback<Value, Result> = (value: Value) => Result;

export type TestOptionalValueCallback<Value, Result> = (value?: Value) => Result;

export type TestRestCallback<Arguments extends unknown[], Result> = (...values: Arguments) => Result;
