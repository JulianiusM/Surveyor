import {vi} from 'vitest';
import {AppDataSource} from '../../src/backend/modules/database/dataSource';

/** Identify the unlocked minimal owner-fact discovery, independently of its predicate syntax.
 * ID-only case proofs and later locking re-reads are different stages. */
export function isProfileReferenceDiscoveryQuery(query: string): boolean {
    return query.includes('FROM `profiles`') && query.includes(' AS `userId`') && query.includes(' AS `guestId`')
        && !query.includes('FOR UPDATE') && !query.includes('LOCK IN SHARE MODE');
}

/** Pause only after matching real SQL completes, retaining its connection/transaction and results. */
export function pauseAfterQuery(matches: (query: string, parameters: readonly unknown[] | undefined) => boolean, count = 1) {
    const reached = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const realCreateRunner = AppDataSource.createQueryRunner.bind(AppDataSource);
    let paused = 0;
    const observer = vi.spyOn(AppDataSource, 'createQueryRunner').mockImplementation(mode => {
        const runner = realCreateRunner(mode);
        const realQuery = runner.query.bind(runner);
        runner.query = async (...args: Parameters<typeof runner.query>) => {
            const result = await realQuery(...args);
            if (paused < count && matches(args[0], Array.isArray(args[1]) ? args[1] : undefined)) {
                paused++;
                if (paused === count) reached.resolve();
                await release.promise;
            }
            return result;
        };
        return runner;
    });
    return {reached: reached.promise, release: release.resolve, stop: () => observer.mockRestore()};
}

/** Observe an actual SQL attempt without replacing its query, result, repository or service. */
export function observeQuery(matches: (query: string, parameters: readonly unknown[] | undefined) => boolean) {
    const reached = Promise.withResolvers<void>();
    const realLogQuery = AppDataSource.logger.logQuery.bind(AppDataSource.logger);
    const observer = vi.spyOn(AppDataSource.logger, 'logQuery').mockImplementation((query, parameters, runner) => {
        if (matches(query, Array.isArray(parameters) ? parameters : undefined)) reached.resolve();
        realLogQuery(query, parameters, runner);
    });
    return {reached: reached.promise, stop: () => observer.mockRestore()};
}

/** Bound missing scheduling evidence without substituting a timeout for an actual database wait. */
export async function requireQueryAttempt(signal: Promise<void>, operation: Promise<unknown>): Promise<void> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([signal, operation.then(() => { throw new Error('Operation bypassed the expected SQL boundary'); }),
            new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error('Missing real SQL scheduling boundary')), 2500); })]);
    } finally {
        if (timeout) clearTimeout(timeout);
    }
}
