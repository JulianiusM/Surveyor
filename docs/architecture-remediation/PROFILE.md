# Architecture remediation and convention profile
<!--
documentation-metadata
audience: maintainers; AI coding agents reviewing recorded architecture decisions
owner: project maintainers
status: current
last-verified: 2026-10-30
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: exact scoped authority relocated from global policies under explicit universal-policy instruction; no new implementation approval or execution evidence
source-anchors: docs/policies/DOCUMENTATION_POLICY.md; docs/policies/DEVELOPMENT_POLICY.md; docs/decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md; docs/DEVELOPMENT.md; docs/backlog/documentation-remediation.yml
next-review: explicit-maintainer-scope-amendment
activation-scope: review or modification of the retained October 14 server-integration fixture approval, exact October 26-29 architecture-remediation approvals, convention exceptions and completed-frontend-cutover boundary preserved here; excludes unrelated tasks
-->

Apply both general policies first. The maintainer's 2026-10-30 direction explicitly requires narrow global-policy
rules to move into corresponding profiles. This profile is the classified owner for the existing architecture
remediation's scoped authority and history, relocated without changing those decisions. It is not a new work
package, an instruction to reopen completed work, or implementation approval.

Activate it only when the actual task affects one of the exact recorded boundaries below. Sharing a file,
technology or generic engineering convention does not activate its task authority. Newer direct decisions govern
only their stated scope; preserve the original choice and record an explicit amendment rather than invent an
override. The global policies own transferable engineering rules and optional discovery.

## Historical scope and source baseline

**Current-source and completed-cutover amendment (2026-10-28):** the maintainer explicitly confirms that the frontend
cutover has happened and the application is no longer in migration. Review the currently implemented application,
its callers and tests; do not consult past commits or require comparison with a former frontend or "native"
implementation. This supersedes historical-baseline comparison and migration-preservation requirements for current
application work. Explicit approved requirements still govern intended behavior; obsolete migration framing does
not supply an additional behavior to preserve. Working-tree diffs remain useful for reviewing the current change.

**Completed-cutover amendment (2026-10-28):** the frontend cutover is complete. Current application documentation
describes the implemented application; it must not impose a migration state or comparison with a former frontend.
Apply the Development Policy's current-source amendment when reviewing application behavior.

These statements preserve the completed frontend task's actual scope. They do not claim every future task has
completed migration, prohibit relevant historical migration evidence, or override another task's actual authority.

## Recorded architecture and convention authority

### Task-scoped architecture remediation authority (2026-10-26)

The maintainer explicitly approved **R3**, authorizing completion of the already reviewed, behavior-preserving
architecture remediation in IMP-137 through IMP-146 and IMP-148 through IMP-158, plus retirement of the unused
session validator identified under ARCH-005. For this effort only, those equivalent refactors and confirmed
readability corrections do not require another individual implementation approval. The original approval rules
above remain authoritative outside this exception, which expires when this recorded remediation is complete.

Classify heuristic warnings before correcting debt. Apply scoped implementation, actual caller adoption,
independent nonauthor and root source review, and appropriate checks throughout. Preserve observable behavior,
security, identity/session rules, error statuses, reads/writes, transaction and lock order, file lifetimes,
database schema and wire compatibility. Any required change to those, or conflict with another approved design,
still needs its own complete approval request in the final answer. Broader session redesign and unrelated remedies
remain outside this authority.

The maintainer separately approved **R4**, lifting the explicit IMP-070 deferral for its matching administrator and
default-permission orchestration. That bounded consolidation may proceed under R3 through the existing shared
administration controller with actual adoption by Packing, Drivers, Event and Activity. Feature controllers retain
admission; existing DBAL services retain transaction/lock ownership. Preserve grants, private projections, comparison
tokens, validation order, zero versus absent grants and every feature's lock/commit order. The rejected earlier
attempt and rollback remain historical; this amendment neither accepts that patch retrospectively nor authorizes
changed administration rules or other excluded backend remedies.

