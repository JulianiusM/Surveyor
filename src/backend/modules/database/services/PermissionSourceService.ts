import {CannotExecuteNotConnectedError, type EntityManager} from 'typeorm';
import type {PermissionResourceReference} from '../../../../types/PermissionPolicyTypes';
import type {PermissionSourceStorage, PermissionSourceInput, PermissionSourceInputReader, PermissionSourcePackage} from '../../../../types/PermissionSourceTypes';
import type {PermissionCompiledSourceStorage} from '../../../../types/PermissionCompiledTypes';
import {isUuidIdentity, uuidKey} from '../../lib/util';
import {AppDataSource} from '../dataSource';
import {assertPermissionGroupIdentityScope, readPermissionInputsOnManager, readCompiledPermissionInputsOnManager} from './EntityAdminService';
import {getEventParticipationQuery, getEventRegistrationSourceQuery} from './EventService';
import {sqlTextBytes} from '../utils/textComparison';
import {normalizePermissionResource, PermissionStorageScopeError} from './PermissionStorageService';
import {RootIdentityScopeError, rootIdentityWhere} from './EntityLifecycleService';
import {getProfileIdentityQuery, ProfileReferenceScopeError} from './UserService';
import settings from '../../settings';

/** Capacity failure is unavailable authority evidence, never a recipient's permission Deny. */
export class PermissionReadAdmissionError extends Error {
    constructor() {
        super('Permission read admission is unavailable');
        this.name = 'PermissionReadAdmissionError';
    }
}

let activePermissionReads = 0;
const waitingPermissionReads = new Set<PermissionReadTicket>();

/** One bounded admission lifetime; a queued timeout never owns a connection or a transaction. */
class PermissionReadTicket {
    readonly ready: Promise<void>;
    readonly deadline = performance.now() + settings.value.permissionReadWaitMs;
    private resolve!: () => void;
    private reject!: (error: Error) => void;
    private timer?: ReturnType<typeof setTimeout>;
    private active = false;
    private released = false;
    private deferredRelease?: Promise<void>;

    /** Capture settlement before either starting immediately or joining the bounded FIFO queue. */
    constructor(immediate: boolean) {
        this.ready = new Promise<void>((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
        });
        if (immediate) this.start();
        else {
            waitingPermissionReads.add(this);
            this.timer = setTimeout(() => this.expire(), settings.value.permissionReadWaitMs);
        }
    }

    /** Transfer admission ownership from the queue to an executing snapshot without changing its deadline afterward. */
    start(): void {
        if (this.released || this.active) return;
        // Timer callbacks can be delayed by synchronous work. Expired queued
        // input must not enter the pool merely because capacity became free first.
        if (performance.now() >= this.deadline) {
            this.expire();
            return;
        }
        waitingPermissionReads.delete(this);
        clearTimeout(this.timer);
        this.active = true;
        activePermissionReads++;
        this.resolve();
    }

    /** Reject only waiting work; an acquired slot finishes through its existing transaction owner. */
    private expire(): void {
        if (this.released || this.active) return;
        waitingPermissionReads.delete(this);
        this.released = true;
        this.reject(new PermissionReadAdmissionError());
    }

    /** Retain this capacity slot until an already queued pool acquisition settles and releases its runner. */
    deferRelease(cleanup: Promise<void>): void {
        this.deferredRelease = cleanup;
    }

    /** Release queued or executing work once, including synchronous input-capture and connection failures. */
    release(): void {
        if (this.released) return;
        if (this.deferredRelease) {
            // Timed-out callers return promptly, but at most the configured number
            // of unresolved pool acquisitions can remain behind unrelated traffic.
            const cleanup = this.deferredRelease;
            this.deferredRelease = undefined;
            void cleanup.then(() => this.release(), () => this.release());
            return;
        }
        this.released = true;
        clearTimeout(this.timer);
        waitingPermissionReads.delete(this);
        if (this.active) activePermissionReads--;
        // Set iteration retains arrival order. No caller can bypass an already waiting request.
        for (const ticket of waitingPermissionReads) {
            if (activePermissionReads >= settings.value.permissionReadConcurrency) break;
            ticket.start();
        }
    }
}

