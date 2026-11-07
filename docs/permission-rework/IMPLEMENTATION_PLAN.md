# Permission rework implementation plan
<!--
documentation-metadata
audience: permission implementation agents; maintainers
owner: permission rework maintainers
status: current
last-verified: 2026-11-07
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: approved cohesion, migration reuse and fixture workload repairs independently/root reviewed; scoped type, emitted-runtime and both-engine results recorded with failed attempts retained
source-anchors: docs/policies/DOCUMENTATION_POLICY.md; docs/policies/DEVELOPMENT_POLICY.md; docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; docs/TESTING_GUIDE.md; src/backend/modules/permissions/; src/backend/modules/database/services/PermissionSourceService.ts; src/backend/modules/database/services/PermissionStorageService.ts; src/backend/migrations/1793923200000-AddPermissionStorage.ts
next-review: authorized-next-phase-or-cutover-review
-->

## Current cohesion and test workload repair — 7 November 2026

The maintainer approves the independently reviewed repair plan and permits at most three attempts per worked-on
test. The [authorization amendment](AUTHORIZATION.md#operative-amendment-cohesion-migration-reuse-and-test-workload-repairs--2026-11-07)
owns its exact scope, including direct shared declarations with no alias exports and extension instead of copied
shapes. This current repair supersedes only the affected earlier cohesion/DRY acceptance; old checks retain their
original source and execution scope and are not fresh verification of this implementation.

The source review found 69 new declaration files, including duplicate controller/service contracts, alongside a
252-export test catch-all and mixed browser infrastructure/component declarations. The permission migration
duplicated generic metadata/reference mechanics already owned by the migration utility. It is already one direct
seven-table migration, so no new migration split is established. Older Activity alignment duplicates predate the
latest repair and must retain their frozen identities and behavior during shared-owner adoption.

The recorded 92-case historical identity file resets the whole schema before each case; the chunk test repeats
101 point evaluations after its batch; dense collection coverage mixes correctness and scale work. Pure exhaustive
resolution/compiled matrices remain at their appropriate database-free layer. The runner also broadened inherited
ordinary integration budgets from five to thirty seconds and hook defaults from thirty seconds to five minutes;
the earlier statement that original behavior budgets remained was inaccurate for those inherited defaults.

The repair is implemented and independently/root reviewed at these boundaries. Authored declaration files fall
from 128 to 75, excluding generated API/localization declarations from both counts. Domain contracts share their
existing owners; browser, server and test responsibilities remain separate. Consumers import declarations directly,
without alias-export barrels. Shared bases and composition replace repeated smaller shapes. The former test
catch-all is divided into coherent test domains. The review corrected missed API imports and transitive ORM
dependencies in browser declarations; Survey and Activity retain browser-safe contracts with private server owners.

The existing migration utility owns physical encoding/reference cloning, shared column attributes, FK comparison,
engine/primary-key/check metadata, prefix checks and orphan detection. Permission-specific compatibility/refusal
decisions remain in the one direct migration. Historical Activity, archival and organizer callers adopt the
applicable shared mechanics without changing their identities or distinct reference/nullability contracts.

Canonical UUID workflows use one schema preparation and guarded child-before-parent row deletion. Historical
scenarios retain their distinct mutations; ten cases share two fixed encoding fixtures. Restoring those fixtures
uses the existing disposable schema reset once per group and compares the full canonical snapshot exactly. This
reduces the source-counted full resets from 93 to 65; it is not a measured runtime claim. Chunk coverage uses six
references across a configured five-reference boundary, preserving mixed hosts and shared Event/header behavior.
Dense SQL correctness uses nine roots/three groups, retaining late Deny, full conjunction and authorized paging.
Exhaustive resolution/compiled matrices remain database-free. Ordinary integration defaults return to five seconds
and hooks to thirty seconds; investigated DDL preparation/restoration keeps explicit local allowances.

Declaration, migration and test changes received separate nonauthor review and root source/caller review. Review
findings corrected duplicate operation contracts, browser/server leakage, emitted Vue prop order and fixture
ownership. The final teardown and its narrowly scoped retry admission received fresh author, nonauthor and root
review. This accepts the examined cohesion/DRY repair, not the earlier missed acceptance or later-phase activation.

Current scoped evidence is recorded under ignored `artifacts/permission-cohesion-*` reports:

| Selected responsibility | Actual result |
|---|---|
| Server, browser, SSR and Vue-aware test declarations | Passed; earlier compiler failures and corrections retained. |
| Declaration-only emitted runtime | 81 TypeScript and 117 Vue script/macro outputs unchanged after correcting prop ordering and the comparison fixture's generated resolution. |
| Database-free permission/fixture contracts | 166 cases passed. |
| MySQL 8.0.46 | 42 permission/archival migration cases, three Activity encoding transitions and all 132 selected workflow case assertions passed across the preserved original/retry reports. Both repaired encoding-group teardowns passed separately. |
| MariaDB 10.11.14 | 42 permission/archival migration cases, 132 workflow cases and 66 historical migration-helper cases passed, without pending/todo cases. |
| Engineering/readability and whitespace | Task-owned source check plus global declaration/DBAL/session inventory passed; ordinary `git diff --check` passed. These precede the localized, independently reviewed final teardown/report amendment. |
| Documentation advisory | Completed before closeout amendments: no broken links/metadata/missing paths; one expected baseline fingerprint mismatch remains. No rebaseline or delivery gate. |

The attempt ledger contains 583 engine/case identities with a passing latest case result, at most three actual
attempts each; only the two teardown representatives reached three. The first MySQL workflow run passed 99 cases
and failed 33 in row cleanup because the driver inventoried other accessible databases. Cleanup now inventories
the exact selected schema, including unknown tables, and retains all ownership/dependency refusal guards. An
incorrect CLI name separator then selected zero tests: that invocation supplies no verdict and no actual case
attempt. The corrected failed-only retry passed all 33 assertions but failed two suite teardowns on incremental
index/FK ordering. The final two representatives prove the corrected complete teardown. None of these failures
is erased or described as an initially clean run; passing full suites were not repeated.

The original run identity and 09:58:38 UTC start remain recorded. Following the maintainer's explicit interruption
resumption/timeout reset, observed preparation starts at 11:10:51 with an 11:20:51 cutoff, execution stop 12:00:51
and cleanup stop 12:02:51. The admitted continuation ran 11:17:10–11:25:35. Every owned child tree drained to zero;
both exact disposable containers and tmpfs mounts were positively retired, and the prior stop marker was restored
byte-for-byte. Earlier containers/failed reports remain accounted for by their original receipts. The actual host
interruption interval is unknown. No full build, browser/E2E rerun, installed-data operation, benchmark or
whole-system acceptance is claimed; unchanged earlier evidence retains its original scope.

## Earlier scope and authority — 6 November 2026

**V2 completion — 7 November 2026:** the maintainer explicitly approved five minutes of preparation/review,
forty minutes of final execution and two minutes solely for cleanup. The root recorded the shared 08:27:18 start,
08:32:18 preparation cutoff, 09:12:18 execution stop and 09:14:18 cleanup stop. The failed tooling group passed
after a diagnostic-only correction; its rejection condition and test assertion are unchanged. MariaDB passed the
complete current 92-case historical file and the Survey-specific 562-pair/six-responsibility growth proof. The proof
retained the existing Survey policy row and audience-table definition before an explicit new-cell write and checked point/detailed/batch/SQL parity
with strict copied-server types. Every selected test passed without skips or retries. The run finished by 08:37:53;
native process owners drained to zero, the original stop marker was restored exactly, and the exact disposable
container/tmpfs was positively retired. Completed MySQL/build/types/E2E evidence was reused.

The MariaDB source-review acceptance was delivered after root launch dispatch. Its exact completion timestamp
was not captured; do not claim proven pre-dispatch acceptance or backdate it. The accepted source had no blocking
findings, and the actual execution and cleanup receipts establish their stated runtime results. This reporting
qualification preserves the procedural evidence rather than retrospectively certifying the launch order.

**Previous resumed verification closeout — 7 November 2026:** the maintainer explicitly directed completion of the failed
run. The corrected policy permits investigated long final execution while bounding active repair/review work.
The root recorded a 23:29:52–23:39:52 UTC planning window and one final execution stop; completed checks were reused.
The four selected tooling groups finished in 58.779 seconds: three passed, one failed, none were skipped or cancelled.
The failing negative-admission group correctly received exit 2, but its diagnostic did not contain the expected
verification label. No source repair or rerun followed the final failure. Its owned process group drained to zero
and the original stop marker was restored exactly.

At that stop, MariaDB's current 92-case historical file and Survey-specific growth proof remained unrun. Their harness was prepared,
but the required outer launcher did not receive independent review before planning expired. Its draft write completed
26 seconds after that cutoff; this was a timing violation, and the draft was neither executed nor accepted. No resumed
MariaDB container was created. The old failed/interrupted reports and clocks remain preserved; the next repair/check
cycle required an explicit bounded continuation rather than an automatic retry. The later V2 approval supplied only
the bounded continuation described above; it did not validate the late write or erase the earlier failure.

Both engines already pass all 34 current migration cases; MySQL passes all 92 current historical cases and the
Survey-specific 562-pair/six-responsibility growth proof. Earlier passing builds, test types, 94 current catalogue
tests, 33 authenticated E2E cases and the approved disabled-login case retain their actual scopes. The obsolete v12
run was interrupted and its exact owned process tree, container and volume retired; both v15 containers/tmpfs mounts
were also retired. These scoped results do not make the interrupted overall verification successful.

The maintainer explicitly approves C1–C12, C9b and C10b at the scope of the immediately preceding final answer.
The [authorization amendment](AUTHORIZATION.md#operative-amendment-c-series-repair-approval--2026-11-06) records
each change. A1 ordinary-miss batching and the earlier instruction to make genuinely required fields/relations
non-null are separately authorized. C1 forbids database-specific workarounds and version/engine settings control.
MySQL remains mandatory; tested engine versions are evidence, never a newly selected support floor.

The original unauthorized choices and withdrawn reviews remain recorded at [authorization](AUTHORIZATION.md)
and [history](history/README.md). Later approval governs its exact future scope; it neither validates the original
action nor approves neighboring optimizations. Conceptual exploration and performance targets grant no production
authority. No benchmark, installed-data operation, deployment, cutover or later-phase activation is included.

The preceding 33,028-byte mixed review is preserved exactly in the
[dated C-repair checkpoint](history/IMPLEMENTATION_PLAN_2026_11_06_C_REPAIRS.txt), with its original source
identity, headings and lines in the adjacent manifest. This current owner replaces superseded implementation
descriptions with the actual repaired contracts; it does not discard their approval or failure history.

## Model, extension and storage

The fixed six-word model and four-responsibility assumption are removed. A permanent allocation ledger assigns
stable capability/responsibility bit identities; explicit metadata declares the supported pairs and management
relationships. Variable binary vectors omit zero suffixes. Missing fields mean Inherit and ultimately default
Deny; retired allocated fields remain decodable but cannot affect an active result. Do not reuse retired IDs.

Only an actual policy write merges canonical cells and produces matching compiled vectors atomically. Reads decode
writer-produced vectors and resolve the actual actor/source facts; they never compile or store a changed policy
because catalogue metadata changed. A runtime catalogue identity distinguishes RAM results without versioning the
persisted policy against the entire catalogue. Additions and retirement require neither unchanged-policy rewrites
nor permission table/cache implementation changes. Default/preset/operation declarations remain deliberate metadata.

A genuinely new application domain still needs its normal entity, Root/source/participation integration and
operation/default declarations. The universal policy format does not implement a new business feature by itself.
New resolution semantics or a physical encoding change remain separate decisions. The extension proof uses the
real Survey host beyond the initial operation hosts; it does not claim a newly implemented domain.

Inline storage is independent of precompilation. D1 chose canonical JSON; D2 separately approved compiled policies.
Compact self-contained string tuples retain D1 without per-cell tracking or unnecessary header records. The
preserved matched fixture measured 12.188 MiB compact tuples, 13.734 MiB normalized and 24.234 MiB verbose JSON
for identical policies and compiled values. The separate final seven-table ORM fixture measured 12.281 MiB for
5,000 policies/181,400 cells; that is not another matched normalized comparison. These historical measurements
explain retaining the approved compact representation, not a universal space guarantee or authorization to optimize.

Sparse acceptance/link pair strings use the approved exact UTF-8 variable binary keys, with the existing logical
limits of 96/24 Unicode code points and physical byte bounds of 384/96. The existing codec owns strict raw decoding;
ORM hydration additionally accepts an already decoded valid string. No new grammar, case normalization or engine
collation requirement is introduced for these symbolic identifiers.

One unpublished direct seven-table migration replaces both development migrations. The obsolete prototype-name
blacklist and its test are removed. Generic compatibility, future-bootstrap preservation and destructive rollback
refusal remain. Semantic inspection handles native JSON/checked text, driver defaults and physical primary-key
sequence without an engine/version branch or server setting change.
Final compatibility review also found that CHECK-clause discovery unconditionally queried metadata introduced
after earlier supported syntax. The correction now discovers actual owned checks first and requires their clauses
only when checks exist. Missing/error clause evidence refuses before DDL; no engine/version branch, server setting
or error-as-absence fallback is added. Current execution of its four new adverse cases remains open below.

The same settled model makes thirteen genuinely required storage positions NOT NULL: canonical JSON, layout,
Allow and Deny on each of three policy families, plus the personal policy's Profile subject. Empty policies have
empty cells/vectors; production writers already supply all four fields atomically. Profile deletion cascades the
personal row. Shared legacy bases, optional attribution, nullable raw projections and defensive unavailability
remain unchanged. There is no intermediate placeholder lifetime or additional installed-data migration.

## Identity, owners and the one read path

UUIDs represent the same 128-bit value regardless of hexadecimal case. Existing shared normalization/comparison
and canonical cache keys implement that rule, without converting UUIDs to JavaScript numbers or rewriting stored
IDs. Actual physical FK spellings remain available for persistence and malformed historical evidence remains
available for maintenance/refusal. Token, provider and permission-symbol identities keep their exact text rules.

C2 requires actual UUID admission at the specified new permission/common Root boundaries. C3/C4 remove the
collation-based candidate shortcut and empty recursive materialization branch. The tagged SQL graph, physical
witnesses, numeric-ID decoder and coherent snapshots remain. SQL policy IDs may arrive as numbers or decimal
strings; one strict signed-INT decoder validates them before exposing the shared numeric contract.

C5/C7/C8/C11/C12 restore the approved broader Event, participation, overview, finance and live CRUD behavior.
C9b/C10b remove extra Profile namespace qualification. Genuine list/item and Activity plan/slot/role/requirement
containment remains under C9/C10. C6 uses create-only INSERT and ordinary primary-key uniqueness, with no
preliminary namespace scan or collision-retry protocol. R6/R7 and U25/U26/U27 retain their separate scopes.
The legacy permission engine remains an intentional comparison reference until cutover; emitted-code comparison
preserves its original behavior rather than maintaining a second new-system implementation.

Operational permission reads follow evaluator dispatch → ordinary/fresh cache boundary → source/snapshot service
→ shared resolution. Ordinary eligible reads prepare the complete immutable actor/entity mask once and coalesce
simultaneous requests, including differing requested subsets. Detailed, protected and relational reads use the
same boundary with fresh semantics; cached masks do not grant stale write authority or replace provenance.
Canonical editor/current/writer projections are persistence primitives, not competing effective evaluators.

A1 groups captured ordinary misses with the same Profile/account-kind/context. Closed batches share one held
snapshot; logical admission and earliest-member deadlines remain charged through formation and acquisition.
Only classified bad source evidence can be isolated through point reads on that same manager. Infrastructure
failures cause no retry. Cache publication follows successful commit; failed commits publish no partial masks.
Zero queue capacity preserves immediate point admission. The independent cache-pending bound can refuse work
before the theoretical source-admission maximum; those maxima do not promise a minimum accepted workload.

The generic cache owns RAM bookkeeping only. Existing shared jobs schedule reclamation; settings own thresholds,
timeouts, queue/cache bounds and the approved SQL-template cache limit. DBAL owns queries, locks, transactions and
persistence; the permission feature owns semantic resolution. Neither DBAL nor the cache re-enters the dispatcher.
Existing type owners hold authored aliases, interfaces, structures, tuples and callable contracts, including
pre-existing misplaced declarations. Primitive/reference annotations and executable classes/enums stay at use sites.

Final extension review found a type-level duplicate: the manually enumerated Read-capability union blocked a new
information capability from being used as an operation prerequisite without a second declaration edit. Read identity
now derives from the catalogue's preserved information kind plus the existing resource-admission bootstrap.
Internal authoring contracts preserve literal prerequisites until the unchanged public catalogue accessor validates
the completed catalogue. Public interfaces, existing eligibility and concrete output vocabulary remain unchanged.
The actual strict compiler proof accepts today's eight Reads and a new Survey information prerequisite; it rejects
actual action, unrelated-admission and unknown prerequisites. Erased runtime JavaScript is identical. Earlier failed
type proposals were never applied and remain recorded. The durable catalogue/type regression suite passes all
94 cases, and the strict server/test declaration checks pass at their recorded source scopes.

## Verification at the current checkpoint

Checks below report actual executions; they are not an all-risk, all-version or performance certification.
Failed/interrupted reports remain evidence and are not counted as passes.

| Subject | Current evidence |
|---|---|
| Database-free behavior | 2,757 distinct latest case identities pass across the original broad run, exact repaired-file reruns and the added catalogue/type contract case, with no pending current identities. This is an evidence union, not one all-green broad invocation. The repaired 14-file run passes all 641 cases; the new fixture-lifetime suite passes all three. |
| Full build and declarations | Full production build, strict server no-emit and full test Vue/TypeScript checks pass. The copied catalogue check passes at 562 active pair IDs, extent 1,006 and six responsibilities without modifying canonical source. |
| Engineering and whitespace | Actual global checker errors are empty across 533 authored source files/1,838 operations; whitespace check passes. An earlier report's three A1 explanation findings were initially misread, then disclosed and corrected. Executable emit remains identical across that comment correction. |
| Settled migration | All 34 current migration cases pass on each owned MySQL and MariaDB fixture, including the thirteen required positions and the final CHECK-discovery compatibility correction. |
| Storage and runtime | Storage/Packing passes all 84 cases on each engine. Runtime passes all 295 cases on MariaDB; MySQL has 273 unchanged runtime cases plus the 22 repaired projection cases passing across scoped runs. |
| Historical identities/workflows | The complete current historical file passes all 92 cases on each engine, with zero pending/todo/failures. MySQL's completed v15 evidence is reused; MariaDB's remaining full-file check passes in V2. Earlier fixture timeouts and obsolete C8 expectations retain their original failed reports and are superseded only at this verified current-source scope. |
| Catalogue growth against real storage | The Survey-specific proof passes on both engines: 184 to 562 active pairs, sparse extent 1,006, 378 added Survey pairs and no added Event pairs, with six responsibilities. The existing Survey policy row and audience-table definition are unchanged before an actual new-cell write; point/detailed/batch/SQL results agree and copied-server types pass. The separate actual compiler proof also passes the information-prerequisite boundary with independently rejected actual metadata and unchanged runtime erasure. |
| Verification tooling | The three previously passed groups are reused. The one failed negative-admission group passes after the V2 diagnostic-only correction, with zero skipped/cancelled/todo cases; the invalid plan remains rejected with exit 2. This is scoped evidence across the original four-group run and one authorized focused rerun. |
| Actual client navigation | All four unchanged-budget route/RouterLink cases pass with real collected SFC inputs and independent identity assertions. They do not establish authenticated destination workflows or cold-compilation latency. |
| Built application E2E | The selected core/identity files pass all 33 authenticated cases; the separate approved U1 configuration fixture passes its one case. Both have zero skipped/unexpected/flaky results. This is selected built-system coverage, not a full E2E-suite claim. The private process owner proves zero remaining managed processes before the runner verifies owned container/volume/upload retirement. |

Historical schema resets were moved to a five-minute setup hook. The blanket runner change also increased inherited
ordinary case budgets, as corrected in the current repair section; explicit case-specific budgets were unchanged.
The hook drains earlier work and checks Vitest's abort signal before starting another tracked reset. Whole-fixture
tracking includes actual asynchronous cleanup before later reset or connection release; an outer timeout remains
a failure. Temporary Group encodings verify their real FKs/columns and restoration rather than assuming isolation.

Client transport fixtures prepare only selected real generated input code before unchanged behavior budgets.
They do not validate inputs, issue HTTP, prime response/state caches or bypass held/rejected paths. Loading-shell
setup resolves the actual lazy route code without rendering a business journey. HTTP fixtures bind their actual
servers directly to bounded high-port candidates, retry only bind collisions and retain real Fetch and cleanup.
The [testing guide](../TESTING_GUIDE.md) owns these setups and their limits.

No authored disabled/skipped/todo test was found in the current test inventory. Separate runner selection keeps
the approved opposite login configuration out of the ordinary server lifetime and runs it explicitly; this is not
a silent test skip. U1 authorizes only the documented disabled-local-login/OIDC configuration exception, with real
built-server/session/CSRF/middleware setup retained. Ordinary E2E still exercises authentication and permissions.

## Answers to the eight saved review questions

The [preserved review](history/IMPLEMENTATION_PLAN_2026_11_05.txt) retains the verbatim questions. These answers
apply to the current P0–P3 repair, including its shared adoption, rather than later activation or unrelated features.

| Criterion | Answer |
|---|---|
| 1. Required phase features and gaps | Approved P0–P3 foundation repairs, A1 adoption, Read-capability SSOT and CHECK-discovery corrections are implemented and their remaining scoped checks are complete. P4–P11 remain separately bounded future work; this does not activate the new engine or certify cutover. |
| 2. Correctness, maintainability, modularity and reuse | Source and independent/root reviews accept the bounded repaired contracts, supported by the completed checks above. Selected authenticated built-system coverage is real, but the dormant new engine still requires its later authorized activation and integrated acceptance. No finite suite establishes unconditional correctness. |
| 3. Existing owners reused | Existing source services, job scheduler, settings, shared identity and declaration owners are adopted; obsolete evaluation/input readers and optional SQL shortcuts are removed. Read-capability identity now follows the existing catalogue with no second ID list; fresh source/compiler review accepts that correction. The legacy reference is intentionally retained until cutover. |
| 4. Coding conventions and declaration placement | Global checks and semantic reviews found no remaining misplaced authored custom contract in the reviewed inventory. Runtime queries use repository/query-builder composition; migration SQL handles required metadata/DDL. Passing syntax checks alone do not establish this conclusion. |
| 5. Separation, information hiding, single truth and DRY | One dispatcher/cache/service direction owns operational reads. Full ordinary masks are reused; fresh modes retain their contract. Persistence and cache do not call back into evaluation. Canonical policy, allocation, precedence and readable-capability identity each have one owner. |
| 6. Narrow approvals | Exact C1–C12/C9b/C10b, A1 and the separately proved required-field instruction govern current repairs. Original violations remain recorded; no approval is inferred from exploration, passing tests, measurements or neighboring decisions. |
| 7. Maintenance over five years | Permanent allocations, variable vectors, retired slots and absent zero tails support planned twofold/threefold growth without unchanged-policy recompilation/storage or schema/cache redesign. Normal new-domain integration still applies; novel semantics/formats need their own decision. |
| 8. High quality without weak spots | Specific adverse tests and nonauthor/root review establish the stated contracts; the remaining authorized V2 checks are complete. Prior failures and the launch-review ordering qualification remain explicit. No finite suite establishes every possible risk, future version, installed distribution or performance outcome. |

## Preserved later scope

[Future-phase contracts](FUTURE_PHASE_CONTRACTS.md) retain P4 guarded administration, P5–P6 live admission/finite
operations, P7 drafts/creation/Duplicate, P8–P9 links/contributions/consequences/notices, P10 lossless legacy
conversion/coherent activation and P11 integrated acceptance/retirement/guidance. The existing issuer-lifetime
interpretation stays at its owner. These repairs do not activate those phases. [History](history/README.md)
retains previous decisions, failed attempts and measurements at their original scope.
