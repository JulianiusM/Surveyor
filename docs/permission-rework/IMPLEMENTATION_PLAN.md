# Permission rework implementation plan
<!--
documentation-metadata
audience: permission implementation agents; maintainers
owner: permission rework maintainers
status: current
last-verified: 2026-11-07
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: relative verification enforcement and completed tooling, affected-case and both-engine rollback repairs; earlier failures, deviations and hosted-CI limits retained
source-anchors: docs/policies/DOCUMENTATION_POLICY.md; docs/policies/DEVELOPMENT_POLICY.md; docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; docs/TESTING_GUIDE.md; src/backend/modules/permissions/; src/backend/modules/database/services/PermissionSourceService.ts; src/backend/modules/database/services/PermissionStorageService.ts; src/backend/migrations/1793923200000-AddPermissionStorage.ts
next-review: authorized-next-phase-or-cutover-review
-->

## Relative-verification continuation — 7 November 2026

The maintainer rejects R1's fixed UTC schedule and explicitly instructs correcting policy and executable
enforcement, then continuing the approved work. The current authorization/profile amendment owns that direction.
Workflow allowances begin at their actual defined phase; focused one-test repairs have their own tracked
three-attempt limit outside broad verification, and an elapsed workflow allowance never cancels an active run.
Earlier absolute clocks and failures below remain historical evidence, not operative continuation deadlines.

The repairs use existing fixture owners: actual lazy Profile/guest-route modules and exercised Event input
contracts are prepared once without rendering or requests; mounted cleanup is registered before its first await;
Profile setup is tracked and drained before teardown. Its argument-free Vitest hook invokes the tracking owner
internally. The rollback test owns trigger creation/removal and runner release even when setup fails. Its MySQL
case uses the already authorized DDL administrator of the exact owned container, while ordinary tests retain
schema-scoped credentials. No server logging/security setting, behavior assertion or framework budget changed.

The policy and public admission checker now use a prepared/running/completed relative broad phase and a separate
three-attempt focused-test mode. The actual controller gates admission and command scope, records actual launch
and shared consumption, rejects completed-command replay and empty selections, and has no allowance cancellation
timer. Authored CI/nightly job cutoffs were removed; the CI target remains a measurement goal. Policy history is
explicitly superseded rather than erased. Independent nonauthors and root reviewed these actual owners and callers.

### Current completion evidence

| Check | Actual current result |
|---|---|
| Full executable tooling tier | 68 passed, zero failures/cancellations/skips; 798.71 seconds. The earlier tier had 64 cases and took 910.49 seconds; this is an advisory comparison, not a controlled benchmark. |
| All four affected Vitest files | 89 passed, zero failed/pending; 35.83 seconds. This includes all 23 Profile HTTP cases and every heading, route and Event variant in the files. |
| Current MariaDB rollback case | One passed; other 77 cases in its file were deliberately unselected. |
| Current MySQL rollback case | One passed using the owned fixture DDL administrator, retaining the real trigger/deletion/rollback assertions and default server settings. Previous 99-case passing evidence keeps its original scope/account. |
| Test declarations; full engineering inventory; whitespace | Passed. Engineering checked 480 source files with zero findings and the same complete three-file runtime readability scope recorded below. |
| Documentation advisory | Generated-index reference count repaired; Help, links, metadata and documented paths clean. Only the pre-existing unregistered source fingerprint remains. No rebaseline or delivery gate was introduced. |

The one final broad batch completed in 858,160 milliseconds, about 14 minutes 18 seconds. The actual phase began
with the first owned broad child launch, exceeded its ten-minute admission allowance, and still completed all
declared tooling, application and rollback stages. Its relative plan is
'artifacts/test-workload-repair/relative-final-plan.json'; its immutable execution receipt is
'artifacts/permission-owned-e2e-bb43843d3cb67ce9/receipt.json'. The phase is complete. Process ownership is proven
drained; the exact container/volume and owned uploads are absent; the original marker is restored.