/** Reserve capacity synchronously, before cloning a possibly large caller-owned selection. */
function reservePermissionRead(): PermissionReadTicket {
    const immediate = activePermissionReads < settings.value.permissionReadConcurrency && !waitingPermissionReads.size;
    if (!immediate && waitingPermissionReads.size >= settings.value.permissionReadQueueLimit) {
        throw new PermissionReadAdmissionError();
    }
    return new PermissionReadTicket(immediate);
}

export function withPermissionReadSnapshot<T>(action: (manager: EntityManager) => Promise<T>): Promise<T>;
export function withPermissionReadSnapshot<T, Input>(action: (manager: EntityManager, input: Input) => Promise<T>, capture: () => Input): Promise<T>;

/** Keep source queries on one admitted repeatable read, with optional synchronous input capture.
 * Admission is bounded before allocation; accepted input is captured before the first await.
 * Neither an admission timeout nor a later permission change cancels an executing transaction. */
export async function withPermissionReadSnapshot<T, Input>(action: (manager: EntityManager, input: Input) => Promise<T>, capture?: () => Input): Promise<T> {
    // Report disconnected storage through the ORM's existing infrastructure error, before opening a snapshot.
    if (!AppDataSource?.isInitialized) throw new CannotExecuteNotConnectedError();
    const ticket = reservePermissionRead();
    try {
        let input: Input;
        try {
            input = capture?.() as Input;
        } catch (error) {
            // A pause can expire an immediate ticket before capture begins.
            // Observe that rejection even when capture throws before the await;
            // preserve the caller's original synchronous construction error.
            void ticket.ready.catch(() => {});
            throw error;
        }
        await ticket.ready;
        return await readAdmittedSnapshot(manager => action(manager, input), ticket);
    } finally {
        ticket.release();
    }
}

/** Acquire and release only after admission; connection failure cannot strand a later pool acquisition. */
async function readAdmittedSnapshot<T>(action: (manager: EntityManager) => Promise<T>, ticket: PermissionReadTicket): Promise<T> {
    if (performance.now() >= ticket.deadline) throw new PermissionReadAdmissionError();
    const runner = AppDataSource.createQueryRunner();
    let connectionTimer: ReturnType<typeof setTimeout> | undefined;
    let deferredRelease = false;
    try {
        // Pool acquisition can reject before TypeORM wraps a query error. Normalize only that infrastructure
        // phase; callback/programming failures retain their original identity through the ORM transaction owner.
        try {
            const connecting = runner.connect();
            const connected = await Promise.race([
                connecting.then(() => true),
                new Promise<false>(resolve => {
                    // Select timeout without cancelling mysql2's acquisition;
                    // the caller below retains and releases any late connection.
                    connectionTimer = setTimeout(() => resolve(false), Math.max(0, ticket.deadline - performance.now()));
                }),
            ]);
            if (!connected) {
                // mysql2 cannot cancel its queued acquisition. Retain admission
                // until it settles, then release the late connection without
                // running the callback or opening a transaction on that connection.
                deferredRelease = true;
                ticket.deferRelease(connecting.then(() => runner.release(), () => runner.release()));
                throw new PermissionReadAdmissionError();
            }
            // A busy event loop can delay timer delivery; an already elapsed
            // admission deadline must not begin a transaction just because its
            // connection promise settled before that delayed timer callback.
            if (performance.now() > ticket.deadline) throw new PermissionReadAdmissionError();
        } catch (error) {
            if (error instanceof PermissionReadAdmissionError) throw error;
            throw new CannotExecuteNotConnectedError();
        } finally {
            clearTimeout(connectionTimer);
        }
        return await runner.manager.transaction('REPEATABLE READ', action);
    } finally {
        // The manager reuses this runner, so this owner releases it after both successful and failed snapshots.
        if (!deferredRelease) await runner.release();
    }
}

/** One exact root identity is shared by the requested resources and their real Event inputs. */
function sourceKey(reference: PermissionResourceReference): string {
    return `${reference.resourceType}:${uuidKey(reference.resourceId)}`;
}

