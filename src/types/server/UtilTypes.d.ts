/**
 * Owns private callback and receipt contracts used by server infrastructure helpers.
 * Database/Express adapters carry the caller's manager or request scope; retained relation and scalar entries record
 * the difference between omission, explicit null and supplied values for ORM reads/creation. Upload/image callbacks
 * separate admission, committed path replacement and later disk cleanup. Background-job inputs describe catch-up,
 * interval registration, failure reporting and permanent closure without importing these private mechanisms into
 * browser/shared utility shapes.
 */

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {Maybe, IdInput} from '../shared/UtilityTypes';



import type {EntityManager, FindOperator} from 'typeorm';
import type {Request, Response, NextFunction} from 'express';
import type path from 'node:path';

/** A manager handoff conveys only the caller's existing database scope, without business authority. */
export type DatabaseManagerAction<T> = (manager: EntityManager) => Promise<T>;

/** Deferred work preserves the caller's established transaction or lock entry. */
export type DeferredDatabaseAction<T> = () => Promise<T>;

/** Enter caller-owned identity/reference coordination before the enclosing owner's deferred root locks. */
export type DatabaseTransactionEntry<T> = (manager: EntityManager, acquireRootLocks: DeferredDatabaseAction<T>) => Promise<T>;

/**
 * Resolve one matched ORM parameter key to its caller-selected replacement name, or undefined to keep the token.
 * The shared SQL rewriter calls this synchronously for every match in source order, including repeats.
 * Callers retain parameter collection/namespacing effects; this callback neither binds values nor supplies
 * SQL quoting, validation or permission authority by itself.
 */
export type QueryParameterResolver = (key: string) => string | undefined;

/**
 * Express callback invoked with the original request, response and next function by asyncHandler.
 * Its return may be synchronous or promise-like; the adapter forwards returned rejection to next but does not
 * advance middleware on fulfillment. Admission, response selection and side effects remain with the callback.
 */
export type AsyncRequestCallback = (req: Request, res: Response, next: NextFunction) => any;

/**
 * Parameter-loader callback receiving Express's matched id alongside the original middleware arguments.
 * asyncParamHandler preserves that value and forwards returned rejection to next; the loader still interprets
 * the identifier, admits its resource and decides when to continue or respond.
 */
export type AsyncParameterCallback = (req: Request, res: Response, next: NextFunction, id: any) => any;

/** Four pdfmake page margins in left, top, right and bottom order; values use the renderer's point units. */
export type PdfPageMargins = [
    number,
    number,
    number,
    number
];

/** Retained document parameter loaders preserve their existing resource shape. */
export type ResourceLoader = (id: any) => Promise<any | null>;

/** The existing image-swap owner receives this only after a locked write commits. */
export interface ImageSwapReceipt {
    previousImage: string | null | undefined;
}

/**
 * Retained mapping vocabulary for one named ORM relation in WHERE or CREATE input.
 * E/K keep the key tied to its owning entity; id preserves omitted, explicitly cleared and referenced states.
 * The two modes retain the distinctions below, without proving that the referenced row exists or claiming a current consumer.
 */
export type RelationEntry<E, K extends keyof E & string> = {

    /** Name of the relation property on E (e.g., 'slot', 'plan', 'user', 'guest'). */
    key: K;

    /**
     * For WHERE:
     *   - undefined -> omit condition
     *   - null      -> relation IS NULL
     *   - id        -> relation.id = id
     * For CREATE:
     *   - undefined -> omit field
     *   - null      -> set relation to null
     *   - id        -> set relation to { id }
     */
    id: Maybe<IdInput>;
};

/**
 * Retained mapping vocabulary for one named scalar field in ORM WHERE or CREATE input.
 * Preserve omitted/null/value distinctions and permit FindOperator only in query construction; creation rejects
 * an operator instead of persisting it. This records the intended mapping distinction, not a current caller or field-write authority.
 */
export type ColumnEntry<E, K extends keyof E & string, V = any> = {

    /** Name of the scalar (non-relation) column on E. */
    key: K;

    /**
     * For WHERE:
     *   - undefined -> omit condition
     *   - null      -> column IS NULL
     *   - value     -> column = value
     *   - FindOperator -> passthrough (e.g., In([...]), MoreThan(...))
     * For CREATE:
     *   - undefined -> omit field
     *   - null      -> set to null
     *   - value     -> set to value
     *   - FindOperator -> NOT allowed (throws)
     */
    value: Maybe<V | FindOperator<V>>;
};

/**
 * Feature allocation callback invoked with the upload request and server-generated full destination path.
 * Fulfillment lets Multer accept its allocated basename before opening the file stream; rejection rejects that
 * allocation. The feature owns any durable reservation, while the generic uploader owns storage and media checks.
 */
export type UploadFileAllocation = (request: import('express').Request, filePath: string) => Promise<void>;

/**
 * Persist an entity's selected image path or explicit null through the caller's existing write owner.
 * Receipt producers resolve after commit and return the actual previous reference; void producers retain the
 * legacy original-reference fallback. Rejection starts best-effort removal of the new upload before rethrowing.
 */
export type ImagePathUpdate<T extends void | ImageSwapReceipt> = (id: string, path?: string | null) => Promise<T>;

/** Maintenance work invoked for immediate catch-up and later timer ticks; its owner controls overlap and side effects. */
export type HourlyJobTask = () => unknown | PromiseLike<unknown>;

/** Receives scheduled-task failure; catch-up failures reject the starter instead, and a reporter throw is not swallowed. */
export type HourlyJobFailureReporter = (error: unknown) => void;

/** Settings are initialized by startup before a job captures its process cadence. */
export type HourlyJobInterval = () => number;

export interface HourlyJobRun {

    /**
     * Run the task immediately, then register this instance's single unreferenced interval after successful catch-up.
     * Capture the current caller-provided interval and reject invalid cadence, task failure or permanent closure.
     * Repeated starts still run catch-up but retain an existing timer; scheduled failures go to the supplied reporter
     * instead of rejecting a no-longer-awaited start promise. Concurrent task execution is not serialized here.
     */
    (): Promise<void>;

    /**
     * Permanently close this background-job instance and clear its registered interval, if any.
     * No parameters or result are required; repeat closure is harmless and an in-flight catch-up or scheduled task is
     * allowed to finish. Later start calls reject as closed, and a catch-up finishing after closure cannot register a
     * new timer. This stops future scheduling rather than cancelling the task's own database or asynchronous work.
     */
    close(): void;
}

/** Best-effort work awaited by ignoreException, which preserves success values but logs failure and resolves undefined. */
export type IgnoredOperation = () => any;