**Further direct maintainer instruction (2026-10-26):** after rejecting incomplete shared ownership, the maintainer
instructs implementation of the renewed review's proposals, including IMP-159 through IMP-174 and incomplete
original remedies. The maintainer explicitly approves R5 for all frontend validation, broadens IMP-154 to every
feature-specific shared contract and the root OpenAPI operation ownership, and requires reuse of existing owners.
Review already created modules and consolidate overlapping responsibilities into their actual existing owner;
create a module only when no existing module has the same or a similar job. This authorizes the reviewed current
ownership corrections and the separately identified identifier/ORM corrections, not copying implementations,
forwarding facades or a blanket future redesign. Preserve original decisions and deliberate feature differences;
R4's matching permission administration remains in its existing shared controller. New consequences outside these
specified proposals still follow the ordinary individual decision rules.

**Subsequent explicit decisions (2026-10-27):** the maintainer approves R6/IMP-175 with the requirement that UUID
identity handling have one shared implementation rather than controller copies. Adopt it throughout the confirmed
scope, lookup, ordering, submitted-reference and Activity job paths using existing owners. Preserve grants, foreign
and missing-row checks, transaction/lock order, numeric identifiers and case-sensitive opaque security evidence;
the generic job coordinator retains its own responsibility. The maintainer separately approves R7/IMP-176:
the existing recommendation resolver uses its assignment-detail match when a supplied row ID is unrecognized,
preserving saved provenance and legitimate new manual proposals. Current-plan ownership remains authoritative;
an unknown submitted ID supplies no authority over another plan's saved row. These decisions supersede the two
pending requests, not unrelated exclusions or the ordinary approval rules for future consequences.

**Further architecture implementation decisions (2026-10-27):** the maintainer explicitly approves all **R1–R20**
from the complete implementation-plan answer immediately preceding that approval. These identifiers belong to that
answer, not earlier uses of R1–R7. The scope is IMP-177 through IMP-191, the concrete retained-export actor finding
under ARCH-005, and the separately approved IMP-013, IMP-016 and IMP-079 remedies. The existing backlog records the
individual mapping and acceptance evidence. This authority includes the reviewed proof ledger/entity/migration and
offline historical reconciliation tooling; it does not authorize deployment or unspecified real-installation file actions.

The maintainer expressly requires **R2** to preserve complete role removal from both frontend and backend, including
an empty selection. For **R3 and R7–R20**, reuse established procedures and existing modules with the same or similar
responsibility; moving or copying an implementation alone is insufficient. Frontend controls must be reusable shared
implementations without duplicate copies. Adopt the actual owner at all live callers and retire obsolete implementations.
All previously recorded decisions remain historical. Broader session/flash redesign and unrelated operational remedies
remain excluded; the specifically approved proof cleanup boundary and historical reconciliation retain their plan scope.

**Additional explicit decision (2026-10-27):** the maintainer approves **R21**, the independently reviewed Event flag
checkbox proposal from the preceding final answer. Extend the existing `FormField` owner with a separate controlled
boolean checked channel and adopt it in both Event flag presentations and the dietary choice renderer. Preserve the
existing string model API, native flag names/default values/unchecked omission, dietary submitted values, layout,
labels/icons, disabled behavior and feature-owned drafts. This resolves IMP-192's pending approval; it does not
authorize unrelated checkbox, backend or form-behavior changes.

### Approved convention decisions (2026-10-29)

The maintainer explicitly approves each **R1–R6** from the immediately preceding convention-review final answer.
These identifiers refer to that explanation, not earlier requests using the same identifiers. The following
bounded amendments preserve the original decisions above and resolve the named conflicts:

- **R1 — Runtime persistence:** database access stays in Services, using native TypeORM repository methods first
  and structured query builders otherwise. Where TypeORM has no equivalent API, short SQL expressions with supplied
  values bound as parameters and composition of ORM-generated queries are permitted. Handwritten complete queries
  and direct raw execution are prohibited outside migrations. Preserve exact provider/proof identity, coherent
  Overview grouping/counts/paging and the connection-held proof-maintenance lock.