/** Read actual Event registrations in bounded batches; local assignments/ownership never create this audience. */
async function readEventParticipation(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): Promise<Set<string>> {
    const participants = new Set<string>();
    if (!profileId) return participants;
    // The same logical Event has one lookup scope whether requested directly,
    // through a child or in another batch position. Preserve opaque IDs exactly.
    const eventIds = [...new Set(references.map(reference => uuidKey(reference.resourceId)))];
    // Transport pages cannot change completeness: a raw registration exact to
    // another selected Event remains attributable even outside this SQL page.
    const expected = new Set(eventIds);

    // Reuse the Event owner's real registration predicate. Policy Participant is D03's Event audience,
    // independent of the broader local-assignee populations used by overview and participant outputs.
    for (let offset = 0; offset < eventIds.length; offset += 100) {
        const batch = eventIds.slice(offset, offset + 100);
        const registered = getEventRegistrationSourceQuery(profileId, manager, true);
        const uuidIds = batch.filter(isUuidIdentity);
        const uuidCandidates = uuidIds.length ? ` OR ${sqlTextBytes(`LOWER(${registered.alias}.event_id)`)} IN (:...permissionCanonicalSourceIds)` : '';
        const identities = await registered.select(`${registered.alias}.profile_id`, 'profileId')
            .addSelect(`${registered.alias}.event_id`, 'eventId')
            .andWhere(`(${registered.alias}.event_id IN (:...permissionSourceIds)${uuidCandidates})`,
                {permissionSourceIds: batch, permissionCanonicalSourceIds: uuidIds})
            .getRawMany<{profileId: string; eventId: string}>();
        // SQL FK/collation equality is not application UUID identity. Validate the
        // selected physical evidence before the existing participation query can grant it.
        if (identities.some(row => uuidKey(row.profileId) !== uuidKey(profileId) || !expected.has(uuidKey(row.eventId)))) {
            throw new PermissionStorageScopeError();
        }
        const query = getEventParticipationQuery(profileId, manager);
        const rows = await query.select(`${query.alias}.id`, 'id')
            .andWhere(rootIdentityWhere(batch)).getRawMany<{id: string}>();
        for (const row of rows) participants.add(sourceKey({resourceType: 'event', resourceId: row.id}));
    }
    return participants;
}

/**
 * Combine existing minimal policy/root reads with actual Event registration on one caller-owned snapshot.
 * This DBAL returns absence as facts, never as a permission decision, and performs no locking or writes.
 */
async function readSourcePackages<Input extends PermissionSourceInput>(manager: EntityManager,
    references: readonly PermissionResourceReference[], profileId: string | null, readInputs: PermissionSourceInputReader<Input>,
    groupIds: (input: Input) => readonly string[]): Promise<readonly PermissionSourcePackage<Input>[]> {
    // Establish the caller's snapshot contract before any identity or policy read.
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission source reads require a snapshot transaction');
    if (!references.length) return [];
    // P3 consumes a logical recipient identity. Distinct physical Profiles for
    // that UUID are incomplete evidence even when one policy or owner would
    // otherwise grant. This checks IDs only, not account/Guest eligibility, and
    // deliberately introduces no missing-Profile requirement or namespace lock.
    if (profileId && (await getProfileIdentityQuery(manager, profileId).limit(2).getRawMany()).length > 1) {
        throw new ProfileReferenceScopeError('ambiguous-profile');
    }
    const inputs = await readInputs(manager, references, profileId);
    // A nonnull relationship must name a requestable Event. Empty retained text
    // keys are invalid evidence, not an absent association or infrastructure outage.
    if (inputs.some(input => input.eventId === '')) throw new RootIdentityScopeError();
    const eventReferences = [...new Map(inputs.filter(input => input.eventId !== null).map(input => {
        const resource = {resourceType: 'event' as const, resourceId: input.eventId!};
        return [sourceKey(resource), resource] as const;
    })).values()];

    // A requested Event is already complete evidence on this snapshot. Reuse it
    // for its children rather than fetching the same root/policies a second time.
    const eventById = new Map(inputs.filter(input => input.resource.resourceType === 'event')
        .map(input => [sourceKey(input.resource), input]));
    const missingEvents = eventReferences.filter(reference => !eventById.has(sourceKey(reference)));
    const eventInputs = await readInputs(manager, missingEvents, profileId);
    for (const input of eventInputs) eventById.set(sourceKey(input.resource), input);
    // Local and inherited sources belong to one complete evaluation. A binary
    // text Group key may have a case companion in the other source phase; do
    // not let separate reads hide that ambiguous selected physical namespace.
    assertPermissionGroupIdentityScope([...inputs, ...eventInputs].flatMap(input => [...groupIds(input)]));
    const participantReferences = [...new Map([...eventReferences,
        ...inputs.filter(input => input.resource.resourceType === 'event').map(input => input.resource)]
        .map(reference => [sourceKey(reference), reference])).values()];
    const participantKeys = await readEventParticipation(manager, participantReferences, profileId);

    // Preserve absent Event facts so the feature can fail a dangling relationship rather than silently drop inheritance.
    return inputs.map(input => ({input, participant: input.resource.resourceType === 'event'
        ? participantKeys.has(sourceKey(input.resource))
        : input.eventId !== null && participantKeys.has(sourceKey({resourceType: 'event', resourceId: input.eventId})),
        eventSource: input.eventId ? {
            input: eventById.get(sourceKey({resourceType: 'event', resourceId: input.eventId}))!,
            participant: participantKeys.has(sourceKey({resourceType: 'event', resourceId: input.eventId})),
        } : null,
    }));
}