Focused history remains in 'artifacts/test-workload-repair/focused-attempts.json'. Six policy cases passed on
their first focused attempt. The first four fixture launches selected no cases because an anchored reporter name
did not match Vitest's ancestor delimiter; they supplied no verdict and remain conservatively counted as attempt
one. Corrected unique leaf selectors passed the three frontend representatives on attempt two. Profile attempt
two exposed Vitest's rejection of the generic rest-argument hook; the reviewed argument-free adapter passed on
attempt three. No fourth Profile attempt was made. MySQL rollback passed on its first focused attempt. Every
selected command finished; no current run was cancelled for an agent allowance. Controller success now also
requires actual nonempty test execution, rather than exit zero alone.

Temporary Profile diagnostics were removed after recording SSR preparation at 649 ms, database initialization
at 4,106 ms, application import at 2,340 ms and listener readiness at 9 ms. The branches retain their real
parallelism. This demonstrates current setup completion but does not prove the cause of the earlier 30-second
failure. The full current 23-case result supplies acceptance at that boundary without enlarging its budget.

All remaining recorded local blockers are cleared by these scoped results and retained unchanged evidence.
This is not a fresh replay of complete 4,062-case/nightly discovery or every detailed E2E file. Prior full-suite,
CI, client, built-browser, source-runtime and both-engine evidence keeps its exact scope; earlier failed runs and
procedural deviations remain below. Hosted workflow execution and its 10–20 minute target remain unverified.

### Current answers to the eight saved criteria

1. The examined P0–P3 repair scope is implemented and its reported local blockers are cleared; P4–P11 absence remains intentional.
2. Current examined correctness/quality is supported by source review and the scoped passing evidence, not a universal guarantee.
3. Existing UUID, route, DBAL, fixture and orchestration owners are reused with actual caller adoption.
4. Current measurable checks pass and relative enforcement completed the overrun correctly; earlier procedural violations are not retrospectively accepted.
5. The examined controller/feature/DBAL and cache/storage/lifecycle responsibilities remain separate.
6. Examined changes stay within recorded approvals; unavailable original conversations are not independently authenticated, and no later activation is granted.
7. Shared fixtures, lightweight imports and explicit feature/CI/nightly ownership improve maintenance; neither five-year quality nor hosted timing is certified.
8. The reviewed baseline is ready for the next planned phase under its existing guarded/conflict and P9 prerequisites. Absence of all weaknesses is not established; hosted CI remains an unverified acceptance input.

## Approved repairs and whole-suite workload implementation — 7 November 2026

The maintainer approves the preceding repair plan and explicitly adds workload analysis/cleanup before its
timeout-failure repair step. The current authorization/profile amendments own that scope. Earlier failures below
remain historical evidence; implementation and source review are not passing execution evidence.

The retained 153-file Vitest report records 4,781.73 seconds, with tracked phases reported as 51% tests,
42% transformation and 5% imports. File/body spans omit collection and transformation, and phase percentages
are not an independent serial wall-clock ledger. Historical identity bodies took 1,043 seconds, offline generator
bodies 575 seconds and owner-migration bodies 239 seconds. Cheap exhaustive permission matrices are retained.

The workload cleanup precedes correction of the old timeout boundaries. Generic frontend flushing now lives at
a dependency-light owner; 36 consumers no longer import the Event mount helper's App/router/component graph merely
to wait for promises. Four compatible historical fixture groups share preparation and retain guarded row cleanup,
draining and exact canonical restoration: 10 fewer full resets and seven fewer encoding preparations by source
count, not a measured runtime claim. Three focused generator cases retain actual selected operations and their
reference closure; complete composition, consumer and two-clean-tree determinism proofs remain complete-input.

After that analysis/cleanup, the retirement unit fixture stops importing real DBAL implementations solely to mock
their exercised calls; real catalogue/compiler/merge behavior remains. Organizer predecessor construction and
baseline capture move to ordinary setup hooks while its five physical forms and actual up/down/retry/FK/refusal
assertions keep the ordinary five-second behavior budget. These are evidence-based fixture changes, not permission
to raise ordinary budgets or claim every earlier timeout resolved before execution.