- **R2 — Migrations:** use explicit QueryRunner SQL and the existing shared guards for migration schema writes.
  The earlier keep-unchanged requirement for committed `1789603200000-AddOrganizerInvoices.ts` is lifted solely for
  equivalent conversion to this style. Preserve migration identities, statement order, physical attributes, data,
  timestamps, foreign keys, triggers, retry guards and rollback refusals; verify affected up/down paths with
  disposable historical-schema fixtures. Do not replay applied migrations, alter their records or rewrite installed
  archives. Permanent operator-rehearsal deferrals remain in force.
- **R3 — Personal visibility:** the existing `entityArchival` feature owns locked membership/write decisions;
  `userController` retains input admission and response preparation. Keep the same callback point, manager, target
  lock, membership guard and precommit receipt preparation, including direct callers' existing completion behavior.
- **R4 — Source formatting:** authored TypeScript, JavaScript and Vue script blocks use four-space code indentation
  and module import paths enclosed in single quotes. This narrowly supersedes local-format preservation for those
  mechanical edits. Preserve parsed behavior and literal values, prose, generated files, template/JSON syntax,
  meaningful wrapping and names; add no formatter dependency, hook or delivery prerequisite. The protected migration
  remains subject to R2's equivalent-conversion boundary.
- **R5 — Profile selection:** the existing `identity` feature owns account-profile ownership checks and selection
  of an explicit default or the oldest profile. Controllers retain Session replacement, context rotation, save,
  completion and the existing transition callback. Preserve query order, supplied manager, errors, empty-roster
  behavior and account/guest separation; introduce no additional identity transaction.
- **R6 — Permission administration:** the existing `permissionEngine` owns the remaining administrator/default-grant
  business decisions. This supersedes only the business placement in the October 26 retained-controller assignment.
  Shared controller adapters for Packing, Drivers, Event and Activity retain decoding, admission and comparison
  projection; shared item-request coordination stays separate. Reuse existing collectors and DBAL owners, preserving
  validation order, omitted/zero grants, tokens, managers, locks and rollback behavior.

**Registration-settings rollback correction (2026-10-29, R7):** following the convention-review answer, the
maintainer explicitly approves correcting the three `evente` rollback targets in
`1786335515684-AddRegistrationDeadlineSettings.ts` to `events`. Unlike R2's equivalent conversion, this intentionally
removes the three registration date-change, cancellation and dietary-change settings columns, including their stored
values, when rollback is explicitly invoked. Preserve Event and Activity rows, unrelated columns/tables, the other
rollback statement, migration identity and existing guards; verify actual up/down behavior on disposable historical
schemas, including an unrelated `evente` sentinel. This source correction does not replay applied migrations or
rewrite installed archives. Operator rehearsals remain permanently deferred.

## Existing server-integration fixture approval

The maintainer's 2026-10-14 conditional decision admits the Express/Vite fixture as genuine integration: it combines
the actual development middleware, shared SSR renderer and HTTP asset delivery instead of replacing those components
with mocks. Such isolated server-rendering/development-asset checks belong in `tests/integration/` and use the existing
database-free runner selection without initializing a schema they never access. A mocked HTTP response alone is not
this boundary. Database-backed integration retains real ORM metadata and its guarded schema; unit/client limits and
the built-application E2E requirement remain unchanged. This exact historical fixture decision is relocated under
the maintainer's universal-policy direction; it grants no new implementation or classification exception.

## Existing bounded session-check context

The bounded session-ownership checks detect recognizable extra request Session declarations, store construction and
save overrides. The existing explicitly scoped identity-transaction staging operation is the sole configured owner;
its configuration records that boundary rather than granting approval to new callers or effects. Other aliases and
indirect mutation still require semantic review. Ordinary saves and existing middleware behavior are not prohibited.
Property-name heuristics are conservative: a `createSession` call or `.session` alias does not establish its runtime
type. Review an unrelated-domain match against its actual owner rather than invent an exception to hide the finding.
