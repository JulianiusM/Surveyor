/**
 * Owns the in-place TypeORM candidate that converts legacy permissions on an admitted installed schema.
 * The prepared predecessors must have committed before this migration. Disposable upgrade fixtures select
 * the candidate explicitly. Release enrollment, startup and installed execution have separate authority.
 */

import type {MigrationInterface, QueryRunner} from 'typeorm';
import {assertPermissionConversionHistory, writeLegacyPermissionConversion} from '../../../migrations/permissionConversionTarget';

/** Apply the existing conversion without schema writes or a separate completion record. */
export class ConvertLegacyPermissions1795046400000 implements MigrationInterface {
    public readonly name = 'ConvertLegacyPermissions1795046400000';
    public readonly transaction = true;

    /** Convert and reconcile on the runner TypeORM will also use to record completion. */
    public async up(runner: QueryRunner): Promise<void> {
        if (runner.isReleased || !runner.isTransactionActive) {
            throw new Error('Legacy permission conversion requires a held TypeORM migration transaction');
        }

        // Admit the executor's tracking store before any permission write so both can roll back together.
        await assertPermissionConversionHistory(runner);
        await writeLegacyPermissionConversion(runner);
    }

    /** Refuse a destructive reverse conversion without reading, deleting or reconstructing any state. */
    public async down(): Promise<void> {
        throw new Error('Cannot revert legacy permission conversion without a proven lossless reverse mapping');
    }
}
