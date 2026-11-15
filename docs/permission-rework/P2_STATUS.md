# P2 persistence and identity status
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-11-08
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: current persistence, transaction, identity and migration contracts; historical evidence consolidated separately
source-anchors: docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; src/backend/modules/database/services/EntityAdminService.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/modules/database/services/PermissionStorageService.ts; src/backend/modules/permissions/management/cleanup.ts; src/backend/modules/event/linkage.ts
next-review: persistence-or-approved-phase-change
-->

## Current status

P2 supplies dormant target persistence, identity coordination and one unpublished direct permission migration.
It does not establish lossless installed-data conversion, live target authority or later-phase acceptance. Current
cohesion/DRY review applies to all affected source, including pre-existing contracts and implementation duplication;
old PASS labels cannot substitute for that work. The [adapted handoff](CONCEPT_ADAPTATION_HANDOFF.md),
[concept](SURVEYOR_PERMISSION_CONCEPT.md) and exact [authorization](AUTHORIZATION.md) govern the current contract.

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

Generic permission links retain their fixed pairs and creator-independent stored lifetime after creator deletion.
Application-time issuer authority remains separately required at its actual later phase; no replacement issuer,
accepted-grant clawback or detached-Profile audience rule is invented here.

The single unpublished direct migration preserves frozen definitions, historical identities, statement order,
physical attributes, tracking, FKs, triggers, retry guards and rollback refusals. Share migration mechanics without
importing live entities into historical SQL. Allow harmless future additions; refuse incompatible owned keys,
extra cascades, uniqueness, prefixes/index types or required shape before destructive DDL. Populated reverse work
must preserve data or refuse. P10 owns actual no-loss conversion and legacy retirement, including needed original
identity/lineage and recoverable source facts. No installed schema/distribution or applied-history mutation is claimed.

Earlier findings, original choices, withdrawn acceptance, actual checks and their limitations are consolidated in
[HISTORY](history/HISTORY.md#p2-ownership-identity-and-persistence-corrections) and its representation section.