/** Read fresh canonical inspection inputs through the same complete local/Event/identity assembly owner. */
export function readPermissionSources(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): Promise<readonly PermissionSourceStorage[]> {
    return readSourcePackages(manager, references, profileId, readPermissionInputsOnManager,
        input => input.groups.map(group => group.id));
}

/** Read only compiled policy words plus required live facts, on one caller-owned committed snapshot.
 * Canonical JSON and privileged editor/roster projections are not selected by this ordinary source path. */
export async function readCompiledPermissionSources(manager: EntityManager, references: readonly PermissionResourceReference[],
    profileId: string | null): Promise<readonly PermissionCompiledSourceStorage[]> {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Permission source reads require a snapshot transaction');
    if (!references.length) return [];
    const selected = [...new Map(references.map(normalizePermissionResource).map(reference => [sourceKey(reference), reference])).values()];
    const read = await readCompiledPermissionInputsOnManager(manager, selected, profileId);
    if (read.inputs.some(input => input.eventId === '')) throw new RootIdentityScopeError();
    const inputs = new Map(read.inputs.map(input => [sourceKey(input.resource), input]));
    // All actual local/associated sources and raw identity evidence came from the same
    // held snapshot. Transport chunks cannot split the selected Event or Group namespaces.
    assertPermissionGroupIdentityScope(read.inputs.flatMap(input => input.policies.flatMap(policy =>
        policy.target.kind === 'group' ? [policy.target.groupId] : [])));
    const events = new Set(read.inputs.filter(input => input.resource.resourceType === 'event').map(input => uuidKey(input.resource.resourceId)));
    for (const row of read.registrationReferences) {
        // Preserve whole-selected-set attribution: belonging exactly to another selected
        // Event is allowed here, unlike a policy header's stricter per-reference proof.
        if (typeof row.profileId !== 'string' || typeof row.eventId !== 'string'
            || !profileId || uuidKey(row.profileId) !== uuidKey(profileId) || !events.has(uuidKey(row.eventId))) {
            throw new PermissionStorageScopeError();
        }
    }
    const participants = new Set(read.participantEventIds.map(uuidKey));
    if ([...participants].some(id => !events.has(id))) throw new PermissionStorageScopeError();
    return selected.map(reference => {
        // Return genuine missing roots/Event placeholders to the feature; source absence
        // never becomes a synthesized zero policy or a dropped inherited Deny.
        const input = inputs.get(sourceKey(reference));
        if (!input) throw new PermissionStorageScopeError();
        const event = input.eventId === null ? null : inputs.get(sourceKey({resourceType: 'event', resourceId: input.eventId}));
        if (input.eventId !== null && !event) throw new PermissionStorageScopeError();
        return {input, participant: input.resource.resourceType === 'event' ? participants.has(uuidKey(input.resource.resourceId))
            : input.eventId !== null && participants.has(uuidKey(input.eventId)),
        eventSource: event ? {input: event, participant: participants.has(uuidKey(event.resource.resourceId))} : null};
    });
}