Runtime repairs use existing owners: document parameter admission maps malformed Root UUIDs to the existing 404
before strict DBAL; Group/Link selection validates and compares UUID values, retains actual physical keys and refuses
ambiguous or mismatched selected child witnesses. No issuer existence dependency, namespace scan, stored-ID rewrite,
collation prerequisite, lock protocol or later activation is added. Real current/native UUID case admission remains;
this does not claim a new all-encoding proof of every retained legacy Root reader.

The test inventory has one executable owner at tests/suites.json. Routine CI retains current security and domain
behavior, cheap exhaustive matrices, all client-browser cases and critical integrated workflows. Exact expensive
historical/compiler and detailed E2E lists run in full/nightly; unknown files default into routine CI. Feature
commands select one concern across layers, while three groups partition isolated Vitest jobs. File isolation and
single-schema writer serialization are preserved. Full commands override inherited CI selection and retain every
application test. Documentation tooling remains separately advisory.

One build/generation and test-contract check feeds six source-identified project/group shards and browser checks.
Routine CI omits V8 coverage; full/nightly keeps it. Artifacts preserve repository-relative report paths, results
replay without executing tests, and browser lifetimes have distinct reports, screenshots and traces. The complete
pipeline's 10–20 minute goal requires hosted measurement; no local/source review certifies it.

Fresh nonauthor and root source review covered the runtime corrections, shared fixtures, selected generator closure,
unit boundary, CLI selection contracts and CI/nightly ownership. Review findings corrected missing fixture schema
and mock dependencies, child UUID witnesses, exact exclusion matching and report/output preservation. The final
batch completed; the remaining failed/blocked checks below prevent completion or next-phase acceptance. The
original policy, phase boundaries and prior failed reports remain in force.

### Completed repair verification and remaining acceptance — 7 November 2026

| Check | Actual result |
|---|---|
| Production build | Passed in 162.7 seconds. |
| Server declarations; corrected test declarations; development checker; whitespace | Passed. The first test declaration attempt failed on a Request annotation, which was corrected before the final freeze. |
| Full executable tooling tier | 64 passed, no failures/skips, in 910.5 seconds. Documentation-tooling regression files remain separately advisory and were not part of this tier. |
| CI-tier Vitest, all 147 selected files | 3,878 passed, eight five-second timeouts, 23 blocked by one 30-second setup hook; 1,884.42 seconds. This is not the complete full/nightly discovery. |
| Shared document routing and actual built Packing 404 regression | All 11 shared-routing cases passed; the built canonical Packing HTML 404 case passed. |
| MariaDB permission storage and source projection | All 100 cases passed within the CI-tier run. |
| Changed historical fixture groups | All 18 selected cases passed in 45.59 seconds; 51 unselected cases are selection exclusions, not new authored skips. |
| Organizer physical-schema migration cases | All five selected cases passed. Other cases in the file were not rerun. |
| Complete generator-contract file | All 16 cases passed in 245.85 seconds, retaining complete-input composition, consumer and clean-tree determinism checks. The prior file recorded about 575 seconds of body time; this is an advisory comparison, not a controlled benchmark. |
| Complete source-runtime Vitest file | All six cases passed in 36.59 seconds, including real SSR/HMR. |
| Complete client-browser suite | 151 passed in 116.71 seconds; no skips/flaky cases/retries. |
| CI built E2E; disabled-authentication configuration; source-browser | 106, one and three passed respectively; no failures/skips/retries. The 158 detailed ordinary E2E cases assigned to full/nightly were not rerun here. |
| MySQL permission storage and source projection | 99 passed; the existing rollback case failed while installing its trigger because MySQL binary logging required privileges absent from the schema-only account. The rollback assertion therefore has no verdict; all newly added identity cases passed. |
| Documentation advisory | Two findings: unregistered source fingerprint and generated DB-index reference count (four versus expected five); Help clean. No baseline or allowlist was silently rewritten. |

The remaining frontend failures are four Profile heading cases in loading-shell, three Packing/Drivers guest-route
cases, and the first Event multipart-creation case with raw capacity zero. Profile workflow setup blocks all 23
cases in its file. Existing output supports a cold-route preparation hypothesis for the first seven failures;
it does not establish that cause for Event or Profile HTTP setup, or prove an application assertion defect.
Provisional triage is not accepted repair evidence. Required follow-up is bounded fixture/import/cleanup attribution,
module-only route preparation where justified, and a safe disposable-MySQL trigger precondition, preserving all
behavioral assertions, ordinary budgets and schema-only privileges. The task-owned documentation reference count
also needs reconciliation. Fresh implementation/review/checks require the policy's bounded continuation approval;
there is no automatic retry or new full-suite loop.

