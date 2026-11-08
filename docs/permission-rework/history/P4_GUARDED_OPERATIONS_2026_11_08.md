# P4 guarded operations — 8 November 2026
<!--
documentation-metadata
audience: permission maintainers; agents continuing adoption
owner: permission rework maintainers
status: historical
last-verified: 2026-11-08
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: dormant guarded feature implementation and independent source review; actual selected execution recorded below
source-anchors: docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; src/backend/modules/permissions/administration.ts; src/backend/modules/permissions/commands.ts; src/backend/modules/permissions/inspection.ts; src/backend/modules/permissions/evaluator.ts; src/backend/modules/event/linkage.ts; src/backend/modules/database/services/EntityAdminService.ts; tests/integration/permission-administration.spec.ts; tests/integration/permission-inspection.spec.ts; tests/integration/permission-association.spec.ts
next-review: authorized-P5-P9-adoption-or-material-source-change
-->

## Authority and owners

Subsequent critical review, 8 November 2026: the earlier association/optional-selection privacy acceptance below
is withdrawn. Unqualified no-op requests could probe protected state, and optional editing disclosed Event identity.
The [fresh review and corrections](P4_REVIEW_AND_P5_FOUNDATION_2026_11_08.md) own current acceptance; original native
results remain evidence only of their exercised cases. This does not invalidate P3 ordinary-content inheritance.

The maintainer explicitly rejected the preceding R1 narrowing of IH07/CN01 and directed planned P4 after the
reviewed P3 foundation. The deliberate broad-audience connection exception remains. P4 is dormant feature code;
no controller, route, API contract or browser activation, installed conversion, dependency or schema change follows.
Relevant human access-changing activation still needs P9 assessment. Existing live legacy callers remain intact.

`administration.ts` owns captured actor/control checks, current permission evidence and existing comparison
baselines. The evaluator's new manager-bound consumer crosses its existing fresh dispatcher and source path;
no ordinary point cache or separate read transaction authorizes a write. R7's existing identity/Profile, sorted
Event and resource locks remain authoritative. A changed discovered parent or missing held source fails before
evaluation. The data-only Access reader reuses the caller's snapshot; the connection projection selects only
title/type context, current Event identity/title and owner display name through actual root metadata.

`commands.ts` composes sparse policy, personal-entry and Group operations, plus optional association changes,
on that one manager. All components use pre-change authority and current locked baselines; rejection rolls back
the whole ordinary Save. Policy blocks compare by responsibility, membership/acceptance sets compare as wholes,
and changed-then-restored current values remain valid. Existing merge/compile writers preserve omissions, row
identity, empty headers, attribution and recognized retired evidence; each changed policy compiles once.
No revision counter, request mirror, second draft engine or mutation replay was introduced.

`inspection.ts` applies AD01–03 without an underlying Use prerequisite, exposes all local audience/personal/Group
values and exact distinct Group totals, and keeps roster identities behind complete G03 qualification. Named
subject inspection requires an existing local header and derives its actual account branch from Profile facts.
Minimal identity output is id/name only; upstream provenance remains limited and no link credential is included.

The existing linkage owner composes IH08 attach/replace/unlink, independent child consent, destination consent,
per-pair optional edits, current relationship comparison and source-ended selection reset. Reassociation never
revives old A→B→A selections. Activity recommendation invalidation shares that same transaction. The finite P1
creation/contextual/Duplicate/recovery initializer is not silently applied as a manual relink policy reset.

## Independent challenge and corrections

The nonauthor first reconstructed current P4 requirements, original PA01/G03 approval packets and actual owners,
then inspected complete new/changed source, declarations, callers and all new test oracles. Root separately
reviewed each finding and production adoption. Material draft defects were corrected before broad execution:

- Empty personal-entry/Group qualification initially required Share specifically. It now accepts current Use plus
  an independently effective management responsibility for that capability, including Appoint without Share.
  Carried current and proposed decisions still require their own exact catalogue-defined management authority.
- Connection-only tokens initially exposed guessable hashes of private optional choices. A purpose/resource/actor
  HMAC using the existing configured session secret now protects those values inside the existing comparison
  envelope. It preserves whole-set comparisons and restart stability while the application key is unchanged.
- Combined saves initially wrote local grants before independently checking association consent. Association
  admission now precedes local writes; a later stale/unauthorized component rolls back its relationship, selection
  reset and recommendation consequences. The regression exercises the actual self-authorization opportunity.
- Early AD qualification prevents unqualified policy/Group existence or comparison probes, while connection-only
  unlink retains its independent rights. Management qualification uses catalogue relationships, not an assumption
  that every future non-Use responsibility is administrative.

The review challenged partial managers, no-Use appointments, populated Deny removal, group maintenance that tries
to erase its own obligations, foreign subject control, stale responsibility/set baselines, source revocation while
waiting for real locks, private rosters and connection-only access. Survey is a real universal-policy witness;
actual relationship metadata still refuses unsupported Survey association operations. Existing owners were extended
instead of introducing new identity, lock, policy or persistence systems. Future distributions, large-scale costs
and P5–P11 production adoption remain unverified; these tests do not establish installed migration correctness.

## Verification

The admitted selective batch ran the existing evaluator unit file and the three new P4 integration files serially
on newly owned MariaDB 10.11.14 and MySQL 8.0.46 containers with verified schema-only accounts. Native batch reports
are retained unchanged: 76 unit cases passed; each engine passed 18 integration cases and failed one header fixture
lookup. The fixture incorrectly queried a RelationId navigation property as a mapped column. Its correction uses
the actual relation predicate and retains all identity, empty-header, partial-manager and removal assertions.

The corrected header case passed exactly once on each engine (focused attempts 1 and 2 for that case). A separate
Guest-actor case was added after broad execution to exercise real Guest control admission and rejection of another
Guest's identity, which Guest-subject inspection alone did not cover. It also passed exactly once on each engine
(its own attempts 1 and 2). Thus all 20 distinct P4 integration cases have passing current evidence on both engines:
18 unchanged batch passes plus the repaired header and added Guest case. No automatic retries or assertion/budget
weakening occurred. Passing unchanged cases were reused; failed broad outcomes remain failed, not relabelled.

The shared broad phase consumed 224,148 ms of its 600,000 ms allowance. The focused helper used a different run
label; the root reconciled both labels under the same actual P4 task, preserving all original admissions, elapsed
execution and per-case attempts without granting new allowance. Exact commands, native reports and that identity
reconciliation live in ignored `artifacts/p4-review/`. Typechecking after the final test changes passed, as did the
development checker (all seven task-owned runtime source files; zero findings) and whitespace checks. Advisory
documentation reporting found only the unregistered current fingerprint, with no broken links or metadata errors.
Owned containers are retired after their writers finish. No clean complete-workload result is claimed and prior
full-run limits remain unchanged.

Canonical production guides and runtime Help describe existing live behavior; their later cutover updates remain
with P11. This classified task record documents the dormant API and review boundary without changing live guidance.
