# P2 permission storage implementation and critical review
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-11-07
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: shared-owner cohesion repair independently/root reviewed; scoped both-engine evidence recorded at the central plan
source-anchors: docs/policies/DEVELOPMENT_POLICY.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/PROFILE.md; docs/permission-rework/IMPLEMENTATION_PLAN.md; src/types/UtilTypes.d.ts; src/types/PermissionPolicyTypes.d.ts; src/backend/modules/lib/util.ts; src/backend/modules/permissions/catalogue.ts; src/backend/modules/database/services/PermissionStorageService.ts; src/backend/modules/database/entities/abstract/PermissionRecord.ts; src/backend/modules/database/entities/permissions/EntityPermissions.ts; src/backend/modules/database/entities/permissions/EntityAdminAssignment.ts; src/backend/migrations/1793923200000-AddPermissionStorage.ts; tests/unit/permission-policy-contracts.spec.ts; tests/integration/permission-storage.spec.ts; tests/integration/permission-storage-migration.spec.ts
next-review: approved-foundation-verification
-->

## Current shared-owner correction — 2026-11-07

The maintainer approves the six-part cohesion/migration/test-workload repair plan at its
[exact authorization scope](AUTHORIZATION.md#operative-amendment-cohesion-migration-reuse-and-test-workload-repairs--2026-11-07).
The new permission migration already represents one direct seven-table schema; no new split was found.
The repair consolidates declaration owners and reusable migration mechanics, preserves required/composite keys
and historical callers, and reduces repeated fixture work without removing distinct safety assertions. Earlier
cohesion/DRY acceptance is withdrawn at those affected boundaries; earlier executed checks retain their original
subjects. The [central plan](IMPLEMENTATION_PLAN.md) owns current implementation, fresh verification and independent
review evidence. The scoped repair checks now pass, including both-engine workflow/migration coverage and the
localized MySQL teardown correction; failed attempts remain recorded. No installed history, later activation or
benchmark is authorized.

## Earlier extensibility correction — 2026-11-05

The maintainer rejected the six-word capacity and bulk-rebuild interpretation, which the retained D2 request did
not explicitly approve. The replacement retains D1 with compact self-contained canonical string tuples and D2
with variable binary vectors, permanent pair identities and a stored format independent of catalogue growth.
Responsibility IDs are open text, not a four-value SQL enum. The two unpublished migrations and their intermediate
conversion machinery are replaced by one direct seven-table migration. No installed history or live legacy source
was rewritten. Abandoned canonical evaluation readers and their private DTOs are removed; canonical editor/current
writer data paths remain separate from compiled evaluation. The [central plan](IMPLEMENTATION_PLAN.md) owns current
verification, review answers and remaining performance acceptance. Earlier foundation evidence below does not
accept this replacement or restore the withdrawn approval attribution.

## Earlier approved foundation — 2026-11-05

D1, D2 and G1 authorize canonical finite cells and writer-produced words directly on existing personal, audience
and Group rows. Row IDs, attribution, relationships, empty-policy lifetime and automatic SQL-row timestamps remain;
individual cell tracking and the three decision-child tables are retired by the new migration. Sparse policy
changes merge under the existing current-read/root coordination before compilation and atomic persistence.

Ordinary single-resource reads use complete prepared masks and the approved short process TTL. Detailed, batch,
collection and current-write evidence stays fresh. The compiled getter selects words and actual local/Event facts
without reading canonical JSON or repairing storage. Bounded storage/source/cache/query and reversible migration
checks have passed with independent/root review; the [current evidence](history/FOUNDATION_2026_11_05_REVIEW.md)
records exact coverage and adverse measurements. The [central plan](IMPLEMENTATION_PLAN.md) owns the remaining cold
and collection performance and storage-efficiency acceptance. No blanket completion, installed conversion or route activation is claimed.
Earlier bounded reviews below retain their original subjects rather than certifying this new delta.

## Earlier correction and fresh verification — 2026-11-04

The explicit fix-all instruction authorizes the required repairs identified in the critical review. Exact resource
and tuple predicates, byte-preserving discovery, selected-header ambiguity refusal, binary UUID-case source reads
and physical relationship validation are implemented at the existing storage/source owners and actual callers.
Shared validation and the corrected P3 query contract are reviewed with them. Schema, tracking, FK lifetimes,
R4/R6/R7 locks and future-phase boundaries are preserved. The [recorded maintenance review](history/IMPLEMENTATION_PLAN_2026_11_05.txt)
owns complete findings, source adoption, eight answers, independent/root review and evidence. The intermediate
152/154-case database results and 127 database-free contracts retain their actual subjects. Later legacy,
retained Root, Profile, physical-writer and private preference findings now have current source and adverse/positive
evidence: storage rerun 73/73, current domain/finance/Activity 309/309 and the exact historical subsets recorded
at the current review. Exact final wording and owned-fixture retirement are verified; this is no full current
historical-matrix claim. Cursor progress retains raw physical HEX keys; common text comparison handles inherited
UCS2 independently of connection encoding. Earlier faulty acceptance remains withdrawn.
Installed data and later-phase consumers/conversion are not certified.

## Earlier critical-review disposition — 2026-10-30

The fresh nonauthor/root P0–P3 reassessment confirms a physical cleanup-scope preservation defect. The affected P2
preservation/completion acceptance is withdrawn even though corrected lifecycle/feature/DBAL placement and the
previous 74 tests retain their actual examined subjects. Existing R4/R6 decisions do not authorize broader
destruction. The [maintenance review](history/IMPLEMENTATION_PLAN_2026_11_05.txt)
owns the source, actual MariaDB 10.11.14 reproduction, correction boundary and verification needs; the central defect
register records PERM-CLEANUP-EXACT-SCOPE once. No runtime correction or design exception is made by this review.

## Earlier correction: rejected responsibility mixing — 2026-10-30

The maintainer identifies concrete permission implementation in entity lifecycle DBAL as an unapproved policy
violation. The source confirms it: five permission entity dependencies, a permission owner-table inventory,
accepted-pair reset, normalized-state deletion and orphan-retention decisions were placed in EntityLifecycleService;
ArchiveTypes also carried permission reset intent. R4/R6 approved cleanup effects, not this placement. The root and
prior reviewers incorrectly treated pure database operations as sufficient separation without checking module
cohesion. There was no approval for that deviation. The affected completion/compliance and independent acceptance
below are withdrawn; passing tests retain only their actual behavior subjects.

The correction restores generic lifecycle reads/locks/transactions and association persistence, places concrete
permission scan/delete/reset in permission DBAL, and gives the existing permission cleanup/linkage features their
actual decisions and composition. Every domain deletion hook must call its existing domain deletion DBAL on the
same manager through that feature composition, including Event-hosted child paths. No new lifecycle policy,
registration mechanism, table, identity protocol, retention behavior or lock-order change is authorized. The
correction is now implemented and has fresh nonauthor/root source and real-caller review. The corrected boundary
has no unresolved finding in that review, and all 74 focused real-database cases pass. This is new acceptance of
the corrected ownership, not restoration of the earlier compliance claim or an inference from its 88-case delivery.

### Corrected ownership and production adoption

| Responsibility | Current owner and actual dependency |
|---|---|
| Generic entity lifecycle DBAL | EntityLifecycleService supplies source-owned root/relationship facts, the existing transaction entry, current root/absence locks and paged child discovery with current PK-locked facts. It imports no concrete permission entity, type or feature, selects no permission table and chooses no permission retention/reset behavior. |
| Concrete permission persistence | PermissionStorageService owns the normalized owner inventory, complete keyset queries, exact state deletion and optional-pair clearing. Its cleanup primitives require an exact transaction/resource scope, not normal Save admission or a present root. They neither select orphan eligibility nor delete domain roots. |
| Managed and scheduled permission cleanup | Existing permissions/cleanup.ts decides supported/unknown/live/orphan disposition and coordinates cleanup with the actual domain-delete callback. No competing domain type-to-delete registry is added. The independent startup/hourly schedule and process overlap handling remain its feature responsibilities. |
| Actual association consequence | Existing event/linkage.ts retains its admitted changed/no-op decision and calls association-only lifecycle persistence plus permission pair clearing on the same locked manager. ArchiveTypes no longer contains EventAssociationWrite or permission reset intent. |
| Production deletion coordination | The five actual controller deleteEntity hooks call the cleanup feature and pass their existing domain deletion DBAL. Domain services perform only their own root deletion using the supplied manager and import no cleanup feature. Event-hosted Activity/Drivers use these same hooks; Packing uses its existing command. Existing ownership/error checks and postcommit image cleanup stay at their original owners. |
| Preserved locking | Fresh managed work retains the existing parent-before-root transaction. Active Packing/Drivers work reuses its current child-only manager without acquiring Event afterward. Event children retain keyset discovery and current PK recheck; the feature preserves a child that moved away. Orphan work retains the short RR exact-root/absence lock and same-ID creation fence. |

The source-first nonauthor independently reconstructed this map before implementation. It also challenged adjacent
permission DBAL source reads: exact id/X containment, metadata-derived current Event/X prerequisite and coherent
minimal permission-input facts reuse the actual root repository/relationship owner but express permission-source
query contracts. They introduce no lifecycle action or retention rule. Replacing them with the archive-specific
projection would change projection/source semantics and add archive coupling. No blanket single-table ownership
ban or optional projection-framework redesign is invented as a correction.

Tests now call the real managed deletion commands and orphan feature rather than preserve rejected Service
imports. Three additional Event-hosted child cases exercise the bypass-prone production dispatch paths. The
corrected permission-storage suite passed **49/49**, including its existing SQL races, rollback, same-ID fence,
unknown retention, complete scans and R7 cases. Activity property integrity passed **6/6**, plan interlinking
**12/12**, and production boundaries **7/7**: **74/74** current focused database cases, with no skipped assertions.
Each suite ran alone on the reverified disposable target using only its ordinary schema-limited account.
Server TypeScript and the complete engineering check pass: 448 source files, 38 owned readability files,
74 nontrivial operations, zero findings and an empty separately staged source delta. Whitespace checks pass.
Final test vue-tsc also passes on the corrected source and test entry points.
No migration/entity change was made; the earlier migration suites are not claimed rerun for this ownership fix.
The complete current source readability scope is the 33 files enumerated in the earlier source inventory below,
plus `src/backend/controller/activityController.ts`, `driversController.ts`, `eventController.ts`,
`packingController.ts` and `surveyController.ts` in that same controller directory. The source list is unchanged
by the withdrawal of the earlier acceptance; the new review covers the corrected implementations and callers.

The fresh nonauthor authored no correction, read the actual policies and production owners before the new
implementation rationale, and inspected concrete data/control dependencies and every live caller. It ran no
database mutation or test and reviewed the assertions separately from the executor's results. Root separately
reviewed current code, accepted scope, same-manager/lock preservation, actual feature adoption and the evidence.
The previous layer-only assessment remains withdrawn; this review does not claim all future callers or policies
are mechanically enforced by a clean syntax report.

The focused runs used a fresh MariaDB 10.11.14 container on 127.0.0.1:28450, a dedicated alphanumeric schema and
ordinary schema-only account. Exact container/volume/loopback identity, effective user, grants and strict mode
were reverified before each suite. One unused first bootstrap was removed after an environment-file construction
error before any test/reset; fresh credentials and a verified replacement were used. No bootstrap/root credential
was retrieved or reused. The final exact task container, sole anonymous volume and task credential artifact are
removed; the executor verified absence and root independently checked it. Nonsecret result/identity/cleanup
receipts remain under ignored `artifacts/lifecycle-*.json`. Actual Node v24.13.0 is recorded rather than claiming
the CI version was used. No shared/installed database or other container/volume was changed.

## Earlier result before the lifecycle ownership rejection — 2026-10-30

The latest maintainer message explicitly approves the actual preceding R7 request and directs completing P2 with
strong independent in-depth critical review. The existing approval record and profile now contain that dated
amendment. The earlier deadlock, invalidated acceptance and pending-decision text below remain historical evidence;
they do not describe current R7 authority. No installed/shared database, deployment or P3+ runtime activation is
authorized or performed.

All required P2 source work and the corrections found by independent review are implemented. The primary
nonauthor's fresh final review finds no unresolved defect within its examined boundaries, and root separately
reconciles actual source, authorization, caller adoption, checks and limitations below. This completion is for
P2 storage/DBAL/lifecycle and approved R7 coordination. It does not activate the later permission interpretation,
guarded/browser/claim consumers or P10 conversion, and does not reinstate the earlier invalidated acceptance.

### R7 implementation and five-year ownership review

EntityAdminService now owns a fresh normalized Save entry, composed with EntityLifecycleService's actual
transaction/Event/root owner and UserService's existing identity primitives. When the operation already owns
Session admission, that selected existing stage remains first. Minimal Profile-owner discovery retains actual
stored UUID spelling; all discovered User owners lock numerically, then Guest owners in shared UUID order, then
current shared Profile reads revalidate the complete reference scope before Event/resource locks. Unplanned-owner
movement rejects the whole Save; already-planned owner movement returns current facts for normal feature
revalidation. No business authority or HTTP error policy moves into DBAL. Link creator UUID evidence is not a FK
reference and is excluded. Existing identity/default/transfer behavior and Session persistence stay with their
actual owners.

Normalized writes require this real callback/manager/runner lifetime and the admitted resource; all current and
proposed member references and personal-policy references must be in its immutable admitted set. The callback
registry enforces containment only: it neither proves SQL locks nor grants permission. The actual locks precede
registration, and the registry clears on every exit. Supplied late root/FK managers, omitted references and scalar
parents belonging to another root reject, with whole-operation rollback. There is no new transaction engine,
automatic retry, persistent planner/version state, identity mirror or generic Session policy. Callbacks must not
commit/restart/nest their owning transaction or mutate Profiles; arbitrary manual SQL/transaction misuse is not
claimed detectable through the containment registry.

This retains one identity implementation and one source-lock owner instead of copying either protocol into a
permission service. Explicit complete reference scope and mechanical drift failures make future guarded consumers
responsible for current admission without tying storage to today's entity set. The target remains dormant until
later authorized consumers and coherent cutover. R1's comparison/draft mechanism remains approved for P4/P7/P8;
P2 does not claim its browser, guarded mutation or generic-claim consumers are implemented.

### Fresh review findings and corrections

| Independent finding and actual evidence | Correction and current verification |
|---|---|
| The old second-INSERT fixture admitted native deadlock rollback instead of proving compatible order. | The real schedule now observes the owner-lock wait before any membership INSERT and requires both the 101-member replacement and existing Profile-default edit to commit. Actual targeted and complete storage runs pass. |
| A personal-header relation predicate generated a Profile JOIN under FOR UPDATE, upgrading the shared lock after the resource lock. | Filter the actual scalar FK and lock only the header; scalar child writes also resolve their real parent/root/FK without a Profile JOIN. The nonauthor independently rendered actual ORM SQL. Two detached-Profile commands at different roots now both commit in the reproduced S/S schedule. |
| Canonicalizing a historical binary CHAR/VARCHAR Profile key before writing its FK discarded its persisted spelling. | Discovery retains physical spelling; only UUID comparison/order keys normalize. Migration rejects case-equivalent physical Profile aliases before target DDL without changing source data. Real full-metadata CHAR/VARCHAR uppercase-parent writes and lower/mixed-case reads pass. Out-of-band aliases introduced after migration remain unsupported corruption, not claimed valid state. |
| An ordinary parent-Profile lookup in a pinned repeatable snapshot could omit a newly created recipient from otherwise current policy/member reads. | Read the selected identity from root/group-scoped scalar child FKs on the existing snapshot/current manager, without a late Profile lock. The actual new-recipient pinned-snapshot regression now passes. Case-folded membership filtering can scan selected groups' members; it does not hydrate their roster or claim constant work. Final query-plan evidence is recorded below. |
| Forward bootstrap admitted an additional FK on an owned column, including the explicitly rejected creator-lifecycle dependency. | A shared structural-reference comparator now rejects incompatible extra FKs touching owned columns before any target DDL. The real forbidden-issuer refusal and future-only SET NULL preservation regressions pass. |
| The first guard still admitted a delete cascade through a future-only column, which can delete the whole current link and its fixed pairs. | Non-equivalent future delete cascades also reject before DDL; harmless future-only references preserve the frozen row's lifetime. The real stored-link/fixed-pair refusal passes. That narrower earlier assessment is invalidated and the corrected source is reviewed afresh. |
| Extra uniqueness on frozen values can couple independent resources or limit a creator to one link. | Additional owned uniqueness must be implied by a complete frozen PK/unique key. Real group-name and issuer-key refusals preserve source snapshots; a redundant full id/name key remains accepted. |
| TypeORM index metadata discards prefix lengths, and the earlier comparison omitted FULLTEXT/SPATIAL encoding. A token/capability prefix can collapse distinct identities despite apparently matching columns. | Inspect physical STATISTICS for full-length Profile PK, target PK/required indexes and additional owned unique keys; compare expected index flags. Prefix/type corruption refuses before target DDL. Actual native/text refusal and safe-extension regressions pass; fresh complete migration reread finds no further structured-state defect. |
| Canonical Guest ordering could merge two observed physical text-owner aliases, or mistake a case-only change to another physical owner for an already-planned owner. | Keep canonical ordering but reject discovered distinct stored Guest spellings under one key; current revalidation compares the actual retained owner spelling. No new Guest schema, global uniqueness guarantee or Guest-transfer workflow is introduced. Both real historical-text ambiguity/drift cases pass; the complete native storage rerun and fresh source/test reread pass. |

The first reviewer did not author runtime corrections; its source-first review also checked the complete P2 delta
against actual authority and the supplied handover. A second nonauthor review covers entity/migration/lifecycle/
worker/global-policy responsibilities not authored by that reviewer. Root separately checks actual source,
caller adoption, findings and verification. No old PASS supplies acceptance for these newly corrected subjects.
The primary reviewer disclosed prior parent/bootstrap rationale exposure and withdrew its missed extra-FK
assessment before reviewing the corrected responsibility afresh. It authored no runtime correction and ran no
database mutation/test. Its own evidence includes actual offline ORM SQL, native cold service import, source,
test/report and whitespace inspection. The infrastructure reviewer authored the initial identity helper, so its
independent acceptance is limited to the entity/migration/lifecycle/worker/global-policy responsibilities it did
not author; the primary nonauthor independently reviewed the identity implementation and later root corrections.
Root retains separate responsibility for the complete result and the final answer.

### Current executed verification

Root executed 82 permission-contract and 37 application-utility tests: **119 passed**. Final server TypeScript
and test vue-tsc pass. The final complete engineering check covers 448 sources, 33 owned readability files and
63 nontrivial operations, with zero findings and zero separately staged sources; whitespace checks pass with
line-ending notices only.

There are **88 distinct passing P2 database cases**: 46 storage, 26 final migration, ten final historical-identity
and six existing Activity property-integrity cases. The initial four-file run passed 74, the final schema run
passed 34 (26 migration plus eight then-current historical cases), and the final reference run passed 56 (46
storage plus ten historical cases). These overlapping runs are not added together. They cover reciprocal
User/Guest scopes, actual transfer/default contention, physical ambiguity and unplanned/planned owner drift,
combined Save rollback, Session order, late-scope/root/FK containment, current pinned reads, real source/relink/
deletion/cleanup and link retention/budget behavior. Two additional existing Activity suites passed 19 cases.

Both HTTP Profile suites timed out in their existing 30-second setup hook, skipping all **51** assertions. One
selected default-edit case repeated the same timeout alone. No workflow assertion verdict is claimed and no
hook, fixture or application behavior is changed to obtain a passing run.

The setup diagnostic measured both guarded database readiness and real installed renderer/lazy readiness complete;
the pending boundary is Vitest's actual-app import. A direct production ts-node app import against the same
verified restricted database completed in 5.41 seconds without reset, listening or workers, then closed the
datasource. This rules out a deterministic native CommonJS app-load deadlock, not every runner-specific cycle.
The same isolated HTTP case also timed out with only EntityAdminService temporarily replaced by its exact HEAD
version, so its newly added import edges are not necessary for the failure under the retained rest of the tree.
This is a bounded causal comparison, not proof that every task change is unrelated. Exact final EntityAdminService
and diagnostic-fixture bytes were restored and SHA256 verified by both test owner and primary reviewer. No
experimental source or altered test deadline remains.

The real generated recipient queries were measured using EXPLAIN and ANALYZE on 32 roots, 256 groups, 4,096
memberships and 512 personal headers. The personal lookup uses the resource prefix of its existing unique index
(16 scoped headers, one recipient). Membership uses the resource index for eight selected groups and group_id
PRIMARY lookups, inspecting 8 × 16 = 128 selected-group memberships; the unrelated 248 groups are not traversed.
The case-folded predicate does not use the profile-led index. This verifies scope at this fixture's cardinality,
not constant cost, a global performance bound or production-scale behavior. Minimal DTOs do not hydrate rosters.

### Complete owned source readability scope

This is the then-reviewed source inventory; retired development artifacts are historical names.
The complete authored source scope was 33 files; the engineering receipt records 63 nontrivial operations. Human
review includes module reuse, comments/control flow, physical source queries, information hiding and real callers;
the receipt is syntax evidence only. The exact file inventory is:

- `AddNormalizedPermissionStorage1793318400000`, the retired unpublished migration. The current direct replacement
  is [AddPermissionStorage1793923200000](../../src/backend/migrations/1793923200000-AddPermissionStorage.ts).
- Under `src/backend/modules/database/entities/abstract/`: `PermissionRecord.ts`.
- Under `src/backend/modules/database/entities/permissions/`: `PermissionAcceptance.ts`, `PermissionAudienceDecision.ts`,
  `PermissionAudiencePolicy.ts`, `PermissionGroup.ts`, `PermissionGroupDecision.ts`, `PermissionGroupMember.ts`,
  `PermissionLink.ts`, `PermissionLinkPair.ts`, `PermissionPersonalDecision.ts`, `PermissionPersonalPolicy.ts`.
- Under `src/backend/modules/database/services/`: `ActivityService.ts`, `DriverService.ts`, `EntityAdminService.ts`,
  `EntityLifecycleService.ts`, `EventService.ts`, `PackingService.ts`, `PermissionStorageService.ts`, `SurveyService.ts`,
  `UserService.ts`.
- `src/backend/modules/event/linkage.ts`, `src/backend/modules/lib/util.ts`, `src/backend/server.ts`.
- Under `src/backend/modules/permissions/`: `catalogue.ts`, `cleanup.ts`, `defaults.ts`, `presets.ts`, `values.ts`.
- Under `src/types/`: `ArchiveTypes.d.ts`, `PermissionPolicyTypes.d.ts`, `PermissionStorageTypes.d.ts`, `UserTypes.d.ts`.

The owned tests are `tests/integration/activity-property-integrity.spec.ts`, the three
`tests/integration/permission-storage*.spec.ts` files, `tests/support/migrationSnapshot.ts`,
`tests/support/queryScheduling.ts` and `tests/unit/permission-policy-contracts.spec.ts`. SQL scheduling is shared
between the native and historical fixtures, executes real queries first and changes neither returned data nor
business operations. The physical text-key fixture is shared between Profile and Guest setup.

P10 retains the explicit R2 requirement to remove all additional/deprecated/legacy tables without data loss on
either migration direction. P2 adds dormant target tables and refuses populated destructive rollback; it does not
execute or invent the later lossless ID/lineage conversion. Installed distribution/root-key spelling beyond the
tested identity fixtures, cross-schema dependency visibility outside restricted credentials, arbitrary procedural/
opaque schema semantics, general deadlock freedom, built E2E behavior and production-scale performance remain
unproved. Preserved R5 application-time semantics belong to the
later evaluator/claim work; P2 introduces no replacement issuer or creator-existence gate.

Advisory documentation diagnostics report zero broken links and metadata errors. The unregistered current source
fingerprint and the existing frozen Architecture guide's missing subscribers-directory reference remain disclosed
diagnostics; neither authorizes unrelated guide rewriting or a delivery gate.

All mutation/tests used the task-created MariaDB 10.11.14 container on 127.0.0.1:28449 and the dedicated
`surveyor_permission_r7_test` schema. Effective identity, strict mode and schema-only grants were verified before
mutation and before teardown; no bootstrap/root credential was retrieved. After final compilation, the exact
task container and its sole verified anonymous volume were removed, both absences verified, and only the
task-created `artifacts/r7-db-env.json` credential file removed. Nonsecret test, query-plan, identity and cleanup
receipts remain under ignored artifacts. No shared/installed database or other container/volume was touched.

## Earlier approved implementation and verification before R7 approval — 2026-10-30

The maintainer explicitly resumes full P2 implementation, approves the actual preceding R2/R3/R4/R6 requests,
rejects R5 creator-dependent link deletion, requires globally universal policies and adds an independent regularly
scheduled cleanup worker. R2 additionally requires complete lossless retirement of additional/deprecated/legacy
tables at eventual cutover, both up and down. [AUTHORIZATION.md](AUTHORIZATION.md) records the actual decisions.
The earlier pending/planning-only statements and rejected prototype comparisons below are historical and are
superseded at these scopes. They are not current source or authority. The approved storage/lifecycle work is
implemented, but **P2 remains incomplete**: a real Profile-default/member-insertion deadlock is reproduced below.
Its atomic rollback does not establish compatible lock composition or authorize retaining the consequence. A new
identity-lock sequence is not implemented without its required individual decision, R7.

### Implemented owners and boundaries

| Responsibility | Actual implementation and authority |
|---|---|
| Universal global guidance | Global policies and checker review criteria no longer assume this task, a handover/design document or a frontend migration. Permission-specific rules remain in its profile; exact prior architecture/convention history and Help rules move to their corresponding optional profiles. Necessary canonical owner links are updated; unrelated profiles are not activated for P2. |
| R2 separate headers | Ten target tables with separate numeric personal/audience policy headers and child decisions; existing NumericProfileBase/NumericBase/TrackedBase, tracking, creator attribution, Profile FK actions and char(36) polymorphic resource references are retained. Mixed UUID/XOR headers and their forced Profile UPDATE RESTRICT are removed. Legacy masks remain the active permission interpretation until P10. |
| R3 scalar tuples | Actual ORM and SQL owner-first primary keys for decisions/members/pairs, real parent FKs and sparse Inherit. Clearing the last cell preserves personal header identity; personal and audience numeric namespaces remain distinct. No domain revision counter, writable mirror or claim ledger. |
| Shared owners / universal identity | EntityAdminService owns personal/audience persistence and source reads; the competing read service is removed. Distinct group/link mechanics share scalar writes. Runtime scalar values own derived declaration types in one dependency-light module. Application EntityType/ENTITIES, isEntityType and UUID helpers own identity, including Survey; finite creation/preset recipes still do not invent its business operations. |
| Read consistency / privacy | Ordinary source inputs load only the selected personal policy and direct memberships, no member roster/group names/tokens. Access roster and link metadata/token queries are explicit separate operations. Snapshot entrypoints own repeatable-read transactions; current entrypoints reuse the real source manager with current locking reads and root containment. No arbitrary caller isolation-mode string or second Profile lock coordinator. |
| R4 actual association lifecycle | Direct resource-owned optional pairs; no association UUID/header/Event mirror. The actual source feature requests one transactional relationship/reset operation; both the feature and DBAL preserve an unchanged source. Existing source qualification and same-Save initializer/selection scope remain; P7 creation/default adoption is not activated here. |
| R5 rejection | Link definitions, fixed operation pairs and immutable creator UUID survive creator Profile deletion. No issuer FK, SET NULL, cascade, age/creator cleanup, new intended recipient or accepted-grant origin chain. The earlier deletion proposal was invented, not a handover requirement. |
| R6 direct / cascaded deletion | All five actual permanent-deletion service owners use shared normalized cleanup on their transaction. Event deletion also clears current children under the actual parent/child locks. Existing active Packing/Drivers child managers are reused without acquiring Event after child. Legacy policy evidence and archive/restore behavior are retained. |
| R6 independent scheduled cleanup | A separate createHourlyJob instance starts after database readiness, runs at startup and hourly, and prevents overlapping passes in one process. Every normalized root-owner table is scanned in bounded keyset pages; the batch size does not truncate the pass. Exact-PK locking rechecks preserve live/archived resources and fence same-ID creation. Unknown/malformed references are preserved and reported by count. Shared deletion mechanics remove only state whose actual resource is absent, never links merely because their creator is absent. |
| Migration up / down | Frozen explicit CREATE SQL, actual Profile parent storage, preflight/refusal, partial-prefix retry and future additive-schema bootstrap support; no business/legacy data mutation. Down refuses before DROP when target rows or unowned schema/visible FK dependents exist. A fresh reviewer found a cross-schema same-table-name preflight omission; it is corrected to compare complete physical identity before destructive DDL. |

The R2 cutover condition is a hard P10 constraint, not a delivered conversion. No old table is dropped in P2; no
installed schema/data or applied migration history is changed. P2's down refuses populated target storage rather
than discarding it. Actual one-to-one IDs, many-to-one audience lineage, complete legacy-table retirement and a
lossless reverse conversion still require the later conversion implementation. No archive table or unapproved
survivor-ID allocation is invented as a substitute for that condition.

The supplied concept Part I section 9 explicitly retains application-time current authority checks against the
actual issuing Profile. It does not prescribe a creator FK or deleting the link on creator erasure. P2 honors the
new retention direction without inventing a missing-issuer claim outcome, fallback issuer or replacement P3/P8
evaluator. Runtime generic claims and permission cutover are not implemented by this storage phase. R1 remains
approved at its actual P4/P7/P8 consumer scope; no new conflict algorithm is substituted here.

### Current verification and review record

The schema author verified real TypeORM metadata construction without opening a connection: ten entities' actual
primary-key order, inherited Profile nullability/actions and absence of issuer FKs. Focused unit tests passed
82/82 before later additions. Current executed evidence is:

- Root's focused database-free run passed **119/119**: 82 permission contracts and 37 application utilities,
  including the existing scheduler/UUID owners. No database was initialized by that command.
- The guarded MariaDB run passed **58/58**, no skips, across storage (34), native migration (16), historical
  CHAR/VARCHAR Profile migration (2), and existing Activity property integration (6), in 82.97 seconds.
- The strengthened uppercase-only bootstrap case separately passed **1/1**, 15 filtered. Actual lctn0 lookup
  returned no lowercase table/count zero, then up created ten exact canonical tables matching complete metadata
  and preserved uppercase/source definitions and rows. This is successful creation, not a claimed refusal path.
- Real query barriers exercised Event-delete-first and relink-first outcomes, orphan cleanup versus same-ID
  creation, current reads after a pinned repeatable snapshot, coherent multi-source snapshot reads and actual
  guest-to-User transfer versus membership insertion. Managed deletion/cleanup also overlapped without a forced
  ordering barrier. This is bounded evidence, not a universal race/deadlock or performance guarantee.
- Server and latest test typechecks passed. Full-tree engineering checking covered 448 source files, with
  **0 findings** and an empty separately staged source delta. Whitespace checks passed with CRLF notices only.
- Documentation diagnostics report zero broken links/metadata errors, clean Help diagnostics, and the two existing
  nonblocking fingerprint/subscriber-directory findings. No installed-database rehearsal, E2E or cutover is claimed.

### Reproduced lock cycle and pending R7

The default/member test deliberately permits either complete dual commit or one native deadlock with whole
rollback. Its green result establishes atomic outcomes only. A focused replay passed that diagnostic, but ordinary
post-state queries showed **101 memberships committed and zero defaults for that account**: the actual Profile
default edit had received `ER_LOCK_DEADLOCK` and rolled back. Earlier inference of both commits from absent buffered
Vitest warning output was withdrawn. No partial-write corruption or live normalized-route regression is claimed.

Membership insertion retains shared Profile FK locks from its first batch, then waits for the selected Profile in
its next batch. `identity.updateProfile` already holds that selected Profile after its existing owner fence, then
`updateProfileDefault` waits for the peer Profiles held by membership insertion. Fresh nonauthor review confirmed
the concrete cycle and invalidated affected lock-composition acceptance. Other responsibilities retain their actual
scoped evidence; there is no unconditional P2 acceptance.

Root proposes R7: at the existing transaction entry, resolve the complete Profile reference scope of a normalized
permission Save; use UserService's existing owner-lock implementation in deterministic User/Guest order, retain
shared Profile locks, then enter the existing Event/resource lock sequence on that same manager. Re-read ownership
under those locks; an unplanned owner change rejects the entire Save for deliberate review instead of acquiring
owners out of order or replaying automatically. Reference-set coordination belongs in UserService, composed at
EntityAdminService's matching permission-write owner through EntityLifecycleService's existing transaction entry.
No second independent transaction/lock engine is proposed. Only normalized permission writes adopt it; existing
Profile/default/transfer behavior and root lifecycle operations retain their current owners.

The scope includes actual Profile facts/foreign keys required by the admitted Save, not retained creator UUID
evidence alone. R5 validity/retention semantics are not changed. Existing actor/Session ordering remains before this
phase; transactions already holding resource/Profile-FK locks cannot enter it as a late fallback. The actual command
entry must compose it before those locks, not claim a structural marker proves a caller's existing lock phase.

This mechanism is proposed, not approved code. It adds transient account/Profile lock contention, not a version
counter, runtime data mirror, persistent scope marker or creator-lifetime constraint. The handover/R2-R6 do not
select it, and the saved plan reserves a new identity protocol for an individual decision. The exact request
belongs in the final answer after nonauthor/root review. After approval, the reproduced schedule must require both
operations to commit, with transfer/changed-owner/multi-owner/combined-Save/rollback cases and fresh review.

Two fresh nonauthors reconstructed requirements and actual authority before evaluating author rationale, read
complete source/migration/callers and challenged adverse cases. The migration/policy reviewer disclosed incidental
bootstrap exposure to working-reference content; neither a rationale-blind session nor automatic independence is
claimed. They independently confirmed the implemented owners,
privacy/current-read boundaries, universal identity and source lifecycle while flagging unexecuted race cases and
preservation limits. The migration/policy reviewer found the cross-schema preflight defect and an omitted relocated
Help synthetic-fixture rule; both are corrected and receive fresh review. Earlier independent code critique also
found missing supplied-manager reads and ORM-spread leakage; current APIs/projections correct those. Root reviews
actual source and reconciles every material finding; a clean checker or an author's review is not acceptance.
The later default/member cycle invalidates the affected earlier concurrency acceptance and remains unresolved as
R7; neither the 58 passing assertions nor earlier source conclusions supersede that finding.

Automatic approval review rejected an optional privileged cross-schema fixture setup before execution, first for
root-credential retrieval plus schema/grant administration, then for a read-only root-authenticated isolation check
using the container bootstrap environment. No rejected command executed. Root and the test author stopped that
approach. A fresh reviewer identified a safer physical-name counterexample inside the existing restricted test
schema; that real case-only table/FK test passed without root credentials, another schema or extra grants. The
unused privileged fixture/admin configuration is removed. The cross-schema admin case is not reported as run and
does not become a new operator/CI prerequisite or permission request for already completed safer verification.

Tests used the task-created isolated MariaDB 10.11.14 container, localhost-only port 28448 and a schema-limited
account; effective target, strict mode and grants were verified before mutation. The exact task container and its
sole anonymous volume were removed and absence verified after testing; only its task-created credential artifact
was removed from the workspace. No shared/installed database or other container was touched.

Known evidence limits: no installed row distributions/lineage or realistic EXPLAIN/cardinality measurements; full
Access rosters are explicit internal reads and not proven bounded by a single resource's size. Native UUID and
36-character char/varchar Profile parents are supported; other historical storage refuses before DDL. Dependency
preflight sees owned schema and visible incoming FKs under actual account privileges, not invisible external
schemas, SQL views or arbitrary procedural bodies. No current managed Profile-erasure workflow or its future lock
graph is invented or claimed tested. These limits do not become new approval, cleanup or operator-rehearsal gates.

## Five-year reassessment and material-choice ledger — 2026-10-30

**Historical reassessment before the latest decisions and implementation.** Its original findings/authority and
review limits remain preserved; current status is the implementation section above.

**P2 is incomplete.** The current user authorizes stronger review policy and a concrete redesign assessment, keeping
good parts and seeking individual approval for uncovered choices whether already implemented or newly proposed.
This turn changes policies and task records only. The dormant source/migration prototype is unchanged, unapproved
where identified below, and has no normalized production callers. The live application still uses legacy masks.
R1 is approved at its exact comparison/draft scope and unimplemented; it approves none of the decisions R2-R6.

The Development Policy now requires independent reconstruction of actual authority before author rationale, complete
source/delta review, material-choice evidence, adverse cases, five-year consequences, root reconciliation and fresh
nonauthor review when a missed deviation invalidates earlier acceptance. The Documentation Policy routes there;
the permission profile applies it. No new CI/documentation gate or guarantee of future obedience is claimed.

### Sources, authority and what earlier reviews missed

The supplied handover's Part I sections 5/8-11 and exact historical M section 3.1 govern normalized owners, groups,
association selection and links. M explicitly keeps personal/audience owners, policy IDs/tracking and Profile FK,
and describes separate child relations avoiding nullable mixed subjects. It is a logical schema: it leaves names,
enum/check encoding and ordinary physical details open. It does not explicitly mandate a numeric SQL PK, but
current production uses numeric IDs and no authority to rekey them was found. Concept I section 4 / II conversion
and M section 2.6's D03 mapping merge old
Public and broad Guest into one Profile audience: every original ID/evidence can be preserved, but one target header
cannot simultaneously be both old IDs. A specific survivor/lineage conversion is not selected by this reassessment.

Current source owners inspected include the production `EntityPermissions`/`EntityAdminAssignment` headers,
`TrackedBase`/`Base`, all nine new entities and their abstract base, full migration SQL, both full DBAL services,
declarations, catalogue/default/preset helpers and their tests; actual `EntityAdminService`, relationship/archival
transactions, identity/Profile/default/transfer/deletion owners and shared UUID/token helpers. No installed schema
or installed data distribution was inspected. TypeScript navigation optionality does not prove SQL nullability;
production `profile!` omits a nullable:false relation option, while some new explicit FKs are actually nonnullable.

Earlier acceptance is invalid for the missed header identity/attribution, association writer adoption, read
consistency/overfetch, lock composition, shared draft/DBAL ownership and historical-migration bootstrap boundaries.
Old passing tests remain observations of what they actually ran, not current approval or proof of these claims.

### Material-choice ledger

All source-supported failures below are counterexamples or incomplete contracts, not claims of observed live
exploitation or reproduced database races. The prototype is dormant. Each row states authority, proposed owner,
alternative and maintenance consequence; all redesign checks remain planned unless explicitly executed below.

| Choice / governing source and authority | Current delta and proposed disposition / actual owner | Alternative, adverse evidence and five-year consequence | Verification / remaining limit |
|---|---|---|---|
| Scalar decisions, sparse Inherit, empty personal header; M 3.1 / concept I 10, approved | **Keep.** Explicit Allow/Deny tuples, absence for Inherit; header stays when last cell is removed. Shared permission semantics over real personal/audience/group FK owners. | Serialized documents or effective-grant copies would duplicate meaning and complicate upgrades. No reason found to replace scalar normalization. | Historical scalar/empty-header tests are useful; redesigned separate headers still require real FK/empty-header tests. |
| Existing headers/IDs/tracking/creator/Profile relation; M 3.1 and production owners, required preservation | **Replace bad merged design.** Mixed UUID/XOR header has no creator equivalent and forces Profile UPDATE RESTRICT. Restore separate owners, existing numeric identity/attribution conventions and CASCADE semantics through `EntityAdminService`. | The merge reduced repository branches but changed identity/lifecycle to fit one table. Separate real relations avoid that coupling. Optional TS navigation is not nullable SQL evidence. | Planned identity/created_by/tracking/FK parity and no-data-loss fixtures; no installed ID mapping is known. |
| Physical dormant staging; handover does not select it, **R2 pending** | Propose two separate target headers and two child relations; ten new tables in place of nine after removing the association header under R4. Legacy mask tables untouched/live until coherent P10 conversion. No production staging writes before conversion; avoid ID collisions. | In-place conversion at cutover is viable but does not provide independently deployable P2 target tables. Separate headers add two tables, R4 removes one; staging needs a deliberate retirement boundary and must not become two live engines. | Planned old-reader isolation and ID/lineage fixtures. D03 many-to-one survivor mapping remains a P10 decision prerequisite; no promise of both IDs as one active ID. |
| Resource identity/physical refs; explicit universal direction, production char(36), required correction | **Keep appwide EntityType/ENTITIES, restore char(36)** polymorphic resource references. No private permission host enum; root repository/actual relation metadata remain owners. | Native UUID added no required semantic benefit and assumes historical target encoding. Survey is an actual out-of-initial-host case; generic item ACL remains forbidden by PC01. | Historical Survey tests support generic foundations only. Future host still registers once at its application root owner; no invented Survey operations/defaults. |
| New aggregate UUIDs; M 3.1 physical discretion / existing UuidBase, ordinary convention | **Keep** stable UUID identities for genuinely new groups and offers; use correct abstract folder and existing UuidBase/TrackedBase. Remove the unnecessary association UUID under R4. This does not justify rekeying old headers. | Names cannot be authority identities. New competing identity/tracking bases would duplicate existing infrastructure. | Existing relocation/base tests/source review are limited to current objects; matching migration verification still needed after redesign. |
| New child PK style; M requires unique tuples but not PK style, **R3 pending retention** | Keep new composite keys, order owner first for decisions/members/accepted/link pairs; existing headers unchanged. Shared TrackedBase remains. | Numeric surrogate plus tuple uniqueness follows other production rows but adds independent IDs/indexes with no consumer meaning here. Current capability-first PK is a weaker fit for owner queries; this is structural reasoning, not a benchmark. | Planned SQL/ORM PK/FK/index checks, duplicate rejection and owner-query plans with real cardinality; no performance claim. |
| Runtime scalar owner and draft UUIDs; existing DRY/UUID decision, required correction | Extract dependency-light scalar constants as actual owner with direct imports; catalogue/ORM share it. Use existing sameUuid/uuidKey for real resource/Profile/group draft identities. | Entities currently import full catalogue→util/settings. presets compares actual UUIDs with === under an opaque-key rationale; uppercase-equivalent drafts are rejected. A barrel/copy would retain duplicate ownership. | Planned case-variant unit tests and dependency review. Security tokens remain case-sensitive opaque evidence. |
| DBAL owners / declaration hiding; existing policy, required correction | Reuse EntityAdminService personal/audience responsibilities; distinct group/link service only for distinct jobs. Replace omnibus ORM-entity snapshots/full Profile objects with minimal stored/control facts. Keep separate numeric policy namespaces through typed owners/discriminators. | Parallel personal/default owners make future changes easy to miss. One class for all tables or table-by-table DTO mirrors would add a different problem. Bare personal/audience ID 7 is ambiguous. Semantic precedence stays in one feature owner. | Planned same-numeric-ID distinct-subject cases, actual adoption/duplicate retirement, minimal credential exclusion and typechecks. No normalized runtime callers or route authority proven. |
| Read privacy/cardinality; concept AD/PL05 plus engineering information hiding, required correction | Purpose-specific minimal evaluator/selector inputs, admitted Access/review details, separately qualified token delivery; shared mechanical query construction. | Current loader returns every personal header, all group members and raw link tokens per root. IN(100) bounds parameters, not one root's million-member allocation. No current exposure found because no live caller. | Planned token/roster exclusion, actual effective-query paging and realistic query plans. Existing >100 mostly-empty-resource test does not prove bounded work. |
| Snapshot/current consistency; existing transaction ownership, required correction | Actual read owner establishes coherent repeatable-read workflow; current queries use the actual owning locked write manager. Eliminate arbitrary caller mode. | Any active READ COMMITTED transaction can combine old headers and new children. Current snapshot tests explicitly choose RR, so do not disprove this API hole. Profile FK cascades also affect current reads. | Planned mixed-isolation, concurrent membership/header/Profile delete cases through real owners. No race reproduced in this turn. |
| Lock graph / nesting / exact predicates; current identity/source owners and policy, required correction | Trace Event→child and account→Profile/default/transfer/FK composition at one existing transaction owner; enforce exact target/root containment and lock-time feature checks. | Sorting new Profile locks ignores existing owner-account/default locks; entering from child-only lock can invert Event order. Undefined target where-values are ignored by datasource and can broaden lookup; wrong target kind falls through audience branch. | Planned actual-operation interleavings plus missing/wrong/cross-root target tests. No newly invented global lock protocol approved; any material additional protocol returns for decision. |
| Association lifetime; concept I 5/10 and M 2.15/3.1 forbid revival, **R4 pending mechanism** | Remove association header/UUID/duplicate Event column. Store optional pairs directly for the resource; read Event only from the real relationship. The actual source feature requests atomic relation/reset persistence from its DBAL owner; no optional second-call recipe. A→A preserves pairs; approved initialization retains scope. | Actual `changeEntityEvent`→`updateEventAssociation` bypasses cleanup; helper-only tests miss it. UUID does not fix adoption and adds a historical identity signal. Direct pairs remove the duplicate owner, but a missed writer could immediately carry old pairs to another Event without its mismatch check: complete adoption is essential. | Planned actual A→A/A→B→A/creation/unlink/concurrent writer tests; deliberately restored Event/pairs still compare by R1 current values. CN01 mandatory floor comes from real relation, no optional row required. No new default/old-link conversion; R6 owns permanent-root cleanup. |
| Membership/acceptance replacement; tracking/ordinary persistence correctness, required correction | Apply set differences under owning locks, preserving unchanged rows and created_at. | Whole-set DELETE+INSERT resets unchanged membership/pair creation dates and adds writes, making tracking misleading over years. | Planned unchanged/add/remove tracking and atomicity tests; no new history ledger. |
| Generic offer current state; concept I 9 / M 3.1 and existing token helper, approved semantics + ordinary physical discretion | **Keep** fixed pairs, actual issuer, current unsigned integer/NULL budget default1, no claimant/origin history; use existing 64-character token output, nullable UTC DATETIME expiry and one-way boolean revocation. | Prototype token128 is unexplained versus existing generator64. Nullable DATETIME avoids TIMESTAMP range assumptions; boolean stores current revocation without an unrequested event record. This selects no new editability/validity rule. | Planned actual generator parity, token uniqueness/collation, expiry precision/range and finite/Unlimited atomicity tests; Event admission links remain separate. |
| Issuer hard-delete lifetime; concept requires current issuer authority but leaves erasure retention, **R5 pending** | Propose nonnullable issuer FK deleting unusable offers/pairs when Profile is permanently erased; accepted personal grants independent. | Prototype SET NULL retains unusable orphan offers. Keeping tombstones is a legitimate alternative but needs a retention purpose. Deactivation/transfer preserves Profile and is not hard deletion or automatic revocation. | Planned hard-delete versus deactivate/transfer and live issuer-grant/branch cases, receiver-control checks. No issuer-must-have-controller rule or accepted-grant clawback. |
| Issuer subject model; same Profile survives control changes, concept I 3/9, required contract review | Ensure future evaluator can inspect actual issuing Profile source facts separately from request-controlled receiver qualification. | Current PermissionRecipient union has no detached extant Profile branch. Relabelling that subject anonymous or auto-invalidating its links would invent semantics. | P3 source-fact modelling and actual contract tests required; this reassessment chooses no new audience/validity semantics. |
| Root permanent-deletion lifetime; polymorphic refs and current delete owners, **R6 pending** | Propose transactionally removing only new normalized state through managed direct and Event-child cascade deletion owners; collect/recheck actual roots and retain legacy evidence. Future managed Profile erasure must adopt the same responsibility. | No root FK means current rows orphan; indirect cascades can bypass direct feature hooks. Current deactivation is not permanent Profile erasure and no new erasure workflow is invented. Keeping orphans is alternative retention; no sweep/trigger/registry. | Planned all actual managed application/FK cascade paths, rollback, same-ID different-root isolation and archive/restore preservation; no claim to intercept unsupported direct SQL. |
| Historical migration compatibility; documented sync-current→all-migrations bootstrap, required correction | Frozen up validates owned required shape and compatibility, allows harmless future additions without touching them, refuses real conflicts. Strict down before dropping remains. | Exact column counts and unknown-column refusal break the next valid description column on fresh bootstrap. Importing live entities into historical SQL would cause a different drift defect. | Planned preceding/current/future-additive fixtures, incompatible required/default/FK/check/trigger cases, partial retry and refusal-before-mutation. No redesigned migration executed. |
| Conflict/recovery mechanism; actual approved R1, keep exact scope | Reuse existing transport comparison helpers, Access MetadataDraft/useCommand/review; current values, bounded responsibility blocks, atomic normal saves and approved link exceptions. | Revision counters, saved mirrors and second engines remain rejected. Sorting/locks alone do not implement conflicting-edit rejection. | Approved but no consumers implemented; later actual P4/P7/P8 integration and draft/command tests remain required and phase-bound. |

### Review process and evidence for this reassessment

critical_redesign reconstructed alternatives read-only; p2_approval_audit independently inspected complete source
and acknowledged that its earlier acceptance missed material boundaries. fresh_adversarial_review started without
the author's rationale, read policies/profile, handover and complete relevant source/tests, recorded its own
contract/findings, then challenged the proposal. It independently found the draft UUID comparison gap, indirect
deletion paths and issuer-control semantic risk. The latter is reconciled above: current grant authority belongs
to the actual issuer; validated control applies to the receiver; no automatic detach/transfer invalidation is added.
The fresh reviewer also proposed the direct resource-owned pair alternative after challenging UUID necessity/R1
compatibility. Root adopted that proposal with actual-writer reset and approved initialization preserved. This
contribution prevents that reviewer from independently accepting the R4 correction. r4_independent_check separately
reconstructed the handover/current writer contract before receiving the proposal and reviewed actual creation,
relink and deletion paths. It found leftover historical association-identity comparison wording; the explicit
pending R4 amendment now removes that identity/source-fact field. It also required the retained-header alternative
and actual creation-path distinction to be visible. Both are incorporated. Its final review found no blocker to
presenting the R4 proposal/request, explicitly excluding runtime/migration acceptance and other decision subjects.
The policy author is not its independent reviewer. Both nonauthors found the new governance procedure materially
stronger while explicitly limiting that conclusion to governance text. Root traced source counterexamples and
reconciled material findings in this ledger and the execution plan. p2_approval_audit independently reread the exact
full final-answer draft and five individual requests after corrections; fresh_adversarial_review reviewed the
presentation/other decisions with its R4 limitation disclosed, and r4_independent_check independently reviewed that
corrected mechanism and its exact request. Their concrete language corrections included pending authority tense,
defining composite identity, naming permission links rather than Drivers offers, dormant risk versus current live
behavior, actual deletion owners versus assumed existing transactions, and preserving approved initialization.
Root reviewed the actual final wording/source/authority and all findings. This accepts reviewable governance/design
and presentation only: no code completion, actual implementation approval or new database acceptance is claimed.

No application tests or database commands have run for this redesign: runtime source/test/migration files are
unchanged during this reassessment. Earlier 79 unit and 22 integration passes below remain historical behavior
evidence only, including their fixture limitations. Current executed checks:

- Full-working-tree `npm run check:development`: 446 source files, 14 DBAL inventory files, 18 readability files /
  25 nontrivial operations, **0 findings**; separately staged source delta empty. This syntax report does not approve
  the existing source prototype or establish the policy's semantic review.
- `git diff --check`: passed with Git's LF-to-CRLF notices only.
- `npm run docs:check`: zero broken links / metadata errors and clean Help diagnostics. Existing nonblocking
  unregistered-source-fingerprint and absent-subscribers-directory advisories remain; neither is suppressed.
- Exact five-request `--approval-request artifacts/permission-redesign-final-draft.txt` syntax preflight:
  **5 requests, 0 findings**. Internal temporary text is permitted by the question policy; this check supplies no
  authority and does not substitute for actual final-answer presentation or semantic review.

Installed metadata, historic text-parent fixtures, actual conversion IDs, large-source query distributions and new
real-operation interleavings remain unverified. These findings and pending decisions invalidate affected earlier
acceptance; the broader dormant source is preserved for an approved correction, not retrospectively accepted.

## Earlier approval, relocation and entity-design audit — 2026-10-30

The maintainer explicitly approves the immediately preceding final-answer R1 conflict mechanism: existing server
comparison and Access draft/command/review owners, responsibility-level grouping with its conservative conflicts,
complete membership/selection sets, submitted link metadata, selected-only personal claim settings, current-value
comparison and deliberate resubmission. This approval does not approve a runtime cutover or retroactively approve
the physical database layout. R1 is resolved; its implementation is not yet present. The maintainer also directs
placing abstract permission database classes in the existing abstract folder and requests this production-design
and actual-approval comparison. No further physical redesign is inferred from that audit request.

`PermissionRecord.ts` is moved to `entities/abstract/`, and concrete classes and the read service import its real
owner directly. No forwarding file remains. Association now inherits the shared resource record instead of
repeating its identical resource fields, preserving its existing columns, tracking and UUID identity. This
relocation/inheritance consolidation does not change the unresolved physical design below.

The source comparison uses current `EntityPermissions`, `EntityAdminAssignment`, `NumericBase`, `NumericProfileBase`,
`TrackedBase` and the existing Event registration-link entity. Handover Part I section 10 routes to exact historical
M section 3.1, "Keep the existing policy identities": retain existing personal/audience logical owners and unique
identities, including policy IDs/tracking/Profile relation, and replace the mask payload with ordinary child
decisions. It expressly describes separate personal/audience child relations avoiding a nullable mixed-subject table.
That logical normalization does not mandate replacing both existing headers with a new merged UUID header.

| Difference from current production | Rationale used in this implementation | Authority finding |
|---|---|---|
| Positive INT mask becomes scalar capability/responsibility Allow/Deny decisions; Inherit is absence | Express independent responsibilities and Deny while preserving sparse values | Required by the handover. The exact new row PK layout remains a physical choice. |
| Two numeric-ID policy-header tables become one UUID `permission_policies` header and one decision table | One uniform repository/write path and one UUID identity scheme for new objects | Discretionary merge/rekey, not required by normalization. No separate approval found; preservation/adoption of existing IDs is unresolved. |
| Personal/audience subjects coexist with nullable Profile/audience columns and XOR CHECK | Enforce exactly one subject in the merged table | Consequence of the unapproved merge, not a handover requirement. It prevents direct reuse of the production personal-header base. |
| New personal Profile FK uses ON UPDATE RESTRICT instead of production CASCADE | MariaDB rejects the selected CHECK with ON UPDATE CASCADE | A real changed referential behavior introduced to fit the chosen merge. No separate approval found; observed stable UUID transfers do not authorize it. |
| New header has no `created_by` equivalent | The generic header was limited to subject identity and decisions | Production actually writes creator attribution. Its adoption/preservation is not defined; leaving original rows untouched now is not approval to omit it at cutover. |
| Resource IDs use native UUID instead of the production polymorphic `char(36)` | Uniform storage with current UUID roots/Profile/Event metadata | A physical choice, not required by normalization. Legacy item identity/conversion remains separately constrained by PC01; do not assume every historical target is a UUID. |
| New decision/member/pair rows use composite primary keys rather than a generated numeric ID plus uniqueness | Enforce the approved tuple directly without another surrogate identity | New-row physical choice; handover requires uniqueness, not this PK style. It is not an approval to rekey existing headers. |
| Explicit scalar FK columns plus optional TypeScript navigation replace some inherited RelationId APIs | Support direct tuple queries/inserts and acknowledge unloaded relations | ORM/API design choice. Optional navigation does not make a nonnullable FK nullable; production `profile!` alone likewise does not establish installed NOT NULL storage. |
| New groups, direct membership, group decisions, optional acceptance and generic link records | Represent approved sources absent from current production | Logical additions required by the handover; their UUID/composite keys and physical layout are implementation choices, not all explicitly selected in it. |
| Generic link stores issuer/current remaining budget and fixed pairs, unlike Event registration links' recipient/counters | Preserve transferable personal-Allow offers without claimant history | Required generic-link semantics; existing Event registration links remain separate. Token width, expiry/revocation encoding and exact new FK lifecycle choices are not dictated by that semantic approval. |

The mistaken design treated semantic unification as a reason to merge persistence identities. Shared feature/DBAL
logic can operate on separate existing header owners; a single permission model does not require one mixed header
table. The new ordinary/group decision helpers already demonstrate that shared scalar logic can serve different
foreign-key owners. No separate approval for the larger merge/rekey/changed Profile-update behavior was found.
The physical preservation path and any actual departure from the existing header design must be reconciled before
dependent adoption; this audit does not silently redesign or declare that layout accepted. Old tables remain
unchanged and no installed schema has been migrated, so this finding is not a claim that data was already deleted.

Current relocation/audit checks: server and test typechecks passed; full working-tree engineering check reported
0 findings and whitespace checks passed. Advisory documentation diagnostics have no broken links or metadata
errors after correcting the moved abstract source anchor; the existing source-fingerprint/subscriber-directory
findings remain. No database commands or schema redesign were executed for this audit. Earlier integration runs
remain behavior evidence for their original subjects and do not approve the physical design differences above.

## Earlier universal correction and pending-mechanism record (historical)

The maintainer rejects the preceding correction as incomplete. Conflicting-edit rejection is required and must
be planned using the existing frontend/application mechanism. Its actual implementation mechanism is explicitly
NOT APPROVED and needs a separate decision. The maintainer also rejects duplicated resource definitions and
limiting the shared permission system to the initial operational hosts; universal current/future use is required.
This direction governs the current source correction, enforcement amendments and mechanism preparation.

P2 is not declared complete. Its dormant generic storage foundation has fresh checks, but the conflict mechanism
remains a proposal. The [saved historical plan](history/IMPLEMENTATION_PLAN_2026_11_05.txt)
now names the real server comparison, Access draft, command and recovery owners; defines proposed comparison
scope and bounded granularity; explains privacy, atomic saves, current authorization and explicit retry; and assigns
verification and actual adoption order. No token consumer, new command protocol, comparison wrapper or browser
conflict implementation is added before the explicit decision. The full approval question belongs in the final
answer, not in this record. No test here establishes implementation or approval of that proposed workflow.

Earlier completion/acceptance claims remain superseded. The preceding record is preserved exactly in
[history before universal correction](history/P2_STATUS_BEFORE_UNIVERSAL_CORRECTION.txt), SHA-256
`44887bc90116f8eb89acaf053bce33e36a6e0499693583fa69a5ae65155e2416`.
The original rejected untracked/counter delivery remains in [its earlier history](history/P2_STATUS_REJECTED_DELIVERY.txt),
SHA-256 `f916c1c584212fa59277d4d67edacdd2b0c2c45ac6fe951aa61287067a0aa802`.
Their tests/reviews certify their original subjects only and grant no authority.

### Earlier corrected ownership and universal scope

`PermissionResourceType` now aliases application-wide `EntityType`; it no longer defines its own four-resource
universe. Runtime validity reads the existing `ENTITIES` owner. Common capability validity and generic policy
patch/bulk helpers therefore work for Survey as well as operationally adopted hosts and follow future extensions
of the application identity owner. This does not add Survey operations or select unapproved Survey defaults.
The current operation-binding arrays are named for their actual adoption scope; the finite Packing/Drivers/Activity
creation/inheritance starters and manual presets retain their approved recipes. Those sets never gate the generic
policy model.

Normalized resource-owned headers, groups, links and association records store their application root identity as
`varchar(32)` with the shared type. The new migration has no resource-kind enum or host list to amend for another
application root. Live responsibility/audience enums reuse catalogue constants; explicit stored values derive
from the existing local-value owner by excluding Inherit. Frozen scalar migration definitions remain self-contained
historical schema, not a second live catalogue. No new runtime registry, generated permission language or item ACL
is introduced.

Source reads inspect actual TypeORM Event relationship metadata instead of assuming every non-Event has an
`event_id` column. Generic Survey source locking, policy/group/link storage and scoped batch reads now work on its
real current schema. Attempting an association where the source has no corresponding relationship is explicitly
rejected as an unsupported operation, without invalidating the root's policy identity or inventing a relationship.
Root repository selection remains at its existing DBAL owner.

Existing `UuidBase`/`TrackedBase` adoption, inherited timestamps and composite identities remain intact. All four
business-root entities remain exactly at their baseline definitions. There is no permission-revision field, moved
counter, writable mirror or timestamp-comparison substitute, and the migration does not change business tables.
Only normalized permission tables are added; legacy records, identities and file references are preserved.

The Development Policy now enforces reuse of application-wide owners, separation of universal contracts from
finite host recipes, explicit conflict planning/reuse and approval provenance. The permission profile applies
those rules to actual type/catalogue/entity/DBAL/helper adoption, extension without identity-enum DDL, source and
non-current-host regression review, and the pending mechanism decision. No documentation gate or automatic
promise of agent compliance is introduced.

### Earlier executed checks and remaining limits

- Normal `npm run generate` completed: 47 entity classes, 26 migrations, 237 API operations and locale inputs.
  Generation accessed no database; generated/ignored outputs are not committed.
- `npx vitest run --config vitest.config.mts --project database-free tests/unit/permission-policy-contracts.spec.ts`:
  79/79 passed, 8.51 seconds. Coverage now uses the application identity owner, verifies type identity/common
  Survey policy validity and generic draft operations, rejects genuinely unknown hosts, and keeps finite recipes
  distinct from the universal model.
- `npx vitest run --config vitest.config.mts --project integration tests/integration/permission-storage.spec.ts tests/integration/permission-storage-migration.spec.ts`:
  22/22 passed, 57.95 seconds: 14 storage and 8 actual migration cases. Real Survey policy/group/link roundtrips,
  same-UUID Packing/Event/Survey isolation, no phantom Event-column access and varchar resource columns complement
  inherited-base/tracking, scalar uniqueness, current-read, locking, rollback and original up/down/retry/refusal
  coverage. Whole-existing-database definitions, triggers and rows remain unchanged around actual migration SQL.
- Server `tsc --project tsconfig.server.json --noEmit` and test `vue-tsc --project tsconfig.test.json --noEmit` passed.
  Full working-tree `npm run check:development` reported 0 findings; separately staged delta empty.
- `git diff --check`: passed (only Git LF-to-CRLF notices). `npm run docs:check`: no broken links or metadata
  errors; Help diagnostics clean. Two advisory findings remain: unregistered changed-source fingerprint and the
  existing architecture reference to the absent subscribers directory. These remain nonblocking.

Tests used a new dedicated MariaDB 10.11.14 container/schema/account, restricted to `surveyor_permission_p2_test`.
The effective target, strict SQL mode and grants were checked before schema-changing tests. No installed/shared
schema was migrated; no runtime cutover, frontend/E2E conflict adoption or deployment is claimed. Node.js is the
installed 24.13.0 runtime, while documented CI uses 24.15.0. Installed data distributions and historical text-UUID
installations were not rehearsed; baseline conversion remains P10. Runtime Help and existing permission behavior
remain unchanged. These checks establish generic foundation behavior, not acceptance of the pending mechanism.
The isolated test container and its disposable schema were removed after verification. Independent nonauthor and
root source review covered universal owner adoption, actual extension paths, migration isolation, DRY and the
mechanism plan's truthful pending status. The actual individual request also receives independent/root semantic
review and temporary syntax preflight before its complete final-answer presentation; neither review nor preflight
is approval.