Run 'test-workload-repair-20261107150603420' retains its 15:06:03 UTC start, 15:16:03 interactive cutoff,
18:06:03 execution stop and 18:08:03 cleanup stop. The one admitted frozen final batch ran approximately
15:15:25–16:19:37 UTC. MariaDB 10.11.14 and MySQL 8.0.46 receipts are respectively
'artifacts/permission-owned-e2e-9e35addfbd40715f/receipt.json' and
'artifacts/permission-owned-e2e-31a8c8ba4d56c6de/receipt.json'. Both prove drained process ownership, absent exact
containers/volumes, removed owned uploads and exact marker restoration. No installed database, activation,
deployment, runtime benchmark or hosted CI-duration verdict is claimed. The 10–20 minute hosted goal is unmeasured;
the serial local CI-tier Vitest result alone is 31 minutes.

Process deviations remain visible. Initial focused commands launched before their admission metadata was valid;
the metadata was corrected without backdating or resetting the clock. The eight-minute focused controller
interrupted cold routing collection without a verdict; the later admitted CI run supplies the actual passing
routing result. A MySQL prerequisite ownership guard was added to the private controller after final admission,
without changing application sources or the two admitted task commands. Unreserved source triage/review was also
requested and partly performed after the interactive cutoff; root stopped it. These events do not establish policy
compliance or repair acceptance. Earlier interrupted reports are preserved, and no failed final case was rerun.

## Independent current-source review — 7 November 2026

This review assesses commit 895bc53 and the identical captured working source (917 file identities), not the
previous reports' evidence union. Root and three fresh nonauthors reconstructed the narrow authority and inspected
permission semantics, persistence/migrations and live adoption. Current P0–P3 acceptance is withheld at the UUID
admission and live malformed-route boundaries; earlier blanket readiness must not be carried forward. The new
engine remains dormant and P4–P11 absence is deliberate. This review authorizes no runtime repair or activation.

### Findings and repair order

1. **Medium: malformed Packing document IDs return 500.** The full built E2E case at
   'tests/e2e/frontend-api.spec.ts:103' expects 404 but received 500. Packing's shared flow reaches
   'getPackingSnapshotRoot', whose 'preparedRootReference' now throws for malformed UUIDs. Restore the existing
   document not-found behavior at the shared admission/read boundary while retaining strict internal UUID contracts.
   Inspect other adopters for the same propagation; preserve JSON error contracts, privacy and valid case aliases.
2. **High: Group/Link UUID boundaries are incomplete.** 'PermissionStorageService' uses normalized native equality
   for Group/Link lookup; its secret-token reader neither validates UUID syntax nor verifies the selected identity.
   The owned real-database probe confirms accented/padded IDs return the real token on CI text, while both supplied
   cases miss uppercase physical Group/Link rows on binary text. No live token-delivery caller was found. Reuse
   existing UUID validation/value comparison and retain the selected physical key for writes. Cover token reads,
   Group/Link mutations and Group policy writes; do not impose collation, rewrite IDs or add namespace scans.
3. **High: broad acceptance remains incomplete.** The full Vitest run has 19 timeout failures and three setup-hook
   failures blocking 56 cases. Attribute imports, SSR preparation, SQL and cleanup versus behavior using existing
   logs and the repository's toolchain baseline before correcting the responsible owner. Preserve ordinary budgets
   and all security, privacy, conflict and no-replay assertions. These failures do not prove a particular root cause.
4. **Medium: the full local test sequence builds too late.** 'package.json' runs Vitest before building, although
   Profile HTTP integration imports installed SSR modules. Build once before Vitest and document standalone
   integration prerequisites. Check a clean output tree and current-source build identity without repeating passed
   suites merely for reassurance.
