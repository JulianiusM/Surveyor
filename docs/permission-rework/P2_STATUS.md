# P2 persistence and identity status
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-11-17
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: approved UUID implementation and complete local functional verification; separate permission performance and installed-data acceptance remain outside scope
source-anchors: docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; src/backend/modules/database/services/EntityAdminService.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/modules/database/services/PermissionStorageService.ts; src/backend/modules/permissions/management/cleanup.ts; src/backend/modules/event/linkage.ts
next-review: persistence-or-approved-phase-change
-->

## Current status

**16 November scoped amendment:** the maintainer approved the separate shared UUID implementation at
[its authorization owner](AUTHORIZATION.md#operative-amendment-shared-uuid-persistence-implementation--2026-11-16).
Canonical lowercase live UUID columns and ORM inputs replace the earlier physical-spelling-preservation/no-storage-
conversion boundary for this implementation only. The known unpublished permission migration is consolidated;
older production/unknown migrations remain protected. Scoped ORM, migration and runtime functional verification is complete.
The [continuation amendment](AUTHORIZATION.md#operative-amendment-uuid-creation-and-verification-continuation--2026-11-16)
selects explicit shared allocation with create-only inserts and narrowly classified legacy target admission;
clean storage proof and runtime source simplification are reconciled. The final complete native application batch
and prepared MySQL compatibility passed on reviewed unchanged inputs, including creation defaults/RelationId,
collision refusal, historical conversion, browser continuity and permission-source/lock behavior. The
[approved local limits](AUTHORIZATION.md#operative-amendment-uuid-local-limits-and-count-based-completion--2026-11-17)
remain exactly scoped; duplicate preservation reads use the complete shared refusal oracle without changing other
deadlines or assertions. All three additionally granted full opportunities are used and owned resources are removed.
Original failures and the full focused ledger remain in [history](history/HISTORY.md). Separate permission-performance,
installed-data conversion, activation and later-phase acceptance remain outside this UUID functional closeout.
Preserve the original P2 scope and all unaffected contracts below.

P2 supplies normalized persistence, identity coordination and the prepared permission schema. The canonical release
source uses the normalized model. Its installed conversion and activation retain their own scope in the
[current plan](IMPLEMENTATION_PLAN.md#p10--lossless-conversion-and-coherent-activation). Current
cohesion/DRY review applies to all affected source, including pre-existing contracts and implementation duplication;
old PASS labels cannot substitute for that work. The [adapted handoff](CONCEPT_ADAPTATION_HANDOFF.md),
[concept](SURVEYOR_PERMISSION_CONCEPT.md) and exact [authorization](AUTHORIZATION.md) govern the current contract.

## UUID implementation contract

Live UUID identities use lowercase strings through [the shared utility](../../src/common/lib/uuid.ts).
Use `canonicalUuid` before ORM admission; it requires the complete hexadecimal spelling without imposing UUID
version/variant restrictions. `uuidKey` is a permissive comparison key that preserves opaque text, not write admission.
Credentials, numeric IDs, provider identities, Session JSON and frozen evidence keep their separate contracts.

The [shared column options](../../src/backend/modules/database/utils/uuidColumns.ts) select ordinary
`varchar(36)` / ASCII / `ascii_general_ci` on both supported engines. Primary keys are plain columns;
creation owners/factories explicitly use [the sole backend generator](../../src/backend/modules/lib/identity/generation.ts).
New candidates, including IDs already allocated by a controller, use INSERT and native collision rejection.
Deliberate existing-record updates remain separate. Do not add generated decorators, UUID transformers,
constructor defaults, persistence interceptors, namespace scans or collision retries. Normal relations and
`RelationId` use the same plain strings; direct ORM callers must supply canonical IDs.

Public TypeORM INSERT may merge returned defaults into its input object. Keep declared scalar keys and update
criteria separate from that mutable candidate. Reload through the ordinary repository when actual stored defaults
are needed; do not introduce a custom hydration layer or reuse the entire insert candidate as WHERE criteria.

Runtime UUID equality and membership use native indexed columns. Retired physical-spelling probes and conversion
predicates supply no alternate serving path. Exact non-UUID text, declared UUID grammar, missing-source failures,
complete permission frames, reference discovery and actual transaction/lock coordination remain required.

The [consolidated migration](../../src/backend/migrations/1794787200000-CanonicalUuidPermissionStorage.ts)
runs through the existing settings-aware migration workflow. Stop incompatible writers, verify the database/files
backup and supply a new exclusive `SURVEYOR_UUID_MANIFEST` path plus `SURVEYOR_UUID_BACKUP_REFERENCE` operator
attestation before UUID conversion. The manifest retains schema and reconciliation digests, not original row values
or proof that the backup exists. Preserve it on success/failure. Interrupted DDL requires reviewed manual recovery;
automatic down refuses before SQL. Restore a backup only without later writes; otherwise use reviewed forward repair.
Keep any old unpublished execution record: the new identity runs normally without replaying or editing that record.
The 25 older published/unknown migration identities remain unchanged.

Any failed conversion, including reconciliation after every UUID column and FK already looks canonical, requires
reviewed recovery against the original manifest and backup before re-entry. An already-canonical schema or a
successful idempotent `up` does not prove the earlier original rows reconciled: a new invocation derives its
baseline from current rows. Keep writers stopped and retain the original evidence; do not treat a fresh manifest
path or a repeated command as recovery. The migration provides no universal programmatic refusal of manual re-entry.

The eight polymorphic ID columns retain their type/ID structures. The five normalized permission reference families
address several root namespaces; visibility preferences intentionally retain inert orphan choices; the two legacy
families include UUID roots/items, numeric items and unknown evidence. None has a single existing parent table with
compatible lifetime. An ordinary FK would require a registry or per-host schema/lifetime redesign, which is outside
the approved simple UUID conversion. Known live UUID branches canonicalize; numeric and unknown evidence stays exact.

## Persistence ownership

| Responsibility | Existing owner and boundary |
|---|---|
| Generic lifecycle | EntityLifecycleService supplies root/relationship facts, locks, transactions and actual lifecycle persistence; no concrete permission-table dependencies, eligibility or retention decisions. |
| Concrete permissions | PermissionStorageService owns target row reads/writes, complete exact-scope scans, normalized deletion and optional-pair clearing; it neither chooses orphan eligibility nor deletes domain roots. |
| Personal/audience administration | EntityAdminService retains actual header/default ownership and the approved normalized Save entry. |
| Cleanup decisions | `permissions/cleanup.ts` decides live/unknown/orphan disposition and composes exact permission persistence with actual domain deletion callbacks; existing jobs own scheduling. |
| Association consequences | `event/linkage.ts` composes real relationship writes, source-ended optional-pair reset and actual recommendation consequences on one manager. No-op changes preserve selections. |

Canonical tuples and compiled layout/Allow/Deny vectors share each real personal/audience/Group row atomically.
Preserve existing logical identities, optional attribution, subject uniqueness and empty-policy lifetime. Required
policy payload fields and the personal Profile subject are non-null; optional historical/owner links are not made
required merely by TypeScript navigation. Reuse UuidBase/TrackedBase and row-only tracking. Stable pair identities
and variable binary vectors allow catalogue growth without unchanged-policy rebuilds; reads never compile/repair.

Generic resource validity follows application-wide EntityType/ENTITIES and actual ORM relationship metadata.
Current-host recipes do not close the storage universe. A Survey root can use generic policy/group/link storage
without an invented Event relation or Survey business/default operation. No permission-specific revision field,
state mirror, timestamp-as-revision substitute or competing identity/tracking hierarchy is permitted.

## Transaction and identity boundaries

Normalized Save uses the existing callback/manager/runner lifetime. Retain any already-owned Session stage first;
discover complete Profile references, lock User owners numerically then Guest owners in shared UUID order, take
shared Profile locks and revalidate owners, then existing Event/resource locks. An unplanned owner move rejects
before mutation. Do not insert this phase after root/FK locking, nest/restart the owning transaction, mutate Profiles
inside the callback, introduce a new transaction engine or replay automatically.

All proposed/current membership and personal references must be in the admitted immutable scope. Fixed link creator
evidence is not a Profile FK reference. The callback registry enforces containment, not SQL-lock authenticity or
business authority. Feature checks remain under current locks and outside DBAL. Missing/wrong/cross-root subjects,
partial managers and late references reject atomically. Existing child-only managers do not acquire Event afterward.

Compare actual UUID values through one shared implementation while retaining physical spelling for FK writes and
raw physical cursor progress. Exact tokens, provider identifiers and symbolic permission strings stay case-sensitive.
Unknown malformed maintenance evidence is preserved/refused, never rewritten or deleted by normal admission.
Current recipient reads and scalar-FK predicates must not introduce late Profile lock upgrades or stale snapshot
omissions. There is no new namespace vacancy scan or UUID storage conversion.

## Lifetime and migration boundaries

Actual managed delete/relink callers share the feature composition, including Event-hosted children, moved-child
rechecks and rollback. Archive/restore preserves records/files. Orphan cleanup uses its existing exact-root/absence
fence and preserves unknown resource evidence. Cleanup effects do not authorize a second domain deletion map,
plugin registry or generic DBAL permission behavior. Source-ended selections cannot revive across reassociation.

Generic permission links retain their fixed pairs and creator-independent lifetime when the issuer's Profile is
detached from login control. The [later decision](AUTHORIZATION.md#operative-amendment-link-issuance-and-provisional-event-creation--2026-11-18)
checks the issuer's authority only at creation. Control changes do not replace the issuer or affect accepted grants.

The single unpublished direct migration preserves frozen definitions, historical identities, statement order,
physical attributes, tracking, FKs, triggers, retry guards and rollback refusals. Share migration mechanics without
importing live entities into historical SQL. Allow harmless future additions; refuse incompatible owned keys,
extra cascades, uniqueness, prefixes/index types or required shape before destructive DDL. Populated reverse work
must preserve data or refuse. P10 owns actual no-loss conversion and legacy retirement, including needed original
identity/lineage and recoverable source facts. No installed schema/distribution or applied-history mutation is claimed.

Earlier findings, original choices, withdrawn acceptance, actual checks and their limitations are consolidated in
[HISTORY](history/HISTORY.md#p2-ownership-identity-and-persistence-corrections) and its representation section.
