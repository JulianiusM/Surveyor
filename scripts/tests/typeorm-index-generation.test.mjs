/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Verifies the TypeORM index generator through its real command-line entry point.
 * Disposable source trees contain decorated entities, ordinary base classes and misleading prose;
 * only actual entity declarations may enter the published registry. Migration ordering and subscriber
 * selection retain their existing strategies. No fixture module is imported and no database is opened.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const temporaryRoot = fs.realpathSync(os.tmpdir());

/**
 * Write one explicitly named synthetic source inside this case's fresh tree.
 * The caller supplies static relative fixture paths; parent directories are created without touching
 * application sources, generated application output or an installed database.
 */
function writeSource(directory, filename, contents) {
    const target = path.join(directory, filename);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, contents);
}

test('TypeORM index selects real entity decorators without registering prose or grouped base classes',

    /**
     * Run the actual generator against independent source fixtures and inspect its public registry output.
     * The test context owns cleanup after the generator process closes; assertions cover exact exports,
     * import modes and migration order without loading entity decorators or duplicating generator logic.
     */
    function verifyEntityRegistry(t) {
        const directory = fs.mkdtempSync(path.join(temporaryRoot, 'surveyor-typeorm-index-'));

        /**
         * Remove only this completed case's OS-created directory after checking its exact parent and name.
         * The synchronous child has closed before cleanup, so no generator writer retains this tree.
         */
        function removeFixture() {
            const resolved = fs.realpathSync(directory);
            assert.equal(path.dirname(resolved), temporaryRoot);
            assert.ok(path.basename(resolved).startsWith('surveyor-typeorm-index-'));
            fs.rmSync(resolved, {recursive: true, force: true});
        }
        t.after(removeFixture);

        // Natural descriptions and grouped inheritance metadata must not imply a concrete Entity decorator.
        writeSource(directory, 'src/backend/modules/database/entities/01-bases.ts', [
            "import {Column} from 'typeorm';",
            '/** Entity metadata is inherited by roots; this file contains no concrete entity. */',
            'export abstract class RootBase { @Column() title!: string; }',
            'export class TimestampEmbedding { @Column() createdAt!: Date; }',
        ].join('\n'));
        writeSource(directory, 'src/backend/modules/database/entities/nested/02-real.ts', [
            "import {Entity as Table, Index} from 'typeorm';",
            "import * as orm from 'typeorm';",
            "@Table({name: String('actual')})",
            "@Index('actual_index')",
            'export class ActualEntity {}',
            'export class AdjacentHelper {}',
            '@orm.Entity() export default class DefaultEntity {}',
        ].join('\n'));
        writeSource(directory, 'src/backend/modules/database/entities/03-prose.ts', [
            "import {Entity} from 'typeorm';",
            '/** Example only: @Entity() export class CommentTrap {} */',
            'const sample = "@Entity() export class StringTrap {}";',
            'export class PlainClass {}',
        ].join('\n'));

        // Only top-level migration definitions enter the native registry.
        writeSource(directory, 'src/backend/migrations/1790985600100-later.ts', 'export class LaterMigration implements MigrationInterface {}');
        writeSource(directory, 'src/backend/migrations/1790985600001-EstablishBaseline.ts',
            'export default class BaselineMigration implements MigrationInterface {}');
        writeSource(directory, 'src/backend/migrations/1790985600001-EstablishBaseline/schema.json', '{}');
        writeSource(directory, 'src/backend/migrations/1790985600100-later/1790985600200-companion.ts',
            'export class PrivateCompanion implements MigrationInterface {}');
        writeSource(directory, 'src/backend/modules/database/subscribers/audit.ts',
            'export class AuditSubscriber implements EntitySubscriberInterface {}');

        // Invoke the same source entry as generate:db-index, with only its output cwd isolated.
        const result = spawnSync(process.execPath, [
            '-r', path.join(repository, 'node_modules/ts-node/register/transpile-only.js'),
            path.join(repository, 'scripts/genTypeormIdx.ts'),
        ], {cwd: directory, encoding: 'utf8', timeout: 20_000,
            env: {...process.env, TS_NODE_PROJECT: path.join(repository, 'tsconfig.server.json')}});
        assert.ifError(result.error);
        assert.equal(result.signal, null);
        assert.equal(result.status, 0, result.stderr);

        // Public output witnesses real selection and ordering; no fixture implementation is executed.
        const output = fs.readFileSync(path.join(directory, 'src/backend/modules/database/__index__.ts'), 'utf8');
        assert.ok(output.includes('export const entities = [DefaultEntity, ActualEntity];'), output);
        assert.ok(output.includes('import DefaultEntity from "./entities/nested/02-real";'), output);
        assert.ok(output.includes('import { ActualEntity } from "./entities/nested/02-real";'), output);
        assert.ok(output.includes('export const migrations = [BaselineMigration, LaterMigration];'), output);
        assert.ok(output.includes('export const subscribers = [AuditSubscriber];'), output);
        assert.doesNotMatch(output, /RootBase|TimestampEmbedding|AdjacentHelper|CommentTrap|StringTrap|PlainClass|PrivateCompanion/);
    });