5. **Advisory: reconcile current status.** This section supersedes the earlier blanket answers below. The stale
   CHECK-discovery pending sentence is reconciled; earlier failed checks, amendments and withdrawals remain history.

Correct the independently scoped runtime defects and test ordering before fresh nonauthor/root acceptance. Then
verify affected real callers and adverse UUID cases on guarded MySQL and MariaDB, resolve the failed/blocked
workflows, and use one justified final broad batch. Complete supplementary tooling evidence through a separately
bounded continuation; its interrupted result supplies no pass. P4 preparation can use the retained design, but its
activation still requires the existing guarded operations/conflict flow and P9 consequence assessment. No design
exception or later activation is approved by this plan.

### Fresh execution and limits

| Check | Actual result |
|---|---|
| Production build; strict test declarations; full development checker; whitespace | Passed. |
| Complete Vitest discovery | 4,062 cases: 3,987 passed, 19 timed out, 56 blocked/pending after setup failures. Three separate 30-second hooks failed. The run completed 12:17:43–13:38:15 UTC. |
| Complete client-browser suite | 151 passed; no skipped/flaky cases or retries. |
| Complete authenticated built E2E | 263 passed, one failed (malformed Packing ID: 500 versus 404); no skips/retries. |
| Disabled-authentication built configuration | One passed. |
| Actual source-browser integration | Three passed. |
| Causal UUID probe | Valid-token control passed; all six adverse/case-equivalence observations failed the required contract. Encodings/FKs restored before datasource closure. |
| Supplementary five-file Node tooling invocation | Interrupted by root's erroneous 15-minute outer controller; no complete verdict. Not retried. |
| Documentation advisory | One baseline fingerprint finding; Help report clean. Nonblocking. |

The original run identity is 'permission-independent-review-20261107T114542Z', planning start 11:45:42 UTC,
interactive cutoff 11:55:42, execution stop 14:25:42 and cleanup stop 14:27:42. Passing checks were not repeated.
An arbitrary tooling cutoff and a separate 30-second Docker setup cutoff were controller mistakes, not test
assertion failures. Already planned unrun phases continued after positive ownership/cleanup review, retaining the
original clock and current build. The first complete Vitest run was allowed to finish after about 80 minutes;
there was no application repair/retest loop. Reports preserve each failed/interrupted setup separately.

Final receipt 'artifacts/permission-owned-e2e-d322cbc4570e4c2c/receipt.json' proves zero managed descendants, exact
container/volume retirement, owned upload removal and exact stop-marker restoration at 13:56:25 UTC. Earlier
receipts remain alongside it. Local Node is 24.13.0 versus CI's 24.15.0; fresh execution used MariaDB 10.11.14,
including explicit textual encodings in the probe. No fresh complete MySQL run, installed database, benchmark,
deployment or cutover is claimed. Earlier both-engine evidence keeps its original scope. The current Development
Policy already states that the interactive limit prevents costly loops and permits investigated long execution;
this review introduced no policy exception or amendment.

### Current answers to the eight saved criteria

1. No complete P0–P3 acceptance: the UUID gaps and live 404 regression remain. Later-phase absence is intentional.
2. The examined core is coherent, but the defects and failing broad run prevent correctness/quality acceptance.
3. Existing catalogue, resolution, identity, settings, jobs, migration and DBAL owners are substantially reused.
4. Full engineering checks passed; no prohibited runtime raw SQL was found in examined owners. Universal compliance
   is not established by that scan, and this review's controller mistakes are explicitly retained above.
5. Resolver/cache/storage/lifecycle responsibilities remain separate; the identified identity admission gaps need repair.
6. Examined physical/semantic choices match narrow recorded approvals; the gaps are violations to correct, not approved
   exceptions. Historical conversations unavailable here were not independently authenticated.
7. Permanent allocation, variable vectors and preserved migration identities support maintenance; their tests and
   current-status owners must stay reliable. This is not a five-year guarantee.
8. No: demonstrated defects and incomplete verification prevent a weakness-free or next-phase-ready verdict.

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
or error-as-absence fallback is added. Subsequent scoped execution of its four adverse cases is recorded in the verification table below; the independent review above owns current acceptance.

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
