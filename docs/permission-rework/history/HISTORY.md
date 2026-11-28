# Consolidated permission rework history

<!--
documentation-metadata
audience: maintainers investigating prior decisions, defects and verification
owner: permission rework maintainers
status: historical
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: retained decisions and source reviews, V6 through V8, full frontend verification and browser timing evidence
source-anchors: docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/HANDOVER_AUDIT.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; docs/permission-rework/IMPLEMENTATION_PLAN.md
next-review: material-new-history-or-correction
-->

This is the single consolidated evidence record for the permission rework. Current rules belong in the
[profile](../PROFILE.md), planned actions in the [plan](../IMPLEMENTATION_PLAN.md), technical requirements in the
[concept](../SURVEYOR_PERMISSION_CONCEPT.md) and [phase contracts](../FUTURE_PHASE_CONTRACTS.md), and actual decision
scope in [authorization](../AUTHORIZATION.md). Historical execution and review do not grant implementation authority.
The current repair request rejects earlier blanket compliance claims; nothing here restores them.

## 28 November V8 Chromium closeout

The approved seventh invocation passed the same My commitments Chromium client case in 14.6 seconds, 15.9
seconds overall. The optional in-test screenshots were off to match the full runner. The case kept its
30-second timeout and verified less than five pixels of movement while the refresh response was held and
after its publication. The native report is under `artifacts/frontend-commitments-review/final/v8/`.
The maintainer declined another full batch. The last full application verdict remains failed.

## 28 November V7 viewport diagnosis and further full verification

A native Chromium comparison served the same production bundle with and without its By event viewport
correction. A larger preceding group moved the same open, focused invoice down 180 pixels with the correction
disabled. With the correction active, it stayed at the same viewport position. Trusted wheel input during the
update moved the viewport 117 pixels and canceled the scripted adjustment. The approved sixth exact V7 case
then passed in 16.8 seconds overall, using the byte-identical case from the preceding full failure and its
original under-5-pixel assertion. See `artifacts/frontend-closeout-full/anchor-native-ab/` and
`artifacts/frontend-commitments-review/final/v7/`.

The further approved full batch ran for 1,953,723 ms of active command time. It passed 2,184 database-free
tests, 1,193 cases in the three MariaDB integration lanes, all 167 built-app browser cases, the source-browser
suite, and 74 MySQL compatibility cases. The Chromium client suite passed 73 of 74. The same named case was
the sole failure, measuring an upward shift of 119 pixels. A controller seal interrupted the transition to
MySQL when two IDE metadata files changed. After independent verification of identical application, test,
and build inputs, the originally declared MySQL phase ran once on its separate disposable fixture. Both
fixtures drained and were removed. The controller and native verdicts are in `artifacts/frontend-closeout-v7-full/`.

The second native diagnostic observed upward movement of 29 and 48 pixels from the desktop-to-mobile and
programmatic scroll setup before the held response reached the component. The presenter retained the actual
pre-publication position in both measurements. Replacing compact spans with ordinary single-column rows in
the diagnostic reduced the setup movement without eliminating it. The historical 119-pixel result lacked a
pre-publication position. The fixture now waits for stable geometry before issuing Refresh, checks the position
while the response is still held, and retains the original tolerance and assertions after delivery. Its next
exact invocation and the full verdict on the revised fixture were unverified at that point. The timing measurements are
in `artifacts/frontend-closeout-v7-full/anchor-timing/`.

## 28 November additional full frontend closeout verification

The frozen MariaDB and prepared MySQL batch finished in 1,985,008 ms of active execution, and both disposable
fixtures drained and were removed. The isolated MariaDB runner passed the build, test contracts, all three database
integration lanes, and the documentation advisory. The original overall application verdict failed. Its failures were
nine database-free cases, eight built application browser cases (159 of 167 passed), one source browser case,
and one built Chromium client case. The separate prepared MySQL phase passed all 74 cases in nine files.

All 18 exact fixture failures passed targeted reruns, with the original timeout and the original journey checks
for draft retention, native form ownership, and the lifecycle action locks during a Permission links read.
The built Chromium client case found a 51-pixel viewport shift after a By event refresh despite preserving the
focused Invoice and its open details. A targeted fix preserves the visible anchor through the update and yields to
reader scrolling. The mounted regression passed, including a simultaneous reflow and scroll, with native Chromium
verification of the corrected anchor still pending. The original batch receipts and focused logs are in
`artifacts/frontend-closeout-full/`.

## 28 November Settings Chromium closeout

The approved fifth execution passed the single Settings Chromium case with its existing timeout. The run
confirmed the all-action access result, visible Keep and Discard controls, retained Link choices, pending creation,
and returning from review to the same unsaved draft. The report and nine state screenshots are under
`artifacts/frontend-commitments-review/final/v6/`.

## 28 November final frontend follow-up

V3 passed the approved fifth My commitments Chromium run. It verified Schedule on entry, named Event and
Finance grouping, the shared filters and pagination, and that the reading position, focus, and expanded invoice
survive a same-page refresh that adds content above the invoice. The new mounted and database fixtures prove
that a cursor for a partly paged resource is retired if it leaves its admitted Event.

V4 completed in 128,933 ms. It passed all three Packing cases, 91 of 93 mounted cases, 42 of 43 MariaDB cases,
and 41 of 43 MySQL cases. Both contribution specs passed. The remaining cases failed on older fixture assertions
for the grouped Link markup and the qualified explicit Deny marker, plus a MySQL readback issued by the audience
test's own fixture insertion. Each affected case passed its targeted rerun after the fixture was corrected.

V5 reached the compact all-action result and the retained Link draft. It stopped on an assertion that used the
pre-draft accessible name of the Create link button. The corrected fixture uses the name with its Draft badge.
Separate focused Chromium cases passed for mobile Draft changes navigation and for receiving, reviewing and
applying a Link, including recovering after an unconfirmed response. The complete corrected Settings journey
still has no browser verdict. Current evidence is under `artifacts/frontend-commitments-review/final/`.

## 27 November frontend V2 follow-up

The approved fourth My commitments Chromium attempt exercised the archive filter, grouped paging, packed cards
at three widths, and focus and viewport stability through a changed background response. It stopped in the
Finance view, where the share and invoice both contained the same pool description. The grouped card now owns
the common pool facts. The final review also restored the maintainer's closed-by-default instruction. The same
mounted Overview case now verifies that reads begin on opening, including after a Profile change, and retains its
earlier focused attempt history. The corrected browser case has not run.

The second focused Settings Chromium attempt passed. The third showed the compact Delete result with its personal
setting source, then failed because its assertion expected the wording to be the only text in the result. The
fixture now checks the complete result and still covers keeping or discarding a draft and returning from review.
The focused mounted Link case passed for keeping the draft, reopening with the saved choices, and discarding it.
The revised phone footer and corrected browser case have not run together to completion.

Focused MariaDB cases passed for personal placement and unscheduled paging, Finance inclusion and Event grouping,
and exact registration changes and cancellation. The registration fixture exercised more than one saved row and
verified the row selected by the actual writer. The third mounted review attempt reached and passed the new loss,
preserved cancellation and date assertions, then stopped at assertions for the previous Finance text structure.
The mounted fixture now checks the actual terms, values and status elements. Reports are under
`artifacts/frontend-commitments-review/v2/` and `artifacts/frontend-commitments-review/refinement/`.

## 27 November frontend V1 follow-up

The approved V1 batch ran for 102,037 ms. All 90 mounted cases and the Chromium Entity Settings case passed.
The Chromium Commitments case stopped on an assertion that expected a status element inside an empty managed
collection. The assertion now checks that no match count is shown. The case had already used its three focused
attempts, so the corrected browser case still has no verdict.

MariaDB and MySQL each passed 12 of 13 retained-contribution cases in V1. The link-only Event case expected
an absent Event context where the native Overview contract returns null. After correcting that assertion, the
same case passed independently on both engines. The focused Personal Delete review also passed on both engines,
and the mixed named, Group and audience review passed on MariaDB. V1 results are under
`artifacts/frontend-commitments-review/v1/`. The disposable database fixtures were removed after their runs.

## 27 November independent production-readiness repair verification

The approved R11 integrated batch passed on the working-tree snapshot sealed against base `7e20a31`,
with source fingerprint `a75121d8fa158a240b6ee5e69a926a52f01f4528089e6247ece99cdb60871b20`.
The isolated MariaDB run passed build, test contracts, 3,367 Vitest cases, 69 client Chromium cases,
167 built Chromium cases, the disabled-authentication and source-browser cases, tooling, and advisory checks.
It verified the previously failing populated migration and Packing Delete cases, the current R7–R9 migration
recovery cases, and R10 in the mounted API and built browser.

Prepared MySQL 8.0.46 passed all 74 selected cases, including 22 in the conversion preflight file. It started
after the MariaDB fixture drained and was removed. The MySQL fixture and its private DDL manifest were also
removed. The source and build checks held through the two native results. Combined native workload time was
1,937,604 ms, with 1,674,755 ms on MariaDB and 262,849 ms on MySQL. The R11 source seal, lifecycle and
native evidence are under `artifacts/permission-repair-20261127/r11-*`. Earlier failed verdicts are retained.
Release acceptance, publication and installed execution retain separate authority.

R8 fresh setup passed on disposable MariaDB 10.11 at the first-table, last-table and post-trigger interruption
points. Final MySQL 8.0.46 verification also covered nondefault metadata display, restoration before DDL,
and unchanged refusal for a different column type or collation and for populated tables. The first MySQL
invocation failed on an invalid `ORDER BY` in the fixture's `SHOW SESSION VARIABLES`. The corrected case passed.
The final comparison was additionally checked against all 37 frozen MySQL tables on a separate disposable
schema. The initial MariaDB verdict predates the expanded display-settings witness.

R9 passed native reversion on both disposable engines. A retry after the physical drop removed the sole
baseline history entry. The case also verified refusal for a surviving baseline table or stored procedure.
R10 passed the mounted API case for cookie-free admission, field filtering, denied and unrelated registrations,
and rejection of a Session changed before the held read. Built Chromium used the real Inspect action and
rendered the selected registration without a Session cookie. All of these fixtures drained and were removed.
Receipts are under `artifacts/permission-repair-20261127/r8-r10-mariadb/` and `r8-mysql-attempt-*` and
`r9-mysql-attempt-*` in that same repair directory. These results are focused evidence. The current source's
complete integrated batch and installed execution retain their separate scope.

R7 established operator-input-free UUID conversion for the registered baseline. The exact populated
recovery case passed on disposable MariaDB and MySQL after interruptions at foreign-key removal, column
alteration, data backfill, foreign-key restoration, and ledger insertion. A separate case on both
engines verified read-only refusal for a missing predecessor table, missing Activity trigger, and an
unknown incoming UUID foreign key. Focused results are retained under `artifacts/permission-repair-20261127/r7-*`.

The confirmed local MariaDB 10.4 `tmp` schema passed the read-only UUID admission check. The ordinary
migration command then completed UUID storage, Permission Link confirmation and permission conversion
with both manual input variables unset. Native status showed all seven migrations applied.

The approved R3 batch sealed the Profile-optional Delete candidate. Build, type contracts and tooling
passed. MariaDB recorded 3,361 Vitest passes and one failure. Built Chromium recorded 165 passes and
one failure. Prepared MySQL recorded 69 passes and one failure. The populated baseline witness on
both engines stopped at a fixture insert that supplied a relation ID without the owning Profile relation.
The built Packing witness completed Delete and then used an obsolete Session context for its final
absence assertion. The built Event hosted and cascading Delete witness, stale Session check, and native
Participant reversal witnesses passed. Both R3 fixtures drained and were removed. The batch consumed
1,828,453 ms of broad execution. See `artifacts/permission-repair-20261127/r3-result.json`.

The post-R3 corrections change only the test fixture writes and request context. The exact built Packing case
passed on a disposable MariaDB fixture and confirmed a strict 404 after the public deletion. Its fixture drained
and was removed. See `artifacts/permission-repair-20261127/r3-packing-focus-result.json`.

The two approved R4 invocations passed the corrected populated baseline round trip, in 8.846 seconds
on disposable MariaDB 10.11 and 17.622 seconds on prepared MySQL 8.0.46. Both native results report one
selected case and zero failures. Both fixtures drained and were removed. The complete upgrade, native
reversal, schema parity and permission assertions passed. The R3 production source and API contracts
match the source used for the focused corrections. The original R3 verdict is retained. R4 receipts are
under `artifacts/permission-repair-20261127/r4-mariadb/` and `artifacts/permission-repair-20261127/r4-populated-mysql-result.json`.

The integrated repair batch used a sealed worktree based on `a6ffff3`. Build, test contracts, application
tooling and all 165 built Chromium cases passed. MariaDB had 3,358 passing Vitest cases and one failure.
Prepared MySQL had 68 passing cases and one failure. Both engines stopped the populated upgrade witness
at fixture insertion because the new Event had no allocated UUID. The distinct fresh operator-command
witness passed. Both disposable fixtures drained and were removed. The batch consumed 1,842,671 ms of
broad execution. Its failed verdict and source seal are in
`artifacts/permission-repair-20261127/integrated-result.json`.

Independent review then confirmed that the predecessor's child Participant audience included the Event
owner independently of registration. The follow-up preserves those policy headers and their tracking
while clearing the unsafe masks. It also supplies the required UUIDs for the populated witness. The
new exact native reversal case passed on disposable MySQL and MariaDB and both fixtures were removed.
The focused receipts are retained under `artifacts/permission-review-7a6633d/focused-participant-reversal-*`.
The earlier integrated verdict applies to its recorded source. Final integrated verification remains outstanding.

## V9 integrated verification

The approved post-K1 batch passed in 1,720,476 ms, with 1,695,917 ms of broad execution. Isolated MariaDB
passed 3,357 Vitest cases, 69 client Chromium cases and all 165 built Chromium cases. All thirteen required
witnesses passed, including B1, K1 and both native migration round trips. Build, test prerequisites, the
authentication-disabled and source-browser checks, required tooling and advisory checks completed successfully.

Prepared MySQL 8.0.46 passed all 69 selected cases and seven required migration witnesses after the MariaDB
fixture was removed. Both databases drained and were removed. Temporary settings and the MySQL manifest were
removed. V9 consumed its one approved batch. The result and lifecycle are under
`artifacts/permission-review-7a6633d/v9-reconciliation-*`. Installed execution was outside this batch.

## K1 German Settings keyboard test

The existing case now waits for Close readiness before checking keyboard order and focus wrapping. Its exact
built Chromium invocation passed in 15.561 seconds on disposable MariaDB. The native report confirms one case
and the fixture receipt confirms removal. The earlier V8 failure remains recorded below.

## V8 integrated verification

The approved post-B1 batch finished in 1,767,376 ms, with 1,741,649 ms of broad execution. MariaDB passed all
3,357 Vitest cases and all twelve required witnesses, including the exact B1 Chromium case. The built Chromium
suite passed 164 of 165 cases. The separate German Settings keyboard case failed its initial Close focus
assertion. It had no wait for Close readiness. Prepared MySQL 8.0.46 passed all 69 selected cases and all seven
required witnesses. Both databases drained and were removed along with temporary settings and the MySQL
manifest. The integrated verdict remains failed. See `artifacts/permission-review-7a6633d/v8-reconciliation-result.json`.

## Settings Close guard repair

B1 connects both Settings Close controls to the existing local departure guard. The exact built Chromium case
passed on its second focused attempt in 24.638 seconds. It held the genuine Event Permission Links response,
observed both Close buttons disabled, then released the response and verified dismissal on one click and
successful navigation. Frontend build, test typechecking and scoped development checks passed. The disposable
MariaDB fixture was removed. The focused result is linked in the attempt ledger. The earlier full V7 verdict
remains recorded separately.

## 27 November best-effort native reversal and V7 verification

The maintainer rejected migration-owned rollback history and populated-data refusals. Every active migration now
has a native reverse operation. The two existing forward witnesses also revert every ledger entry after application
writes, without repeating forward setup in new cases. The adopted sequence verifies predecessor schema and retained
ledger records, business rows, new Session and recommendation rows, invoice proof paths, and representable grants.
Fresh setup reverses its application schema and leaves TypeORM's native tracking table.

The approved V7 batch finished in 1,884,049 ms, with 1,858,758 ms of broad execution. MariaDB passed all 3,357
Vitest cases and all eleven migration witnesses. Built Chromium passed 164 of 165. In the mobile Overview case,
the Event Settings dialog remained open after Close and intercepted the Administration link until the test timed out.
Prepared MySQL 8.0.46 passed all 69 selected cases, including seven migration witnesses. Both databases and the
temporary settings and MySQL manifest were removed. The result is under
`artifacts/permission-review-7a6633d/v7-reconciliation-result.json`.

The exact Chromium case was then run once on a separate disposable MariaDB fixture using the retained build. The
Drivers Settings dialog remained open at the case's later Overview return assertion. The trace records an enabled
Close click beside a Permission Links read. The exact case failed and the fixture was removed. The native report and
trace are under `artifacts/permission-review-7a6633d/v7-focused/`. The application-wide V7 verdict remains failed.

## 27 November baseline identity and engine admission

The approved first migration now uses the native identity `EstablishBaseline1790985600001`. It checks server
support and effective restrictions for explicit InnoDB creation before either adopting the baseline ledger or
creating application tables. The frozen table and trigger definitions and genuine installed ledger identities
are unchanged. The migration and independent fixtures use baseline terminology. Historical source commits and
native receipts retain their evidence identities.

Two focused cases passed on disposable MySQL 8.0.46. The engine case simulated unavailable, forbidden and
substituted InnoDB and verified acceptance of an alternate server default through real server metadata. The
reversal case exercised the renamed migration through native TypeORM, including empty setup reversal and
adoption with genuine ledger preservation. Both fixtures drained and were removed. The focused ledger links
the new test names to their prior attempts. No new full run or installed execution took place.

## 27 November shared schema cleanup and V6 verification

R3–R5 removed nine unused migration utility functions. Independent source review confirmed that every retained
function body was unchanged and that no callers of the removed functions remain. Scoped TypeScript, development
diagnostics and whitespace checks passed.

The single approved additional batch passed in 1,639,369 ms end to end, with 1,615,758 ms of broad execution.
The isolated MariaDB command passed in 1,462,611 ms. Build, test contracts, 3,356 Vitest cases, 69 client Chromium
cases, 165 built Chromium cases, the authentication-disabled case and all three source-browser cases passed.
Required tooling and advisory checks passed. The three additional migration checks covered Activity quota and SQL
trigger enforcement and generated-column metadata cleanup on rollback.

Prepared MySQL 8.0.46 ran after MariaDB fixture removal and passed 69 selected cases in 153,147 ms. Both engines
passed the six named migration cases, including empty setup, upgrade from the populated baseline, existing column-position
preservation and isolated native baseline reversal. Both containers drained and were removed. The private MySQL
DDL manifest and temporary settings were removed. Admission, native reports and cleanup evidence are referenced
by `artifacts/permission-review-7a6633d/v6-reconciliation-result.json` and its adjacent lifecycle record. Hosted
verification and installed execution were outside this batch.

Independent review found that the isolated baseline reversal test bypasses the unconditional `down` refusals
of permission conversion and UUID canonicalization. The full empty setup cannot currently be reverted through
those two steps. The populated upgrade continues to require the paired backup procedure for rollback during
the stopped-writer window because its original permission rows and UUID spelling cannot be derived from the
converted schema.

## 27 November unused owner migration reference tools

R2 removed the retired reference preparation and application path and its exclusive declarations. The active
foreign-key equality, orphan and name checks retained their original implementations. Independent review
confirmed that the physical column reader retained its validation. Server and test typechecking, registry
generation, the registry test and the scoped development check passed. No database cases ran.

## 27 November retired migration test coverage

The maintainer approved R1 after the earlier coverage refusal. The two dedicated historical owner migration
specs were retired. Mixed specs retained the applicable application, physical schema and active migration
checks, and the two Activity fixtures use the baseline trigger. Test typechecking passed, the full runner
inventory listed 211 files, and Vitest collected 989 integration cases across 68 files. Collection executed
no database test cases.

## 27 November migration companions and P1 verification

The maintainer approved same-stem private companion directories and top-level migration discovery. The
baseline's schema payload was restored byte for byte to its owning directory. The native registry retains the
same seven identities. Twenty-two released migration implementations were removed from the current source tree.
Automatic approval review refused the proposed retirement of two historical test suites and refused restoring
the removed sources. Remaining references from historical tests require a separate coverage disposition.

The approved fourth focused P1 invocation passed on MySQL 8.0.46 in 6.219 seconds of case time. It exercised
receiving layout and value preservation, metadata refusal and interruption before predecessor retirement.
The owned container and private manifest were removed. The three earlier attempts and former title remain
in the focused ledger. Native results are under
`artifacts/permission-review-7a6633d/focused-p1-preserved-layout-mysql-attempt-4*`.

## 26 November V5 integrated static baseline verification

The approved batch for the reviewed static baseline sequence passed in 1,802,204 ms end to end, using
1,777,599 ms of broad execution. MariaDB native execution took 1,589,709 ms. It passed 3,429 Vitest cases,
69 client-browser cases, 165 built Chromium cases, disabled authentication and source-browser coverage.
The build, test contracts, required tooling and advisory checks passed.

Prepared MySQL 8.0.46 passed 71 cases in 187,890 ms after MariaDB fixture cleanup. Both engines passed all
five named migration witnesses, including empty setup, upgrade from the populated baseline and native baseline reversal.
Both owned containers drained and were removed, along with the private MySQL DDL manifest and temporary settings.
The admission, native report references and cleanup receipts are under
`artifacts/permission-review-7a6633d/v5-reconciliation-*`. MySQL 8.4 execution and installed activation were outside
this disposable batch.

## 26 November completed baseline

The maintainer supplied the MySQL 8.4 structure and all 22 native release records and approved one static
TypeORM sequence. The fresh baseline uses utf8mb4 and the shipped required stay reference, foreign keys and
trigger. The installed-shaped route keeps its original records and existing table defaults. The empty UUID
conversion checks that every participating source table has no rows before it can proceed without recovery inputs.

The settings-aware command created the fresh schema on disposable MariaDB 10.11.14. Native TypeORM also
created it on MySQL 8.0.46 and round-tripped a four-byte character. Both completed seven migrations with
zero pending on repeat. The MySQL export rehearsal used the supplied structure and ledger with independently
seeded rows. It preserved the 22 original records, the stay reference and existing encoding, backfilled invoice
proof ownership and verified legacy conversion and the approved Activity Profile default. The first two rehearsal
attempts stopped at fixture trigger installation and an incomplete expected permission set respectively. The
corrected rehearsal passed and the owned fixtures and temporary files were removed.

The new focused MySQL case exercised native baseline rollback on empty fresh setup and on the adopted release
fixture. It passed on its first attempt, including refusal with retained rows, preserving the released schema
and records on adoption reversal, and fixture cleanup. The native receipt for the focused MySQL baseline reversal
is retained under `artifacts/permission-review-7a6633d/`. These checks used disposable
databases. The earlier V4 batch predates this sequence.

## 26 November reconciliation baseline

The independent audit used source `7a6633d` and consumed its one approved broad batch. The guarded MariaDB all-runner
and separate MySQL compatibility stage completed naturally. Vitest passed 3,416 cases and timed out in 11. The built
Chromium stage passed 164 of 165, and the client, source and disabled-authentication stages passed. MySQL passed all
68 selected cases in 351,315 ms. The batch took 5,784,635 ms, including setup and cleanup. Both disposable database
containers and the private MySQL DDL manifest were removed. The native reports and cleanup receipt are under
`artifacts/permission-review-7a6633d/` and retain the audit source and registry identities.

The serialized integration phase took 51 minutes 21 seconds on this workstation. The captured file durations
attribute about 30 minutes to the permissions group, including about 15 minutes in its legacy Profile migration
file. Built Chromium took 23 minutes and executable tooling took 25 minutes. These local stage timings identify
workload costs. They do not establish the hosted critical path or the effect of the later shard changes.

The replacement binary Event cohort passed its single MariaDB case in 6.224 seconds. The last local invocation
took 1,167.10 seconds, with Vitest attributing 99% to transforms. The native report records one case and retains the
focused attempt against both former semantic identities. The wrapper’s stricter watch flag remains false. All 43
Windows notifications match post-exit source reads, the before/after hashes match, and none of the notified paths
had a write during the run. The case file had no notification. The owned database and private Vite cache were removed.

The prior populated upgrade and synchronization results used a synthetic predecessor built from current metadata.
The maintainer confirmed the deliberate Guest migration removal and subsequently chose the post-Guest starting point.
The released `v0.2.0-rc.6` TypeORM data source produced the predecessor schema with one recorded migration on each
disposable engine. The MariaDB 10.11 capture produced native UUID columns, including the Guest key. The MySQL
8.0 capture produced text keys. This evidence derives from the pinned release source and does not describe manual
changes on an installed database.

The focused ordered upgrade stopped at `AddProfiles1785610467095` on both engines, after the recorded original
trigger and the next four migrations. MariaDB refused the native Guest reference. MySQL refused the known retiring
index on `drivers_assignments.user_id`. Neither failure was a test timeout and neither advanced to a later
migration. The fixture receipts and both focused attempts are retained under `artifacts/permission-review-7a6633d/`.

## 26 November R12P released installation rehearsal

The single approved serial MariaDB and MySQL rehearsal used commit `3590f85ffca4a933679f8393bf3d6bbbc3258650` and pinned TypeORM
1.1.0. The released `schema:sync` command completed on both engines. The released registry stopped during its own
`migration:run` on each engine. MariaDB 10.11.14 recorded four migrations before `AddItemOwners` attempted a
foreign key from `packing_items.guest_id` (`varchar(36)`) to `guests.id` (`uuid`) and received InnoDB errno 150.
MySQL 8.0.46 recorded five migrations before `AddProfiles` attempted to drop `unique_act_slot_role_map`, still
required by the foreign key from `activity_slot_role.item_id` to `activity_slots.id` (errno 1553).

The engine fixtures drained and all four containers were removed. The rehearsal never entered the populated
upgrade, UUID conversion, current schema comparison or retry. The refusals describe the released sync-then-migrate
route. No installation matching the baseline was examined. The native results and cleanup receipts from rehearsal
`23ca0870de173226` are in `artifacts/permission-review-7a6633d/`. V1 remained unstarted.

The maintainer rejected R12I and clarified that the forward proof starts at the baseline with the earlier
migrations outside its scope. Neither refusal establishes whether the later migrations work from the baseline.

The captured baseline recommendation table ends with tracking timestamps on both engines. The later pairing
migration appends two fields, whereas the entity places both between `is_manual` and `is_hidden`. No subsequent
migration repositions them. This source inspection establishes an expected physical schema difference. No new
rehearsal or migration edit occurred. The pairing migration first appears in `a28dfe3`, after the latest published
[v0.2.3 release](https://github.com/JulianiusM/Surveyor/releases/tag/v0.2.3), and is absent from both release tags.

A4 corrected the conditional column positions and added a fresh-schema order assertion to the existing pairing
repeatability case. MariaDB 10.11.14 passed the exact case, its second retained focused attempt, in 312 ms of
case time and about 24 seconds of framework time. The disposable fixture drained and was removed. The native
result, admission and cleanup are under `artifacts/permission-review-7a6633d/focused-a4-activity-pairing-mariadb-*`.
The admission's inherited A3 task label names the wrapper's origin. Its exact test, command and source identify
the A4 pairing case.

## 26 November R12C checkpoint rehearsal

The approved disposable run began at the populated frozen baseline schema and installed its Activity capacity
trigger as fixture DDL. MariaDB 10.11.14 and MySQL 8.0.46 each restored and matched their disposable backup,
then applied the six later migrations in native order from an empty ledger. No older migration ran.
Both native repeats reported zero pending migrations and preserved the full schema, rows, ledger and UUID
manifest. The subsequent checks found no retained-row differences and passed the policy conversion, default
and invoice proof backfill, Activity capacity trigger and four role cascades.

The exact DDL witness returned failure on both engines. All 43 application tables are present. The same
16 tables list 33 ordinary nonunique foreign-key supporting indexes in a different order. The complete index
definitions, ordered columns and constraints, and application encodings match. The old order is still present
in the preconversion manifest. The reordered definitions follow the UUID migration's foreign-key restoration
order. The raw verdict stays recorded. This rehearsal does not describe an installed database or consume V1.

Both engine fixtures and the native and replayable backup bytes were removed after drainage. Execution took
about 9 minutes 31 seconds including fixture setup and cleanup. The native verdict, separate diagnostic and
lifecycle are in `artifacts/permission-review-7a6633d/r12c-rehearsal-b1c7e87c5af655b5/`.

R12E rechecked the saved snapshots on both engines. All 43 application tables met the approved comparison:
each complete eligible backing index declaration and its multiplicity matched, and all other clauses retained
their exact positions. It also rechecked backup equality, six genuine records, the unchanged rerun and the data
and behavior receipts. The separate `r12e-adjudication.json` records both results and input hashes. The original
witness failures remain intact. No schema command or new database execution was needed for this comparison.

The existing populated-upgrade case now uses two physical baseline fixture variants built from the captured
schema and trigger. They create 37 tables in foreign-key dependency order, use an empty ledger and the native
post-release sequence, and keep the independent current-sync oracle. The fixtures preserve the exact released
trigger SQL; MySQL uses the verified inherited collation rendering. Hosted integration now selects and verifies
the same schema defaults as the local runners. The previous rc.6 case title and its replacement refer to the same
two retained focused attempts. The standing case has not run again. The exact DDL assertion still reports the
known declaration-order difference until its prospective comparison contract is resolved.

R12G then applied the index-listing rule only in the populated baseline case. The existing exact conversion test
kept its original comparison, and the corrected case reports the raw index lines. On MySQL 8.0.46 the exact
focused case passed in 20.068 seconds on attempt three. The former title's two rc.6 failures retain the same
attempt identity. The framework reported one passed case and 22 out-of-selection cases. The fixture drained,
and its container and scoped DDL manifest were removed. The focused fixture itself showed no index-order moves.
An offline exercise of the actual comparison on both retained R12C snapshots accepted the 33 reported moves
and rejected deliberately changed columns, indexes and foreign keys. The native and cleanup receipts for the focused
R12G MySQL check are under `artifacts/permission-review-7a6633d/`.

## 26 November V1 prerequisite failure and ordinary repair

The reviewed, sealed V1 batch started the complete MariaDB runner. The client build refused the new shared
permission draft recipe module because its exact path was missing from the explicit browser inventory. The
native verdict was `prerequisite-failed` after 264,896 ms of broad execution. No application tests or MySQL
stage started. The guarded MariaDB fixture drained and was removed, along with the empty settings file.
The complete batch took 321,272 ms. The original plan, lifecycle and result are under
`artifacts/permission-review-7a6633d/v1-reconciliation-*`. The single V1 start is consumed.

The correction adds only the recipe module to the browser inventory. Its sole runtime dependency was already
admitted. Direct boundary checks admitted the recipe and rejected private server and SSR sources. A1's live API
and architecture descriptions now reflect the approved Read-first rule. The development checker also identified
a test-only inline contract. Moving it to its existing declaration owner preserved byte-identical emitted test
JavaScript. The `r12g-type-only-equivalence.json` receipt binds both source versions to the existing focused proof.
The corrected full build and test contracts passed in 355,204 ms as ordinary work. No new broad batch started.

The E2E initializer now clears its selected schema once. Previously `synchronize(true)` cleared it again
after the explicit reset. A native disposable MariaDB setup removed an obsolete saved table, built the
current schema, seeded one login User/Profile and created no migration history. The fixture drained and
was removed. The current isolated all runner already builds and generates once. Previous isolated times
and per-stage observations are planning evidence only. Keep the unsealed V1 draft and admit the existing
approved batch only after the maintained comparison is resolved.

## 26 November V2 verification and targeted reconciliation

The approved frozen V2 batch completed with both native reports. Build and test contracts passed in 254,850 ms
and 102,396 ms. The complete MariaDB command took 3,085,267 ms. Vitest passed 3,400 of 3,427 cases, with 18
five-second timeouts and nine failed assertions. Client Chromium passed 69 of 69, built Chromium passed 164 of
165, disabled authentication passed one of one, and source Chromium passed three of three. Executable tooling
passed and all three documentation advisory summaries were clean.

Prepared MySQL passed 68 of 69 cases in 281,234 ms of native execution. Both engines passed the upgrade from the
populated baseline, the authored fresh-sync path and predecessor conversion. The same receiving-column interruption
case failed on both engines: its expected DDL kept the fixture's table-level `AUTO_INCREMENT` counter, while
the result removed that counter. The schema lines otherwise agreed. Both database containers drained and were
removed, along with the private DDL manifest and settings file. Complete V2 elapsed time was 3,416,550 ms.
The lifecycle and native reports are referenced by `artifacts/permission-review-7a6633d/v2-reconciliation-result.json`.

The frozen verification exposed stale Access control selectors, and Packing and inspection assertions that
predated ordinary Read admission. The scoped test corrections retain the actual review and Save requests and
their privacy and authorization assertions. The DDL comparison now excludes only the allocator on both sides.
Only the observed timeout cases received longer individual budgets, including individual rows of parameterized
tests. The corrected mounted Access recovery case passed in 428 ms. The keyboard case initially passed in
11.2 seconds in isolation and passed again after the test waited for the hidden Permission Links read to settle.
Both isolated browser fixtures were removed. The original broad browser failure remains in the V2 verdict.
The corrected Packing authorization witness passed its second focused attempt in 1,768 ms. The complete isolated
Vitest invocation took 1,182.8 seconds, with the native runner attributing 99 percent to transforms. Its fixture
drained and was removed.

The slowest integration lane took 1,669,046 ms and paired two permission storage files whose native file spans
were about 567 and 393 seconds. Measured file costs now inform the existing partitioner without changing case
selection. Using those costs to model the three lanes yields about 900 seconds each before fixed lane overhead.
Local built Chromium took 1,370,554 ms. Required tooling took 1,258,086 ms before the advisory and generation
tail. The revised runner reserves two of its four slots for the exact required tooling selection and releases
them before the advisory checks. The existing orchestration witness passed its third focused attempt, including
actual child overlap and drainage after a staged integration failure. The model and focused witness do not
establish the twenty-minute target. No hosted timing was measured on this candidate.

## 26 November V3 repair verification

Before the conditionally approved full run, eight separate exact cases passed with fresh native reports. These
covered the four remaining mounted Access failures, the two server Access cases, the revised Event creation and
duplication scenario, and the combined owner and participant Overview check. The earlier corrected mounted
recovery, Packing, and browser keyboard results remain in scope. The isolated test fixtures and runtimes drained
and were removed. The current focused receipts are under
`artifacts/permission-review-7a6633d/focused-before-v3/`.

The other sixteen deadline failures retained previously passing native case coverage and now have individually
verified budgets. The receiving-position case exhausted three earlier focused attempts. Instead of repeating it,
the verified comparison was applied to both actual V2 failure diffs. The counter-only mismatch disappeared on
both engines, and changed constraints, tracking defaults and column order still failed the comparison. Its
earlier native case passes and the V2 migration sentinel results remain separate evidence.

## 26 November V3 complete local verdict

The one admitted batch used the frozen candidate after all V2 repair dispositions were verified. It completed
in 3,304,182 ms and used 3,258,629 ms of broad execution. MariaDB native execution took 2,966,129 ms. All 28
previously failing MariaDB cases passed, including the browser keyboard case. Vitest passed 3,423 of 3,427.
The four other failures were framework deadlines in the Finance row-owner, Packing account baseline,
accent-expanded UUID and held orphan conversion cases. No application assertion failure was reported. Built
Chromium passed all 165, and client, disabled-login, source browser, required tooling and advisory checks passed.

Prepared MySQL passed all 69 selected cases in 292,500 ms. The receiving-column case, upgrade from the populated baseline,
fresh-sync preservation and predecessor retirement passed. Both owned containers drained and were removed, along
with the private MySQL DDL manifest and settings file. The native MySQL command was under five minutes. The
whole interval from MariaDB cleanup to MySQL cleanup took about 316 seconds, including handoff overhead.
The run result and lifecycle remain in `artifacts/permission-review-7a6633d/v3-reconciliation-*`. The original
qualification ledger is retained as `v3-qualification-focused-ledger.json` before later attempt accounting.

The slowest MariaDB integration partition took 1,114,189 ms, down from 1,669,046 ms in V2. Required tooling
took 634,319 ms, down from 1,258,086 ms. The built browser stage still took 1,382,236 ms, more than the
complete local target on its own. The complete batch improved by 112,368 ms. Hosted timing was unmeasured.

### Scoped repairs after V3

The Packing account and Guest cases passed their first exact attempts after creating the same private linked
state directly and reusing the owner Session. The account case took 4,310 ms under a 15-second deadline, and
the Guest case took 1,112 ms under its existing deadline. The held orphan writer passed its second exact
attempt in 3,857 ms. Its original O1 execution was restored to the attempt ledger before this launch.

The mounted Finance case passed its first exact attempt after its deadline change. Its isolated fixture emitted
repeated Vue reactive-component warnings. Supplying the actual component definition without reactive wrapping
removed those warnings while retaining the row-owner assertions. The exact repeat passed in 2,179 ms, down
from 3,163 ms in the first invocation. This pair does not establish a full-workload timing gain.

The accent-expanded UUID case now has a 60-second deadline, compared with 30 seconds at the V3 failure.
Source comparison recovered the identical pre-edit file when reverting only the deadline. The prior complete
run passed the same case, and three previously consumed focused attempts were retained. This repair has no
new native verdict. The five post-V3 focused lifecycles and reports are under `focused-after-v3/` in the same
artifact directory. All of their owned fixtures and runtimes were removed.

## 26 November migration-only implementation and verification

The migration-only continuation introduced a frozen first schema and an ordinary TypeORM command that selects it
for empty setup. The populated baseline route applies the six fixed transitions before it joins that schema. Later
migrations share the common sequence. The disposable browser setup used the same fresh migration path.

The focused MariaDB bootstrap passed. MySQL's first focused invocation loaded the new selector while its matching
checkpoint file had not yet been written. The next attempt reached the deliberate DDL interruption, then rejected
the native ledger's inherited collation rendering. The reviewed ledger comparison now accepts the observed
native forms on both engines. All three focused attempts and their removed fixtures remain in the attempt ledger.

The one additional complete run passed. MariaDB Vitest passed 3,428 cases, and built Chromium passed all 165.
The separate prepared MySQL stage passed all 70 selected cases. Both engines passed the upgrade from the populated baseline,
fresh bootstrap and resume, predecessor conversion and current schema preservation cases. The runner drained and
removed its disposable fixtures, MySQL DDL manifest and temporary settings. Total batch elapsed time was
1,938,665 ms. The reviewed receipt and native report identities are under
`artifacts/permission-review-7a6633d/v4-reconciliation-*`. No installed ledger or hosted run was examined.

## 26 November migration-only investigation

The first native migration installs a trigger on pre-existing Activity tables. No earlier registered definition
creates those tables. The released v0.2.3 tag at `9cbc4f7` contains 22 migration identities, with six later identities
in the current registry. That is a source-level suffix inventory. It does not identify the installed ledger or establish
physical compatibility. TypeORM 1.1.2 determines whether an entry is pending by name and sorts by timestamp, so adding
an older identity to a global registry can affect a database with later records. A real completed entry remains in the
native ledger. Mapping a historical state requires the physical schema and live data invariants as well as history.

The destination proved by R12C and R12E is the candidate for a new frozen initial-schema migration. For empty
setup, create the declared tables in dependency order and the required Activity trigger, and allow a retry only
from an exact, unpopulated prefix of those statements. For an installation qualifying from the baseline, preserve genuine
history, execute the later compatible migrations, then admit the same destination. A current synchronized
schema requires its own proof of the complete catalog, data state and trigger before adoption. Keep one common
sequence for future migrations. Older lineages remain outside the C1 direct path.

The pinned TypeORM executor creates a native history table before choosing pending migrations, so qualification
must happen using read-only catalog and ledger queries before invoking it. A held schema-scoped database lock
can coordinate the owner and native executor; it does not stop application versions that ignore that lock.
Keep other writers stopped. Only enable continuation from an independently verified combination of a genuine
ledger prefix, physical schema, and data postconditions. The current UUID migration's implicit-commit DDL and
exclusive manifest do not provide universal restartability. U1 still needs reviewable evidence for a design that
keeps original UUID data temporarily until the canonical reference graph and continued operation are proved.
No startup path, registry selection or replacement for the UUID recovery guard was implemented.

Independent review found that retiring the last original UUID bytes before the switch is recorded would leave a
post-DDL interruption without evidence of the original graph. A later native retirement step could require a
durable switch record and revalidate the final graph before removing the temporary source fields. Those fields
must be gone before permission conversion verifies exact column sets. Appending a retirement step after the
whole current suffix would therefore fail. No new lifecycle or synthetic migration record was adopted.

The SQL-only release allowed Guest display names up to 100 characters and stored resource-scoped Guest links. The
current Guest and Profile columns hold 50 characters, and the current Guest token has a different sign-in scope.
The retired Guest migration could drop incompatible source columns without copying their values. A missing original
value cannot be reconstructed from later metadata. These are separate preservation concerns from the rc.6 refusals.

A3 moved only the two audit columns in the unpublished invoice proof table creation. The exact case passed on MariaDB
10.11.14 and MySQL 8.0.46, including the physical order, saved path case, repeat behavior and refusal to drop a
populated ledger. Both guarded fixtures were removed after their SQL clients drained. The evidence is under
`artifacts/permission-review-7a6633d/focused-a3-invoice-proof-*`. V1 was held while the ordered upgrade was blocked.

## 25 November additional full CI verification preparation

The maintainer rejected R18's proposed substitution of focused and partial full-run evidence. The additional
verification requires a passing full application run and the existing distinct MySQL compatibility stage. The
hosted CI inventory retains its full application coverage, separate advisory work and native report owners.
This local batch uses the reviewed serial MariaDB runner and the same native MySQL selector. It tests the current
workspace; only hosted execution can establish the hosted workflow's verdict.

The earlier disposable MySQL conversion proof retained its actual schema and data results but started the service
with a changed trigger trust setting. A matching uncommitted change in hosted CI conflicted with the Testing Guide.
The workflow now uses the existing private DDL manifest for the one registry fixture that installs historical
triggers. The local rehearsal read the default MySQL trust value of zero, confirmed exact ordinary grants and
cross-schema refusal, and proved both disposable containers and the private manifest were removed. The main
inventory and MySQL selector are unchanged. No authorization, migration or application logic changed.

The additional batch completed naturally in 3,910,292 ms. Both native commands consumed the same frozen source
and production registry. The controller matched the plan, native selection and serial boundaries and verified both
fixture removals and the private manifest removal. Its receipt is
`artifacts/permission-reconciliation-01a3e9d/ci-verification-lifecycle.jsonl`.

The full MariaDB report `artifacts/test-runs/all-ad506a16-0183-4f1e-8235-e3ffd5c90f1f.json` remained failed.
Vitest passed 3,426 cases and the archived Event deletion fixture timed out at its five-second limit. All 165
built Chromium, 69 client Chromium, three source Chromium and one authentication-disabled cases passed.
The earlier Event attendance and Overview deletion repairs passed in this full run.

The native MySQL report `artifacts/test-runs/mysql-39e5ba97-4ed2-4b75-a159-92281a37bc8c.json` passed all 68
selected cases across its ten files on MySQL 8.0.46. The 245 unselected cases had no MySQL tag. Both populated
upgrade and fresh-sync witnesses passed on both engines. The MySQL registry fixture passed with server trigger
trust at its default value and the exact-file DDL manifest.

The archived Event deletion exact repair uses a dedicated persisted owner and Session to avoid scanning roots
accumulated by the suite-wide actor. Independent review verified the real lifecycle, visibility, Overview and
persistence assertions, and the five-second case budget. The second exact attempt passed in 2,104 ms and its
fixture was removed. The additional full run is consumed and retains its failed application verdict.

## 25 November R17 test-design review

The maintainer required investigation of test design on the current workstation before using the approved
single-lane run. Historical single-lane evidence and the R14/R16 native timings showed large changes under
different lane schedules. In R16, the generator's assertions and teardown finished after its 90-second verdict.
Its coordinated fixture now makes four independent atomic file changes within the same held watcher batch.
The exact watcher case passed at 75.747 seconds with its existing publication, failure and cleanup checks.

Focused repairs use the real Activity queue for independent arrival- and interior-day witnesses, reuse genuine
Sessions for the archival scenarios, and remove unrelated foreign Event fixture work from three Finance cases.
The legacy Event case retains separate malformed, valid UUID, and deadline-link conversion witnesses, and the
accented resource case compares each rejected write with the same pristine full snapshot. Overview Back observes
one real return read and retains the original route, focus and scroll assertions. Independent reviews traced every
change to the native boundaries, including current permission admission and the original framework deadlines.
No production permission, Finance, Activity or Event logic changed in these repairs.

The 16 exact checks passed sequentially on the same workstation. The ledger counts split cases against their
original test lineages and counts earlier starts across engines. Packing's prior exact successes and the accent
case's exhausted lineage remain evidence without another invocation. A separate disposable fixture rehearsal
verified both schema accounts, cross-schema refusal and cleanup. The current full-run inventory matched all 213
R16 files. The trailing generator can still overlap browser work under the existing single-lane runner.

R17 started the approved `npm run test:all` once. Its native run closed naturally after 3,651,629 ms and the
guarded fixture cleanup completed after 3,656,971 ms. The controller verified its original plan, source,
registry, exact selection and native ordering through closure. The report is
`artifacts/test-runs/all-566d7cf2-8b11-40c1-abd2-6495a0d6081a.json`. The lifecycle and cleanup receipt is
`artifacts/permission-reconciliation-01a3e9d/r17-full-lifecycle.jsonl`.

The build, contracts and all 69 client-browser, three source-browser and one authentication-disabled cases
passed. Vitest passed 3,424 cases and failed one combined Event attendance case at its five-second deadline.
The generation watcher passed in 84.259 seconds. Built Chromium passed 164 cases and failed one Overview
deletion test at its five-second response observer. Both DELETE requests returned 200 and the default-region
read had started. The native verdict remains failed and R17 is consumed.

The two test-only repairs separate the Event date correction, reviewed save and cancellation/removal witnesses,
and observe the actual post-DELETE default-region request within the browser test's five-second dispatch window.
The browser still verifies the real response, removed cards, retained Event grouping and same-document navigation.
Independent reviewers traced all original assertions, permissions, real Sessions, current receipts and deadlines.
The three Event HTTP cases passed in 907, 1,109 and 1,316 ms, and the built Chromium case passed in 15,503 ms.
The Event parent lineage consumed attempts one through three. The browser case used its first focused attempt.
The file-level comparison found only the two test specs changed after R17 and all 3,037 build files and the
production registry matched. Integrated evidence acceptance remains open.

## 25 November R16 isolated verification

The maintainer approved one complete isolated verification run. The admitted `npm run test:all:isolated`
closed naturally after 3,327,763 ms, including disposable database cleanup. Both frozen identities matched at
closure and no run-owned database containers remained. The native execution report is
`artifacts/test-runs/all-41046b65-4586-4e35-9a19-502bf701c18e.json` and the lifecycle record is
`artifacts/permission-reconciliation-01a3e9d/r16-full-lifecycle.jsonl`. R16 consumed its one approved run.

The production build and test contracts passed. Vitest reported 3,392 passed and 30 failed. The integration
lanes reported 21 framework timeouts and eight invalid Overview test batches. The generation lane had one
90-second framework timeout. Built Chromium passed 162 of 165. Its three failures occurred in Activity
Reload, Overview Back and Profile preview. Client Chromium passed all 69, the authentication-disabled
check passed, and source Chromium passed all three. Integrated acceptance remains open.

The fixture repair sends each navigation for a repeated Overview region separately. Valid multi-region batches
retain their coverage. The built Activity test now observes the completed Save-triggered and explicit Reload
reads before asserting the draft, and the Profile test observes the completed preview before asserting its
controls. Independent review confirmed the original assertions, permissions and existing deadlines. The exact
Overview membership, Activity Reload, Profile preview and unchanged Overview Back cases passed sequentially
on guarded disposable MariaDB. The private-parent discovery assertion still needs integrated verification because
its three focused attempts are consumed. The reconciled ledger contains the four new starts, including the
Profile preview lineage's third. The integration and generator timeouts remain unresolved at full-suite scale.

## 25 November R15 ownership clarification

The maintainer rejected the proposed direct deletion bypass and clarified that ownership runs through permission
evaluation, with automatic Allow for every applicable permission for the actual owner. Direct Packing, Drivers,
Activity and Event deletion, and Event-hosted child deletion, now use the evaluated protected-owner result from
the held command. Native writers keep their current lifecycle, containment and ownership consistency checks.

R14 ran once through `npm run test:all:isolated` and closed naturally after 3,177,535 ms. The build and test
contracts passed. Vitest reported 3,307 passed, 33 failed and 22 skipped. A historical Profile fixture still
expected both retired tables in the production registry and skipped its cases at setup. Built Chromium passed
163 of 165, client Chromium passed all 69, and the authentication-disabled and source-browser cases passed.
The built Activity, Event and Event-hosted child deletion journeys passed. The fixture was removed and the
database registry hash matched. The broader fingerprint differed at close; the build regenerated files included
in that hash. The run receipt preserves the mismatch, and R14 is consumed. Integrated acceptance remains open.

The follow-up repaired the historical fixture setup and current metadata inventory, and restored recognition of
the already-admitted physical VARCHAR(255) source when TypeORM omits its default width. Packing and Drivers
fixtures now isolate the exact Profile and Personal grants they test. Activity verifies stable override identities
and values across native replacement, and the linked-child Event case checks an actual registration row. All 12
selected focused cases passed. Their attempts are counted separately from the full run. Remaining full-suite
failures still require reconciliation, including existing integration timeouts and the two built browser failures.

The next repair separated independent integration witnesses while retaining the original case budgets and actual
permission and persistence owners. The two built browser cases now synchronize the same UI assertions with their
real completed API responses. Both passed on disposable MariaDB, as did the account and Guest Packing deletion
cases, the Overview and archival representatives, and the final Event cancellation and concealed Finance checks.
The ledger records 21 actual focused starts across the reviewed lineages, with 15 passes. Five invocations timed
out. The final mixed Overview invocation stopped at a fixture hook before a case verdict. The hook now uses the
existing tracked setup pattern. That lineage and the private-parent discovery lineage retain three consumed
attempts each. Their final coverage remains for a separately admitted integrated run.

## 25 November resumed permission review

The saved context comparison reported no changed governing sources at resume. The maintainer approved R14 for
one complete run after independent review and admission. The fresh synchronization case’s earlier title and its
current title account for three focused launches. The byte-cursor case also has three launches across MariaDB and
MySQL. The ordinary populated upgrade has four launches including the consumed R13 exception. Neither the
rename nor an engine switch restores a focused attempt.

The exact mounted Activity Rules and qualified Packing Personal Add cases passed on the resumed checkout.
Rules retains its mounted selection under admitted hints and returns to Schedule when that workspace is withdrawn.
Personal Add requires an explicitly selected returned candidate and applies only after consequence review. These
mounted tests use the client fixture and do not substitute for the native Add and capacity checks.

The independent deletion review traced original direct Packing, Drivers, Activity and Event deletion to actual
ownership. The current routes additionally resolve normalized permission evidence before reaching the ownership
check. They can return HTTP 503 when that evaluation is unavailable but the resource and cleanup storage remain
available. Evaluated access, Event-hosted deletion and Event cascading child ownership have separate requirements.
The direct-route behavior remains unresolved. There was no behavioral edit, and the full R14 run was held pending
reconciliation of this material difference.

The review traced separate permission responsibilities and omitted inheritance through the shared evaluator, complete
source loading, bounded ordinary cache and fresh managed/assessment reads. Ordinary Activity self-service retains
its cutoff, and shared application writers and the existing SQL trigger enforce quota independently. The reviewed
Personal Link confirmation has only its on-screen result, while reviewed Personal edits retain their post-commit
mail rule. The finite Event and list callers reuse the current shared owners. The Event and Finance review traced
native link issuance/revocation, timing, calculations, proof and settlement boundaries against the original baseline.
The review used existing evidence for the previously answered catalogue growth, SQL parity, information isolation,
privacy and maintenance questions. Performance and combined current-candidate acceptance still lack new evidence.

The regenerated production registry had 43 entities and 28 migrations. The separately admitted dual-engine
conversion suite ran on disposable MariaDB 10.11.14 and MySQL 8.0.46. Both engines passed the populated native
upgrade, including rollback and recovery, and the populated fresh synchronization with all native migrations and
an unchanged repeat. The comparisons used all production mappings and found zero application schema differences
after accounting for TypeORM history and the separately required Activity trigger. Both fixtures drained and were
removed. The implementation and generated registry fingerprints matched at closure. Each engine passed 15 of 16
cases. The existing combined unsupported-source and unrelated-target refusal case timed out at five seconds on
both engines. Actual broad test execution was 209,542 ms for the two-engine migration phase's first batch. This
batch consumed neither a single-case attempt nor the approved R14 full run.

The nonauthor review traced every assertion in the combined refusal case to seven independently seeded cases.
The follow-up selected only those cases and passed all seven on both engines within the existing case budgets.
The upgrade and fresh synchronization cases were outside that selection. Both fixtures drained and were removed.
The follow-up consumed 47,792 ms of actual broad test execution, bringing the isolated migration phase to
257,334 ms. The ledger relates all seven names to the earlier combined case and retains both original timeouts.

## 25 November R13 verification and scope re-review

The specifically approved fourth populated ordinary TypeORM upgrade case passed on disposable MariaDB 10.11.
An independent reviewer challenged the invocation boundary. The one-time fixture controller checked the three
prior exact receipts and reserved the approved invocation before creating its loopback-only schema. The case
verified canonical item-parent refusal, rollback after normalized writes and source drain, restart after each
empty table drop, no item grant promotion and repeated invocation. The application table definitions exactly
matched the synchronized fixture with both precursor mappings excluded. Native TypeORM history and the
required Activity trigger were present. This result applies to that fixture. The release registry itself
continues to require independent verification. The fixture was drained and removed.

## 25 November frozen baseline and independent repairs

The maintainer's single full run used `npm run test:all:isolated`. It finished in 54m 51.312s with exit code 1.
The source fingerprint matched at completion and the owned disposable MariaDB server was removed. The build,
test contracts, 69 client-browser cases, disabled-authentication case and three development-browser cases
passed. The four main Vitest lanes reported 3,280 passed and 62 failed. Built Chromium reported 161 passed
and four failed. The native run receipt is `all-06df9c3e-7cda-490b-b80f-2537cf8b258d`.

The populated upgrade and fresh synchronization cases passed with the two predecessor entity mappings filtered
out of their synchronization fixture. The production registry still contains the mappings. Exact production
synchronization parity, installed execution and release acceptance remain open.

Independent reviewers traced the diagnostic failures to the exact owners. Twenty historical Profile tests
omitted one of the two predecessor tables required by the historical branch. The conversion rollback fixture
looked up a production entity class in its test-only datasource and then composed preparation and execution
in a way that attempted the same verified orphan deletion twice. The focused populated historical Profile and
conversion rollback cases passed after those fixture repairs. The first failed focused conversion attempt is
retained. The native conversion and historical admission guard stayed in their existing locations.

The independent cache review found direct compiled-source loading in consequence assessment. The four reads
now use the common fresh dispatcher on the held manager and preserve the before/proposed comparisons from
the same source. The existing two-Event assessment case passed with an observed active shared runner and
unchanged ordinary cache counters. Group lock planning selects actual roster references for the submitted
Groups on the specified root. Held complete Access, membership checks and lock ordering use the shared owners.

R3 supports the native Event behaviors for equal dates, scoped link revocation and linked-child movement.
The existing focused link case passed. The two Profile frontend fixture corrections passed individually with
current explicit review and no replay. R11 retains configured zero-quota refusal in the application writers
and the Activity database trigger. These focused results cover their named cases and the full earlier run used
the frozen baseline.

The subsequent focused checks passed for Packing item ownership across UUID aliases and denial on another item or
the list, Activity Settings and header UUID identity, Drivers Personal policy absence versus an explicit empty policy,
and current Packing lifecycle authority across UUID aliases. The reassociation checks used the real reviewed Save
and followed ordinary Read as it was lost and regained. A connection-only parent projection omitted dates and an
Open URL. The original mounted browser used the `canView` receipt to close Settings. Its direct helper's dashboard
URL never reached that browser path.

The original Packing and Drivers actor-scoped HTTP ETags now use the same shared transport as the admitted content.
The focused mounted check returned `304` for each actor's own tag and `200` for a borrowed tag. Metadata normalization
now shares the existing trim and empty-description rules, with direct and mounted grammar unchanged. The focused
metadata check preserved the saved title and description after a rejected combined update, then stored the explicit
clear as null. Its first attempt stopped at a synchronous validation error in the test assertion. The second passed.

Current-source review removed the Event controller's predecessor evaluator imports and the uncalled mask-era shared
administrator commands, property projection and reassociation implementation. The historical ORM witnesses now use
their existing test-only datasource. Remaining operational fixtures and the production registry still require work.
The migration checks stored-program dependencies before any actual predecessor table removal. The same query is
unnecessary when both tables are already absent. The revised full-registry witness has yet to run.

The production build passed with the then-current checkout. All four Chromium cases that failed in the frozen
baseline passed individually on that build. They covered Activity and Packing creation and Duplicate, and Account
and Guest deletion review. The Activity reassociation race invalidated a queued calculation after A to B to A, and
a new calculation completed. Its mounted conditional-read case passed along with the original successful response
for an empty header delete. The Activity schedule case passed on its second focused attempt. The first had assumed
the raw database pause flag was a JavaScript Boolean and did not preserve the original repeat comparison.

An independent migration lineage review compared all 25 primary baseline migrations. It traced 20 upgrade bodies
with identical executable behavior, three equivalent helper relocations and the two Profile and Tracking changes
under R10. Thirteen rollback bodies gained or centralized safeguards that refuse before destructive changes.
The frozen Activity trigger definitions remained unchanged. The ordinary TypeORM registry has 28 migration
classes and no standalone conversion helper modules. Exact parity with the released synchronization metadata
remains open because the application registry still contains the two predecessor mappings.

## 25 November handover after the runtime-policy interruption

The maintainer interrupted the session for runtime-policy compliance and requested a handover. The full verification
receipt is terminal and the focused logs record their individual verdicts. The original phase and attempt counts
carry into the next session. The Packing last-place race and duplicate Everyone assignment cleanup passed. The
Packing multipart combined-diagnostic case passed on its second attempt after its test oracle was corrected. The
Survey browser case confirmed the existing absence of an automatic-archive operation and retained owner restore and
deletion. The current Activity Rules and qualified Personal Add changes still need their named mounted checks.

Working-tree code still contains mask-era Packing and Drivers callers, shared list authority and Event linkage
helpers, and both predecessor entity mappings. Historical fixtures now have an isolated predecessor datasource. Its
existence does not establish parity of the generated application registry. Owner-only root deletion and permission
source corruption were under independent investigation at handover. That investigation grants no authorization for
a behavioral change. The saved review answers remain provisional where the remaining source and schema evidence
is incomplete. The maintainer's one full verification run and the specific R13 fourth attempt are consumed.

## 25 November current permission release review

The current review revisits the [saved responsibilities](#current-review-answers) and
[concept scenarios](../SURVEYOR_PERMISSION_CONCEPT.md#12-documentary-acceptance-scenarios) against the
mounted owners and the native migration. Source tracing, earlier receipts and tests on this change have
different scopes. Release acceptance remains open until the generated production registry and actual
callers use one permission system and the upgrade and fresh-schema paths pass full verification.

| Saved responsibility | Current answer |
|---|---|
| Authority and completion | R1–R12 are recorded at the decisions that govern them. R12 approves retirement only for verified live item permission rows and only within the native conversion. The Event v054 business redesign and installed execution remain separately governed. |
| One system and outside-host reuse | The normalized catalogue remains shared, and Survey keeps native ownership, invitation and participation. The working production registry still contains the predecessor permission entities. The one-system requirement is open. |
| Responsibilities and trinary values | The resolver ranks independent Use, Share, Appoint and Pass cells. Explicit Deny and Allow remain distinct from omitted Inherit. Current Access writes use observed pre-change authority. |
| Growth and retirement | Catalogue allocation and runtime storage use stable pair identities. The converter uses its historical mapping for original inputs. Later catalogue changes cannot silently reinterpret those inputs. |
| Storage and identity | The seven receiving table creation definitions now follow synchronized column order. The assigned Personal Profile constraint name is shared with ORM synchronization. Older stored layouts and full production-registry parity still require proof. |
| Defaults and drafts | The common initializer supplies finite destination defaults. Ordinary header Use starts Inherit. The Event redesign provides no additional defaults or product workflow authority to this change. |
| Detailed, compiled and SQL parity | The shared resolver and integrity preflight are the current owners. The retained fixture receipts support equivalence within their tested graphs. The combined current build has no new parity verdict. |
| Event inheritance and connections | Existing participation, pair acceptance and equal-position Deny rules still apply. The connection floors qualify relationship operations and convey no authority to read content. |
| Missing and failed evidence | The normalized readers distinguish ordinary denial, missing roots and unavailable/corrupt sources. The native migration refuses unverified item or parent identities before draining source rows. |
| Capture and cache | The compiled ordinary permission frame uses the bounded TTL. Managed and held-snapshot readers use the shared fresh path. Remaining predecessor code prevents a universal source-level claim. |
| Guarded Save | Reviews supply comparison evidence. Save rechecks current authority and uses one held transaction, including response preparation. Proposal contents cannot supply their own authorization. |
| Privacy | Mounted Event attachments, Finance proof and payer projections, roster fields, and contact details have independent admission. Focused earlier and current findings apply to their named cases only. |
| Association and lifecycle | Current normalized writers recheck the actual child and parent on the held manager. Archives and restores retain policy and business history. Remaining old archival read and write adapters still require examination during removal. |
| Production adoption | Current mounted document, list, Activity, Event, Finance and Overview paths have normalized consumers. Unmounted predecessor exports and production entity registration still prevent release acceptance. |
| Migration and recovery | Native TypeORM owns execution and tracking. Conversion reconciliation and the source drain use one transaction. Empty table removal can survive a connection failure and resume. The populated fixture passed invalid-parent refusal, interruption after source drain, no item grant promotion and exact normalized retry. Full production-registry parity remains open. |
| Performance and footprint | Earlier workload timings support bounded test cases and leave the latency objective open. This review includes no new performance or footprint measurement. |
| HTTP and evidence quality | Retain the original baseline failures, precise fixture attempts and type checks. Current focused results are not a final all-runner verdict. |
| Five-year maintenance | One catalogue, shared evaluator/cache, and actual domain/DBAL owners remain the maintenance boundary. Remaining predecessor branches and duplicate assumptions need removal before claiming this is reached. |

| Concept scenario | Current answer |
|---|---|
| 1. Own-item fields and collection order | The mounted list and Activity actions qualify actual item ownership for finite item fields and check collection order independently. |
| 2. Packing needed-by-everyone | The current item writer requires the independent flag capability on a submitted change. A protected resource owner qualifies through the shared owner rule. |
| 3. Activity Take and Leave | The focused MariaDB case permits a qualified nonregistrant while ordinary self service closes at the cutoff. Coordination remains available on its own guarded path. |
| 4. Connections without content | Current connection discovery admits its own limited relationship projection. Independent resource Read still gates protected content. |
| 5. Event attachment card | The mounted composition requires Event Read and card-display authority, then qualifies the child independently. Registration participates only through actual source rules. |
| 6. Header defaults | The finite initializer starts header maintenance at Inherit, including Event. |
| 7. Duplicate | The current creation owner supplies destination policy, using separate source admission and current destination requirements. Source policies are not copied over. |
| 8. Independent Activity actions | Slot fields, roles, assignments and requirements have separate capabilities. Recommendations requires the coordination capability independently of workload edits. |
| 9. Stale standalone target | Full recommendation review reaches the native target validator before applying changes. A stale target remains a domain validation issue even if another row is edited. |
| 10. Filtered standalone overrides | The existing recommendation history/merge owner preserves rows outside the current editable scope. No workflow redesign was introduced; whole-candidate integration evidence is open. |
| 11. Participant redaction | The shared information projection counts distinct hidden Profiles after the domain computations. It does not recompute capacity or workload using the visible rows. |
| 12. Historical item permissions | R12 retires only verified live item rows. Their business items, owners and assignments are preserved. The converter sends no new grant to an item or its parent and refuses inconsistent identities. |

## 24 November permission reconciliation baseline and focused repairs

The one full isolated baseline on `01a3e9d` took 47m58s. The native report recorded three Vitest timeouts
and one built Chromium timeout. After source changes, the exact item-owner migration, Overview Duplicate,
Finance recalculation and expired browser Session cases each passed individually. No second broad run occurred.

After the R1–R4 decisions, focused checks covered the Activity cutoff and the qualified Recommendations writer,
confirmed link application and Guest entry, R4 original-row evidence, Profile and account control removal,
fresh cache reads and selective positive page reuse, permission review remedies, Group comparison and deletion,
and Drivers and Permission Link page selection. The exact Permission Link selection case passed on MariaDB and
MySQL. The application build passed. These checks leave predecessor retirement and integrated acceptance open.

The standalone Survey Settings read stopped using the old mask projector after its current owner check. A native
case compared the account owner's settings and the registered Guest owner's settings after ownership transfer and
refused the former owner. The four unmounted browser mask components and their private declarations were removed.
The caller inventory retains the P0 source location.

## 24 November R5 migration verification and unused middleware removal

The maintainer clarified that production migrates its configured installed database. Automatic migration
tests use prepared disposable databases. The existing Session confirmation case now interrupts the real
TypeORM executor after the committed column addition, observes a pending migration and unchanged Session
data, and reopens the connection pool. Retry records one completion without another column addition.
That case passed on MariaDB 10.11 and MySQL 8.0. The permission conversion remains unenrolled.

Two independent reviews traced the existing Activity and Event export guards after a server import-graph
check found no caller of the old middleware. The isolated removal included its three private declarations.
The mounted participant PDF case passed with the current prepared authority. The shared Guest and Survey
routes stayed in place.

## 24 November R6 TypeORM conversion candidate

The candidate reuses the prepared writer and checks the physical TypeORM tracking table before writes. It uses
TypeORM's per-migration transaction for conversion and its own completion row. It remains outside the generated
release registry. Regenerating that registry produced the same 27 migrations with identical contents.

The same case passed on MariaDB 10.11 and MySQL 8.0. Default transaction mode, nontransactional history and an
incomplete Session prerequisite refused. An error after the real history insert rolled back changed permissions,
verified orphan deletion and history. A fresh connection applied the conversion once, preserved the exact source
and business state outside O1, and recorded one migration. Later replay produced no writes. TypeORM refused the
lossy down path without changing the completed state.

The separate, unchanged history-free writer case exceeded its five-second budget in two focused MariaDB
attempts and passed in a serial MySQL attempt. The executor case passed on each engine in its own trial.

## 24 November R7 permission conversion operator command

The explicit command uses the configured datasource and same TypeORM history, with one selected conversion
migration and one connection held through history admission and execution. Two prerequisite history records
and the physical receiving schema are checked. Concurrent conversion commands on that database refuse.
The normal migration registry regenerated with identical contents.

The complete operator case passed on MySQL 8.0 after two MariaDB fixture failures. The first stopped at the
ordinary inventory assertion before the command. The second proved command refusal and successful conversion,
then hit a source snapshot taken before fixture inserts advanced the allocator. The corrected assertion preserves
both the exact original rows and the post-seeding physical schema. The final MariaDB case remains unverified
within the three-attempt limit. The earlier executor case passed on both engines. No installed execution occurred.

The native Survey owner archival and Event attachment archival cases passed after standalone Survey archival
stopped entering the predecessor evaluator. Event archival continues through its existing owner.

## 25 November native permission migration replacement

The maintainer withdrew the separate conversion command and rejected the proposed predecessor archive. One
replacement migration is enrolled in the ordinary registry. It reconciles normalized writes and consumes the
covered source rows in one transaction before dropping the empty predecessor tables. An existing item-only
mask refuses because M7 and PC01 supply no normalized representation. Shared migration utilities moved to
the common migration directory. The UUID preparation implementation moved into its migration file.

The populated MariaDB and MySQL cases through the ordinary datasource proved refusal, rollback, and restart
after independently committed table removal. The first MySQL failure occurred before conversion: the disposable
server required its trigger-creation setting for the frozen Activity migration. Pure sync comparison still showed
predecessor entity metadata, the Activity trigger difference, normalized column-order differences and the personal
Profile FK name difference. The projected fresh schema without predecessor tables reproduced the frozen
AddProfiles refusal. Automatic review rejected changing that historical migration's behavior. No installed
execution occurred.

## 25 November migration directory correction and fresh-sync verification

The maintainer corrected the migration utility move. The original four helpers and all current references were
restored to `src/backend/modules/database/utils/migrations`; the original four files match the rollback commit.
R9 rejected item policy storage, R10 authorized the two historical guards, and R11 kept the role-capacity trigger
alongside application writer enforcement.

The fresh-schema witness passed on disposable MariaDB 10.11 on the third focused attempt. All 28 native
migrations ran on a current synchronized fixture with the two predecessor entity mappings excluded. A saved
account and Profile, Event, explicit permission Deny and Session values survived. The second native executor
invocation issued no writes. The application table definitions matched the initial synchronization, alongside the native
migration table and required Activity trigger. The live production entity registry still includes the original
mappings. The older generated Personal policy reference name and differences on the upgraded schema remain
separate from this result.

The Activity slot capacity regression passed on its first disposable MariaDB attempt. The application rejected
over-capacity Take, bulk role replacement and Recommendations before persistence, and the maintained trigger
independently refused a direct over-capacity insert. The second exact cutoff attempt passed on MariaDB. Ordinary
Take and Leave failed after the configured deadline, and the separately authorized coordinator still removed
a contained assignment.

The unused Finance view and proof readers were removed. Their direct tests now ask the current readers over
persisted Sessions. The organizer versus participant projection passed twice on MariaDB, with the second run
also requiring the delegated invoice to be present before checking contact privacy. The organizer proof case
and retained proof after retraction from a closed pool each passed once. No installed database was used.

## 25 November R12 verification and focused retirement

R12 superseded M7 retention for verified live Packing items, Drivers items and Activity slots. The normal
conversion transaction checks the actual canonical item and parent before discarding the original masks and
metadata. Actual item records, ownership and assignments are preserved. The conversion creates no grants
from these rows. An inconsistent identity or reference refuses before writes.

The direct item-only test passed on MariaDB and MySQL. It reused one UUID for a Packing item and a separate
Event, and confirmed no item or promoted grant, exact business rows and identical retry. The updated full
populated registry test adds all three item types across both predecessor tables, invalid-parent refusal and an
interruption after the source deletes. Its previous focused attempts are consumed and the updated case is unrun.

The seven receiving table definitions matched synchronized physical definitions on MariaDB and MySQL after
creation from missing tables. The Session case on MySQL preserved data through a committed add and retry,
placing confirmation after JSON. The isolated position repair recovered after the first committed ALTER with
normalized policy and Session data present on both engines. The final MySQL attempt also confirmed refusal
for a column with an unrecognized native attribute. The remaining exact schema and production registry proof
is open.

The Finance command cleanup removed the old mask-based paths. MariaDB verified both lock orders for policy
revocation, including refusal and unchanged business state when revocation took the Event lock first.

The Overview cleanup removed the old list reads and used the shared locked write for personal placement.
The Survey placement and Overview case timed out in the first run. Its second invocation stopped during
transformation at a duplicate test import. The corrected third run passed, including a saved Guest response,
separate owner placement and refusal for a Profile with no card membership. The separate rollback case passed
with both a failed response preparation and a stale captured Session. Current server and test behavior retains
the distinct Session conflict. No installed schema was used.

The unmounted Activity signup and warning wrappers were retired. Direct command fixtures now use stored
Sessions and the normalized operation. The exact linked-Activity case passed on MariaDB, covering denial
without a grant, an authorized nonregistrant, hard capacity, warned overfill and cutoff refusal.

## 19 November verified legacy orphan cleanup

The maintainer approved O1 as the narrow exception to original policy row preservation. Read-only
preflight now identifies the exact orphan candidates. The system write entry completes source and target
admission, rechecks direct absence in the owning table, and deletes only the matching original row on the
caller's held transaction. Existing items with inconsistent identity or parent references still refuse.
Orphan IDs do not affect the normalized plan or retry.

One focused MariaDB case covered both old tables, all seven typed targets, read-only preview, integrity and
target-conflict refusal, rollback and committed cleanup. Deletion side-effect and late-drift checks received
source review. The conversion writer remains unregistered. No installed migration or activation occurred.

## 19 November fixed conversion dispositions and design check

D03 remains operative after M1 was rejected. M2–M5 replace the explicitly described Event
confirmation cases with fixed rules. M6 extends the prior optional-pair omissions to cases
whose full recipient scope cannot be preserved and retains matched existing selections.
M7 resolves the old item-only authority gap without introducing an item policy or changing
the original rows. M8 produces no new row for a missing resource. M9's proposed merge with
independent target settings is outside the exact-continuation design.

The reused native MariaDB case verified a pristine relationship plan and exact populated
targets with empty and nonempty optional selections. Type and source review covered the
other changed fixtures within their retained focused-attempt limits. The converter still
prepares a read-only plan. No migration applied or user-visible marker was added.

## 19 November conversion refusal audit

The maintainer directed all permission choices to be resolved before migration execution. Migrated
objects must carry no migration markers. The current converter is read-only. Neither registered
permission migration populates converted policies. The Guest concern conflicts with D03's
recipient-preserving mapping. The live old Guest audience includes both full accounts and guests
with a Profile. The normalized Guest branch applies only to guests.

The read-only converter now accepts old Event Admin sources whose mapped scope already supplies
Event Read and Coordination. It adds no authority. This corrects a false refusal without using
the CV5 disposition for lost entry. The remaining permission choices and technical integrity
checks have distinct owners. The reused native MariaDB preparation case passed with preserved
organizer entry across the mapped audience. The case writes no migrated policies.

## 19 November Public conversion correction

The maintainer confirmed the original Public-to-Profile decision. The earlier FC1 and FC3 proposals
mistook the old signed-out method examples for changes that needed independent approval. Their removal
from that audience follows the approved mapping. FC2 is withdrawn as proposed. The existing Read and
Configure Event gate supplies temporary Finance. Preflight now checks an old Public Finance source in
the same mapped Profile scope as old broad Guest.

## 19 November ordinary command prerequisite correction

The P6+ shared ordinary operation helper began by requiring a selected Profile for every operation.
The v054 Configure Event contract supplies ordinary Event Read and Configure Use. It supplies no universal
actor requirement. The temporary Finance amendment inherited the implementation assumption. The maintainer
directed command-specific checks, supported by current source identity and relationship evidence, and a disabled
control with an explanation when the effective permission permits the operation. The approved conversion
rule moves Public grants to Profile. The old method tests demonstrate Finance commands and an Event
description editor that could be used without a selected Profile. The Public conversion correction above
resolves that audience consequence.

Focused cases reused the existing Finance HTTP adapter, prepared Event deadline links and shared browser
button. The Finance case passed after correcting its fixture import. It distinguished permission-only
commands from recorder attribution and checked proof denial without an existence distinction. Event
issuance checks the actual User for an account without a selected Profile. Selected Profiles continue
through the ordered control locks. The browser case checked the accessible reason and disabled click and
submission. The existing Activity, Packing and Drivers finite action views carry blocked reasons with
their respective controls. Their ordinary read-only HTTP adapters do not present those commands.

## 19 November shared prepared Access and temporary organizer Finance

AC1 approved the shared prepared Access path and existing Settings drawer for four current editors. The mounted
Activity case proved that actual Access, review and confirmed Save work while ordinary Read is denied. The four
prepared drawers use current grants and the same authorization and email owners. Access-only Overview discovery
still needs host adoption.

The maintainer left capacity preview and separate connection inventory with the Event redesign. The current Event
metadata endpoint keeps direct Save and its comparison token. Configure Event supplies temporary organizer Finance
read and command authority. Event permission checks now admit the existing panel, preview, proof and PDF under
their current operation rules. The focused Event case denied a coordinator without Configure, then used Finance
read and pool creation with Configure even after Coordination was withheld. It also exercised direct metadata
Save without the deferred preview. Finance continues to follow Event deletion.

At this point the read-only preflight treated old Public authority without a selected Profile as a remaining
gap. The Public conversion correction supersedes that interpretation. No new cases, full suite run, or
performance measurement were added.

## 19 November current Event hosts and conversion dispositions

The maintainer approved CV1–CV5 and the canonical prepared organizer Finance read. Finance continues to follow
Event deletion. Explicit early link use and link storage changes remain deferred to the Event rework. Profile
removal is control detachment, and the retained Profile continues to own its records and commitments.

The read-only converter now handles the approved exact dispositions. Focused cases exercised confirmed original
source scope, linked local policies, Admin and Finance read losses, and refusal when a converted Configure and
Coordination combination would newly expose organizer Finance. Finance commands remain independently unresolved.
The final comparison also rejects ambiguous dual account control only when that Profile must be compared. That
narrow refusal received source and static review after the exact native case reached its attempt limit.

The existing Event HTTP cases covered organizer Finance, constrained metadata, native lifecycle commands and header
replacement. The Session rotation matrix also covered the new Finance GET. Eight focused invocations of seven
existing cases passed. The cases were reused and one unsupported identity test variant was removed. Full verification,
performance measurement, installed writes and route activation did not run.

## 19 November Personal change mail and current Event permission preparation

The maintainer replaced the earlier notice design with email after a committed named Personal change, and
ordinary denial guidance for a Profile's current saved commitment. The shared entry checks the exact current
root and actor on one snapshot. Where qualified, it returns only the owning Profile's display name. General
changes do not discover commitment holders. The SMTP flow uses the acting Profile and actual change time.
Retired in-app delivery settings are omitted from future settings writes.

Event preflight now maps complete same-row Configure groups, explicit Coordination and Self, and retains the
exact conflict evidence for partial grants, unsupported old Admin and Finance authority, and linked Participant
permissions. The exact source or link evidence remains private to conversion diagnostics. No conversion was
applied. The current Event Delete verifies each affected linked-tool owner before any cleanup. The maintainer
subsequently confirmed that Finance follows the Event. Issued links remain usable under their recipient and
credential checks after the issuer loses permission. The prepared late override increments the aggregate
count without recording another use timestamp or recipient. Historical link storage and optional early use
were subsequently deferred to the Event rework.

The prepared Event router and browser use organizer entry, qualified roster, ordinary cards, reviewed attendance,
and bounded registration-link management at its existing URLs. The prepared participant document path uses
independent Export and exact information authority, including signed-out Everyone where explicitly granted.
A real stored Session rotation after snapshot start refused 16 prepared HTTP reads before Profile or resource
queries. Anonymous and Profile-less ordinary reads added no held Session lookup. The interim Finance reader and removal review use Event Read,
Coordination and Configure Event. Automatic approval review rejected the attempted prepared Finance HTTP
bindings as outside the E4 authorization for the interim prepared view and review. Those changes did not land.
The Finance browser host and commands still need adoption under their actual authority.

The focused email case first exposed a fixture lacking its explicit Personal header and then an invalid test
acknowledgement. Its third attempt passed. A separate real Commit case passed after the acting Profile was
renamed immediately after Commit, proving the sender uses the action's captured label. The denial tests first
exposed an omitted Packing item fixture ID and a Profile incorrectly placed under an anonymous browser Session.
The corrected exact attempts passed. The attendance browser initially retained its exiting dialog's inputs
after Attendance Read withdrawal. Explicitly retiring the protected inputs independently of the dialog
transition passed on the third exact attempt. A link browser fixture exceeded its assertion window while the
production query retried. The fixture disabled retries only for that query and the second attempt passed.
All 24 selected cases passed on their final focused invocation, across 35 actual invocations. The previously
exhausted information projection case was not repeated. The new PDF HTTP and browser checks passed.
API and locale generation, server, browser and test typechecks, scoped policy diagnostics and whitespace checks
passed. The disposable MariaDB engine and volume were retired. The V1 verdict and the consumed PF1 measurement
retain their original outcomes and workload scopes.

## 19 November Event permission readiness, PF1 and Overview recovery

The maintainer limited the work to v054 permission readiness for current Event operations and required an explicit
disposition for each legacy grant gap. Future Event declarations remain available for their own implementations.
Focused MariaDB cases covered the roster-only information boundary, exact organizer date correction, native
deadline-link management, independent Event connection inventory with reviewed unlink, and the seven unresolved
legacy Event uses on a real read-only source. Source review confirmed the prepared paths still lack active routing.
Automatic approval review rejected staged changes for the current organizer entry and action projection,
and later rejected the existing roster and ordinary card HTTP bindings.

PF1's first invocation failed during fixture setup. The personal policy entity exposes a read-side relation ID but
needs its Profile relation on insert. That failure preceded all measured calls. The corrected invocation consumed
the one approved measurement and passed all 608 calls. MariaDB p95 in milliseconds was 41.88/23.93 for first-use
points, 0.17/0.20 for warm repeats, 38.94/188.82 for held collections, and 41.02/86.30 for controlled resource reads
in the typical/stress workloads. Warm reads issued no SQL. The collection sample timed one complete call over
8 or 128 roots. The fixture-only TTL was ten seconds. The prior baseline remains separate.

The first Overview worker exited on its own after 1,244 seconds with a native JavaScript out-of-memory failure.
The fixture returned the old context header for ordinary reads after granting a new context from the Session read.
Transport retired the actor on each mismatch and immediately repeated recovery, so the attempt produced no case
verdict. The corrected fixture returned the current header for ordinary reads and released only the intended
late private contribution response. The second attempt passed and no process termination was needed.
The disposable MariaDB engine and its storage were retired after all admitted work drained.

## 19 November RF01 document redaction

The maintainer directed redaction of RF01 passages from tracked current and historical documentation. The portable
concept and decision copies record the redaction, with original archive provenance and separate copy checksums
in their manifest. The maintainer rejected the RF1, RF2 and RF3 proposals. The notice requirement and lifecycle
remain in the current phase contracts.

## 19 November Event v054, contributions and performance case

The attached Event permission selection superseded the provisional catalogue and starter. Exact focused
cases checked retired pair identities, Registration creation and Duplicate projection, the separate Casual
policy draft, fresh capacity confirmations, the attendance offering boundary, attendance-only export and
read-only conversion. The prepared conversion refuses affected legacy authority without a reviewed exact map.

Prepared own contributions passed source pagination, closed Finance and proof tests. The one-registration
inspection passed server and mounted client cases, including a same-Profile sibling with different saved
details. A2's first browser attempt returned the old Session header for ordinary Overview requests after
an identity switch. The fixture was corrected. The original process still had no verdict at closeout.
Automatic approval review rejected stopping it while active, and the fixture owner's cleanup remained guarded.

Thirteen distinct focused cases passed in fourteen successful invocations. One mistyped selector ran zero
tests. Server, browser and SSR, test contracts and the scoped development checker passed. API and locale
generation passed. The typical and stress evaluator case was authored and did not run. No broad verification,
performance allowance, production activation, notice processing or installed-data operation was used.

## 19 November common Everyone entry and review of audience changes

Prepared HTTP tests exercised all five entity types through one ordinary route owner. Signed-out and Profile-less
accounts needed explicit Everyone Read, while an identified Personal Deny did not retry as anonymous. The five
fixed-audience settings produced changed values and qualitative explanations. The observed Event review and Save
kept requesting-Profile qualification and avoided affected-person, child contribution and finance queries.
The first two exact attempts failed on the Group setup location and an overbroad SQL match. The corrected third
attempt kept the actual cohort assertions and passed.

Named tests covered equal effective results, surviving grants, authorized instructions and confirmation changes,
and hidden records that did not affect the permitted report. Mixed tests covered direct and Group effects,
an audience edit and relink that jointly lost Read, and an unrelated upstream Group whose canonical data
still needed validation. Frontend tests covered the qualitative display, visible inert legal labels, and
unavailable Login and Register with both methods disabled. Settings cases covered the seven-day minutes
default, longer values, legacy conversion and invalid settings. Server, browser/SSR and test contracts passed.
This was focused verification, preserving earlier run verdicts. There was no new broad run, performance
measurement, production activation or installed-data operation.

## 19 November V1 frozen verification and focused repairs

The approved three-child batch completed in 2,603,693 ms with matching frozen inputs. Native MariaDB passed
2,134 database-free and 1,117 integration cases, with four integration failures. The 69 client-browser and
165 main end-to-end cases, additional browser stages, build, test contracts and application tooling passed.
The advisory verdict was clean. Tagged MySQL passed 55 selected cases in nine files. The full 18-file MySQL
compatibility child passed 139 and reproduced the same four failures. V1 retained its failed verdict.

After V1, test-only corrections aligned the Activity self-assignment assertion with its admitted control,
both Access fixtures with the snapshot reader, and the retained invoice fixture with the private source and
prepared response boundaries. The exact MariaDB cases passed on attempts two, three, three and one,
respectively. A separate first-attempt MariaDB case mounted the prepared Event entry and detail with a real
Session store. It proved explicit Everyone access for signed-out and Profile-less account requests, privacy
of own registration and finance, and denial of identified Personal Deny and ordinary admin access. Test
contracts passed. The trigger fixture account, both database containers and their volumes were retired.
This work did not activate production routes, apply a conversion or measure serving latency.

## 19 November prepared reconciliation verification

Server, browser/SSR and test contracts passed. The final scoped development check reported zero findings across
49 changed executable owners and the repository-wide ownership inventory. There were 14 exact focused invocations,
11 passing and three failed. The foreground refresh case passed on its third invocation after aligning its DOM and
actual request-dispatch evidence. The incompatible confirmation column refused on its passing second invocation,
with the earlier wrong test-message oracle retained. The remaining selected MariaDB preparation cases passed for
manager-only pagination, Access read and Save, generic links, Activity Take/Leave, identity removal, and conversion
mapping and refusal. The previous exact private-parent case has three retained attempts and was not repeated.
The focused MariaDB container and its volume were retired. These repairs preceded the V1 batch above.

Automatic approval review rejected adding the callable, unregistered conversion writer on the stated no-write
boundary. Only source/target preflight and payload preparation were retained. Live routes and installed data were
outside execution. Decision support records the RF01 proposal as historical evidence. Notice operation was inactive.

## 18 November comparable R1 performance baseline

The maintainer approved one comparable performance run on `1bb000c` and clarified that invocation failure before
the workload starts does not consume a run. The earlier copied report path failed before either workload and remains
an actual failure with zero runs consumed under that clarification. The replacement used the original dashboard,
compiled-read and UUID diagnostics with fresh reports inside the retained harness output owner.

The two admitted disposable engine children completed in 73.774 seconds. Each completed five waves of 1,000
requests without a refusal or mismatch. MariaDB/MySQL p99 in milliseconds was 325.77/305.87 cold, 7.54/9.57
immediate repeat, 134.14/144.85 for twenty checks, 254.66/394.14 expired and 287.40/236.85 with writer overlap.
The 5,000-row-per-table UUID preflight took 30.954/0.597 seconds. Each fixture preserved all 30,000 rows.
The report includes source-query explanations and disposable UUID apply/preservation. It does not measure live
HTTP or large P9 consequence reviews. The few-millisecond mixed objective remains unmet. Frozen inputs matched,
and both containers and volumes were retired. The run ledger is retained in the task's ignored R1 artifacts.

## 18 November directed review, organizer removal and coverage

The three exact MariaDB cases passed on their first focused attempts. The mixed Access case used equal displayed Profile
names to prove that a background edit leaves confirmation current while a material directed edit blocks the atomic Save.
The organizer case preserved a confirmed removal after a hidden invoice was attached, exercised the actual delete
cascade, and retained conflict behavior for visible finance and attendance effects. The coverage case held the same
empty public report and confirmation across the appearance of a real hidden effect. The pinned inputs stayed fixed, the
one disposable schema and its owning container and volume were retired, and no broad pass was used. Generated contracts
and source typechecks passed. Production route activation was outside this scope.

## 18 November registration confirmation impact repair

Prepared registration review no longer compares the calculation counter merely because attendance can invalidate a pool
or change the revision attached to an invoice presentation. The actual invoice, enrollment and cascade evidence remain.
The first exact focused MariaDB case passed without retries and verified that an unchanged confirmation survives a
revision-only update, while a changed invoice amount in a real cancellation cascade requires fresh evidence. The owned
schema, container and volume were retired. No broad pass was used.

## 18 November qualified transfer confirmation and notice settings

The third post-R5 verification passed 63 settings and frontend cases and 17 permission review cases on each of MariaDB
and MySQL. The disposable databases were drained and retired. The run took 53,001 ms and exhausted the three post-R5
verification opportunities. Generation, server/test typechecks and scoped development checks also passed. This batch
executed no performance, installed-data or cutover work.

The transfer fixtures proved same-Profile persistence, capability and receiving-Session evidence, receipt rollback and
the difference between permission changes committed before or after the final held view. The audience and transfer
witnesses preserved report and confirmation behavior across a hidden-only edit. Mounted frontend proof covered
deliberate re-review and continued replay protection after uncertain delivery. Settings proof covered the in-app
default, explicit finite retention and failure closed. Delivery and route adoption remained outside this run.

## 18 November foreground Session recovery

The maintainer approved retaining one additional foreground check when focus, reconnect or return to visibility arrives
during an active refresh. The existing browser context consumes that event after the active cycle and passes it through
the existing visibility, disposal and Session-read admission. The change adds no mutation retry.

An initial test-fixture setup timed out before Playwright started. The one actual focused Chromium invocation passed on
the built application and a fresh disposable MariaDB schema. The case held the real Settings response across the second
focus event, observed the later Session read and verified the retained draft, focus and stale Save behavior. Build, test
typechecks and the scoped source policy inspection passed. The source and build fingerprint stayed fixed during the
case. Separate postflight confirmed fixture drainage and retirement. No broad verification opportunity was used, and the
earlier R5 aggregate verdict remains historical.

## 18 November repaired-source R5 verification

R5 drained all three declared children in 2,702,332 ms. The applied input fingerprint stayed unchanged and postflight
verified the three owned MariaDB and two MySQL fixture schemas. The scoped MySQL trigger account was retired. Native
build, contracts, 3,245 Vitest cases, 69 client-browser cases and advisory checks passed. Tagged MySQL passed 50 cases
and the sixteen-file MySQL compatibility selection passed all 127 cases.

The native built end-to-end runner passed 164 cases and failed one, so the R5 aggregate remains failed. In the dirty
metadata draft workflow both locale writes succeeded and the input and German dialog remained mounted. The second focus
occurred while the shared frontend context was still completing the previous active read. The server saw no second
browser Session read before the English heading assertion failed. The existing guard deliberately suppresses a new focus
event while a recovery is in progress. The failure occurred before the stale Save portion of the case.

The first follow-up batch passed fifteen frontend cases, 110 MariaDB cases and 86 MySQL cases. Its final MySQL
registration selection matched no tests because the runtime filter used a different suite separator. The batch remains
failed on scope. The second follow-up corrected only the selector and passed the three exact MySQL registration cases,
with the other twenty-one cases excluded. Both frozen input checks and fixture postflights passed. One of the three
post-R5 batch opportunities remains.

The prepared registration, own-contribution proof and read-only transfer changes were reviewed independently. The
original R5 browser finding remains open. The transfer preview keeps one current source snapshot and current receiver
disclosure. Review found a write skew if the same read-only snapshot were used to confirm while another permission
writer relied on the former controller, so the prepared change has no transfer confirmation writer.

## 18 November approved one-use confirmation and renewed verification

The maintainer approved one private receiving-Session value for one-use link confirmations and granted three renewed
verification and performance opportunities. Previous ledgers remain historical evidence. The prepared claim reads the
value under the existing Session-first lock and replaces it only on successful confirmation, including no-op
confirmation. Failed receipt preparation rolls back the Session value, policy and budget. Ordinary Session saves leave
the field alone. The migration source introduces the single nullable field and refuses rollback while stored values
survive. Installed execution and live adoption remain separate.

The prepared own-contribution aggregate uses the stored Session and current Profile under the existing reader. The
shared display mapper supplies actual retained personal and finance details to the aggregate and review. Open requires
ordinary Read. The display exposes no private proof or contribution handles. It does not yet provide a live page,
runtime wire validator or guarded proof navigation.

Renewed pass 1 passed 52 MariaDB and 50 MySQL cases. Two existing MySQL trigger tests failed under the ordinary fixture
user. Both passed in the renewed 52-per-engine rerun using the existing file-scoped disposable DDL role, restricted to
the two owning test files. The full third verification completed in 2,427,893 ms with no frozen source changes. MariaDB
passed 3,244 Vitest cases and failed the single exact UUID-column inventory. Build, contracts, 165 end-to-end tests and
other application runners passed. MySQL passed 50 tagged cases and all 127 cases in the 16-file compatibility selection.
The full aggregate remains failed.

The post-batch repair uses the existing opaque token storage and generator for the private value rather than the
resource-identity mapping. The final exact inventory case passed. Replay and migration/ordinary-Session cases passed
individually on both engines. Server and test typechecks passed on the repaired source. The DDL role was retired after
the full batch. No installed schema or live route was changed.

The one renewed comparable performance pass completed with zero mismatches in five waves of 1,000 requests per engine.
Cold and immediate warm p99 were 420.46/10.09 ms on MariaDB and 339.51/8.85 ms on MySQL. At 5,000 rows per table the
preceding UUID migration preflight took 28.02 s and 0.70 s respectively and preserved all 30,000 fixture rows on each
engine. Five existing orphan checks accounted for 27.40 s of the MariaDB preflight. The measurements cover local
synthetic sources and disposable fixtures.

## 18 November recovery after concurrent workspace edits

The maintainer resumed preparation after a separate Codex process changed the same workspace. Root recovered the
fourth-batch ledger, the exact single-case plans and the pre-association source snapshot. The Event starter and creation
test bodies still matched their original focused test hashes. The issuer-detachment test body had advanced and required
its own current check. Incoming source was reviewed in place. The concurrent Profile label, icon and matching help/test
edits remain separate from prepared permission work. Source review found no change to native detachment or the
transfer-token lifecycle.

The prepared Event starter and Duplicate use one mapping of the actual legacy defaults. The Event TODO and backlog
retain the final catalogue boundary. Link claims use the receiving Profile's current Session and exact personal policy,
with issuer authority checked at creation only. The mounted claim view uses the existing unknown-outcome command flow
and deliberate re-review. Prepared standalone association and optional inheritance use their current Session, original
relationship planner, shared consequence comparison and atomic receipt boundary. The prepared Activity workload path
preserves personal overrides and deadline settings. Live timed self-action was not adopted.

The prepared continuation retained ten exact passing invocations covering seven distinct cases. MariaDB exercised Event
creation and Duplicate, the initial claim, Activity workload and standalone association. MySQL exercised real Profile
deactivation with recipient Session rotation, last-use contention and standalone association. Database-free checks
exercised Event defaults and the mounted claim. The labeled server, frontend and test typechecks all exited zero. API
and locale generation completed. Missing aliases, locale interpolation and command draft metadata were corrected. Final
target checks found no active writers on either owned disposable engine. The continuation added no broad verification,
performance run, registered migration or route activation. Earlier aggregate failures remain recorded at their original
scope.

## 18 November fourth verification and exact repair

The maintainer approved one additional batch on the repaired source and supplied the audited handover archive. Root read
the archive without extracting it, matched its SHA-256 to the retained input identity, and reconciled original and later
authority with independent reviewers. The original recovery packet, later repository decisions and current
implementation remain distinguishable. The review did not select additional behavior.

The fourth batch completed all three admitted stages in 2,382,839 ms with no frozen input changes. The 211-file MariaDB
native application run passed build, test contracts and the other application/advisory runners. Vitest passed 3,225
cases and failed 12. Tagged MySQL passed all 49 selected cases. The fourteen complete MySQL permission files passed 98
cases and failed 13. The aggregate failed. The previously observed untagged MySQL Overview repeated upsert case was
outside this batch's selection. All children and both disposable fixture owners drained.

Two production fixes stayed at their existing owners. Link creation captures the exact capability/responsibility pair
used by persistence and its comparison. A saved metadata reread includes the primary identity so two stored nulls still
hydrate. Fixture/oracle repairs retained a real selected link choice and localized error ownership, exact review intent
and restoration, the distinction between an explicit Deny and an absent source, and synchronous validation witnesses.
The archival oracle distinguishes native raw zero from truthy text, retains all rollback checks, and verifies Survey's
unavailable automatic schedule and actual restoration. MySQL's pre-existing native Survey pause presentation can still
show true for an undated root. This did not change the legacy response or writer.

After independent review and root reconciliation, all 25 previously failing case-and-engine selections had exact passing
results. The focused ledger retains 27 actual invocations for this repair set, including one failed first MariaDB intent
attempt and the final Survey recheck. The focused history totals 138 invocations. Server and test typechecks and
emitted-sibling diagnostics passed. Final target checks found no writers in the owned MariaDB or MySQL fixtures. Frozen
batch, focused and admission evidence remain under `artifacts/permission-next/` and
`artifacts/repair/`. Focused proof leaves the original aggregate failed and supplies no live activation authority.

## 18 November narrow reconciliation and final authorized batch

The maintainer resumed the previously approved work and rejected acceptance of the prior deviations. Fresh nonauthors
and root reviewed the restored comparison, private identity projection, selected upstream Group qualification, ordinary
command admission and stale-locale failures. Existing field-comparison transport again binds the exact draft and ordered
prospective Group identities. Current review identity comes from source-owned readers. Ordinary list, link and
standalone connection work avoids loading unrelated policy evidence; only genuine Access work consumes its full
canonical corpus.

Prepared header and archival writes share the native field/lifecycle and existing Session owners. Both prepared Access
Save forms require a separately confirmed consequence review. The three list remedies use actual current source writers,
and their unknown-outcome inspection reads the exact existing own relationship. Independent acceptance covers these
named source responsibilities and their reviewed test bodies. It supplies no runtime test result, complete P6–P9 caller
adoption, live activation or installed conversion.

The third broad verification used the admitted 211-file native inventory and planned tagged and 14-file MySQL children.
Both exact disposable databases had stopped and lost temporary memory-backed schemas. Root recovered the same owned
containers and provisioned only the five existing schema/account roles. The controller admitted work after current
target validation. The native browser build stopped before tests because the new browser callers' pure common permission
identifier file was missing from the exact shared source inventory. Both MySQL children recorded prerequisite failure.
The aggregate failed after 136,546 ms, with no frozen input drift or runtime test verdict. All writers drained and
subsequent idle-target preflight passed for both disposable engines.

The exact browser inventory correction includes the pure shared helper and preserves the existing source boundary. Fresh
independent review accepted the correction. A separate ordinary build passed browser and SSR compilation, and test
contracts and emitted-sibling diagnostics passed. Those checks do not replace application or cross-engine runtime
evidence. Three verification opportunities and one performance opportunity are consumed. The native reports, frozen
inputs and outstanding scoped checks remain in `artifacts/permission-next/`.

## 17 November realignment interruption and independent audit

The maintainer stopped implementation to collect the ongoing work and critically review actual approval, shared
ownership, conventions, comments and formatting. All delegates stopped feature edits. Already running ordinary checks
were collected; no application test, benchmark, generation, migration, installed operation or feature repair was started
during the audit. A pre-audit archive preserves all 119 changed/new tracked-scope files against
`576c4741b8f164b4e39574734f3687d99b930ef6`; ignored continuation evidence is under
`artifacts/permission-next/`. Subsequent edits here and in the current plan record the collection, not implementation
approval. No source repair was applied after the interruption.

Independent nonauthors re-read current source and active constraints, and root separately reconciled findings. An
author's rationale, previous internal concurrence and earlier passing cases supplied no new approval. The audit
established these unresolved findings:

- The prepared P9 projection treats local participant Read as authority to name every internally discovered affected
  subject. Discovery deliberately includes unassigned item/slot creators and Event-only registrants; the ordinary local
  roster covers actual committed assignees. An audience edit can therefore produce a named access-change row outside the
  reviewer's permitted identity scope. This is a source-proven prepared-payload privacy defect; no active HTTP exposure
  or runtime reproduction was established. Affected identity-projection acceptance is withdrawn. Complete internal
  discovery remains required.
- `permissions/review/commands.ts` introduced a custom `review1` envelope and decoder carrying prospective Group UUIDs
  and a keyed material digest. The unchanged approved R1 comparison scope excludes a changed token protocol. Calling the
  generic string-equality helper does not adopt the existing comparison envelope owner. The author acknowledged that
  server-issued prospective IDs need a roundtrip but that the new codec was an implementation convenience without an
  explicit maintainer override. Root and independent acceptance of that responsibility are withdrawn. No cryptographic
  bypass was demonstrated; neither retention nor replacement is approved by this audit.
- New ordinary list actions, finite list metadata, generic-link management and standalone connection operations reuse
  full permission-administration admission, which loads and validates every local canonical policy and Group roster. The
  ordinary evaluator reads recipient-applicable compiled sources. A nonmember Group with malformed canonical data can
  therefore refuse an otherwise admitted ordinary operation. This added refusal condition is established by source
  tracing, not a runtime fixture. Genuine Access/joint-policy Save still needs its existing full-corpus checks. Affected
  ordinary/link/standalone-entry acceptances are withdrawn; internal reuse concurrence did not approve the extra
  prerequisite.
- Access personal/Group/candidate/recipient read failures and link refresh/Copy failures can publish obsolete locale
  feedback: success paths check the captured locale, while rejection paths check only current actor/resource/ mount. The
  common recovery helper deliberately propagates those failures. Earlier error-lifecycle acceptance is withdrawn for
  both prepared clients. Secret delivery remains independently fenced; no credential leak was shown.
- Public review pool/membership/allocation/adjustment shapes and corresponding private handwritten contracts still
  require the planned generated-alias adoption. Private proof/source fields must remain private; whole-object
  wire/private equivalence is not implied. The current staged state is not DRY-complete.

No unnecessary file split or separate grant/job engine was established in the other examined substantive owners. Actual
old/new consumers adopt shared item/text/role/property preparation, native writers, canonical calculations and the
existing recommendation coordinator. The new comparison codec and the admission-responsibility coupling are concrete
exceptions to a blanket shared-ownership claim. Prepared Settings injection has no identified live producer and does not
prove no-Read Access host admission or coherent activation.

Fresh ordinary checks of the frozen code passed browser and SSR typing and `git diff --check`. Server typing failed on
the unregenerated recommendation disclosure contract. Test typing also found the wrong new recommendation-test Session
import and two generic-root type errors, alongside that stale contract. The development diagnostic reviewed 74
task-owned executable files and reported eleven findings: one inline callable declaration, two missing comment
separations and eight nontrivial-operation comment gaps. Manual review additionally found incorrectly nested callback
indentation in Access. No syntax/whitespace result is whole-source or runtime acceptance.

All implementation/check writers and focused attempts were drained. Read-only preflight confirmed the two exact owned
disposable engines, five schema-scoped accounts and no other fixture connections; they remain idle for continuation.
Execution stays at two verification and one performance opportunities used, 284,467.8637 ms retained broad elapsed
evidence and 111 historical focused attempts. The unused final verification controller is a draft whose scope predates
later additions; it must be re-investigated, reviewed, frozen and admitted before any start.

Remaining work includes finite caller/host adoption, P8 application's unresolved issuer branch, P9 remedies and
controller/browser/coordinator/transfer/registration integration, lossless P10 code preparation and applicable final
verification. Event creation starters, Activity timed-self binding and RF01 delivery design remain open. Source-owned
finance/deadline behavior is already required to be preserved; its lossless
retirement representation is a code-preparation obligation, not authority to invent a finance capability or reopen a
settled feature decision. No whole P6–P11 completion, live activation or installed cutover is accepted.

## 17 November reconciliation implementation continuation

The maintainer subsequently directed full implementation of the preceding plan, narrow interpretation of each approval,
explicit individual decisions for concept deviations, and three prospective verification plus three prospective
performance opportunities. All important findings, decisions and questions must be delivered in the final answer. The
authorization amendment records that actual scope; it does not permit live cutover, installed conversion, unselected
Event defaults, missing-issuer claim interpretation or notice operation. The root receipt and
ignored execution ledger are under `artifacts/permission-next/`; earlier ledgers remain intact.

### Staged implementation and material review corrections

Packing/Drivers finite actions and mutation adapters use actual catalogue prerequisites, saved item ownership and the
existing item/membership writers. Own-item permission is an independent finite alternative; Packing's needed-by-everyone
flag and ordering retain their separate grants. Existing direct/versioned create/patch callers adopt one extracted real
business owner without changing their legacy authority or coercion/error behavior.

During individual-assignment removal work, the author and root incorrectly extended Profile-reference coordination to a
non-writing target assignee, adding discovery/locks and malformed/missing-Profile gates. The first independent review
also missed this authority deviation. Root later traced the actual DELETE and C9b/C10b/C12 scope; the author removed all
added target-Profile admission and retained actor/root/item coordination, actual containment and the existing DELETE.
The reviewer explicitly withdrew affected earlier acceptance and reviewed the corrected actual source afresh. The
discarded branch received no runtime execution. Delegation/root pre-edit concurrence supplied no maintainer concept
approval, and this correction does not retroactively authorize it.

Common Access schema aliases, current policy projection, prepared controller and Vue draft reuse the existing metadata
draft/command recovery owners. Reviews corrected premature token renewal from a precommit background read, serialized
recovery/context release, and a root-found deadlock after a confirmed personal policy disappeared while another panel
was selected. The latter finding withdrew affected acceptance; fresh review accepted the corrected separation of local
navigation/discard from token-dependent edit/Save. Actual mounted-component adverse cases were added. These prepared
consumers are not live normalized Settings adoption.

Generic link management implements fresh qualified creation/list/Copy/metadata/discontinuation through the existing
coordinated owner. Fixed pair comparisons are order-independent; expired/revoked/zero budget and submitted-field
conflicts retain exact semantics. Valid all-retired offers remain inactive preserved evidence rather than making the
whole list unavailable; unknown/malformed pairs still refuse. Claims, preview, personal writes and decrement are not
thereby implemented or authorized to invent missing-issuer behavior.

Retained-own nonfinancial reading uses actual assignments, owned Drivers offers including empty ones, saved Activity
roles including unoffered roles, and saved dietary information independently of current editing settings. One held
controlled-actor snapshot supplies source validation and fresh masks for ordinary Open and independent containing
description/shared text. Finance composition stays with invoice readers/presenters: actual registration rather than
recorder attribution, closed/organizer-only pools, applied beneficiary evidence without payer rows, saved
factor/exemption/adjustment values, correcting signed settlements and source-owned warnings. No contacts, raw
calculation snapshots, other payer balances, mutation flags or filesystem paths enter that component. The independent
review found a missing settlement warning for a beneficiary without a payer row; the existing warning presenter is now
called independently of share presence and the adverse oracle amended. Runtime proof is recorded separately.

A second nonauthor finance audit subsequently found that no-payer beneficiaries also lacked the existing pool's
needs-recalculation warning: it was available only through actual payer-share presentation. The earlier scoped finance
acceptance was incomplete for that output. The private common pool context now projects the same saved boolean as
existing invoice presenters, and the pre-correction beneficiary fixture explicitly requires it. This adds no
calculation, pending coverage disclosure or new authority; fresh source review precedes runtime proof.

Atomic prepared Packing/Drivers/Activity creation reuses the actual writers and current configured Session owner.
Current original generation and all real submitted Profile references precede Event/root/FK locks. Native INSERT
precedes exact typed-root retained-state inspection across five normalized and two legacy owners; any retained state
refuses and rolls back the new birth/children, preserving original rows without a prebirth probe, rekey or retry.
Initial final policies/Groups/accepted pairs and fallible receipt preparation share that transaction. Duplicate shares
the actual old/new content projectors, requires source Read/Duplicate plus independent information Read, and uses fresh
destination starters rather than source policy. Prepared browser creation composes the existing metadata draft and sole
creation command, represents an absent token honestly, retains explicit Inherit and unresolved omissions, and withholds
actor/mount/incompatible-definition submissions without erasing entered values.

Normalized list title/description baselines and sparse saves extend the existing metadata owner, not a parallel writer.
Current ordinary/information Reads and finite field Uses precede values/comparisons, parent/archive facts remain
omitted, and response preparation can roll back the same actual sparse write. Activity's prepared slot
baseline/patch/Add/delete/order and finite action view use original Session then actor and the existing Event/sorted
sibling graph coordination. Role selections compare as detached sets; partial/repeated/signed ordering and native
dependent deletion retain their actual source semantics. No timed self-action deadline mapping is inferred.

The new finite Activity view exposed an incomplete earlier P5 source check: the offered-role query filtered foreign plan
roles before normalized ordinary-view projection, so a native-FK-valid cross-plan mapping disappeared. The earlier
scoped acceptance of that normalized source was incomplete and is withdrawn; the original review's bounded observation
remains historical. Fresh review accepted an explicit complete-source query mode at the same DBAL owner, preserving
missing/cross-plan role evidence for refusal before normalized projection. Both prepared ordinary and finite action
views select it. Default legacy query behavior remains unchanged under the adaptation boundary; no broader legacy repair
was silently authorized. The action-order token was also corrected to the original full versus oversized-window source
scope rather than the displayed calendar subset. Real adverse source/token oracles were added; no runtime proof is
claimed by source review alone.

Link create/edit/discontinue now optionally invoke the existing synchronous response-preparation contract inside their
actual held transaction. A preparation rejection rolls back fixed definitions/pairs, submitted metadata or revocation.
Read/list/Copy responsibilities and existing behavior without a callback are unchanged; this adds no claim, notification
or asynchronous preparation guarantee.

### Prospective opportunity 1: performance

The root froze and admitted one serial two-engine measurement batch on separately owned disposable MariaDB/MySQL
containers, loopback ports, exact labels and schema-only accounts. No installed/shared database was used. Actual broad
elapsed time was 76,447.8891 ms. Both engine children passed the complete mixed serving and migration refusal/
preservation oracles. Boundary instrumentation remains ignored diagnostic code; overlapping TypeORM metadata phases are
explicitly inclusive and must not be added into a claimed residual or CPU cost.

For 1,000 simultaneous mixed requests, cold p50/p99 were 382.989/477.615 ms on MariaDB and 456.651/583.182 ms on MySQL;
immediate-repeat p50/p99 were 6.356/11.466 and 5.248/11.164 ms. Expired and writer-overlap waves also completed without
oracle/error failures. These figures do not satisfy or prove the general few-millisecond objective, hosted timing or
normalized HTTP adoption. Instrumented observations are not a before/after speedup.

At 100/1,000/5,000 rows per historical permission table, migration preflight took 847.547/2,277.199/30,023.150 ms on
MariaDB and 400.137/360.091/808.204 ms on MySQL. MariaDB's five sequential orphan probes accounted for
28.783/1,682.495/29,292.119 ms inclusively at those sizes, localizing the scaling problem. No production probe,
identity/storage design, multi-query source alternative or index was selected or changed from these measurements.

### Prospective opportunity 1: verification and exact repair

The root froze and admitted both complete `permission-information` and `permission-links-management` owners, serially on
MariaDB then MySQL. Actual broad elapsed time was 38,912.1932 ms. Each engine passed the then-current 13 information
cases, but the five link cases were skipped after a framework fixture-hook parsing failure. Both native runs therefore
failed; neither the process exit nor skipped cases are a passing link proof.

The hook was corrected to a native async `beforeAll` that invokes the existing guarded fixture inside its body,
preserving initialization, assertions and hook budget. Independent review accepted the correction. One exact MariaDB
link-creation case passed its first focused repair invocation; all other link cases remained unverified at that point.
The shared focused ledger increased from 107 to 108 actual attempts, without resets or automatic retry. Combined new
broad elapsed evidence at this point is 115,360.0823 ms; one of each category's three opportunities has executed.
Prepared later plans are not completed execution or additional proof.

### Prospective opportunity 2: complete targeted owners and fixture repair

Root and independent review froze four exact database-free owners (Access, prepared creation, existing metadata draft
and Session admission) and ten full integration owners, run serially on MariaDB then MySQL. The controller compared
complete authored/untracked and recursive generated inputs, verified owned targets, checked actual schema-3 admission
and retained native PID/log/report completion. No retry or framework budget changed. Actual broad elapsed time was
169,107.7814 ms; every declared child completed naturally.

The batch failed: database-free 97 passed/1 failed of 98; MariaDB 108 passed/2 failed of 110; MySQL 107 passed/ 3 failed
of 110. No filtered pending cases are counted as passes. All six link, twenty-one information, one Access, five
contribution and sixteen atomic creation cases passed on both engines, alongside the other successful cases. Three
distinct new-test failures prevented parts of their own later oracles from executing:

- The creation browser fixture used an invented return-path family. Actual navigation correctly selected its permitted
  dashboard fallback, so the intended lazy-destination failure assertion was not exercised.
- The finite Activity view fixture omitted a required explicit UUID before the view ran.
- The role test compared the native tinyint value `1` with a boolean instead of asserting its exact logical value.

Affected authored test-witness acceptance was withdrawn. Independent review accepted test-only corrections:
the actual Packing destination plus explicit lazy-loader/origin assertions, an explicit fixture UUID, and an exact
numeric-one assertion followed by strict preservation of the original native value/name/description. All later
assertions and framework budgets remain. Each corrected case then passed its first exact focused invocation: one
database-free creation case and one MariaDB case in each Activity owner. Excluded sibling cases were not reexecuted in
those checks. The retained focused ledger increased from 108 to 111 attempts, with no reset. Production source and
generation were unchanged by these fixture repairs; final aggregate and repaired MySQL Activity proof remain separate
declared work.

The additional MySQL failure is in the unchanged personal Overview visibility upsert, during the existing mixed Overview
scenario. Source tracing identifies the generated-value hydration path after native SQL; the precise result packet was
not captured, so the proposed no-op/zero-ID mechanism remains an inference. The general-defect/adaptation policy puts
that independent persistence repair outside this permission delta. It is recorded once as
`OVERVIEW-MYSQL-REPEATED-VISIBILITY` in the existing defect register; the source/case remain unchanged and the failed
MySQL aggregate is retained. No earlier failing baseline, skip or completed repair is claimed. Combined new broad
elapsed evidence is now 284,467.8637 ms; two verification opportunities and one performance opportunity have executed.
Prepared final plans add no executed result.

## 17 November current P0–P5 critical review

The maintainer requested a critical review of existing P0–P5, answers to established review questions, a reconciliation
plan and an assessment of whether the rest can proceed. This request authorizes review/planning, not implementation,
another verification/performance opportunity, installed-data work or normalized activation. The tree was initially clean
at `576c474`. Root selected the permission profile through the shared bootstrap, retained the actual
authorization/identities in the ignored caller receipt and delegated three read-only nonauthor reviews: P0–P2
foundations; P3 evaluation/source/query/cache; and P4/P5 administration/delivery. Delegates inherited root's
discovery/read context, including earlier status/rationale excerpts; none authored the examined implementation. Each
reconstructed governing requirements independently before judging source. Root separately checked source, findings and
evidence.

There is no additional enumerated current question register in the inspected working references. The historical 25
responsibilities are repository-repair partitions, not 25 current permission questions. The following answers cover the
governing semantic/maintenance review criteria and the concept's twelve documentary acceptance scenarios; they do not
revive withdrawn proposals or substitute counts for examination.

### Current review answers

| Review responsibility                      | Answer, evidence and limit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
|--------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Authority and actual completion            | P0/P1/P2 and dormant P3/P4 plus prepared P5 have their exact approvals. AUTHORIZATION's P5 amendment retains P6/P7/P9/P10 prerequisites. Prepared readers are not live adoption; no new blanket acceptance or authority follows.                                                                                                                                                                                                                                                                                                                      |
| One shared system and outside-host reuse   | Catalogue validity derives from application ENTITIES; finite operation/default bindings remain separate. Survey storage and same-UUID cross-type isolation are real witnesses in permission-storage. No fabricated Survey action, Event relation or second host registry is needed.                                                                                                                                                                                                                                                                   |
| Four responsibilities and trinary values   | Catalogue/resolution and administration preserve independent Use/Share/Appoint/Pass, explicit Allow/Deny and absence/Inherit. Management is not business Use and inspection does not authorize mutation.                                                                                                                                                                                                                                                                                                                                              |
| Growth and retirement                      | Permanent allocations, variable vectors and retained inactive historical identities support additions without rewriting unchanged policies. Finite starter snapshots deliberately do not auto-enroll future keys; this is not duplicate catalogue authority.                                                                                                                                                                                                                                                                                          |
| Physical storage and identity              | Inline canonical/layout/Allow/Deny fields, personal subject/uniqueness, row identity/attribution and existing bases match approval. Storage packs/writes the final policy atomically; readers do not compile. UUID admission/comparison and backend allocation retain one owner, ordinary string mapping and create-only inserts. No new transformer, namespace scan or revision mirror is justified.                                                                                                                                                 |
| Defaults and manual drafts                 | Finite local starters, sparse presets and two independently mandatory connection Uses remain distinct from actual grants and conversion. Event defaults explicitly report unselected values; P7 must trace them, not infer values by analogy or relabel omission Inherit.                                                                                                                                                                                                                                                                             |
| Detailed/mask/SQL equivalence              | resolution supplies common precedence and winner-first Event qualification to detailed, compiled and relational consumers. Complete-source preflight precedes protected query matching/count/group/page. Current retained parity receipts have no mismatches at their fixture scopes; they are not a proof over every possible source graph.                                                                                                                                                                                                          |
| Event inheritance and connection exception | Same viewer/pair is evaluated at Event first. Broad optional sources require actual registration; qualifying named/selected-Group/Event-owner winners retain their precise positions. Local equivalent positions and equal-origin Group Deny are preserved. Anonymous has no Event input. The two positive connection Uses remain deliberate independent floors, not content Read.                                                                                                                                                                    |
| Failed versus absent evidence              | Complete frames and raw selected identities are checked before protected ownership. Missing/dangling/corrupt evidence is unavailable, not an empty policy. No new native-schema fail-open defect was established. An altered-text-schema grammar asymmetry in SQL source-reference validation is a limited unproved case, not an established reachable defect in canonical UUID/ASCII storage.                                                                                                                                                        |
| Freshness, capture and cache               | Synchronous capture detaches identities and selections. Only approved ordinary complete masks use fixed successful-return TTL; failures are not retained and hits do not extend expiry. Detailed/batch/collection/manager/command/credential/assessment paths remain fresh. Manager results cannot enter global RAM before commit; bounded approved ordinary staleness is not a defect.                                                                                                                                                               |
| Guarded Save and conflict behavior         | commands consumes pre-change authority, checks current/proposed Group decisions, compares responsibility blocks and complete sets, and performs association consent before local grants. A later denied/stale component rolls back the whole ordinary Save. No proposed grant can authorize itself; restored current values remain valid without counters or replay.                                                                                                                                                                                  |
| Inspection and privacy                     | Broad local policy/header visibility is separate from G03 rosters and credential authority. Minimal identity/count projection, association HMAC evidence and optional-only responses preserve boundaries. Descriptions, participants and actual Event information are independently projected; complete canonical calculations precede redaction.                                                                                                                                                                                                     |
| Association and lifecycle                  | linkage checks actual child/destination rights, qualifies even no-op probes and clears ended optional selections/recommendation consequences through existing owners. Feature cleanup composes exact permission/domain deletion on one transaction, preserves unknown evidence and refuses a surviving root. Archive/restore preserves data/files. Creator-independent link lifetime is storage survival, not P8 issuer authority.                                                                                                                    |
| Actual shared adoption                     | Prepared list/Event/Activity/Overview/export/finance adapters use real projection/calculation owners, while live routes retain legacy authority. Survey intentionally exposes structure rather than ballots/respondents. Complete Access, retained-contribution, generic-link and finite action workflows remain later work; switching a flag or adding fallback grants would violate the approved boundary.                                                                                                                                          |
| Migration, preservation and recovery       | Reviewed source preflights both schema sides, collisions/dependencies and full-row digests before DDL, retains an exclusive manifest and restores FKs; down refuses. Manifest/digests are not backups and DDL is not atomic. Failed conversion needs reviewed recovery against original evidence before reentry. P10 conversion of actual legacy permissions is not implemented by UUID canonicalization. Item/unknown/unmapped source states require lossless representation or unchanged-evidence refusal.                                          |
| Performance and footprint                  | Latest serving waves complete 1,000/1,000 with no oracle mismatch: cold p99 about 472/509 ms and immediate warm p99 28/18 ms on MariaDB/MySQL. This improves the superseded refusal/large-UNION baselines but does not meet the general few-ms objective. MariaDB preflight takes 444/1,788/39,167 ms across 100/1,000/5,000 rows per historical table; the whole-phase result does not attribute cost to one join. The bounded 2.95× allocated-page ASCII/native comparison is not application-wide sizing or authority to reverse approved storage. |
| HTTP, workload and evidence quality        | Successful HTTP/browser measurements are active legacy routes, not normalized HTTP capacity acceptance. Latest native all-runner work took about 38m11s; the complete below-20-minute/hosted goal is still unproved. Node 24.13.0 differs from documented CI 24.15.0. No engine ranking, installed distribution or UUID-induced regression follows. Earlier failures remain failed at their original scope.                                                                                                                                           |
| Five-year maintenance                      | Retain the single catalogue/resolver/compiler/source/DBAL/cache direction and actual identity/comparison/transaction owners. Principal costs are finite host/default/consumer-map upkeep, permanent allocation retirement discipline, polymorphic cleanup and partial-DDL recovery. No evidence justifies another evaluator, host registry, cache hierarchy, FK registry or persistence journal. Universal storage is demonstrated beyond initial hosts; universal product adoption is not.                                                           |

Relevant inspected owners include catalogue/defaults/presets; evaluation/resolution/compilation/evaluator;
EntityAdminService's compiled source construction; PermissionQueryService's integrity/admitted relations;
management/administration/commands/policies/cleanup; delivery/inspection/discovery/information; event/linkage and
event/lists/activity reading; normalized entities/PermissionStorageService; and the consolidated
CanonicalUuidPermissionStorage/uuidCanonicalization migration. Reviewers inspected relevant adverse test bodies,
including invalid inactive sources, inheritance ties, partial Save, roster privacy and recovery refusal. Source
inspection is not execution of those tests or inspection of an installed schema.

### Twelve concept scenarios reconciled

| Scenario in concept Part II §12                                  | Current answer                                                                                                                                                                                                                      |
|------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1. Own-item field edit versus collection order                   | P1 separates identities; actual finite action adoption remains P6. No completed workflow claim.                                                                                                                                     |
| 2. Packing creator cannot bypass needed-by-everyone authority    | Required FD04 exception remains; P6 must enforce initial true and later changes at actual action owners.                                                                                                                            |
| 3. Activity take/leave without extra registration gate           | Approved AR01 target, not current complete action adoption. P6 must remove both legacy extra gate and unconditional Leave shortcut.                                                                                                 |
| 4. Connection inspection without content Read                    | P3 floors and P4 limited connection inspection are prepared; they do not grant business content. Actual route/UI activation remains later.                                                                                          |
| 5. Independent Event/card/child grants                           | Prepared P5 attachment path checks all three with independent description decisions on the held snapshot, without adding registration as a fourth gate.                                                                             |
| 6. Fresh header Inherit, including Event                         | defaults explicitly selects Event header Use and emits that cell as Inherit for every audience, matching the settled header starter. P7 still owns actual creation adoption; other unselected Event starter inputs remain distinct. |
| 7. Duplicate destination defaults, no source policy copying      | Pure initializer exists; atomic real creation/Duplicate adoption remains P7. Source read and destination ownership/account/association checks still apply.                                                                          |
| 8. Independent Activity action families                          | Catalogue separates them; P6 must adopt finite structure/content/role/requirements/coordination rules and recheck asynchronous persistence.                                                                                         |
| 9. Complete standalone active recommendation target validation   | Transferred ST Activity owner, not permission-foundation completion. Preserve its current implementation boundary; adapt common authority only at actual P6 touchpoints.                                                            |
| 10. Filtered standalone overrides preserve hidden/former targets | Same separate Activity boundary; permission rework grants no replacement-workflow or omission-deletion redesign.                                                                                                                    |
| 11. Complete calculations with distinct hidden-person count      | Prepared list/Activity output calculates from complete inputs then projects allowed relationships and distinct UUID omissions. P5 live adoption/remaining outputs remain prerequisites.                                             |
| 12. Preserve item evidence without generic item policy revival   | Storage cleanup does not erase legacy EntityPermissions. P10 must explicitly handle/refuse actual residual evidence before retirement; no installed absence is claimed.                                                             |

### Evidence, disposition and next work

Root compared 828 executable source/test/contract/tooling inputs with the final verification plan's frozen hashes:
none missing or changed (raw or CRLF-normalized hashing). Existing native receipt
`all-01ccbc45-8b87-48ef-bab6-a5673e52cd3e` reports application passed, 3,086 Vitest cases and its distinct
browser/tooling owners; the retained affected MySQL report has 105/105 passed, none pending. The earlier two failed
implementation verification opportunities and first failed performance aggregate remain preserved. This review ran no
application suite, focused test, benchmark or database operation and consumed/reset no such opportunity or attempt.

No new blocking source defect was established in these examined responsibilities. Earlier P3/P4 statements that final
runtime conformance was wholly pending were reconciled to the current retained scoped proof; they must not be read as
live adoption. Other historical plan statuses retain their original source-scoped limits. The actual next plan preserves
independent P6–P11 work, Event-default trace requirements, actual conversion/refusal obligations, assessment/notice
prerequisites and open performance measurements. A general target supplies no optimization authority or routine
documentation gate. Any new implementation/measurement needs its actual scope and reviewed admission.

The technical assessment permits planning and individually authorized dormant P6–P9 development from the retained
foundation. It does not grant blanket implementation approval, normalized activation, installed-data conversion, legacy
retirement or whole-system sign-off. The current review does not independently accept every earlier fixture rewrite,
prove all interleavings, inspect production distributions, or perform an operational recovery rehearsal. Fresh review is
required for each actual subsequent substantive correction and its real callers.

## 16 November UUID investigation and implementation authority

The investigation found 73 UUID-mapped columns (16 generated primary keys, 53 implicit joins and four explicit columns),
eight additional polymorphic references and 67 RelationId declarations across 45 entity tables. Database-free
installed-TypeORM probes verified plain-string generation/mapping and exposed inverse RelationId loss when parent and FK
spelling differed. Independent review rejected the initial case-preserving proposal, required separate
canonical-spelling/storage decisions and identified Session HMAC and browser Packed continuity. These probes used
controlled ORM metadata/results, not production database round trips or performance tests.

The maintainer approved R1–R5 from that final plan and then expressly directed full implementation, independent critical
review, removal/consolidation of non-production migrations and separate decisions for polymorphic IDs. Actual scope is
retained at AUTHORIZATION; this record supplies no broader authority. Prior failed binary/journal attempts and their
run/attempt ledgers remain evidence, not approvals or reset opportunities.

The pre-UUID active plan recorded 25 passing focused invocations across 20 cases, at most two per case; two repaired
test-only failures did not change the latest native full run's failed verdict. Its normal-load batch took 26 minutes
46.737 seconds and its recorded broad consumption was 93 minutes 56.201 seconds of 70 minutes across three complete
opportunities. The Git timing diagnostic found predominantly temporary-write cost, not an approved optimization. These
are that earlier repair's source-scoped observations, not a reset or current UUID acceptance.

Implementation relocated shared UUID semantics to the browser-safe owner and prepared concrete writer admission,
ordinary scalar options, Packed compatibility and the consolidated unpublished migration. Actual decorated metadata then
disproved the proposed Generated/varchar recipe: TypeORM forces its logical UUID type. Explicit generation ownership
remains unapproved. Native-MariaDB source review also identified invalid length metadata on three partial FK
conversions; those edits and the generated bases were deferred together, withdrawing their affected acceptance. No
driver/library patch or generation workaround was made.

Independent review corrected pre-mutation admission for empty finance replacements and complete recommendation/ override
UUID sets, retained exact Session/frozen evidence, and corrected decimal reconciliation and dependency inspection in the
migration. One new mounted Packed other-tab regression passed on its first focused invocation, recorded in the existing
root ledger; no broad command or database operation ran in this implementation turn. Server/frontend/SSR/test typechecks
and the development checker passed at their recorded source scopes. Ordinary checks do not establish real ORM,
migration, recovery or performance acceptance. Automatic review twice rejected the separate legacy ACL
target-normalization patch despite the R1 evidence; target handling remains unchanged pending an explicit exact
decision. Numeric/unknown evidence and the polymorphic storage model remain preserved.

Further nonauthor review rejected reusing the recorded unpublished migration identity: TypeORM would skip the new
transition on valuable non-production databases that already recorded it. The R4 consolidation therefore replaces only
that source with `CanonicalUuidPermissionStorage1794787200000`, preserving prior execution records and all 25 older
migration identities. Added unrun fixtures exercise real executor selection and explicit manifest-based recovery after a
committed FK DROP; a schema reset is not claimed as recovery evidence.

## 9 November repository-wide correction

The maintainer rejected the preceding run's cohesion, layout, shared-contract and readability claims and required
inspection of every repository file, ordered correction steps, independent review after each step, one full
establishment run after implementation, at most three bounded local repair attempts per failing case, and one final full
verification run. The current plan retains those activities and later permission-phase dependencies.

The initial tree was clean at `8eadc76` (805 files changed in that commit). The tracked-file inventory contained 942
paths. Independent governance review corrected misplaced plan status and obsolete run-authority wording; the 9 November
amendment records only the explicitly requested rules, not implementation acceptance. Class-family review compared all
42 relocated class bodies and 21 abstraction/decorator definitions, preserved distinct error identities and dependency
order, removed the unused InternalError, and caught six missed cleanup namespace references before acceptance. Strict
server and frontend checks passed at that scope.

Layout review inspected 174 moved owners plus repository import consumers. It invalidated the first relocation result:
repeated path substitution broke 124 references, and directory misclassification changed two proof-path guard literals.
Both were corrected. Fresh independent comparisons found unchanged executable/Vue bodies and no unresolved imports
across the reviewers' actual inventories. Twenty-three emitted JavaScript siblings were preserved in ignored artifacts
outside authored source; their emitting process was not established. No test suite had been run at this checkpoint.
Later full development diagnostics exposed the still-unamended multiple- class checker; earlier clean checks do not
establish acceptance of that completed source delta. Whole-repository readability and runtime acceptance remain
incomplete.

## Provenance and consolidation boundary

On 8 November the maintainer explicitly required consolidated history and prohibited completed-work ledgers in profiles,
plans and similar documents. This record consolidates the earlier profile/status narratives and the 26 entries formerly
under this directory. Their exact committed originals remain recoverable from repository commit
`b96741a09a4845d49c283b63a138ccf66ac8818c`, under the same `docs/permission-rework/` paths. The consolidation's source
inventory and original bytes are additionally retained in ignored `artifacts/governance-repair/` during this task. Those
artifacts are working evidence, not another maintained historical publication.

The source groups were pre/post-handover AUTHORIZATION, PROFILE, P0/P1/P2 status, caller/domain/conversion and
decision-support snapshots; their PRE_AUDIT_SNAPSHOTS and P1_COMPLETION manifests; the 5 November mixed plan and its
section manifest; the 6 November C-repair mixed plan and its manifest; the foundation review/results; the full-suite
workload record; and the P3, P4 and P4/P5 review records. The former README only routed those records. Original concept
input and approved authority documents remain at their existing owners.

The 9 November authority cleanup additionally classified the former 880-line authorization narrative. Its 80,489-byte
source has SHA-256 `901f26ba8423e2829935a74f88ad2972e9094b18638b1c059ce0a82fb0a9aadc` and is preserved in the task's
ignored caller-held context source at `artifacts/governance-repair/context-final-docs.json`. Current approval scopes,
dated conversational provenance, referenced anchors and immutable input identities remain in AUTHORIZATION. Its original
integration baseline was commit `64f200a8eb5aa89f95f07b41cdfa4d066999257a`, package 0.2.3; that provenance does not
identify the present worktree. Commit 5415992 supplied only an example of a former frontend profile, never authority to
activate that profile's frozen-guide rules here.

The 5 November plan snapshot had 239,215 bytes and SHA-256
`5856acd79b732999b7a1c3d59680ee19683e7cfed40ea183c3099604facea0e6`. The 6 November C-repair snapshot had 33,028 bytes
and SHA-256 `ab70144da7a5955014c792deeda45c29f88525df954e9954a2938dd55f2a783f`. These identities establish those
original files, not the accuracy or approval of their contents. Links in the original snapshots resolved relative to
`docs/permission-rework/`. Original pending statements need the later actual dispositions before interpretation.

## Handover correction and P0/P1

The repository-wide 8 November repair also classified the architecture-remediation profile. Its chronological approval
narrative was removed from the profile; current scoped rules remain there, and the original decisions are retained at
DEC-007's architecture/convention boundary section. The source profile is recoverable at the same commit identified
above and backed during this task as `artifacts/governance-repair/original/ARCHITECTURE_PROFILE.md`. This changes
document responsibility only; no earlier R-number approval transfers to another answer, no previously rejected patch
becomes accepted, and no new runtime implementation or rehearsal is authorized.

The 30 October audit withdrew a 50-key prototype's semantic acceptance. It had confused universally valid common
capabilities with current host operations, proposed four untraced Event proxies and introduced unsupported notice
tracking. The corrected foundation has 46 definitions, separates common semantic identities from nullable host bindings,
and keeps specialized capabilities at their actual owners. Its new-association initializer uses 70 optional shared pairs
plus two mandatory connection Use inputs; it grants no new role or authority.

The source inventories recorded 237 unique authored API operations, 192 relevant domain operations and 21 legacy bit
positions at their stated baseline. No installed database was inspected. The corrected static foundation's 76-case suite
and server/test typechecks passed at that checkpoint. Earlier 62-case/prototype acceptance remains superseded. Three
source owners cross-reviewed nonowned work; a fresh handover reviewer examined actual concept evidence, source and
inventories. That bounded review did not establish later operational or schema adoption.

## P2 ownership, identity and persistence corrections

Earlier P2 compliance acceptance was withdrawn when concrete permission tables, optional-source reset and cleanup
eligibility were placed inside generic EntityLifecycleService and ArchiveTypes. R4/R6 authorized cleanup effects, not
mixed ownership. Corrections restored generic lifecycle facts/locks/transactions, concrete permission DBAL, and
feature-owned cleanup/linkage composition at real deletion/relink callers. The corrected boundary passed 74
real-database cases, including Event-hosted children; those observations did not validate the rejected placement.

Other earlier reviews missed physical cleanup-scope preservation, header identity/attribution, universal resource reuse,
read overfetch/consistency, actual writer adoption and migration bootstrap compatibility. The five-year assessment
separated required corrections from individual mechanisms; later R2/R3/R4/R6/R7 approvals govern only their presented
scope. The proposed issuer-deletion R5 was rejected: creator deletion must not erase permission links or their fixed
pairs. Current issuer authority at application remains distinct from the link's lifetime.

The rejected hierarchy and permission-revision counters were removed; neither normal tracking nor another mirror may
substitute for them. Existing UuidBase/TrackedBase, application-wide root identities and actual metadata remain owners.
Personal/audience headers preserve their own identities, attribution and empty-policy lifetimes.

R7 resolved a reproduced Profile-default/member lock cycle through existing account/Profile/resource coordination.
Corrections covered scalar-FK header locking without a late Profile upgrade, physical UUID spelling for FK writes,
current recipient facts under pinned snapshots, Guest physical aliases and unplanned owner movement. Migration review
also found extra FK, future cascade, uniqueness and index-prefix/type hazards; refusal-before-DDL and harmless-extension
controls were added. Historical native/text and race checks support their actual exercised boundaries; no installed
schema, distribution or applied migration history was inspected or changed.

## Representation, freshness and extensibility decisions

The 5 November D1/D2/G1 answers approved canonical JSON inline on real policy rows, row-only tracking, persisted
writer-produced Allow/Deny compilation and ordered dormant P2/P3 foundation work after concept reconciliation. They did
not approve six fixed physical words, a catalogue capacity ceiling or rewriting unchanged policies on catalogue
additions. Their later attribution to those choices was withdrawn.

The repair retains compact self-contained canonical tuples, permanent pair identities, variable binary vectors and a
static encoding format; missing pairs inherit and retired pairs are ignored. Reads do not compile or repair storage.
Early compact measurements found 12.188 MiB for tuples, 13.734 MiB for normalized string-key cells and 24.234 MiB for
verbose JSON on the recorded matched prototype. That evidence did not independently reverse D1 or establish final
SQL/runtime performance. The foundation's 239 unit, 77 current database and 13 migration cases passed at their stated
checkpoint; a 22/22 physical subset had 98 skipped cases and was never a full legacy-matrix pass. Larger interrupted
fixture attempts retain no complete verdict.

Ordinary point reads use the approved eventual process TTL, common getter, existing settings/jobs, successful-return
timestamps and periodic cleanup without writer invalidation. Detailed, batch, collection, command, credential and
assessment evidence stays fresh. A1 specifically approved bounded ordinary-miss batching, not neighboring optimizations
or a performance target. U/C decisions retained MySQL, exact UUID-value comparison, opaque token/provider text and
actual containment while rejecting additional namespace qualifications and two SQL shortcuts. Their exact individual
scopes remain in AUTHORIZATION; earlier faulty acceptance was not retrospectively restored.

## Complete test workload

The investigated workload covered 186 files, 2,587 registrations, 3,347 expanded cases and 19,243 authored assertion
sites at that checkpoint. Forty-six investigated cuts and two added regressions left 44 fewer expanded cases than the
earlier 3,391. Distinct physical-type, race, authorization, geometry, generator, Git/index and source-server witnesses
remained; retained cases stayed in routine CI. These are historical counts, not future catalogue limits.

| Earlier full run          | Actual primary verdict                    | Measured local stage sum |
|---------------------------|-------------------------------------------|--------------------------|
| 1                         | 3,344 passed; 3 failed                    | 20m32.763s               |
| 2                         | 3,343 passed; 1 failed; 3 without verdict | 18m55.532s, incomplete   |
| 3                         | 3,346 passed; 1 failed                    | 19m50.069s               |
| 4, separately approved R1 | 3,344 passed; 3 invoice timeouts          | 20m42.247s               |

Run 4's measured stages included build/typechecks (3m35.054s), 16 MySQL compatibility witnesses (1m18.050s) and the
primary controller (15m49.143s). All 3,347 primary cases had native verdicts; advisory stages also ran. The later
49-case invoice pass took 43.040s after fixture repairs, including the final three cases individually; it does not
relabel run 4 as passing. No clean whole-suite result on those final sources or hosted complete-CI timing was
established. Local summed stages exclude ordinary gaps, service/install/transfer overhead and hosted analysis.

Repairs retained meaningful assertions and ordinary case budgets: Activity recommendation readiness and explicit
navigation Retry; Event committed restore/resume synchronization; real generator watcher output in isolated copies;
populated migration cohort restoration; and direct invoice credit-mode fixtures without redundant empty
transactions/reads. The largest recorded cases included release checkout/branch protection (179s), staged Git/index
checks (159s) and generator determinism (95s). Nested/parallel timings overlap and cannot be summed as wall time.
Thirty-two earlier redundant task dumps totalling 82.67 MiB had already been removed under the maintainer's instruction.

Old absolute deadline/controller interpretations caused interruptions and missing verdicts. The 7 November
relative-verification amendment superseded them prospectively: actual broad execution starts its clock, active admitted
runs finish naturally, and one-test repairs have a separate shared three-invocation ledger. Old V1/V2 and interruption
bounds remain historical; they are not new allowances. The present 8 November repair request provides three new full
verification runs, tracked separately from the four historical outcomes above.

The superseded procedure's long quotation was also removed from the active Development Policy under the current
consolidated-history correction. Its original source is recoverable at the policy path in commit
`b96741a09a4845d49c283b63a138ccf66ac8818c`. It formerly began the allowance at the first executable check, counted
interactive repair/review, admitted one final batch and specified absolute stops/cancellation plus bounded cleanup.
Those rules are historical, not an alternative to the current relative non-cancelling phase contract.

Earlier V1/V2 and interruption-resumption approvals covered bounded tooling, historical-migration and Survey
verification continuations, not standing permission to repeat them. Their observed UTC windows, selected groups, closed
clocks and agent-stop interpretations were removed from live authorization during consolidation. The later
relative-policy amendment governs prospectively; neither relocating those records nor a remaining full-run slot creates
another time allowance or changes an earlier failed or missing verdict.

## P3 inheritance review

The exact Activity example passed through detailed/batch, fresh compiled and SQL paths on MySQL and MariaDB:
registered Profiles inherit Event Profile-audience Read, nonregistrants do not, and an unregistered named recipient
does. Removing registration revokes the former while the named grant survives. Unrelated named information cannot
qualify ordinary broad Read. Local equivalent explicit values win; failures are not absence.

The maintainer subsequently rejected R1 narrowing the deliberate connection exception. Broad positive connection
Read/Use and Manage/Use may qualify identified nonregistrants, independently of ordinary content. Limited connection
title/type, relationship/Event context and owner display remain deliberate; content/description/roster/files/finance do
not follow. Approved ordinary TTL can briefly retain registration-derived access; fresh contexts do not.

The batch passed 203 unit and 84 MariaDB cases; MySQL passed 54 and failed one PAD SPACE fixture assertion. The fixture
was corrected for actual MySQL NO PAD defaults and restored its column in finally; the exact case then passed on both
engines. Three focused invocations were used, including an initial no-case selector. Broad execution was 355,891 ms; the
original failed verdict was preserved. Owned fixtures were retired; no live activation occurred.

## P4 guarded operations and later privacy correction

P4 added dormant guarded policy/Group/association operations using captured actors, fresh manager-bound authority,
existing R7 locks, pre-change qualification, atomic ordinary Save and current-value comparisons. No counter, mirror,
second draft/token engine or mutation replay was authorized. Survey exercised generic policy storage without inventing
Survey association operations. Access visibility and group-roster disclosure remained separate.

Independent review corrected empty-header qualification to allow independently effective Appoint as well as Share,
protected private comparison values with configured-secret/field/resource/actor HMAC, and moved association consent
before local writes. The batch passed 76 unit cases; each engine passed 18 integration cases and failed one header
fixture lookup. The corrected header and an added Guest control case each passed once per engine, giving 20 distinct
integration cases current passing evidence. Broad execution was 224,148 ms. These scoped results were never a clean
whole-workload result.

The next critical review invalidated association/optional-selection privacy acceptance: unchanged association probes
skipped connection authorization; unchanged optional sets bypassed AD qualification; optional-only editors received
private Event identity in responses/tokens. Corrections require appropriate authorization before no-op diagnostics, keep
optional-only response data to `changed`, and protect both token fields. The operation discriminator is chosen
internally, never from request data; actual relationship changes cannot enter the optional-only path.

## P5 staged source and delivery work

Staged reading captures actor/control before waiting, uses one fresh snapshot, requires ordinary Read before real source
callbacks and preserves physical root spelling after logical UUID admission. Anonymous Everyone Read is supported;
readable independent children do not require parent content Read. Known-attachment reads separately require actual
matching association and Event attachment authority.

Source/query work covered pre-count/search/page overview authorization, title-only connection selection, roster-scoped
omission counts, complete occupancy calculations, independently protected Event information, Activity text and workload,
Survey answer omission and retained-own invoice/proof boundaries. Shared PDF/Pug projections omit denied families. Read
contracts and Vue consumers distinguish omitted private fields from admitted null and preserve genuine drafts while
retiring revoked protected source fields. This did not establish live normalized route/view adoption.

Selected read/privacy runs passed 18 cases per engine, then 21 expanded integration cases per engine. Three rendered Vue
and two PDF/Pug cases passed after two test-fixture corrections; later two real HTTP/file cases per engine and one
SSR/bootstrap case passed. Some first exact-case commands selected no case; their corrected second attempts passed and
original invocations remained recorded. Broad execution totalled 523,913 ms. A batch was incorrectly started before a
static unknown-object narrowing failure was resolved; it finished naturally, then typechecking passed after correction.
This sequencing error is preserved, not relabelled as valid ordering.

P5 remained partial: staged DTOs/source delivery were not actual full HTML/JSON/SSR assembly, live route production,
mounted interactive hydration, Survey response ownership or finance organizer admission. P6/P7 action/Access owners, P9
assessment and P10 lossless conversion/coherent activation remained real dependencies. No flag, dual-read fallback,
installed-data operation or implicit waiver was introduced. Four owned containers/volumes were removed after writers
exited and ignored credentials redacted. Native reports/attempt ledgers stayed in ignored `artifacts/p5-review/`.

## Repository-wide conformance repair — 8 November 2026

The maintainer explicitly required pre-existing as well as newly introduced cohesion, duplication, implementation
ownership, readability, authorization and history corrections, with 25 independent review/correction passes and at most
three new full verification runs. The passes examined separate responsibilities across declarations, actual callers,
source/privacy/lifecycle boundaries, migration preservation and governing documentation. They were scoped semantic
reviews, not 25 exhaustive rereads of every file; parser inventories and compiler results were supplementary.

Feature declarations were consolidated with direct imports and genuine browser/server/test boundaries. Review withdrew
an overbroad API declaration consolidation that pulled backend dependencies into browser compilation; the corrected
owners separate transport from server actors. Executable classes were separated without forwarding facades, retaining
registered ORM metadata. Shared capacity arithmetic, permission classification, source projection, test fixtures and
response builders replaced duplicated implementations at their actual consumers. A retired-worker event race and
failed-dispatch pending-request leak were corrected at the worker owner.

Missing no-loss downgrade refusals were added before writes in thirteen historical migrations. Their upgrade
implementations and identities remain unchanged; the separately approved destructive registration-settings exception
retains its exact scope. Installed data, applied history and archives were not modified.

Earlier blanket P5 and draft acceptance was invalidated again when independent review found discarded readable drafts,
restored selectors becoming unintended removals, and internal DTOs without actual response assembly. Corrections retain
independently admitted drafts, release only unavailable private sources, and require current comparison/selector review
before affected saves. Actual Overview, Survey, Event roster/attachment, selector and finance responses now reuse live
presentation owners; normalized source adapters omit unadmitted fields/actions. Connection pagination uses admitted
title/identity ordering and the shared encrypted cursor envelope, without private calendar filtering. Active normalized
route adoption remains the later coherent-cutover dependency.

Current profiles, status files and the plan were reduced to their present responsibilities; useful prior evidence and
original authority were consolidated here. Manually authored review-receipt JSON files were briefly created even in
ignored artifacts, then recognized as retrospective ledgers and removed after consolidating their useful facts here. Raw
machine diagnostics and execution/attempt receipts remain separate transient evidence. Neither those receipts nor this
history grants approval or establishes a verification result.

A further current-source review invalidated the earlier blanket documentation acceptance: AUTHORIZATION still contained
expired execution windows, repeated implementation/reviewer follow-through, obsolete pending/P0–P2 statuses and source
claims later rejected by explicit decisions. Consolidation retained the live approvals there and removed those
historical claims, including preliminary UUID namespace vacancy searches superseded by C6 and extra Profile proofs
superseded by the C-series decisions. Earlier mechanical identity/caller repairs and their withdrawn acceptance remain
evidence of their examined scope; they cannot override the later explicit removals. This changed documentation
responsibility only, without new design approval or erasing original decisions.

The current repair's first full verification batch completed with a failed verdict after 1,232,978 ms (20m32.978s) of
actual broad execution. MySQL selected 29 cases, with 28 passed and one failed, rather than the planned 40 because its
selector omitted the historical-transition suite. The all-runner workload on the MariaDB fixture recorded 3,256 passed,
22 failed, 57 skipped and four suite-level fixture errors. All four application browser suites passed; advisory reports
were clean at that frozen source. The original failed verdicts and incomplete coverage remain preserved.

Subsequent exact one-case correction witnesses passed for migration preservation, actor/draft lifecycle, tracked fixture
hooks, catalogue isolation, discovery, invoice coordination, asset delivery and generator behavior. An initial selector
matched no case, and the first focused watcher/invoice-text checks failed before their corrected checks passed. Two
actual Node one-case passes were established separately from native spec summaries after the TAP-only harness rejected
their reports; those original controller outcomes and all attempt history remain intact. Writers settled and owned
cleanup completed. These scoped results do not establish a clean complete-workload result or hosted CI timing. One of
the three authorized full-run slots is used; the consumed relative allowance requires a prospective extension before
another broad batch, independently of the remaining slots.

## Repository-wide correction follow-up — 9 November 2026

The maintainer rejected the preceding run's excessive separation of mundane class families, insufficient subdomain
layout, copied browser/server contracts and inadequate local explanations. The explicit follow-up authorizes the
corresponding policy amendment and inspection of the whole repository, rather than only the last commit. It permits one
establishment full-suite run and one final full-suite run, with at most three bounded local repair invocations per
failing case. These prospective purposes are distinct from the earlier three-run allowance and its recorded failures.

Dedicated abstract/metadata and error families were consolidated with direct caller adoption. Independent review
preserved distinct error identity and ORM inheritance/decorator targets, and caught missing namespace consumers.
Subdomain relocation retained executable behavior, worker adjacency and direct imports; review caught two proof-path
guard literals accidentally rewritten as though they were import paths and restored their original values. The
engineering checker initially lacked the amended family exception despite the policy change; that enforcement acceptance
was withdrawn and the actual bounded family rule and regression fixtures were added for later execution.

Shared-contract repair replaced copied transport shapes with generated aliases and neutral common API definitions,
preserving deliberate native/schema ordering and constraint differences. Independent expansion of existing schemas found
no validation-structure changes. A later declaration-location review found the authored Express augmentation and
generated API/localization owners still outside their intended server/shared folders. Placement acceptance was reopened
and those owners, generators and actual configuration/import consumers were corrected and independently reviewed.
Complete generated declarations and runtime output retained identical bytes; other generated declarations changed only
type-import paths. This preserves the earlier scoped shared-shape review without establishing repository-wide
conformance. Server/browser typechecks passed; configured test compilation retained two known fixture errors. An initial
plain TypeScript invocation on the Vue test graph also reported missing Vue declarations; that unsuccessful compiler
selection remains recorded separately from the configured Vue-aware result.

Readability review is proceeding through complete source partitions and actual callers. It has corrected substantive
overclaims about optional SQL storage, atomic ORM embeddings, unobserved actor changes, financial amount validation,
server-generated requirement analysis and browser glyph observation. Source inspection found that a TypeORM index
generator's textual fallback could mistake natural class documentation for runtime entity ownership; actual imported
decorator syntax now selects entities, with unchanged production registry output and a regression fixture awaiting the
test phase. Comment/tree equivalence and type/generation checks supplement these reviews without certifying semantic
completeness.

The continuing layout review found identity authentication and Profile lifecycle still combined at one large feature
owner. Five cohesive owners now separate credentials/provider provisioning, Profile selection/lifecycle and shared name
admission, with direct controller/test adoption and preserved operation bodies and transaction boundaries. Independent
review corrected wording that conflated a transaction-bound Session write before commit with request adoption after
commit. The shared permission pair comparator also adopted its existing stored-pair contract for retained historical
identities after strict compilation exposed an overly narrow active-pair type; the failed compiler observation remains
retained, and the corrected server compilation passed.

All 26 migration sources received complete source and method review, including the large Profile migration and frozen
permission inventories. Independent review retained SQL, ordering, guards and executable bodies unchanged; no migration
was executed. Reviewed tooling and unit-test source partitions received local explanations at their individual owners,
with independent acceptance remaining scoped to actually reviewed partitions. A callback formatting guard refused a
change that would indent embedded executable source text; the formatter was narrowed to preserve literal spans before
the source-only correction continued.

Whole-repository inspection and explanation repair remain incomplete. No runtime test suite or focused repair case has
been invoked under this follow-up. Automatic approval review rejected early test-fixture fixes and helper deletions
because the maintainer ordered test repair after source work; those actions remain deferred, with original assertions
and failures preserved. Two known test-fixture distribution literals remain static diagnostics for that later phase. No
installed/shared database, later permission activation or deployment was performed.

The 14 November continuation exposed missing suite and case contracts in earlier test readability work. A module
overview or named-helper explanation had been treated as closing callbacks it did not explain; the affected
complete-readability acceptances were reopened while their actual source reads and unchanged-body evidence were
retained. Fresh integration review accepted 22 added suite contracts and 17 resource, transaction or schedule callback
contracts across the frozen 20-owner checkpoint. The separate Event test review retained the limitation that a
nonexistent consuming Profile can fail its token foreign-key update before attendance insertion: its generic rejection
does not prove the claimed later rollback phase. That assertion repair remains with the authorized final test-repair
phase. Invoice presentation and PDF explanation review also required separate internal phase comments; local method
contracts do not replace explanations of implementation blocks.

Two temporary AST comparison helpers were found to return the numeric result of Array.push from a TypeScript child
visitor, which stops traversal early. Their earlier complete-tree claims were withdrawn. The visitors were corrected to
return no value and the comparisons rerun over every child; independent source/caller reviews and separately valid
comparison evidence were retained at their actual scope. Reconstructed copies of the erroneous helpers are explicitly
identified as reconstructions rather than original captures. A passing structural check continues to establish neither
comment accuracy nor semantic acceptance.

The continuing shared-owner review replaced finance calculation/email projections and guest-flow entry envelopes with
references to their canonical generated contracts, preserving private formatted/accounting and generic form context
boundaries. Error review corrected a Help fallback overclaim: a missing localized article already uses the basic
selector, while the dedicated missing-figure error permits considering a fully validated English bundle for an existing
translation. The large E2E keyword owner was split into cohesive presentation, identity, resource, transport and
database-support owners with direct callers; all existing helper bodies, including unused exports, were preserved. These
reviewed corrections provide no later permission activation or early test-cleanup authority.

## 14 November stopped repair: clean-agent handover

### Stop, purpose and cause

The maintainer stopped the ongoing repair with “Violation against runtime policy!” and requested collection of remaining
work. The next request demands an actual full handover for a clean agent and rejects the days of runtime and excessive
token consumption. This checkpoint records that state; it does not resume the repair.

Much of the preceding effort went into source/callee reading, detailed comment rewrites, relocation/type adoption,
independent review and repeated AST/token/preservation reports. Substantial source changes exist, but repeated evidence
production and serial review expansion consumed disproportionate effort while major owners remained open. No
establishment or final runtime suite was reached. The root failed to bound that ordinary-work loop and surface the
remaining scope early enough. The distinction between ordinary work and broad execution is not a reason to disregard the
maintainer's stop or automatically continue the same process.

The current authorized action is the handover. If a later instruction resumes repair, preserve its already approved
scope instead of asking again about settled class/layout/type decisions; follow any new constraints in that actual
instruction. No new product decision is requested here, and no unresolved product conflict was established at stop.

### Workspace that must be transferred

Repository: `C:/Users/jmal/Documents/Projects/2024/Surveyor`, PowerShell, branch `frontend-rewrite`. HEAD is
`8eadc76646da62df67d145519fe6450a9de688e1`, “Implement permission rework P5 corrections #2”. It is the prior run's
commit. This repair has not been committed.

Immediately before this handover's documentation edits, Git reported 595 modified tracked paths, 267 deleted tracked
paths and 74 untracked status entries. The untracked entries include directories: the actual inventory is 942 tracked
paths, 675 still present, 267 absent and 276 untracked files, giving 951 present nonignored files. These are inventory
counts, not proof that every file was inspected or that every change conforms. Many deletions are
relocations/consolidations whose replacements are still untracked. Do not reset, clean, restore HEAD wholesale, discard
untracked files, blindly apply the old commit or assume the staged index contains this work.

A clean agent means a fresh conversation using this dirty workspace. A fresh checkout of HEAD alone loses the repair.
For another machine/workspace, transfer the complete tracked working changes and untracked source plus the needed
ignored `artifacts/repair/` evidence. Keep local/private environment or future fixture credentials private; do not
commit ignored reports or credentials. `artifacts/repair/handover-worktree-manifest.json` records exact pre-handover
paths and counts without source bodies. `runtime-policy-stop-handoff.json` is the stopped-state summary.

All three repair delegates finished their stop handoffs. None reported a live owned process, worker, database
connection, container or application server. Other Node/Docker/MySQL processes exist on the machine; ownership is not
established by their names. Do not stop them, reuse/reset the installed MySQL service on port 3306 or interfere with
unrelated Docker/Sonar work. No resource helper was executed by this repair.

### Entry instructions and authority

Read `AGENTS.md`, both policies in `docs/policies/`, this profile's current `PROFILE.md`, this checkpoint,
`AUTHORIZATION.md` and `IMPLEMENTATION_PLAN.md`. Then read the profile's required concept, adaptation, phase and
caller/operation/conversion references at the actual affected scope, and the applicable canonical architecture,
development, testing and database guides. Read current sources, not only receipts. Do this once per governing identity
and scope; do not dump every large historical artifact or repeat unchanged source reads as ritual.

Select `docs/permission-rework/PROFILE.md` through `node scripts/check-documentation.mjs --context`, supplying the
actual purpose and repeatable `--path` values. Use `--expect-context` with the transferred
`artifacts/repair/context-handover-only-receipt.json` when available. The handover command changes scope and four owned
documents; resulting raw `reviewRequired` markers must be retained and reconciled, not manually cleared. The older
`context-current-receipt.json` has the preceding broad repair purpose. `context-handover-only-start.json`
records the handover scope change. A receipt does not supply authorization, prove reading or deliver instructions to
delegates. If ignored evidence was not transferred, disclose that loss and reconstruct affected evidence rather than
inventing prior acceptance.

The explicit 9 November repair covers the entire repository, not just HEAD's diff: dedicated mundane error/base families
without semantic duplicates; cohesive subdomains in large modules; one canonical shared/API shape with private and test
boundaries; maintainable layout; substantive file/class/method and logical-step explanations; then failure repair and
final verification. `DEVELOPMENT_POLICY.md` contains the dated superseding rules. The saved plan has seven correction
phases and 25 actual review responsibilities; its earlier P0–P11 sections are a distinct permission roadmap, not
additional current activation authority.

Preserve existing behavior except required, authorized repairs. P5 shared admission/source/wire/caller preparation
exists, but live normalized activation still depends on P6/P7, P9 and P10. Do not activate unconverted normalized
readers, add dual authority/fallback grants or an activation flag, redesign permission links or introduce another
session/identity/transaction engine. Do not mutate installed/shared data, deploy, rewrite applied migrations or erase
unknown/item/source facts. Ordinary linked-content inheritance remains distinct from the deliberate two positive
connection Use exceptions. Historical migration definitions remain independent of live entity definitions.

### Applied work with scoped review evidence

The following changes are present; “reviewed” means the recorded source/type/prose scope, never current full-suite or
whole-repository acceptance. Preserve useful existing evidence instead of redoing every accepted body comparison.

| Area                    | Applied change and limit                                                                                                                                                                                                                                                                                                                                                                                                              |
|-------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Policy/checker          | 9 November family/subdomain/shared-contract/readability amendment; checker recognizes genuine mundane error/base families without broad filename exemptions. Checker regression tests remain unrun.                                                                                                                                                                                                                                   |
| Families                | Small errors consolidated under dedicated DBAL, permission, API, Help, draft and recommendation owners. Entity bases grouped into `entities/abstract/{tracking,profiles,resources,permissions}.ts`; decorators/inheritance and distinct error identities retained. Earlier dead `InternalError` references were corrected.                                                                                                            |
| Feature layout          | Large backend/frontend responsibilities moved into subdomains with direct caller adoption and worker-path corrections. Backend Activity has allocation/participation/reading/recommendations; permissions has catalogue/delivery/evaluation/legacy/management/reading. Frontend Activity, Event and finance have their actual feature subfolders. This does not close the remaining controller/service layout review.                 |
| Entity/List controllers | Old `entityAdminController.ts` retired into `controller/entity/{access,properties}.ts` and `controller/lists/{authority,commands,reading}.ts`, with 18 actual caller owners updated; no forwarding facade. Forty definitions and original bindings preserved. Thirteen guide owners received 24 routing-only edits; historical records and Help bodies retained.                                                                      |
| Shared/API declarations | Definitions organized under `src/types/{shared,server,browser,tests,tooling}`. API inputs are authored in `contracts/api/v1/`; meaningful generated aliases live at shared owners. Canonical retry/precondition/command policy schemas replace copied metadata shapes; generation recorded 237 operations/376 schemas, preserving the prior 373 schemas and operation/compatibility metadata. Generated files remain generator-owned. |
| Domain/private types    | Shared Finance definitions adopted through references/Picks; browser/server contexts remain private where different. Activity shared/server declarations received eight canonical compositions; warning preview now aliases the shared generated contract. Test-only declarations moved to their test owners. Complete remaining private-owner review is still open.                                                                  |
| Infrastructure          | Reviewed identity/library/legacy-permission/source-read splits, request/API middleware and serving scopes are adopted. Permission reads have `services/permissionReads/{reading,admission,snapshot}.ts`. This does not certify every method in every controller/DBAL owner.                                                                                                                                                           |
| Migrations/generators   | All 26 migration owners received scoped source explanation/preservation review; no migration ran. `genTypeormIdx.ts` uses actual Entity AST bindings rather than comment text; generated registry remains 45 entities/26 migrations/zero subscribers. Its regression tests remain unrun.                                                                                                                                              |
| Test support            | Large E2E keyword owner split into 11 cohesive owners with 30 direct caller updates; existing helper bodies, including unused exports, retained. Root test declaration scopes and selected unit/integration explanation owners are reviewed, but most test explanation work is not complete.                                                                                                                                          |
| Hidden configuration    | 32 owners classified: 28 actual comment/config corrections reviewed, three strict/empty formats unchanged. `.codex/config.toml` is the one unapplied comment change after filesystem denial; see below.                                                                                                                                                                                                                               |
| Latest completed scopes | EmailTypes ten declarations/one callable; Express three augmentations/three interfaces/ten properties; Activity declaration/preview/source-coherence corrections; physical codec unit; prepared-evaluation integration owner. Each has separate independent/root evidence listed below.                                                                                                                                               |

The latest unit callback pass has 22 root-closed owners, 228 case definitions, 46 suites and 371 added phases. An
additional compiler unit has independent acceptance but no final root closure. Integration has 61 complete author reads,
31 authored owners and 30 accepted owners; query authorization is the pending authored owner. These numbers do not count
runtime passes. A module overview alone was explicitly insufficient and reopened earlier labels. Generated/binary
classification is not a claim that an authored implementation was read.

### Immediate unfinished review checkpoints

1. `tests/unit/permission-compilation.spec.ts` is frozen at SHA-256
   `748c15933d94f8c7fe44eb8ffba5983abd76981ce55f4fb19863d3f2ddfa6741`. It has 14 definitions/16 expanded cases, one
   suite, three fixture helpers, four substantive projection contracts and 22 added phases. Frontend independent review
   accepted it; root did not reconcile that returned review before the stop. Read
   `permission-compilation-unit-{author-checkpoint,independent-review,independent-equivalence}.json`. The author proof
   preserves 3,054 AST nodes/3,951 parsed tokens and all original assertions/types/flags/layout. No unit case ran. Do
   not rerun `document-permission-compilation-unit.cjs`; it is an already-applied mutator.
2. `tests/integration/permission-query-authorization.spec.ts` is frozen at
   `5d93acb987b544d991c36d7e81c28fcbdb836d7c7132d94e070fd6ce2414c3a6`. It has 23 definitions/26 expanded cases, seven
   named contracts, four hooks, 19 substantive callbacks and 46 phases. Root read the full current test and actual
   query/capture/integrity/namespace/owner paths, found the weak composed oracle below and read the corrected comments.
   Root's final fresh preservation receipt/acceptance was not finished.
   `integration-query-authorization-author-checkpoint.json` and its original-structure/final-invariance reports retain
   10,230 original scalar nodes/12,741 parsed tokens unchanged. The `composed-finding-before` artifact retains the
   earlier overclaim and checkpoint. No runtime, SQL, label, import, assertion or budget change was made.
3. Migration-helper layout is a proposal only: packet `migration-helper-proposed-layout-review-packet.json`, hash
   `90422cbe23d6af1c9e759c09bff3001bd7d9877d86553ca08d4cc17e9b834705`. Proposed owners are
   `database/utils/migrations/{columns,metadata,references,schemaCommands}.ts`: 45 definitions, 28 caller imports, only
   the needed internal identifier export, exact checker whitelist rebase from one filename to four, DATABASE metadata
   and two live CONVERSION_BASELINE routing paths. Nothing was applied. Integration's peer read stopped after top-level
   inventory; complete independent and root proposal reviews remain. Old helper source and all 45
   method/callback/logical-phase explanations remain open. A virtual 27-entry strict typecheck and structural staging
   proof passed; neither proves runtime initialization equivalence. TypeORM eager first-load timing/subsets can differ.
   Two guards stopped stale caller staging; superseded stages were preserved. Restage only on a current coherent caller
   snapshot, and refresh context after any later governing-reference change.

### Remaining source and inspection work

The backend ledger covers 280 current owners: 218 personally read, 220 with joined complete-read evidence and 60 with
UNKNOWN reading status. Author stage records 183 receipts, 26 explicitly unstarted and 71 UNKNOWN; independent stage
records 166 scoped acceptances/114 UNKNOWN; root stage records 86/194. These stages are distinct. UNKNOWN is not a
failure or acceptance. `backend-source-review-status.json` has exact rows and scope warnings; its join has not yet
incorporated the latest root PermissionQueryService supporting read or the reopened QueryComposition callback finding.
Do not convert either into whole-owner acceptance.

Substantial open owners include Activity/Event/Packing/Drivers/Survey controllers; PermissionQueryService;
recommendation/requirement DBAL; invoice proof owners; email rendering/sending; application/identity/OIDC, middleware
factories, routes, templates and locales. PermissionQueryService still lacks a substantive overview and has many
one-line method descriptions. QueryCompositionService's placeholder-rewrite callback lacks its own local contract. A
correct helper relocation does not finish these explanation responsibilities.

Frontend's last stopped handoff reports 185 authored/read frontend owners, 64 accepted scopes and 121 pending
independent review. The combined frontend/type ledger has 222 unique owners: 185 frontend plus 37 type owners, with 43
bounded type responsibilities. An older “207 runtime implementations” progress sentence is not the current per-file
total. Read `frontend-step5-ledger.json` and actual responsibility rows; a narrow accepted responsibility does not close
every contract in that file. Express's old pending ledger label is stale; its root receipt exists.

Complete private declaration passes remain for `FrontendServerTypes`, `UtilTypes`, `EventTypes`, `IdentityTypes`,
`InvoicePoolTypes`, `MigrationTypes`, `PermissionTypes`, `SettingsTypes` and `UserTypes`. In particular, the local
flash/request/native callable/assets contracts in FrontendServerTypes remain open. Earlier aliases/compositions in these
files retain their separately accepted scopes; do not recreate shared shapes or publish private ORM data.

Remaining test explanations span unit, frontend, E2E and seven Node/tooling test owners. The last full test-file
inventory had 195 files; its 2,644 literal definition sites/three-line comment heuristic is not expanded runtime case
coverage or semantic acceptance. Do not rebuild acceptance from that heuristic. The 30 unauthored integration
explanation owners, relative to `tests/integration/`, are:

```text
activity-v1-api.spec.ts                 activity-workflows.spec.ts
api-routing.spec.ts                     authentication-workflows.spec.ts
browser/frontend-development.spec.ts    entity-archival-migration.spec.ts
entity-archival.spec.ts                  entity-overview.spec.ts
entity-properties.spec.ts               finance-api.spec.ts
finance-permission-concurrency.spec.ts   free-text-limits.spec.ts
frontend-development-runtime.spec.ts     frontend-document-feedback.spec.ts
frontend-profile-administration.spec.ts  frontend-profile-workflows.spec.ts
frontend-session-admission.spec.ts       invoice-admin-feedback.spec.ts
invoice-history-changes.spec.ts          invoice-workflows.spec.ts
item-owner-reference-migration.spec.ts   migration-owner-preservation.spec.ts
migration-write-conventions.spec.ts      permission-storage-legacy-profile-migration.spec.ts
permission-storage-migration.spec.ts     permission-storage.spec.ts
retained-output-authorization.spec.ts    session-renewal.spec.ts
shared-entity-routing.spec.ts            shared-permission-administration.spec.ts
```

Reconcile current whole-file inventory/classification for documentation, assets and hidden files too. No exhaustive
951-file read/semantic completion certificate exists. Preserve the existing accepted scopes while reviewing gaps; do not
start a second wholesale layout/type rewrite or silently mark unreviewed material complete.

### Known findings for the final repair phase

`integration-deferred-cleanup-findings.json` contains 26 records with exact source evidence, cases and repair
boundaries. They are source findings, not 26 observed runtime test failures. Record 6 is an already-authored and
independently reviewed attribution prose correction with stale pending-root wording, not another untouched runtime
defect; reconcile its actual receipt instead of counting every record as unresolved. The retained inventory is:

| Record | Owner or boundary                                   | Finding to preserve                                                                                                                                                                                                                                                                                               |
|--------|-----------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1      | permission-administration                           | A failed revocation writer can skip awaiting the separately started command.                                                                                                                                                                                                                                      |
| 2–3    | permission-read-admission                           | Success-only startup marker can hang before cleanup; an earlier assertion can skip queued-child settlement.                                                                                                                                                                                                       |
| 4      | Packing/Finance/queryScheduling/prepared evaluation | Similar scheduling helpers need semantic DRY review; predicates, timers, forwarding and restoration differ.                                                                                                                                                                                                       |
| 5      | event-api                                           | A nonexistent Profile can reject token UPDATE before attendance INSERT; the present assertions do not establish post-consumption rollback.                                                                                                                                                                        |
| 6      | EventRegBypassLink                                  | Actual creation/consumption attribution and Profile FK lifecycle wording was corrected; metadata/lifecycle redesign was not approved.                                                                                                                                                                             |
| 7–8    | entity-properties/retained-output                   | Unregistered async fixture callbacks can outlive framework deadlines and teardown.                                                                                                                                                                                                                                |
| 9      | session-renewal                                     | Request failure before touch leaves its success-only marker pending before finally.                                                                                                                                                                                                                               |
| 10     | prepared-evaluation                                 | Held snapshot startup can fail before callback entry, leaving the entered marker unresolved.                                                                                                                                                                                                                      |
| 11     | invoice-proof-lifecycle                             | Multipart allocation/prewrite/abort success-only signals can prevent cleanup; ordinary file-cleanup failures are already caught/deferred, so do not invent their rejection.                                                                                                                                       |
| 12     | organizer-invoices                                  | Migration restoration failure can skip owned runner release.                                                                                                                                                                                                                                                      |
| 13     | frontend-document-feedback                          | Bootstrap/store/logout failure before a gate can strand the tracked case on its arrival marker.                                                                                                                                                                                                                   |
| 14     | activity-v1-api                                     | Migration or DROP TRIGGER cleanup failure can skip runner release.                                                                                                                                                                                                                                                |
| 15     | invoice-workflows                                   | An earlier recalculation/mail assertion can skip awaiting real child notice-observer reads.                                                                                                                                                                                                                       |
| 16     | query-authorization                                 | Binary fixture connects/reads metadata before try; deletion/restoration failure can skip release.                                                                                                                                                                                                                 |
| 17–19  | permission-storage                                  | Transfer startup markers, Promise.all sibling lifetime and raw-runner setup/restoration have separate failure gaps.                                                                                                                                                                                               |
| 20     | historical Profile migration                        | Transaction startup before try and rollback-before-release can leak the separately held runner.                                                                                                                                                                                                                   |
| 21–23  | authentication-workflows                            | Startup markers, one/two-runner acquisition and advisory-lock/trigger/mail cleanup can skip child settlement or later cleanup attempts.                                                                                                                                                                           |
| 24     | source-loading                                      | Rollback or FOREIGN_KEY_CHECKS restoration failure can skip the owned runner release.                                                                                                                                                                                                                             |
| 25     | discovery                                           | Negating arrayContaining of three raw keys rejects only their combined presence, not each individual field. Production projection currently omits them; no actual leak is established.                                                                                                                            |
| 26     | query-authorization                                 | Both composed recipients already allow the same root; positive count 1 cannot exclude collapsed bindings to the protected second owner. Later revocation tests only the first selection. Production currently namespaces parameters correctly; strengthen the oracle, do not claim an observed production defect. |

Additional retained work: two `DAYS` typing diagnostics in `tests/unit/invoice-presentation.spec.ts` (actual day mode is
`TIME_BASED`; do not widen the canonical vocabulary); unused/duplicate fixture helpers and opaque labels; duplicate
diagnostic rejection helpers; test writer containment differences; redundant/tautological type witnesses; the Activity
response wait started before a possibly rejecting action; unused Activity modal/raw-row declarations; invoice export's
raw Event FK comparison versus UUID value equality; assignment-handle regex acceptance of a final JavaScript line
terminator; and stale Architecture wording about the UUID owner. The invoice FK and assignment-handle production leads
still require complete admission/caller evidence before declaring a behavioral defect. Do not merge superficially
similar helpers, remove actual cases or weaken independent assertions. These repair/classification changes were
deliberately deferred to correction 6; prior attempts to move them earlier were rejected.

The `.codex/config.toml` comment draft remains unapplied. An escalated exact WriteAllText attempt returned filesystem
Access denied, with original bytes unchanged; it was not an automatic approval-review rejection. See
`protected-toml-comment-write-denial.json` and `hidden-configuration-root-reconciliation.json`. Do not change ACLs,
attributes or use alternate-write tricks. Three strict/empty configurations intentionally received no comments.

### Verification accounting and exact next execution boundaries

For this repair's prospectively authorized establishment/final opportunities, recorded broad suites = 0, focused runtime
invocations = 0, establishment runs = 0, final runs = 0 and owned containers started = 0 across continuations and
delegates. Older history contains prior runs; those are not fresh passes for this worktree and must not be erased or
relabeled. AST assertions, source scans, noEmit checks and checker diagnostics were not framework tests. Some
boundary-specific server/browser/SSR checks passed; test typing still had the two diagnostics above. There is no current
whole-repository engineering, whole-source whitespace or full runtime acceptance.

After an actual resumption and completion of remaining implementation/reviews, correction 6 permits one establishment
full batch, collection of every actual outcome and sequential bounded repairs; correction 7 permits one final complete
batch and final independent/root review. Do not run an establishment suite now merely to obtain timing or silently
consume either opportunity during handover preparation.

The prepared full command families are `npm run test:all` and separate MySQL compatibility through
`npm run test:mysql` with explicit `DB_TYPE=mysql` and dedicated fixture connection values. `test:all` maps to
`node scripts/run-tests.mjs all --tier full`; the runner owns generation/build/test typing and all declared runner
phases. MySQL maps to its full `[mysql]` selection. The previous corrected target was 40 MySQL expanded cases, including
both historical migration suites; the earlier 29-case union omitted them. Rediscover actual current selection before
admission, and retain Node/tooling, source-runtime/client/integrated browser and advisory runner outcomes rather than
narrowing to CI or one convenient framework. `--prepared` may be used only when its actual build prerequisites were
prepared and included in that admitted batch.

`artifacts/repair/test-resources.cjs` is prepared, not executed or fully approved for execution. It proposes two new
isolated MariaDB/MySQL containers, three separate MariaDB integration schemas plus the E2E target and a MySQL
compatibility schema, schema-limited accounts and ignored private credentials. Independently inspect exact target,
privileges, resource ownership/readiness and cleanup before use. Previous preflight reported MariaDB 10.11/MySQL 8
images locally; availability was not revalidated at stop. Never fall back to the installed/default database.

The Development Policy owns schema-3 broad admission, realistic workload/resource estimates and the shared default ten
minutes of actual broad execution. Its clock starts at the first actual broad command, not during reading, planning or
gaps. The allowance controls another broad loop; it does not kill a running admitted batch or its declared children. A
consumed allowance requires the policy's explicit extension handling, not a reset at each agent/edit/context. A
multi-case feature selection is broad even if called focused. Genuine focused repair selects one exact framework case,
with at most three actual invocations across all delegates/continuations, no retries or count resets. Keep framework
budgets and assertions unchanged. Actual user cancellation is a separate instruction.

Preserve every result, active child and owned cleanup responsibility. An interrupted process/report supplies no pass. Do
not delete resources with unconfirmed writers. For final engineering/type/whitespace/documentation checks, read
package/runner configuration and run only justified checks. Documentation reports remain advisory. Do not repeat already
passing unchanged checks merely to create another report.

### Evidence index and traps for the next agent

All bare artifact names in this checkpoint are under ignored `artifacts/repair/` unless a repository path is shown. The
current useful minimum is:

- `runtime-policy-stop-handoff.json`, `current-phase.json` and `handover-worktree-manifest.json` for stopped state;
  `backend-source-review-status.json`, `backend-readability-progress.json`, `frontend-step5-ledger.json` and
  `integration-comment-ledger.json` for distinct per-owner read/author/review stages. `root-progress.json` is older, not
  the current override; several older labels are intentionally stale.
- `entity-controller-root-reconciliation.json`, `entity-guide-routing-root-reconciliation.json`,
  `activity-declarations-root-reconciliation.json`, `activity-warning-preview-alias-root-reconciliation.json`,
  `activity-view-source-comment-root-reconciliation.json`, `email-declarations-root-reconciliation.json`,
  `express-declarations-root-reconciliation.json` and `permission-read-layout-root-reconciliation.json` for recent
  actual source/adoption scopes.
- `permission-boundary-units-root-reconciliation.json`, `uuid-reference-units-root-reconciliation.json`,
  `permission-metadata-unit-root-reconciliation.json`, `permission-encoding-unit-root-reconciliation.json`,
  `integration-uuid-workflow-root-reconciliation.json`, `integration-source-loading-root-independent-review.json`,
  `integration-discovery-root-independent-review.json` and
  `integration-prepared-evaluation-root-independent-review.json` for recent completed test-explanation scopes.
- The three immediate pending-review artifact groups above; `integration-deferred-cleanup-findings.json` for exact
  repair evidence; `context-handover-only-receipt.json` and its context reports for the current instruction boundary.

Do not blindly rerun old authoring/move/generation helpers. Many capture a once-only baseline, mutate source or
overwrite reports/ledgers; some staging packets contain full historical source bodies under `files` or `before`. Inspect
explicit fields instead of dumping whole JSON. Old failed guards, withdrawn claims and rejected actions are evidence,
not instructions to work around them.

Two old TypeScript visitors returned Array.push's number and stopped traversal; their complete-tree claims were
withdrawn and corrected. A forEachChild callback must return undefined. A bare scanner also mishandled contextual
tokens/templates in two class proofs; use parsed getChildren leaves, exclude JSDoc/EOF/empty SyntaxList and preserve
literal interiors. Do not ignore all properties named text: only SourceFile's full-source text is bookkeeping. Keep
flags, transformFlags, operators, types and Block/array layout fields, with any separately approved import or format
derivative explicit. AST node counts and getChildren node counts measure different traversals. Equality does not prove
meaningful comments, proper ownership, actual caller adoption or authority.

Twenty-three emitted JavaScript siblings were quarantined earlier in ignored artifacts; recurrence was not observed and
origin was not proved. Do not attribute them to an IDE option without evidence or delete legitimate JS sources. Git
CRLF-conversion warnings can swamp otherwise small reports; capture diagnostics and print concise summaries rather than
dumping hundreds of warnings. On PowerShell use native literal paths and verify containment before any recursive
move/delete; prefer rg directory plus `-g` to shell-style wildcard paths. Keep tool output bounded.

If repair is later resumed, first validate the current handover identities and resolve the three already prepared review
checkpoints, then use the existing per-file gaps to choose one cohesive owner at a time. Reuse valid unchanged evidence
and record one concise outcome per actual step; do not build another evidence framework or restart a repository-wide
reread from scratch. Independent review and separate root reconciliation remain required at their actual scope. Surface
remaining work and a meaningful stopping checkpoint early instead of extending an automatic review/comment/proof chain
indefinitely. The maintainer's latest instruction governs whether any of those repair steps should start at all.

## 14 November repair resumption

After the takeover assessment, the maintainer explicitly instructed “Resume repair.” This resumes the existing
authorized correction, one topic at a time, without changing product decisions, permission-phase dependencies, database
safeguards or the recorded verification allowances. The earlier stop and its causes remain valid history.

The permission-compilation explanation checkpoint is now root-reconciled at its unchanged
`748c15933d94f8c7fe44eb8ffba5983abd76981ce55f4fb19863d3f2ddfa6741` source identity. Root read the complete test,
compiler and relevant shared resolution/detailed-evaluation paths and reconciled the existing independent review and
preservation evidence. Literal positions/masks remain independent expectations; detailed facts use authored cells rather
than decoded writer output. The finite Event matrix distinguishes optional inheritance, both positive connection Use
floors, local ties and owner/anonymous controls. Opaque Group admission is not a membership proof. This closes only that
test's explanation review; no source behavior changed or runtime case ran. Whole-repository acceptance and the
establishment/final runs remain pending.

The query-authorization explanation checkpoint is also independently reviewed and root-reconciled at unchanged
`5d93acb987b544d991c36d7e81c28fcbdb836d7c7132d94e070fd6ce2414c3a6`. Current source, relevant production boundaries and
retained preservation evidence support the corrected comments. Batch-derived parity remains distinct from literal
expectations, root containment from information admission, and a positive composed query from proof of separate
recipient bindings. Deferred findings 16 and 26 remain correction-6 work. No runtime test ran and no assertion, budget
or executable body changed.

The prepared migration-helper proposal was independently reviewed, root-reconciled and applied with current
before-source guards. Four cohesive owners now separate column representation, metadata observation, FK/reference
operations and schema commands. All 28 callers adopt them directly; the old helper is retired. The checker rebase names
exactly four files, while the Database and conversion-reference changes only update routing. All 45 helper contracts and
meaningful steps were reviewed in their final source. Existing body/caller preservation evidence remains valid; the
application receipt is `artifacts/repair/migration-helper-resumed-application.json`. The sibling graph is acyclic, and
actual datasources retain TypeORM-before-registry loading. Standalone imports may load a smaller subset; no exact global
initialization schedule, installed schema or runtime migration was inspected.

Server noEmit typechecking passed. Test noEmit typechecking returned only the two previously recorded `DAYS`
fixture errors in invoice-presentation (lines 1253 and 1516); their correction remains phase 6. Scoped whitespace
passed, including the four new owners. The advisory documentation report has no broken links, metadata errors or missing
paths; it retains the unregistered fingerprint and oversized phase-1 section findings. No runtime suite, focused case or
database operation ran; the establishment/final opportunities and per-case attempt history are unchanged.
Source/declaration inspection and broader repair remain incomplete.

The four remaining engineering diagnostics were corrected through comment/spacing edits in fileCommons and util:
two missing comment separators, explicit sanitizer control ranges and a redundant Guest-link label. Independent review
confirmed their scope and meaning; executable behavior is unchanged. The final global development check examined 510
source files with zero findings, and `git diff --check` passed. These diagnostics do not certify the remaining
whole-file semantic reviews. A final-review task initially sent as a message to an idle reviewer did not start; root
corrected that handoff, and actual independent review completed before helper acceptance.

The maintainer then explicitly rejected checkpoint-only stopping and required completion of the whole previous repair.
The current receipt is `artifacts/repair/context-whole-repair-current-receipt.json`; the original run and
focused-attempt accounting is unchanged. No intermediate checkpoint supplies a reason to end authorized work.

The nine remaining private declaration owners are now independently reviewed and root-reconciled: FrontendServer, Util,
Event, Identity, InvoicePool, Migration, Permission, Settings and User types. Earlier shared/API aliases, private ORM
boundaries and seven separately reviewed test owners remain preserved. Invoice removes six duplicate shapes through
same-shape references, retaining required/optional/mutable fields; other changes explain contracts. Review corrected
unused-consumer claims, credential existence wording, maintenance-lock versus transaction and entry-versus-manifest
ownership, administrator void fallback, and controlled batch failure versus late cleanup. Actual producers/consumers
were traced without extending that acceptance to unreviewed runtime owners. Server noEmit passed; test noEmit retained
only the two recorded `DAYS` diagnostics; tracked whitespace passed. Runtime suites and database operations remain zero.
Frontend and backend runtime/test review gaps remain open.

The remaining 121 authored frontend owners were independently reviewed in cohesive use-case cohorts, retaining the 64
valid earlier scopes. Exact coverage is 36 list/Activity/Survey owners, 41 Event/Finance/identity/Help owners,
OverviewRegion separately, and 43 application/component owners. All 185 frontend owners are now source-reviewed; this is
not runtime acceptance. Four comment/spacing corrections distinguish saved participant fields from unsaved requirement
analysis, fix an Activity method comment indent, describe a synchronous reset accurately and remove a duplicated cleanup
contract. Different nonauthors reviewed those corrections; root reconciled actual callers, shared ownership and relevant
lifecycle/privacy boundaries. No body/type change or new runtime defect was confirmed. The transient native-disclosure
timer lead had no demonstrated adverse current consumer path and did not justify expansion. Browser and SSR noEmit
checks passed. Backend and test/tooling review remains outstanding.

## 15 November whole-repair backend source review

All 288 current backend/common source owners now have complete explanation/layout review at their actual scope. The
audit retained 165 valid earlier full-owner reviews and freshly closed the one comment-only receipt gap in Activity
viewReading. The remaining original cohorts comprise 37 Activity/List, 32 Event/Finance, 32 infrastructure and 12
family/catalogue owners. Nine added owners and the retired migration helper were reconciled by exact paths, with no
omitted current owner. Independent reviews and separate root reconciliation covered actual callers, manager/lock
lifetimes, private projections and legacy/prepared permission boundaries; this is source acceptance, not a runtime
verdict. Raw scope evidence is retained in `artifacts/repair/backend-final-coverage-audit.json` and the existing cohort
receipts.

Five cohesive feature owners now hold the existing Event/Activity PDF projections, Activity text operations and
requirement/context operations. Controllers and tests import their actual owners directly. Reviewed relocations preserve
the existing implementations, ordering, source fields, locks and worker/coordinator paths. Shared SQL parameter
rewriting now has one pure grammar owner; composed subqueries retain eager copying and parentheses, while Overview
retains visited-only binding, own-property checks and unwrapped branches. No normalized permission activation, database
operation or product redesign was introduced. Comment corrections identify the actual feature owners and avoid claiming
that rejected persistence acknowledgements prove rollback or completed file cleanup.

Server noEmit passed after these relocations; test noEmit still reports only the two recorded DAYS fixture errors. The
measured engineering report found 13 comment-spacing issues, all corrected in one bounded author batch and independently
reviewed. A final diagnostic remains to confirm that batch. Runtime suites, focused invocations and database/container
operations remain zero. Tests, tooling and remaining repository classifications continue before the original
establishment, bounded repair and final verification opportunities; this source milestone does not end the authorized
whole repair.

## 15 November source-review closure and correctness repair

The current inventory contains 959 repository files and 196 discovered test files. All 59 unit, 61 integration, 41
frontend and 25 E2E source owners are now accounted for at their actual independently reviewed scopes, alongside the
previously closed production/declaration partitions, test support, tooling and repository classifications. Valid
unchanged full-owner evidence was retained; narrow receipts were not promoted to whole-owner acceptance. The final E2E
peers corrected only measured-versus-asserted presentation wording, queued workspace-entry wording and a selected-family
count. Root separately reconciled the final sources and findings. Detailed scope remains in
`artifacts/repair/resumed-root-test-review.json` and the existing cohort receipts.

This closes the source-review gate for unaffected correctness repairs. The protected `.codex/config.toml` comment is
still unapplied after the escalated write returned filesystem Access denied, rather than an automatic approval
rejection; no alternate write or protection bypass is authorized. Recorded cleanup, weak-oracle, fixture-typing and
bounded duplicate/helper findings proceed in correction 6 through separate owned groups and fresh nonauthor/root review.
No runtime test, collection, browser execution, database operation or container mutation has run in this continuation.
Docker and host-resource investigation was read only; broad and focused invocation counts remain zero. Source acceptance
grants no runtime acceptance, permission activation, installed-data operation, test allowance reset or independent
design change.

## 15 November correctness repair before establishment

The recorded integration and browser cleanup groups now retain startup failures, individually started children, owned
runner/listener/CDP/response-observer lifetimes and independent restoration attempts. Fresh nonauthors reviewed each
changed scope; root reconciled actual changes and the concrete follow-up corrections. Cleanup attempts do not establish
successful physical restoration. Weak Overview-field, composed-recipient and Event post-consumption rollback assertions
were strengthened without removing cases or widening budgets. The two invalid day-mode fixtures now use TIME_BASED.
Activity admission keeps role reads on its held manager; Finance exports compare Event UUID values; decimal handles
require true end-of-input in schema and server admission. Existing cases supply regression oracles. Retained participant
PDF and native schedule responses now explicitly prevent caching, with an existing account/guest route assertion; no
prior cache leak is claimed.

Unused fixture scenes, DOM builders, projections and wrappers were retired; the actual controlled permission bundle and
real browser hydration/gates remain. Three unconsumed code files were removed, leaving 956 current repository files and
all 196 test-file owners. Fourteen newly orphaned test declarations and two unused Activity declarations were removed.
An independent expected type vocabulary replaces a self-equal compile witness. Diagnostic error helpers, filesystem
writer fixtures and actor adapters retain their actual differing error, containment and captured-versus-loaded relation
semantics. The prepared source-read matcher already had one definition used by both scheduling and query counting. One
measured batch added only 96 required blank lines in 36 files, independently reviewed; no case, assertion or budget was
removed by that spacing repair.

Final test noEmit and whitespace checks passed; the final engineering check reports 515 sources and zero errors. Runtime
tests, collection and broad/focused invocations remain zero. Initial disposable-container preparation failed before
acknowledging its ID, and exact owned cleanup retired it. A reviewed create/journal/start split then provisioned and
verified fresh MariaDB/MySQL engines with schema-only accounts. Unrelated containers remain untouched. The establishment
draft uses the native complete workload and tagged MySQL union with one successful build/contract preparation, relative
admission and natural completion; final verification remains separate. Detailed changed-scope receipts remain under
`artifacts/repair/`. This is source/check acceptance, not runtime or whole-repair completion; the protected
configuration comment and later permission-phase dependencies remain.

## 15 November correction of review-map placement

The advisory checker identified the extra review-responsibilities section as misplaced specification material in the
active plan. Earlier acceptance of that placement was incorrect. The exact map used for the 9 November repair is
preserved below as historical review scope, without adding policy or authority; the plan retains current status and
every planned phase/dependency.

The 25 substantive review responsibilities are: governance and inventory; entity abstraction families; request errors;
permission errors; backend Activity layout; backend permission layout; backend finance and infrastructure layout;
frontend Activity layout; frontend Event/finance layout; remaining frontend/common/tooling layout; API schema adoption;
shared domain declarations; private server/browser declarations; test-only declarations; permission semantics and
readability; identity/session readability; Activity readability; Event/finance readability; remaining backend and common
readability; frontend components and operations readability; tests/fixtures readability; tooling/config readability;
documentation/assets/hidden-file inspection; establishment failure repair; final integrated review. This list does not
certify completion.

## 15 November establishment outcomes and focused repairs

The resumed work covered the whole authorized repair. The prepared checkpoints, current source partitions and changed
caller adoption were independently reviewed and root reconciled. The current inventory has 956 files after retirement of
three unused helpers, with all 196 test-file owners accounted for. Earlier valid unchanged review evidence remains at
its original scope; source acceptance does not establish whole-workload runtime acceptance.

The one admitted establishment batch completed naturally. Its root execution ledger records 1,959,904 ms of broad
execution against the original shared 600,000 ms allowance. Native `test:all` failed: merged Vitest reported 3,030
passed, 12 failed and 17 skipped assertions; three suite-hook failures caused those skips. Built E2E reported 134 passed
and 31 failed cases. Client-browser, disabled-login, source-browser and required tooling stages passed; advisory
commands completed separately. The actual MySQL driver passed all 16 selected cases across six files; 195 registered
cases were intentionally filtered. Its long runtime was predominantly transformation, not a hang. The failed
establishment evidence remains unchanged under `artifacts/repair/establishment-20261115/` and the native all-runner
report `artifacts/test-runs/all-1d8bad94-dbef-4a6f-b32d-ae927025ef9b.json`.

Three real hook initializers now use zero-argument wrappers compatible with the installed Vitest fixture parser. The
generator fixture retains the actual shared retry/precondition schema roots and drains each original callback before
baseline cleanup. The disposable upload fixture supplies relative upload directories, preserving the same owned physical
targets. Native MySQL execution now uses its own cache settings. The exact generator test owner runs after the other
Vitest and Node/content lanes, retaining selection, budgets, reports and browser ordering. Each repair received fresh
nonauthor and separate root review. No assertion, retry or framework budget was widened.

All 17 focused invocations passed across 16 exact cases, including the existing MySQL dispatch and three orchestration
regressions. Only the pagination case has two attempts; every other selected case has one.
`artifacts/repair/focused-attempt-ledger.json` preserves actual invocations and `focused-root-verdicts.json` binds the
root's exact one-case verdicts to native reports. Representative upload passes do not establish that all 31 original
browser failures passed. Finance and Discovery timing cases passed in isolation; the generator scheduling change does
not establish Discovery's cause or prove the final workload fits its existing budgets.

Final test noEmit, engineering review of 515 sources, emitted-sibling and whitespace checks passed. The final complete
batch has not started: additional relative allowance requires explicit approval, preserving consumption and focused
history. The tracked protected TOML remains unchanged after the recorded filesystem denial; its comment requirement
still needs a maintainer disposition. Later permission-phase activation and installed-data conversion remain outside
this repair's authorization. These limits prevent a claim of whole-repair completion.

Both owned disposable engines were retired after native writer drain. Twenty-one existing owned runtime/cache
directories and the duplicate credential-bearing journal backup were removed; native reports, failure evidence,
coverage, screenshots and traces remain. The current ownership journal is secret-free. Final advisory documentation
reporting has only an unregistered source-fingerprint finding; it is not an application delivery gate.

## 15 November explicit final-verification decisions

The maintainer replied **R1: approved** and **R2: approved** to the immediately preceding, independently reviewed final
answer. R1 adds 3,600,000 ms to the original shared 600,000 ms allowance for the original one final complete batch. The
establishment's 1,959,904 ms remains consumed, leaving 2,240,096 ms for admission; an admitted batch and all declared
children still finish naturally. All seventeen focused invocations and their per-case counts remain. The exact proposal,
final-answer text, preflight and independent/root review are retained in ignored repair artifacts.

R2 explicitly waives the explanatory-comment requirement only for tracked protected `.codex/config.toml`. The four
reviewed comments remain unapplied and original bytes/protections remain unchanged. This later waiver does not erase the
original rule, the filesystem Access denied evidence or the absence of an earlier exception. The current operative scope
is recorded at the existing authorization owner. No later activation, installed-data operation, further broad
repetition, assertion weakening or framework-budget change was approved.

## 15 November final complete batch and remaining timeout gap

The approved final batch completed naturally. Native all-runner execution took 1,995,799 ms and failed; the separate
actual MySQL phase passed in 73,761 ms. Final broad execution was 2,069,560 ms, bringing shared consumption to 4,029,464
ms of 4,200,000 ms. The remaining 170,536 ms controls admission rather than cancellation. Both original
establishment/final opportunities are now used; another complete batch requires explicit authorization.

All 196 selected file owners match the current inventory. The merged 159-file Vitest report contains 3,008 passed, 28
timed-out and 23 skipped cases, totaling 3,059. The skipped cases belong to one Profile-administration hook that timed
out at its original thirty seconds. These are genuine failed/unexecuted outcomes. All thirteen generator cases, 69
client-browser cases, 165 built E2E cases, the disabled-login case, three source-browser cases, forty required Node
cases and advisory runner commands passed. MySQL passed sixteen selected cases across six files; 195 nonmatching cases
were intentionally filtered. Its private cache change reduced the measured native phase from approximately twelve
minutes to seventy-four seconds. No missing Vitest blobs or native result files were found.

Two further exact-case diagnostics used unchanged source and budgets. A Finance case that took 13.73 seconds and timed
out in the full run passed alone in 1.02 seconds. One previously hook-skipped Profile case passed in 0.75 seconds after
its original hook completed. That diagnostic used the helper's default owned schema, not the former
integration-partition queue. The shared focused ledger now contains nineteen invocations across eighteen cases, all
passing, with a maximum of two attempts for any case. Neither representative establishes that all failures or the
twenty-three-case queue passed. No assertions or framework budgets were changed.

Read-only host snapshots showed full CPU use and substantial Firefox/WebStorm CPU activity alongside test processes,
with available memory and low paging. These were not aligned with every case and do not prove the cause of all timeouts.
The build also slowed before the concurrent test lanes. No application performance change follows from timing alone. The
whole repair and below-twenty-minute target remain open; later permission activation and installed conversion remain
outside scope. Native reports, both failed broad batches and every focused attempt remain retained under ignored
repair/test-run artifacts.

After both diagnostic controllers and all native writers closed, the application port was free. The accepted resource
helper retired both fresh owned engines and cleared private credentials. Root removed the seventeen independently
reviewed runtime/cache directories, retaining every native report, log, coverage/blob result, screenshot and trace. The
shared node_modules cache and unrelated processes/resources were preserved.

## 15 November additional complete opportunity approval

The maintainer's subsequent **R1: approved** answers the separate final request titled "One additional complete
verification opportunity", retained as `artifacts/repair/post-final-answer-draft.txt`. It authorizes exactly one
additional full batch under the existing 4,200,000 ms allowance with 4,029,464 ms consumed and 170,536 ms remaining for
admission. The three ten-second CPU observations must each show at least 75% idle capacity; a busy preflight starts no
broad command and schedules no automatic retry. No minutes, focused attempts, source changes or test budgets were reset.
Native full selection, successful preparation before MySQL, natural completion, result retention and owned cleanup
remain required. This is a new scoped approval, not a reinterpretation of the earlier R1/R2 replies.

## 15 November CPU preflight blocked admission

The approved additional controller measured CPU busy percentages of 45.1, 41.2 and 40.1 during its three ten-second
observations, above the approved 25% maximum. It exited before broad admission or any framework command. No third broad
execution ledger exists; the additional opportunity remains approved and unused. Shared consumption stays 4,029,464 ms,
and the nineteen focused invocations are unchanged. This is an unmet entry condition, not another framework failure or
evidence identifying the cause of earlier timeouts.

After controller closure and writer/port checks, the helper retired both newly owned engines and cleared private
credentials. Root removed their owned runtime tree and retained the preflight and prepared-plan evidence. No automatic
retry was scheduled. A quiet window/readiness is needed to resume the existing approval; no new approval of the same
additional opportunity is required. Source, test budgets, assertions and later-phase boundaries remain.

## 15 November normal workstation load correction

The maintainer rejected the request for a quiet window: IDE and agent activity are normal base load, and the agent was
instructed to perform its work. The quiet-host assumption and 25%-busy admission gate are withdrawn. The additional full
opportunity remains approved and unused; shared consumption and all nineteen focused invocations remain unchanged. Its
earlier preflight failure and original conditional approval are retained as historical evidence. The next bounded topic
is test-orchestration failure repair under ordinary workstation load, preserving the full selection, existing
assertions/budgets, private schema ownership and natural child completion. No application performance redesign or later
permission activation follows from this correction.

The bounded runner repair uses four shared framework-worker reservations instead of seven and one database-free worker
by default. The same `SURVEYOR_DATABASE_FREE_WORKERS` option accepts one, two or three; four reservations still
accommodate an explicit three-worker generator alongside the browser's retained reservation. The reservation algorithm,
full selection, private schema targets, browser order, trailing generator and natural child drain remain. Queued browser
work now starts when capacity is available. These reservations do not bound every internal compiler thread or guarantee
a wall time. The canonical testing guide now describes the actual scheduling.

Fresh nonauthor review of both complete changed runner/regression files and separate root review accepted the
correction. The three existing orchestration regressions each passed one exact native Node invocation at their second
attempt. Their assertions preserve full selection, failure propagation, reports and drain, while checking the reduced
default and observed fixture-child reservation weights never exceeding four and returning to zero. The shared ledger now
contains twenty-two passing focused invocations across eighteen cases, with at most two attempts for any case. Previous
failed broad results remain unchanged; the additional complete batch has not started.

## 15 November normal-load verification and scoped functional closure

The approved additional batch completed under normal IDE/agent base load without a CPU gate. Native all took 1,553,970
ms and MySQL passed in 52,767 ms, totaling 1,606,737 ms (26 minutes 46.737 seconds). Shared broad consumption is now
5,636,201 ms against 4,200,000 ms. This was permitted natural completion of the admitted batch; the allowance is
exhausted for another broad loop, and all three approved complete opportunities have been used.

All 196 file owners were selected. The 159-file merged Vitest report registered 3,059 cases: 3,057 passed, two failed
and none were skipped. Thus the prior hook-skipped Profile cases executed. All thirteen generator cases, 69 client
browser cases, 165 built E2E cases, the disabled-login case, three source-browser cases, required tooling and advisory
commands passed. MySQL again passed all sixteen selected cases across six files. The original native all/batch verdict
remains failed, with its reports retained at their actual scope.

The two remaining failures were test-side defects. Event dietary totals had every expected key/count but an unpromised
relation/category order; the repaired assertion sorts a copy and compares every independent expected entry exactly.
Discovery's independently readable child case timed out at 5.283 seconds; its three fresh personal headers now use one
real ORM batch through the same policy factory, retaining actors, roots, physical UUID checks, all production
queries/assertions and the later update of the existing Event policy header. No production behavior, assertion set,
framework budget or case identity changed. Fresh nonauthor review accepted both complete affected case/helper/producer
scopes before application and reconciled the actual applied hunks afterward.

Test noEmit passed after both patches. Each corrected case then passed one exact covered native invocation:
Event information in 0.773 seconds at attempt one, Discovery in 3.158 seconds at attempt two. The shared ledger contains
twenty-four passing focused invocations across nineteen cases, with at most two attempts for any case. Current
functional acceptance reuses the unchanged full-run passes plus these scoped repaired-case results under the Development
Policy's evidence-reuse rules. It does not rewrite the failed native verdict or claim a new all-green single full run. A
fourth whole run is not automatically required for these two test-only corrections.

After every actual writer closed, the accepted helper retired both owned engines, cleared private credentials and root
removed the seventeen reviewed runtime/cache directories. All reports, coverage, blobs, logs, screenshots and traces
remain; unrelated resources and the shared node_modules cache were preserved.

The twenty-minute objective remains open; hosted timing is unmeasured. Existing required-Node timings show the
staged-file checker case taking 141.383 seconds and two release cases taking 137.183 and 68.452 seconds. They are
overlapping-lane observations, not guaranteed whole-run savings. Read-only source review found inherited Git hooks and
fsmonitor as one possible fixture-isolation factor, but no evidence proves they were active or costly; baseline reuse
already exists. No speculative performance change or benchmark was performed. Any new performance diagnostic or
optimization needs its own actual decision under the task profile.

## 15 November single Git timing diagnostic approval

The maintainer's latest **R1: approved.** answers "One performance diagnostic", retained as
`artifacts/repair/performance-decision-final-draft.txt`. It authorizes one existing staged-file checker Node case with
Git timing events, its first focused attempt, unchanged assertions/budgets and no database fixture. The output must
support one bounded proposal or a finding that no avoidable bottleneck was established. No performance code change, new
broad batch, allowance increase or user/production Git configuration change was approved. Earlier functional acceptance,
native failed verdicts and all run/attempt history remain retained.

## 15 November single Git timing diagnostic result

The one approved exact staged-file checker case passed at its first focused attempt in 124.004 seconds. Its Trace2
report contains 66 completed Git sessions: 65 sequential outer commands and one nested maintenance child. Outer Git time
totals 116.783 seconds; fixture init, two adds and one commit account for 107.052 seconds. The remaining checker-invoked
Git commands total 9.731 seconds. Nested maintenance is already included and is not counted again. The 7.221-second
residual includes process gaps, Node/fixture work and cleanup; it is not pure checker CPU. Trace overhead is unmeasured.
All fixture worktrees were removed by their normal cleanup.

Thirty hardware-flush counters and no hook/fsmonitor activity were observed. Counters do not measure individual flush
delay or establish causation. Read-only queries found no selected fsync, fsync-method, hook-path or fsmonitor setting in
the installed Git 2.45.1 system/global configuration. Root and an independent nonauthor reconstructed the same
nonoverlapping totals. The shared ledger now contains twenty-five passing focused invocations across twenty cases, with
at most two attempts per case; broad consumption and the original failed verdicts are unchanged.

This establishes temporary repository writes as a bounded performance candidate, not a proven whole-run saving. A
fixture-process-only flush-policy trial and any subsequent whole performance verification remain unapproved. No
maintained performance source, user configuration, production Git behavior, test budget or assertion changed.

## 16 November UUID continuation decisions and interrupted-DDL coverage

The maintainer explicitly approved the four individually explained continuation requests R6–R9. R6 selects plain UUID
string primary keys with explicit allocation at creation owners and create-only native inserts, superseding the earlier
public-generated-decorator choice that TypeORM rewrote to logical `uuid`. R7 authorizes the narrowly classified legacy
target canonicalization previously rejected twice by automatic approval review; those rejections remain historical
facts, and the new decision does not validate an earlier unauthorized action. R8 and R9 authorize distinct prospective
prerequisite/final phases of fifteen/sixty minutes without erasing any earlier failed outcomes, consumption or focused
attempts. Their exact scope is at the authorization owner; neither batch has started.

The migration fixture author added a committed-first-column-ALTER interruption witness beside the committed-FK-DROP
witness. Each retains the manifest, refuses blind rerun without new writes, and explicitly restores original schema and
full source-row evidence from manual manifest instructions. The nonauthor found no static blocker in that added
coverage; both witnesses remain unrun. The root requires actual guarded two-engine proof before runtime compensation
retirement and complete independent/root review of creation ownership and real TypeORM relation behavior.

## 16 November canonical-string prerequisite batch

After generation, server/test typechecks, zero-finding development diagnostics, whitespace inspection and fresh
independent/root source review, root admitted the one R8 batch. Four disjoint commands executed each approved file once
per engine. Ordinary workflow/canonicalization files used schema-only accounts; genuine adversarial storage/migration
files used the exact owned containers' existing DDL administrator under the Testing Guide. No logging/security variable
or privilege was changed. Runtime settings/files and mail targets were isolated.

The unchanged-source batch ran 697,347 ms (11 minutes 37.347 seconds), with 7,717 ms owned cleanup and 705,074 ms wall
time. MariaDB ordinary passed 41 cases; MySQL ordinary passed 40 and honestly skipped the unsupported native-UUID case.
Storage/migration phases passed 99/100 cases and failed 6/5 respectively: 280 passes, 11 failed executions across six
distinct cases, one skip. Both declared container IDs were removed; unrelated containers were untouched. Raw native
results and retained closed-phase/attempt histories are under `artifacts/uuid-string-proof/r8`.

Failures distinguish incompatible fixture setup/restoration from the unresolved MariaDB timestamp-default premise:
non-ASCII malformed-page source cannot fit the new ASCII column; two old charset fixtures failed exact restoration;
FULLTEXT setup mixed incompatible character sets; orphan refusal now occurs earlier with a different precise reason; and
a changed tracking-default witness unexpectedly resolved only on MariaDB. Every creation/RelationId/cardinality, new
canonicalization, interrupted-DDL/manual-restoration and recorded-predecessor executor case passed on both applicable
engines. Those scoped passes do not erase failed native verdicts or establish complete prerequisite proof, especially
where physical-restoration failures could contaminate later storage cases. R3 removal and conditional R9 remain gated.
Root authorized bounded exact-case repair without resetting earlier attempts or inferring a broad repeat.

Bounded metadata experiments then proved that the exact old MariaDB timestamp ALTER left its physical/default metadata
unchanged, and that replaying a captured native column clause restores omitted default-charset spelling on both engines.
Each experiment used only one empty owned table per engine and dropped it afterward; neither executed a migration or
test body. Fixture repairs preserve native refusal, malformed-reference counts, complete row/schema/FK/trigger snapshots
and existing budgets. Canonical resource-column guards now run before/after each storage case, preventing the cross-case
charset leak. No production change was needed for these failures.

Fourteen genuine one-case invocations took 366,713 ms: twelve passed, two failed, with at most three attempts per case
across both engines. FULLTEXT's first repair failed exact cleanup column order; native captured empty-table restoration
fixed it. MySQL cursor attempt two exposed explicit-versus-implicit charset display; one shared exact native-clause
restoration helper fixed it without normalizing the strict snapshot oracle. Both failures remain in the ledger. The
original abbreviated FULL… test identity is retained with an explicit current-selector alias. The shared ledger now has
71 actual focused invocations and none running. FULLTEXT and cursor each consumed three; the other four repaired cases
consumed two. MariaDB cursor/binary whole-case passes predate the final helper change; the final helper has whole-case
MySQL proof and the bounded both-engine SQL probe, not a new MariaDB whole-file pass.

Both fresh repair containers had zero other clients before verified ID/label cleanup and were removed, as were the
earlier R8 pair. Final test typechecking, whitespace and zero-finding development checks passed at their actual scopes.
Unchanged ordinary R8 ORM/conversion results remain valid; failed/contaminated storage owners still need clean proof.
Independent/root review narrowed the next necessary proposal to those two complete files on both engines, without
inferring approval. R9 remains unused and conditional; no R3 retirement, installed migration, library patch, permission
activation, performance acceptance or broad repeat occurred.

## 16 November approved clean storage proof and R3 gate

The maintainer explicitly approved R10's reviewed two-file/two-engine proposal, adding ten minutes to R8's allowance
(twenty-five minutes total) while retaining 697,347 ms and every earlier outcome/attempt. Only the repaired storage
owners were repeated; unchanged ordinary UUID workflow/conversion evidence was reused. Fresh localhost-only owned
containers and their existing DDL administrator served the two adversarial fixture files; SQL readiness confirmed the
actual databases/accounts/versions and case mode without logging/security changes or new privileges.

Both native reports contain exactly the complete storage 63 and migration 42 cases: 105 passed per engine, zero
failed/pending/skipped. R10 consumed 471,126 ms, cumulative prerequisite consumption 1,168,473 / 1,500,000 ms; cleanup
took 2,356 ms and wall time 473,479 ms. Source identity remained unchanged and both exact owned container IDs were
removed. Root and a read-only nonauthor independently reconciled JSON selections, native exits, admitted scope, source
identity, ledger hash and cleanup. Raw evidence is under `artifacts/uuid-string-proof/r10`.

The original failed R8 remains failed. Valid ordinary R8 results (MariaDB 41, MySQL 40 plus the one unsupported
native-UUID skip) combine with R10's clean storage results to satisfy only the approved R3 prerequisite. Root released
source implementation/review of R3; R9 remains unused and conditional on the completed reviewed source. No installed
migration, permission activation, full application/performance acceptance or further broad opportunity follows.

## 16 November reviewed native UUID runtime simplification and final preparation

After root released the proved R3 prerequisite, shared DBAL readers adopted native canonical equality/membership.
Root/Profile/registration spelling-only probes, UUID SQL renderers, physical-root selection and compiled spelling
channels/maps were removed. Parenthesized native projections preserve TypeORM UNION order; only requested bind keys
receive ASCII typing. Complete source kind/grammar/vocabulary/frame checks, missing roots/Events, numeric header
families, row attribution, source snapshots and actual reference/owner/root locks remain intact.

Independent review found two real domain regressions: absent actor lookup became an exception, and independently built
participant queries could overwrite an automatic ORM parameter. Existing sentinel outcomes and the shared
query-composition namespace fixed them. Reciprocal whole-owner test review found missing same-root positive controls
after four Deny removals; each now proves its Allow before/after transition. Old binary/accent/collision oracles use
actual conversion or exact unchanged preflight refusal, followed by native uniqueness/ASCII refusal and preserved
privacy, finance, roster, locking and source-attribution controls. Root reconciled the findings.

Automatic review twice rejected removal of broader-looking Profile/integrity code. The rejected edits did not run.
Actual PK/unique constraints and callers proved the removed Profile branch consumed only a greater-than-one spelling
count, accepted zero rows and owned no existence check. Nonauthor challenge and narrower reviewed patches resolved the
rejections; real discovery/existence/lock owners remain. No retrospective approval was invented.

The optional test loader uses one private exact-target/file DDL manifest under the existing fixture exception, with
complete credential-pair agreement and ordinary-account reset for unlisted files. One real-loader Node case passed its
first focused invocation in 50,961 ms: native setup precedes inert module observations, reused-worker selection stays
exact, malformed/mismatched manifests refuse before modules, and absent input preserves mapping. The shared ledger
retains 72 invocations and all earlier limits. No database/application imports occur in that case.

Proper server and test Vue typechecks, development checks (518 sources, 105 readability files, 135 operations) and
whitespace passed at their actual scopes. An earlier plain editor tsc attempt failed on its broad Vue/NodeNext
configuration and exposed two legacy-test typing issues; both were corrected before the proper test check passed. R9's
separate final batch remains prepared and unused. Fresh owned localhost MariaDB/MySQL containers have three independent
integration schemas, separate E2E storage and schema-only ordinary accounts; native versions/grants were read without
changing server variables. Controller review caught receipt-failure accounting and target-to- container binding gaps;
corrections require fresh review before admission. No installed migration, permission activation, broad repetition, full
application or thousand-context performance acceptance follows from this record.

Final preparation review additionally found the E2E safety-name mismatch and one missed explicit UUID creation owner in
`scripts/e2e.db.init.ts`. Root verified the unused predecessor schema had zero tables/clients, replaced it with a
separately granted `e2e_test` schema, preserved the E2E guard and changed only the seed Profile to shared allocation
plus INSERT. Explicit invented admin credentials and E2E-precedence configuration make absent-dotenv setup controlled. A
final root search found an obsolete ASCII Overview projection; native UUID columns now supply that metadata directly,
with its private parent-only cast flag removed. Fresh nonauthor review accepted the exact seed/Overview changes and
corrected controller, including independent outcome accounting and strict owned-target bindings. Proper server
typechecking and the updated engineering/whitespace scope passed. R9 remains unstarted until actual controller
admission; these preparations do not consume its prospective clock or grant another batch.

## 16 November final batch failure, browser-boundary correction and pending opportunity

The independently/root-reviewed controller admitted and launched R9 once. Native `npm run test:all` failed during its
production frontend build because `frontendBoundary`'s explicit shared-source inventory lacked the newly shared UUID
file. The parent ran no test cases and did not reach test-contract preparation. The required gate therefore withheld
prepared MySQL. Native exit was 1 with no signal, authored source stayed unchanged and both exact owned containers were
removed. Actual broad consumption is 156,890 ms of R9's 3,600,000 ms; 3,443,110 ms (57m23.110s) remains. Raw evidence is
under `artifacts/uuid-final/r9` and its identified native execution receipt. The one R9 opportunity is used; its unused
relative allowance supplies no automatic repetition.

The browser adoption review had missed this exact shared-source boundary, so its earlier acceptance was incomplete.
Fresh independent/root inspection confirmed the approved R1/R5 shared browser owner has no private runtime imports. The
correction admits only `src/common/lib/uuid.ts`, preserving folder, dependency, SSR, backend and resolved-symlink
restrictions. One existing real-Vite component case now builds the actual UUID module and still rejects an adjacent
undeclared common file, backend source and a public-folder junction. Its first exact focused invocation passed in 3,084
ms with exactly one executed case; no database/application initialization occurred. The global ledger now retains 73
invocations. Two older, pre-HEAD Activity/Event test-name aliases were also preserved against their actual original
attempt IDs; five R3 title changes have no prior invocation. Missing older raw reports were not recreated.

A standalone native `npm run build` then completed successfully, including server/frontend/SSR compilation, production
bundles, print styling and asset/contracts copying. This is ordinary correction verification, not full
application/Packed/HTTP acceptance or a new broad suite. Source review and current cheap checks retain their actual
scopes. Full application/MySQL verification remains incomplete. R11 is an individually explained proposal for one
additional identical native batch within R9's retained allowance, with no added minutes, attempt reset, framework-budget
change, installed operation or permission activation; only an actual maintainer reply may grant it.

## 16 November R11 execution and bounded UUID repairs

The maintainer subsequently replied **R11: approved**. The reviewed controller admitted exactly the additional native
full batch, retaining R9's allowance and all 73 focused invocations. Authored source stayed at its frozen identity
throughout execution. `npm run test:all` ran from 20:31:07.246Z to 21:04:40.361Z, exited 1 without a signal and consumed
2,013,110 ms. Its native production build and test-contract preparation succeeded, so the independently planned
`npm run test:mysql -- --prepared` ran despite ordinary assertion failures. It ran from 21:04:40.392Z to 21:10:48.821Z,
exited 1 without a signal and consumed 368,447 ms. Neither command was cancelled for allowance or estimate expiry. Raw
controller evidence is under `artifacts/uuid-final/r11`; native receipts are
`all-6ba8603f-43fc-41ea-a269-0e0585db9f61` and `mysql-9072a42b-fc1a-4d66-aa11-c2da216ecf9f` under
`artifacts/test-runs`.

The main merged report contains 2,976 passes, 75 failures and 28 pending cases across 160 files. Its database-free
main/generator selections passed 2,068 and 13 cases respectively; the separate client-browser selection passed

69. Tooling and advisory selections retained their recorded scopes. Built E2E, disabled-auth and source-browser startup
    failed before executing cases because the E2E migration glob treated newly exported async migration helpers as
    constructors. Prepared MySQL passed 45 selected cases, skipped 216 and failed one suite's 30-second preparation
    hook; these skips do not prove those case bodies. Main assertion failures included the Activity nullable-Event
    regression, schema/index ordering reconciliation, stale target-schema fixtures, wrong first collision attribution,
    owner fixture charset mismatches, absent-root reread and real framework timeouts.

R11 consumed 2,381,557 ms. R9 plus R11 therefore retains 2,538,447 ms of the approved 3,600,000 ms, leaving 1,061,553 ms
(17m41.553s). R11's opportunity is used; remaining minutes grant no new complete run. Its two exact root-owned
containers were removed after native completion, with 2,615 ms cleanup recorded. Subsequent ordinary repair and genuine
one-case invocations are outside that broad clock, without resetting any earlier verdict.

Fresh independent/root review reconstructed the production repairs. Activity creation now treats both null and undefined
Event relations as deliberate standalone creation while strictly admitting every non-null UUID. The E2E initializer
adopts the application's existing generated migration-class array instead of a glob; explicit Profile allocation/INSERT
remains intact. Managed deletion immediately returns after a locked absent root instead of performing a second ordinary
existence reread that could reject a newly created canonical root. Actual current root/reference locks, admission, owner
checks, present-root callbacks and the orphan-sweep preservation guard remain.

A schema-only diagnostic retained native post-DDL SHOW CREATE beside the original exclusive migration manifest on the
exact unchanged-schema reconciliation error. It captures no row values, adds no SQL mutation or replay, and rethrows the
original migration error even when diagnostic collection fails. The captured Activity recommendation table had identical
non-target clauses except for two independent secondary KEY declarations changing order. Native MODIFY/FK restoration
caused that serialization difference; names, ordered compound columns, options, constraints/actions, other columns and
table options were unchanged. Within R4, reconciliation now compares exact plain KEY/UNIQUE KEY declarations as a
multiset, retaining duplicate counts; PRIMARY, constraints, other index kinds and all remaining clauses stay ordered and
exact. Original manifests, row hashes, preflight and recovery boundaries are unchanged. Existing checks do not
independently prove changed-column physical ordinals; MODIFY does not request column movement. New real post-DDL
index-drop and compound-order corruption witnesses challenge the narrowed comparison, while the earlier decimal-cent
corruption witness remains unchanged.

Five ordinary Group runtime cases no longer execute unrelated historical conversion; they assert canonical physical
storage and retain all malformed-identity, isolation, local-setting and effective-Deny checks. Four genuine historical
collision cases retain refusal/conversion and complete preservation, now expecting the actual first composite collision
`permission_group_members.PRIMARY`. Owner migration fixtures copy actual parent identifier storage into temporary
references and select real canonical UUID/FK graphs after plain-column adoption, asserting nonempty historical
text/binary reconstruction. The archival predecessor test explicitly composes the current UUID transition before
comparing against current schema, never automatically replaying a failed conversion. Published migration source bytes
and identities remain unchanged.

The source-loading matrix now requires native malformed-write refusal at each of its six real source boundaries,
canonicalizes positive direct fixture writes through the shared utility and independently tests uppercase resource,
recipient and SQL inputs. Physical lowercase facts, five Allow paths, Group Deny, actual Event participation and
no-partial-row/retained-parent assertions remain. Its first focused attempt exposed TypeORM save's composite-key lookup
producing collation error 1267 before INSERT. A fresh reviewed correction uses public INSERT only for the new member
fixture, preserving strict native encoding error 1366 and every oracle; its second attempt passed. Discovery fixture
admission now canonicalizes supplied UUIDs while retaining actual uppercase navigation and
private-parent/grouping/wire-contract checks. The exhausted cursor case retains all four historical byte-visitation
vectors and exact-once checks, proves unchanged visitation, explicitly reconstructs its known disposable accent rows as
malformed ASCII before restoring captured canonical storage, then retains native refusal and actual cleanup survivor
assertions. It executes no migration and supplies no installed conversion/recovery proof. Its exhausted three-attempt
history and five-second budget remain unchanged; the correction is source-reviewed, unexecuted.

Root-only repair proof under `artifacts/uuid-final/r11-repair` added 14 actual focused invocations: twelve passed, two
failed, with all earlier outcomes retained. Passed responsibilities are Activity view creation, empty Group admission,
independent Group/Deny identity, absent-root concurrent birth, MySQL numeric-owner conversion/retry, historical
binary-owner preservation, archival upgrade/retry, historical UTF-8 Activity context/slot/recommendation conversion,
changed-index rejection on MariaDB, missing-index rejection on MySQL, source-loading identity matrix and historical
same-resource Group collision/preservation. The native E2E initializer separately completed on its own verified empty
schema, seeding one canonical Profile with its numeric User; it is startup/seed evidence, not built-browser workflow
acceptance. Current server and test Vue typechecks, native `build:server`, engineering checks (518 sources, 139 reviewed
operations) and whitespace passed at their actual scopes.

The focused ledger now retains 87 invocations. An earlier alias missed the generated nested Activity fixture
description, causing the diagnostic controller's local admission to number that actual family invocation as one instead
of two. Root corrected aliases and recorded the actual family count before its final invocation, preserving the original
plan/admission and failed receipt. That final invocation correctly admitted attempt three and passed. Both UTF-8/UCS2
variants share this exhausted obligation. The analogous nested nullable-Event alias is retained without a new
invocation. Cursor remains three of three; mixed-case deletion and private-parent discovery remain two of three each. No
engine, rename, correction or continuation resets an obligation.

Independent review identified eight still-timing-out five-second conversion cases and three thirty-second legacy
workflows; private-parent discovery is a separate five-second ordinary-read timeout. Their observed durations include
timeout/drain effects, not established successful completion timings or application SLAs. No framework deadline was
widened, no assertions were moved into hooks and no new broad opportunity was taken. Individual deadline/opportunity
proposals require actual separate answers. Full application, hosted timing and thousand-context permission-performance
acceptance remain incomplete; no permission activation, library patch, installed-data operation or polymorphic redesign
follows. After every owned writer settled, both exact repair containers were stopped, removed and verified absent.
Failed schema manifests remain retained for their scoped evidence.

## 17 November approved bounded completion preparation

The maintainer replied **R12-R20: approved**, then directed finishing implementation and local verification with at most
three verification runs. The eight individually approved deadline choices were applied only to their existing case
registrations: five historical source encodings, accented Group membership, accented resource authorization and
historical text-reference deletion at thirty seconds; only the UTF-8 Profile-collision case at sixty seconds; uppercase
Event policy-source and actor-alias cache workflows at 120 seconds; private-parent discovery at ten seconds. No shared
deadline, hook, title, assertion or serving-path performance requirement changed. Independent/root review reconstructed
each actual registration. R16's earlier explanation incorrectly described a passing UCS2 sibling in the
Profile-collision cohort. The actual current and HEAD cohort contains only UTF-8; UCS2 witnesses exist elsewhere. The
approved existing UTF-8 scope is unchanged, and no sibling was invented.

R20 authorizes exactly one additional complete batch and forty-five added minutes, retaining R9/R11 consumption of
2,538,447 ms inside 6,300,000 ms total. Root and the independent reviewer apply the new three-run ceiling
conservatively: R9 and R11 are the two earlier final-phase runs, R20 is the third. No automatic repetition or attempt
reset follows. The prepared controller validates those exact closed native receipts, IDs, phase commands, finished
outcomes, original source identity, two-resource cleanup records and consumption; it binds the exact allowance, root
phase, third-run/single-opportunity limits, current source and settled focused-ledger identities. Actual container IDs,
image names, localhost ports and schema/account inventories are checked. Native commands and children finish naturally;
successful native build and test-contract preparation gate independently planned prepared MySQL even after ordinary
assertion failures. No broad clock starts during preparation.

Fresh source review corrected the shared UUID mapping comment: plain column metadata allows names, primary-key and
nullability choices, while actual creation owners allocate UUIDs explicitly before INSERT. It no longer suggests TypeORM
generation metadata that would contradict R6. A bounded Activity creation/duplication/slot/text/ recommendation
self-audit found no new concrete defect; that author inspection is not independent acceptance.

Eligible exact native checks first verified a historical encoding, accented Group membership, converted-reference
deletion, private-parent discovery, UTF-8 Profile collisions, Event policy-source conversion and actor-alias cache
workflows under their approved deadlines. Historical focused IDs and all earlier outcomes remain. Root reconciled actual
unique nested case names against R11's native report without ambiguous matches and grouped the five charset fixture
choices as one focused source-selection obligation; neither spelling nor fixture changes grant a reset.

The accented resource-authorization case's first invocation reached a previously hidden affected-row assertion:
the original acceptance object had been passed to public INSERT and then reused as whole update criteria. Source
inspection confirmed TypeORM merges returned defaults into its insert candidate. A detached candidate copy now preserves
the declared four-component primary-key criteria, retaining strict affected-one/refusal/snapshot oracles. Timestamp
precision as the exact cause of zero affected rows was an inference, not captured native evidence. The second invocation
passed that stage but failed cleanup because an accented candidate was bound in an IN predicate against the converted
ASCII column. Cleanup now reads native-representable candidate rows by kind/pair, filters exact stored kind and the
fixture's finite three-ID set, then removes only those actual rows through TypeORM. Its identifier-only removal
preserves unrelated collation aliases and avoids hydrated tracking criteria. No assertion, error suppression, deadline
increase, production workaround or library patch was added. Both failed invocations remain failed evidence; the final
eligible attempt requires independent/root review before execution.

Independent migration review also established a manual recovery limitation: if all UUID DDL and FK restoration finished
before a late row reconciliation failed, a subsequent explicit `up` can derive a new baseline from already- canonical
current rows instead of comparing against the earlier manifest. Runtime initialization does not apply migrations
automatically, and re-entry itself adds no new lost row or automatic replay. The approved stopped-writer, manual
reviewed-recovery boundary therefore remains essential after every failure. P2 now explicitly states that canonical
schema, an idempotent call or a new manifest path is not original-row recovery proof. Existing-manifest consistency
checks are technically possible but are not implemented; no journal or new recovery mechanism is inferred. Existing
row-corruption, early-DDL interruption and recovery witnesses retain only their actual scopes.

The final eligible query-authorization invocation passed every original assertion and cleanup under its approved
thirty-second deadline. Current bounded preparation therefore added ten exact focused invocations: eight passes cover
the eight approved deadline choices (one representative of the five-encoding family), and both earlier query failures
remain retained. The shared ledger holds 97 invocations with no running entry; query authorization, converted-reference
deletion and private-parent discovery now join the earlier exhausted obligations at three. No further focused invocation
for those obligations is authorized. Current server/test typechecks, engineering and whitespace checks passed; only
unchanged production source and the final fixture correction required their applicable checks. The separate focused
MariaDB container was stopped, removed and verified absent after every writer settled. Fresh full-batch MariaDB/MySQL
containers have separate schema-only integration and E2E accounts; the complete R20 batch remains unstarted pending
final freeze, independent/root readiness review and admission.

## 17 November final batch outcome and post-batch fixture adoption

Independent/root review admitted the single R20 opportunity on frozen authored input
`67566b8aca75883230f0ce92b9e1c40346adefe15af2a952ac1f25a61fb18c71`. Actual native `npm run test:all` began at 23:35:
11.736Z on 16 November and closed at 00:10:35.725Z on 17 November, exit 1 without a signal, consuming 2,123,980 ms.
Native build and test-contract preparation succeeded, so the planned prepared MySQL command ran from 00:10:35.753Z to
00:17:33.856Z, exit 1 without a signal, consuming 418,117 ms. Source stayed unchanged through both commands and all
admitted children finished naturally. Both exact full-batch containers were removed; cleanup consumed 2,716 ms. Raw
evidence is under `artifacts/uuid-final/r20`; native receipts are
`all-a7b1856d-f7cf-4ca0-9b78-e2397856115b` and `mysql-5549f858-1f9d-4c9c-9651-3d1a8bed62db`.

The merged main report has 160 files and 3,081 cases: 3,079 passed, two failed, none pending. Both failures were direct
legacy Activity recommendation fixtures omitting IDs after R6's plain-key change. The 29-case Activity API file passed.
Built E2E passed 162 cases and failed three; all three stopped before credential workflow assertions at the same
password-reset fixture's Profile write, also lacking an explicit ID. Client-browser passed 69, disabled authentication
passed one and source-browser integration passed three. Application tooling, generator and advisory stages completed at
their reported scopes. Report replay retained the actual main failures; it was not another execution or a new attempt.
Earlier creation-fixture adoption review had missed these direct writers, hidden in R11 by earlier creation/startup
failures; the affected acceptance needed fresh review and proof.

Prepared MySQL passed 47 selected cases and skipped 216, with seven files passing and one suite failing its
thirty-second preparation hook. The two selected owner-case bodies did not execute in that aggregate invocation; the
remaining skips retain the existing filter's meaning. No deadline was widened to hide this failure. R20 consumed
2,542,097 ms, bringing R9/R11/R20 consumption to 5,080,544 ms of 6,300,000 ms. All three final-run opportunities are
used. The remaining 1,219,456 ms (20m19.456s) grants no fourth batch or focused-attempt reset.

After the entire batch closed, the two legacy recommendation fixtures adopted the shared allocator, public INSERT and
ordinary primary-key readback. Pairing-known and swap-group values remain omitted, preserving real database false/null
defaults and both complete migration/refusal/review/application oracles. The password-reset fixture now allocates its
new Profile through the same generator and uses INSERT without a needless return DTO. The second Profile-workflow
creator also uses a scalar allocated ID and INSERT, acquiring cleanup ownership only after successful creation;
collision refusal preserves the preexisting Profile. User/Guest creation, credentials, default flags, callbacks and
cleanup order remain unchanged. No production or published migration source changed. These actual edits received fresh
independent/root review rather than retaining the earlier missed adoption claim.

One exact native MySQL golden case and one exact numeric-owner case investigated the failed preparation under the same
DDL role and unchanged thirty-second hooks. Both passed their real bodies and preservation assertions. Temporary
fixed-label phase diagnostics measured initialization/schema work at 13,668 ms on the empty target and 18,745 ms on the
populated target; complete native snapshots took 180/197 ms and FK closure five ms. Per-case clear/create took
1,772/3,950 ms and 2,918/4,120 ms respectively. These observations do not explain the aggregate 32,534 ms hook failure
or establish stable aggregate timing. No unsupported optimization, split hook, skipped snapshot or deadline increase
followed. Diagnostics were removed, restoring the exact frozen owner-suite hash
`396c965681e43f9091cee5cc696a6b3b0c4d136b7b91c1f467561049d700324c`; the shared initializer and original
capture/restoration code remain. The aggregate preparation/timing limitation is unresolved, not repaired or passed.

Root then verified both corrected Activity cases separately and all three formerly blocked credential cases through the
actual built application. One existing Profile transfer/deactivation workflow verified the second changed Profile
creator and captured-ID cleanup after ownership movement. Each browser invocation first listed exactly one native case,
then ran only that case with one worker, retries zero, real guarded initialization and the managed built-server
lifetime. No application source changed from the R20 build. The temporary controller's review corrected actual-child
settlement, report/publication error accounting and E2E-prefixed private file paths before execution; missing reports
cannot leave a finished invocation labeled running or abandon its child.

Post-batch repair added eight actual focused invocations, all passing: the two MySQL owner cases, two Activity cases and
four browser cases. The ledger now retains 105 invocations and every earlier failure, with none active. Numeric-owner
proof was its second invocation; all seven other selected cases used their first. Only
`tests/integration/activity-production-boundaries.spec.ts` and `tests/keywords/identity/fixtures.ts` differ from the
frozen full-batch input inventory. Current test typechecking, engineering and whitespace checks passed. After every
writer and managed browser/server lifetime settled, both exact final-repair containers were stopped, removed and
verified absent. The scoped implementation and affected-case functional evidence are complete; R20 remains failed and
full-suite acceptance is not established. The separate aggregate timing and thousand-context permission-performance
objectives remain outside that acceptance; no library patch, installed-data operation, polymorphic redesign, permission
activation or further verification opportunity follows.

## 17 November renewed UUID completion preparation

The maintainer rejected stopping with unresolved verification and no decision request, explicitly directed finishing
UUID implementation and verification, and granted three additional verification runs. Root acknowledged the incomplete
closeout. Independent/root review treats this as three new opportunities, retaining every failed result, all 105 focused
invocations and 5,080,544 ms consumed within 6,300,000 ms. The positive 1,219,456 ms remainder permits starting one more
admitted complete batch; the policy allows that batch and its declared children to finish naturally beyond the
remainder. No added minutes or focused reset is inferred. Further starts after exhaustion need a time decision rather
than another unsupported closeout.

Current reviewed source retains the two corrected fixture files after R20. No production defect or causal MySQL hook
correction is established. The next plan therefore preserves original hooks/assertions and all unique cases:
freeze current inputs, verify fresh MariaDB integration/E2E and MySQL targets, then execute native full application
verification followed by prepared MySQL after native build/test-contract success. Existing clean ORM/conversion and
eight post-batch focused passes remain scoped evidence. The separate mixed thousand-context permission latency objective
is not a UUID completion gate and grants no benchmark or optimization authority.

## 17 November first renewed batch outcome and remaining decisions

Independent/root readiness review reconciled the actual new grant, selected profile, current source and all prior failed
outcomes. Fresh MariaDB and MySQL containers supplied five verified empty schema-only targets; the existing eleven-file
MySQL DDL-role boundary remained. The 829 authored input entries differed from frozen R20 only in the two reviewed
creation-fixture files. Equivalent absent-source inventory markers were normalized during a read-only comparison; the
two retired owners remained absent. Root refreshed and reconciled the caller context before launch.

The controller admitted first additional opportunity/cumulative final run four on source
`5a34a09cebe29d554682aa287ca4fa3b6f3bd8145523c4117499680676d2e6e4`. Native `npm run test:all` began at 05:08:53.777Z and
ended at 05:41:52.487Z, exit one/null signal, consuming 1,978,723 ms. Build and test-contract preparation passed. Main
Vitest has 160 files and 3,081 cases: 3,080 passed and one failed, none pending. Both corrected Activity recommendation
cases passed in their full file. Client-browser passed 69, built E2E passed all 165 including the three previously
blocked credential workflows, disabled authentication passed one and source-browser passed three. Application tooling,
generator and advisory stages completed at their reported scopes; report replay retained the original failure without
another invocation. Raw evidence is under
`artifacts/uuid-final/completion1`; native all receipt is `all-37821010-fb1b-426c-a49f-a643edc4806d`.

The sole main failure is the existing historical byte-cursor case in permission storage: a five-second deadline at its
registration, reported 5,216.23 ms, without an internal assertion/SQL failure location. The exact frozen R20 source
passed in 2,620.51 ms. Source review retains four charset/column variants, ten schema changes/restorations, twenty-two
distinct complete permission snapshots, exact-once progress checks and native refusal/cleanup/survival assertions. No
justified work removal or causal production defect emerged. The older focused MySQL pass predates later R3
fixture/runtime changes and is not current-source timing proof. Independent review challenged an initially suggested
thirty seconds as excessive; root and the author reconciled a proposed ten seconds for only this case. That proposal is
not implemented or approved. Its three focused invocations remain exhausted.

The independently planned prepared MySQL command ran from 05:41:52.509Z to 05:48:40.413Z, exit one/null signal,
consuming 407,915 ms. Seven files passed; the owner suite again failed its original initial thirty-second hook at 31,646
ms. The 47 passing and 216 skipped results retain the filter's actual scope: both selected owner bodies were blocked,
not passed. Receipt is `mysql-1c1fecd0-7314-48e8-81cf-a2531d36614e`. A bounded read-only diagnostic confirmed the exact
owned MySQL container running without OOM and an active schema query; silence in buffered output was not evidence of a
hang or authority to cancel. No writer was interrupted. The repeated aggregate hook failures and passing earlier
isolated bodies justify proposing a separate sixty-second deadline only for that suite's initial preparation hook. Every
body, other hook, native snapshot and assertion remains unchanged; neither a causal SQL explanation nor a production
speed improvement is claimed. No deadline change is approved.

Both planned phases and all managed children finished naturally. Source remained unchanged. Exact containers
`23f08bc44750fcbfdaeed84f7fc8ba5719929bd62cad1ec503385321d3cdfc02` and
`2221c8b55c7c84c8a4acf3ca7be78a53913442ef7cb169eaddb3632d32d84339` were removed and independently checked absent;
cleanup consumed 2,739 ms. The actual broad batch consumed 2,386,638 ms, bringing retained R9/R11/R20/new consumption to
7,467,182 ms, 1,167,182 ms beyond the 6,300,000 ms allowance. An admitted batch may finish beyond that allowance;
another start may not. One of the three additional opportunities is used, with no automatic repetition or focused reset.
All 105 focused invocations remain, none active. A separate proposed forty-five-minute extension would make 150 minutes
total, retaining consumption and leaving 1,532,818 ms before the next start; it does not supply forty-five fresh minutes
or another opportunity. Deadline changes and further broad work await their individual conversational decisions. Current
implementation proof remains scoped; clean aggregate acceptance and separate permission-performance acceptance are not
claimed.

## 17 November approved local limits and second renewed batch preparation

The maintainer separately approved R21, R22 and R23 and explicitly clarified that a test allowance governs rather than
elapsed test runtime consuming working runtime. Independent/root interpretation preserves R23's approved 150-minute
arithmetic and every observed prior duration as history, while making the remaining two granted run opportunities the
prospective start boundary for this UUID continuation. No further time request or timer-based stop follows while a count
opportunity remains. This is a scoped override, not a general policy rewrite or a reset of 105 focused invocations.
First renewed failure and every earlier failure remain failed.

Root applied exactly two registration arguments: ten seconds on the existing historical permission byte-cursor case and
sixty seconds on the owner-preservation suite's initial preparation hook. Bodies, all four charset/storage vectors,
complete snapshots, progress/duplicate stop, native refusal and cleanup oracles, shared defaults and all other
hooks/case limits remain unchanged. No production or migration implementation changed. The second renewed batch requires
fresh guarded targets, actual nonauthor/root review, current input freeze and one native full run followed by prepared
MySQL after actual native build/test-contract success. Ordinary assertion failures preserve the independently planned
MySQL phase. All admitted children finish naturally without automatic retries.

## 17 November second renewed outcome and exact refusal-oracle consolidation

Independent/root review verified the two registration-only source changes against the previous 829-input freeze, fresh
five-schema targets, actual approval/context and second additional/cumulative fifth-run identity. Controller review
found an unsafe missing-report cleanup path before launch. Root corrected it to require a terminal native receipt with
settled stages before associated resource removal, defer unproved closure for writer inspection, retain per-container
cleanup errors and continue unaffected cleanup/reporting. Legitimate advisory and prerequisite terminal states remain
recognized; documentation findings cannot suppress the independently planned MySQL phase. The exact corrected controller
received fresh nonauthor/root review and was hash-bound at admission.

On frozen source `eba3f90fbc25ea0264d7492a7ef42b31614a4e0ecad98c4ba2cf718b5c559d15`, native full execution ran 06:59:
31.211Z–07:34:36.881Z, exit one/null signal, 2,105,670 ms. Build/test contracts passed. Main results are 160 files,
3,081 cases: 3,080 passed and one failed, none pending. All 63 permission-storage cases passed; the historical
byte-cursor completed under its approved ten seconds, reported 5,377 ms. Client-browser passed 69, built E2E passed 165,
disabled authentication passed one and source-browser passed three. Application tooling, generator and advisory owners
completed at their reported scopes; replay preserved the original failure. Evidence is
`artifacts/uuid-final/completion2` and native receipt `all-7f8f8c2b-e8ac-4bfd-855a-bac165a2389a`.

Prepared MySQL ran 07:34:36.906Z–07:42:03.728Z, exit zero/null signal, 446,833 ms. All eight files and all 49 selected
cases passed; 214 unselected cases retain the existing filter's meaning. Both previously blocked owner bodies executed
successfully with the approved initial hook limit, unchanged bodies and all other hooks/limits. Receipt is
`mysql-11004387-95eb-40dc-83e6-34dde80ec368`. Both native closures were proved, all children finished naturally and
source stayed unchanged. Exact containers `20443f7d975c59516fb8c09acb7d154396acc5b015aef7873651408e2903c99b`
and `87a4d0f93561eb866764deaf663e0a48d6dfd274b7fef8e6ea782e2d2c9d67ce` were removed and separately verified absent;
cleanup took 4,698 ms. This batch's 2,552,503 ms brings historical elapsed execution to 10,019,685 ms. That is
observation only under the actual count-based clarification, not working-runtime consumption or a new start barrier. Two
additional opportunities are used and one remains. Ledger stays at 105 focused invocations with none active.

The sole new failure is the UTF-8 uppercase Profile conversion/policy/membership workflow. The native stack names its
unchanged thirty-second callback at line 1961; reported 64,160.6654 ms includes fixture hooks/restoration and does not
measure callback-only work. The unchanged case reported successful 52,468.9391 ms in R20 and 49,117.522 ms in the first
renewed run. No internal assertion mismatch or phase-specific cause was captured. Its independent historical preparation
hook retains 300,000 ms; no deadline or work relocation is inferred from these durations.

Independent review identified two outer complete snapshot pairs, one per uppercase/mixed spelling, that exactly repeat
the shared refusal helper's own complete before/after preservation oracle. The shared owner also asserts the exact
collision refusal and zero write statements. No intervening mutation or distinct concurrency/failure witness makes the
outer copies meaningful. The existing approved test-oracle/DRY consolidation authority therefore applies without
introducing an optimization mechanism, benchmark or changed requirement. After every broad child settled, root removed
only those four duplicate snapshot calls and added an ownership comment. Both row expectations, spelling variants,
permission/group/current-lock checks, Event participation, invoice retraction, native canonical collision refusal and
final delete/rekey/real conversion remain. The complete helper and all deadlines/hooks stay unchanged. Fresh
nonauthor/root review accepted the actual patch; no duration benefit or passing verdict is claimed. This distinct case
has no earlier focused invocation after the full ledger/alias inspection. Verify its first eligible exact attempt on a
fresh owned target before freezing the last count-bound complete batch.

The exact first repair invocation subsequently passed one native case, with 41 unselected cases and zero failures, under
the original thirty-second callback. Native case time was 22,071.83 ms including its lifecycle; invocation ran 07:54:
19.750Z–07:54:57.191Z, 37,456 ms, exit zero/null signal. Evidence is
`artifacts/uuid-final/completion2repair/profile_conversion-mariadb-1`. The independent reviewer checked the actual
one-case report, unchanged deadline/unique assertions and cleanup. Root/peer controller review corrected guarded log
closure and publication-error accounting before launch, retaining actual child settlement on every path. The ledger now
retains 106 invocations, none active. Exact repair container
`7e43bdefd5a19f826b24c967bc0eabea1da79a5d41f6aa842ac012c633eedb24` was removed and separately verified absent. This
proves the case at that isolated scope, not a measured timing benefit or final aggregate acceptance.

For the last granted full opportunity, source review selected the runner's existing supported single-integration mode to
reduce simultaneous schema rebuilding without changing test selection or in-case concurrency. Omit
`SURVEYOR_TEST_DATABASES_JSON` entirely: supplying a one-record array is explicitly rejected by the existing parser. All
integration files run once through one serialized owner; built E2E waits for integration and retains its separate pinned
target. Client-browser, tooling, generator, replay and source-browser retain their actual native dependencies. Two
additionally prepared Maria schemas are unused, not substituted for tests. Earlier three-lane integration durations
totaled 3,293,083 ms; build/E2E/source-browser and MySQL add their real work. Investigated expectation is roughly 65–95
minutes with uncertainty, not a cancellation or working-runtime boundary.

Independent/root review also confirmed that the repository admission checker represents relative milliseconds only and
cannot express the actual count-based qualification. A temporary root-owned count guard must therefore admit the final
batch honestly, binding the two closed additional receipts and every earlier outcome, frozen
source/controller/context/history/ledger/target identities, actual SQL readiness and the exact native commands. It
derives third of three additional/cumulative six of six, uses one-shot launch protection and retains all elapsed
execution as observation only. Do not fabricate a time allowance, reset consumption, mark an unstarted phase running or
patch the repository checker to obtain a passing receipt. The last full launch remains pending its actual fresh-target,
context, source-freeze, independent/root and count-admission review.

## 17 November final count-bound UUID functional verification

The final actual plan bound source `aeab98c24e1a5bbd23e30634238f00faae80d4fa5fb82a81a2d5c01b81449639`,
controller/context/history/private-fixture/readiness/ledger identities and the last third additional/cumulative sixth
final opportunity. The root-owned count guard derived two closed additional runs and zero opportunities after this
start, without a relative-time gate or fictional passing repository-checker result. Actual native admission stored and
reread `mayStartBatch: true`; an exclusive immutable `admitted-plan.json` preserves the admitted bytes separately from
mutable phase progress. One-shot execution reservation precedes the first spawn. Independent/root review checked the
actual prepared plan and all five fresh schema-only target records before launch.

Native `npm run test:all` ran 08:23:34.022Z–09:09:51.789Z, exit zero/null signal, 2,777,750 ms. The selected inventory
retained all 197 owners. Actual assignment and report audit proved 102 database-free files, all 57 integration files in
one serialized owner, and one trailing generator file: exactly 160 unique main files with no missing, duplicate or
unexpected merged file. Their 2,068 + 1,000 + 13 cases total 3,081 passed, zero failed, pending or todo. The historical
Profile file passed 42/42, including the repaired conversion workflow under its unchanged callback; its 35,566.42 ms
reported lifecycle is not callback-only latency. UUID workflows passed 24/24 and decorated metadata checks passed 16/16.
Every native application/tooling/generator/replay stage exited zero; no Vitest blob was missing. Native all receipt is
`all-7bf919d8-2c9f-4d11-83e2-e3f1f1c7fdff`.

Browser reports passed every expected case: built E2E 165, client-browser 69, separate disabled authentication one,
source-browser three. Each has zero skipped, unexpected or flaky cases, retries zero and no report errors. Built E2E
waited for the complete integration owner, kept its separate schema, and source-browser retained its native
dependencies. The two unused prepared integration schemas did not substitute for any file or case. Advisory report
status was clean at its reported scope; no documentation baseline was silently renewed.

Prepared `npm run test:mysql -- --prepared` ran 09:09:51.823Z–09:17:02.867Z, exit zero/null signal, 431,063 ms. All
eight selected files and all 49 selected compatibility cases passed. The 214 filtered-out cases retain the unchanged
MySQL tag filter's scope; they are not asserted as executed. Both formerly blocked owner cases ran with the approved
initial hook deadline and unchanged bodies/other hooks. Receipt is
`mysql-2135087c-6206-4a26-8f6e-ad99e030cb41`. Both native phase receipts proved settled closure before cleanup, and
every planned child finished naturally without retry, timer cancellation or another appended command.

Source stayed unchanged throughout both commands. Exact final containers
`9f800d818ce4cfd6ad97049da189290da5ace38a6827b34cb84b9af250cd30e5` and
`c57c24bb0b461333f12b6f22a7715a83a199aa0ef385d35a8aa06779fe0068e0` were removed and separately verified absent. Cleanup
took 2,412 ms. The last batch's 3,208,813 ms and cumulative final-phase 13,228,498 ms are observations only, not
working-runtime charges or additional authority. The immutable admitted-plan hash, raw admitted-context hash and
execution's count-admission hash were checked after completion and still match. All three additional full opportunities
are used; the focused ledger retains 106 invocations with none active. Every previous failed run remains failed
evidence. Raw final receipts, input inventory and root reconciliation are under
`artifacts/uuid-final/completion3`.

Final nonauthor/root evidence and status review accepted the approved UUID implementation and complete local functional
verification. It does not claim a measured UUID/permission latency target, the separate thousand-context assessment,
installed-data conversion, deployment or later permission activation. The eight polymorphic fields keep their reviewed
type/ID structures: none has one existing compatible parent and lifetime without a registry/per-host/lifetime redesign.
No such redesign or library/upstream patch was introduced. Stop-writer, verified-backup/original-manifest and reviewed
manual recovery requirements remain the operator boundary; in particular, late canonical re-entry is not proof of
original-row reconciliation. Future phases and guide publication retain their actual authority and prerequisites.

Post-run root reconciliation separately checked native source/closure, exact resource absence, immutable admission and
original context identities. Current whitespace inspection found no whitespace errors. The optional final documentation
report checked 72 Markdown files and 1,475 internal links: zero broken links, missing scripts/paths,
metadata/profile/classification or active-plan errors. Its sole advisory finding is the existing unregistered source
baseline mismatch; no baseline was renewed and no application gate was inferred. Final current-status and exact
conversational wording retain UUID completion separately from later permission/installed-data/performance authority.

## 17 November UUID and permission performance reassessment

The maintainer requested a critical static review of the recent UUID normalization and permission module, with a full
improvement plan, exactly two performance runs with database query explanations, and one verification run. This is a new
bounded assessment, not another UUID completion opportunity or optimization, installed-data, deployment or
normalized-activation approval. Both policies and the permission profile were applied; the source began clean at
`8fc9d1b`. Root and independent reviewers reconstructed current authority, inspected UUID utilities/mappings/migration
and actual creation/registration/permission callers, permission resolution/compilation/cache/source/query/delivery,
guarded administration and cleanup. Bounded domain review included Activity, Packing/Drivers, finance and Packed browser
continuity. No new material grant, identity, privacy, transaction or lifetime correctness defect was established in
those inspected boundaries. This does not accept every earlier fixture rewrite or unrelated domain operation, nor repeat
the historical 25-part repository-wide repair review.

Root admitted one frozen batch in `artifacts/permission-review/plan.json`; the actual controller checked successful
admission, preserved command scope/harness identities, claimed two performance opportunities and one verification
opportunity, and lets every declared child finish naturally. Earlier UUID run/focused evidence remains unchanged. No
automatic retries or focused repairs are part of this assessment. Preparation regenerated the ordinary inputs; no
production source or configuration was edited. Fresh labelled MariaDB 10.11.14 and MySQL 8.0.46 containers use isolated
disposable data, loopback-only ports and schema-scoped accounts. The harness checks effective
schema/account/grants/engine before synchronization. Private credentials remain ignored.

Each performance invocation used the same deterministic 256-root Event/Packing/Drivers/Activity fixture, eight
full-account actors plus owner/anonymous contexts, 1,280 audience policies, 2,048 personal policies, 1,024 Groups, 4,096
memberships, 96 acceptance rows, 256 registrations and 51,200 canonical cells. Each measured cold, immediate-repeat,
repeated twenty-check, expired and overlapping-writer waves of 1,000 simultaneous requests. The fresh point/batch and
twelve relational count/search/order/page comparisons had zero independent-oracle mismatches on both engines. Timing
includes capture, admission, queueing, SQL and result preparation.

| Wave                      | MariaDB success/refused; successful p50/p95/p99/max ms | MySQL success/refused; successful p50/p95/p99/max ms |
|---------------------------|--------------------------------------------------------|------------------------------------------------------|
| Cold                      | 800/200; 7333/7846/7856/7859                           | 800/200; 7996/8396/8409/8412                         |
| Immediate repeat          | 1000/0; 15/2619/2629/2631                              | 1000/0; 26/1627/1635/1637                            |
| Twenty checks per request | 1000/0; 4017/5519/5525/5527                            | 1000/0; 1711/2699/2711/2713                          |
| Expired                   | 800/200; 2789/3258/3263/3265                           | 1000/0; 1638/2051/2056/2057                          |
| Writer overlap            | 800/200; 2517/2724/2727/2729                           | 1000/0; 1594/1966/1974/1979                          |

Refusals are controlled failed/unavailable results around the configured two-second admission limit, reported separately
from successful percentiles. The repeat wave had only 700/599 cache hits respectively, with expiry and new loading, and
is not a pure warm measurement. Twenty-check latency covers the complete request. The populated logical cache held 1,000
entries/713,264 bytes without eviction, oversize/accounting errors or pending-capacity refusal. Failures were
uncacheable source results; cache-capacity enlargement is not supported as the first remedy. Heap/RSS observations
include runtime, harness, loading and GC; no exact heap bound or long-term leak conclusion follows.

Both writers completed. The harness author incorrectly compared the fresh result's effective value with Deny, although
the declared effective values are Allow/unavailable and explicit Deny belongs in winningValue. Both raw results contain
complete fresh personal winning Deny/effective unavailable, the correct denial. Root and an independent semantic
reviewer reconciled this against the declarations, evaluator and existing tests. Keep the original
`writerMismatch: true` flags as diagnostic false positives; they are not permission defects, passing source failures, or
authority for a production change. No extra invocation corrected this interpretation.

Eleven actual production-generated SQL/binding plans per engine cover singleton/batch sources, root integrity,
policy-family integrity, counts and pages. Plain equality on canonical UUID columns uses PRIMARY/const access; the
diagnostic LOWER-column alternative scans an index over 64 Packing roots. A representative 100-key compiled source
statement has 25,930 characters/108 UNION operations; EXPLAIN alone took approximately 762/1,072 ms, versus roughly 9–15
ms for singletons. Repeated key/root/derived expansion is a stronger optimization candidate than the UUID equality
itself. Existing policy/member composite and primary indexes remain useful. Tiny-table scans do not prove missing
indexes, and high MySQL derived-row estimates are not actual execution counts. Migration-shaped transformed orphan joins
lose parent PRIMARY/eq_ref access for parent index scans with MariaDB block nested-loop/MySQL hash joins.
Transformations preserve legacy identity semantics and cannot be blindly removed. Allocated table/index statistics were
captured; stale estimated row counts and the absence of a matched old-storage fixture prevent a quantified UUID
footprint comparison.

The mixed-load few-millisecond objective is not met in these baselines. The workstation showed 100% CPU before the
batch; Node was 24.13.0 rather than CI's 24.15.0. There is one observation per engine, no matched pre-UUID run, no
HTTP/browser timing and limited inherited-result benchmarking. No engine ranking, UUID-induced timing regression,
installed-data condition or whole-module performance acceptance is claimed. Staged normalized reader costs are distinct
from current live legacy-route behavior.

Proposed priorities are to simplify batch query construction within the existing source owner; reuse identical
snapshot-local Overview integrity preparation; batch attachment description reads on the held manager; use fresh
manager-bound complete masks where detailed provenance is discarded; then remove minor repeated UUID admission/obsolete
comments. Migration scaling, index footprint, stronger inherited/HTTP scenarios and measured post-change acceptance
remain separate future work. Template reuse alone does not remove optimizer expansion; source-family query alternatives
change query boundaries and require their own decision. All proposals retain freshness, complete-frame validation,
privacy, lock/conflict/lifecycle invariants and P6/P7/P9/P10 dependencies. The complete prose plan is presented in the
task's final answer, not replaced by this historical summary.

Generation, `npm run check:development` (518 files, zero findings) and `git diff --check` completed successfully. The
advisory documentation report found the existing source-baseline mismatch only, with no broken links, metadata,
classification or active-plan error; Help authoring was clean. No baseline was renewed.

The single verification invocation completed naturally in 1,944,266 ms (32 minutes 24 seconds):
32 files passed and two failed; 676 cases passed and five failed out of 681, with none skipped/pending. All 34 declared
files executed once on MariaDB; MySQL has the separate performance/parity/plan evidence, not a second suite invocation.
The four failures at permission-administration lines 131/171/196/272 are explicit unchanged 5,000 ms framework timeouts
(case settlement 8.186/8.031/5.689/7.048 seconds), not reported assertion mismatches and not passing correctness proof.
Their real fixture/operation costs remain unresolved; no budget or assertion changed. The fifth failure is the
interrupted FK-drop recovery assertion at uuid-canonicalization-migration line 397: only two unchanged secondary-index
declaration lines swapped SHOW CREATE order. Independent/root review confirms no row, key-definition or FK-action
difference in that failure diff. This establishes an overstrict recovery comparison, not demonstrated data loss; the
failure remains failed and the later manifest assertion was not reached. Production migration reconciliation already
allows only independent secondary-index declaration reordering while preserving full index definitions. The proposed
correction is recovery-scoped semantic comparison, retaining raw evidence, exact nonindex clauses, rows/triggers and
index identities/column ordering/options/multiplicity; untouched/refusal checks remain exact. Resolve this oracle and
investigate the four runtime failures before future optimization acceptance.

The active backlog contains one scoped recovery-oracle defect and separate unresolved administration-runtime and
mixed-performance findings; it contains no plan or run ledger. No repair, focused invocation, rerun or implicit
implementation approval followed. Every failed outcome is retained. The final full prose plan was updated to put
baseline failure resolution first and independently reviewed against the actual receipts.

Both performance opportunities and the sole verification opportunity are used. Root checked child completion and absence
of the owned runner writers, then retired both exact labelled containers and their disposable volumes; the
ownership-label inventory is empty. No installed database was inspected or changed. Raw receipts, query plans, original
harness, false-positive interpretation, admission and execution accounting remain under
`artifacts/permission-review`. Current tracked changes are this consolidated evidence and concise active backlog items
only; production source, tests, settings, migration definitions and activation remain unchanged.

## 17 November permission improvement implementation and bounded verification

The maintainer then explicitly requested full implementation of the preceding eight-step plan, narrow approval
interpretation, three verification opportunities and three performance opportunities. The dated authorization amendment
records that actual scope. It does not select the separate multi-query source-family alternative, authorize
installed-data work or activate normalized readers. Root and independent review treated each opportunity as one
prospectively declared batch, retained earlier outcomes and actual elapsed execution, and admitted exact commands before
starting. No active command was interrupted for an agent allowance or estimate.

EntityAdminService now uses native bound UUID selections per host instead of a literal request-key UNION tree. Actual
associated Events are deduplicated; selected orphan policies and raw identity defects still reach complete validation.
Independent review caught a malformed collation-selected UUID classification gap; explicit raw UUID guards preserve
incomplete-source refusal before normalization. The existing singleton syntax-template owner and one statement per
source chunk remain. Query/discovery now prepare independent Read and description variants from one private complete
preflight on the same captured scope. Event attachments load fresh masks together; ordinary information readers use
manager-bound complete masks rather than constructing discarded provenance. These callers retain independent information
grants, coherent snapshots and whole-output failure. Detailed inspection keeps its existing path. UUID admission no
longer repeats its classification, and existing operations reuse admitted IDs.

The recovery test permits only independent ordinary/unique secondary-index declaration ordering, preserving raw
snapshots, rows, triggers, nonindex clauses, full index definitions and multiplicity. Administration cases reuse one
immutable actual account/Profile cohort while creating independent roots and permission state. Their four original
five-second body budgets, assertions and tracked drainage remain unchanged. Both original defects now have passing
current proof; the original failed review verdict remains failed.

The three verification outcomes are retained separately:

| Opportunity | Declared scope and actual result                                                                                                                                                                                                                       |
|-------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1           | MariaDB, all 34 permission/UUID/settings files: 685 passed, one failed, no skips; 925,243.792 ms. The new adverse UUID fixture's final restoration used mutable TypeORM metadata and restored the table-default charset. Its identity refusals passed. |
| 2           | MySQL, the same 34 owners: 683 passed, two failed, one native-UUID-only skip; 989,737.083 ms. Both failures were exact final-restoration SHOW CREATE comparisons adding an explicit charset, with no reported row/FK difference.                       |
| 3           | Predeclared native full MariaDB application, then both complete affected MySQL storage owners: both children exited zero/null signal; 2,496,533.387 ms total. No repair, retry or appended command occurred inside the batch.                          |

The new source-loading fixture now captures and restores an immutable native column clause. Its genuine one-case repair
passed once, increasing the retained focused ledger from 106 to 107 entries. The historical byte-cursor case remains at
three exhausted focused attempts; it received no fourth focused invocation. Ordinary scratch-table DDL investigations,
without invoking the cursor, migration tests or a performance workload, demonstrated MySQL's implicit-default
serialization behavior. Replaying displayed COLLATE makes the charset explicit; inheriting the verified original table
default restores identical physical metadata and exact SHOW CREATE text. A shared narrow fixture DDL renderer applies
only to that proven MySQL resource-type clause. Cursor and empty-Acceptances restoration retain every raw final/refusal
snapshot assertion; ASCII UUID clauses and the index-only recovery comparator are unchanged. Original failed inputs
match their admitted hashes and remain archived.

The final native receipt is `all-01ccbc45-8b87-48ef-bab6-a5673e52cd3e`: 160 exact Vitest owners, 3,086 passed, zero
failed/pending/todo. Independent membership audit found no omitted or duplicate file: 102 ordinary database-free
owners/2,068 cases, 57 integration owners/1,005 cases and the trailing generator/13 cases. All three blobs exist; report
replay reran no tests. Browser reports passed 69 client checks, 165 built E2E cases, one disabled-authentication case
and three source-browser integration cases, with zero skipped, flaky, unexpected or report errors. Four required tooling
owners passed 41 cases. All 191 required owners are accounted for; six advisory owners are also clean. Every native
stage exited zero/null signal. Native execution took 2,290,545 ms; the outer npm child took 2,291,552.419 ms. The
prepared MySQL child ran all 63 storage and 42 storage-migration cases, 105 passed with no skips or omissions. Both
former failures passed with their exact raw assertions: cursor 2,233.6 ms and FULLTEXT restoration 1,562.6 ms. This
scoped proof does not reinstate earlier withdrawn blanket semantic acceptance.

Exactly three performance opportunities ran. Opportunity 1's MariaDB serving assessment passed, but its migration
diagnostic repeated a numeric `007` unique subject and failed during fixture construction. That aggregate remains
failed; the original helper bytes and report are preserved. The corrected fixture keeps literal `007` and gives later
numeric subjects distinct values. Opportunity 2 completed serving and growing migration assessment on MySQL. Opportunity
3 completed all four declared phases on MariaDB: serving, inherited-result parity, migration scaling, and built
HTTP/browser measurements. Actual broad execution across the six opportunities totals 4,554,929.630 ms; investigation,
typechecks, gaps and cleanup are not charged as execution. Both run counters are exhausted.

The retained serving workload is 256 roots/four hosts, eight actors plus owner/anonymous contexts, 4,352 policy rows,
4,096 memberships and 51,200 canonical cells. Every latest wave completed 1,000/1,000 with zero refusals or oracle
mismatches. The table uses latest MariaDB opportunity 3 and MySQL opportunity 2, in milliseconds:

| Wave                      | MariaDB successful p50 / p95 / p99 / max | MySQL successful p50 / p95 / p99 / max |
|---------------------------|-----------------------------------------:|---------------------------------------:|
| Cold                      |            358.7 / 461.4 / 472.0 / 475.2 |          387.8 / 504.7 / 509.3 / 512.1 |
| Immediate repeat          |                17.4 / 27.2 / 28.3 / 28.8 |              11.6 / 17.3 / 18.3 / 18.8 |
| Twenty checks per request |            324.3 / 334.3 / 335.2 / 335.4 |          231.4 / 240.1 / 244.3 / 244.5 |
| TTL expired               |            317.3 / 364.3 / 366.5 / 367.7 |          309.1 / 377.1 / 379.3 / 380.4 |
| Concurrent writer         |            268.9 / 356.3 / 358.9 / 360.0 |          283.0 / 396.4 / 400.7 / 403.0 |

Cold/expired waves used 42 SQL statements; immediate/repeated warm waves used zero SQL. Cache accounting remained 1,000
entries/713,264 logical bytes with no eviction/refusal/accounting error. These are observations, not an exact heap
bound. MariaDB opportunity 1 had cold p99 542.6 ms, showing local variability. The original cold baselines completed
800/1,000 with 200 unavailable and successful p99 7,856/8,409 ms. The samples support improved admission and latency;
differing successful populations, workstation load and absent pre-UUID comparison prevent a universal speedup or
UUID-regression claim. The general few-millisecond objective remains unmet.

Benchmark review found that the earlier concurrent writer's resource/actor pair was not actually sampled. Preserve that
coverage limit for the original and first two implementation reports: they prove concurrent writing and fresh postwrite
Deny, not same-pair overlap. Opportunity 3 uses the actually scheduled resource 90/actor 0 Read request; one timed
same-pair read returned the old Allow and a fresh inspection returned winning Deny/effective unavailable after the
writer committed. No particular lock/snapshot interleaving is claimed. Detailed parity now requires full resource/pair
cardinality and exact outcomes, and incomplete/oracle/EXPLAIN failures affect both verdict and native exit.

All eleven latest production-generated EXPLAINs per engine succeeded. The representative 100-key graph falls from 25,930
characters/108 UNION operators (107 ALL plus one deduplicating UNION) to 10,459 characters/eight UNION ALL. EXPLAIN took
10.6/16.2 ms versus 761.8/1,071.9 ms previously. This measures planning, not per-operator execution. Native UUID
equality retains PRIMARY/const access; LOWER on the column still scans an index over 64 roots. Some policy/derived plans
still scan or materialize sets; no assertion that every source operation is a point lookup follows.

Ten additional inherited-result scenarios across Packing/Drivers/Activity passed all 40 operation bundles. Literal
oracles cover broad registration, unregistered named/selected-Group qualification, actual Event winner, local ties,
Use/Share acceptance, anonymous exclusion and corrupt inactive evidence refusing ownership. Detailed point/batch,
manager masks and exact scoped SQL counts/IDs agree. The SQL consumer never runs on corrupt evidence. All 120 inserted
rows were removed, original baseline counts restored and ordinary cache accounting remained unchanged.

Migration cohorts preserve all 600/6,000/30,000 rows across six historical tables, ten changed UUID columns and five
restored FKs per cohort. Unknown-kind UUID text, numeric `007`, JSON strings, decimals, tokens and timestamp precision
remain exact under independent row digests. MariaDB preparation took 444/1,788/39,167 ms; apply plus internal
reconciliation 269/453/1,318 ms. MySQL preparation took 583/775/885 ms; apply/reconciliation 638/1,069/2,614 ms.
MariaDB's nonlinear whole-preflight growth is an open finding. Five transformed orphan joins lose native parent lookup
in analogous retained EXPLAIN evidence and are a strong candidate; the timings also include validity, collision,
metadata and digest work, so operator-level attribution at 5,000 rows is not established. Six column-probe comparisons
agree on literal flags but have mixed timing, including regressions; production malformed probes also short-circuit
earlier. No production probe consolidation or indexed identity redesign is justified by these measurements.

Equal 5,000-row MariaDB storage fixtures with two UUID columns and one secondary index allocated 688,128 bytes for
native UUID (458,752 data/229,376 index) and 2,031,616 for ASCII UUID (1,589,248 data/442,368 index), approximately 2.95
times allocated pages. This is a bounded distribution/page-allocation observation, not exact payload or application-wide
savings. MySQL has no native-UUID comparison in this assessment. Retain approved portable storage; no
representation/support-floor change is inferred. Schema/digest manifests are not row backups, recovery rehearsal or
installed-data downtime guarantees.

The built HTTP phase is tied to the successful native clean build/test-contract stages, matching frozen input maps,
native receipt hash, six built artifact hashes and generated contract bytes. All 36 HTTP reads matched: 24 successful
responses and 12 expected anonymous 401 privacy refusals. First Packing/Event/Overview JSON reads took 75.0/63.9/79.9
ms; five-repeat medians were 52.7/60.5/69.2 ms at concurrency three. First Packing document took 3,060.8 ms; repeats
59.6–79.0 ms. Five real hydrated browser navigations took 618–1,121 ms with no browser/request/cleanup errors. Setup,
server startup and browser launch are reported separately. These are active legacy routes; browser context freshness is
not cold server state, and neither normalized activation, capacity/SLO acceptance nor attribution to SSR/JIT follows.
Node was 24.13.0, not CI's documented 24.15.0.

Independent nonauthors and root reviewed complete changed owners, caller adoption, approval provenance, raw source
classification, snapshot/privacy boundaries, fixture cleanup and diagnostic oracles. Findings were corrected and freshly
reviewed before dependent execution; authors' own report reconciliations were not substituted for nonauthor acceptance.
Development policy checked 518 source files with zero findings; test contracts, production build and whitespace checks
passed. Raw evidence, admitted inputs, original failures and cleanup receipts remain ignored under the existing artifact
owner. Final documentation reporting found only the existing unregistered source fingerprint; links, metadata, plan
structure and Help authoring were clean, and no baseline was renewed. Evidence remains under
`artifacts/permission-implementation`, alongside the untouched earlier review artifacts. After all writers closed, fresh
target/grant checks found no other connections for the owned accounts. Both exact labelled containers and their volumes
were retired; ownership-label inventory is empty. No installed database was inspected or changed.

## 23 November Event cutover repairs

R4a leaves the allocated Overbooking pairs in the catalogue and out of Event operation bindings. The implementation
also hid unused permissions from Event editors without approval. The maintainer rejected that omission and required
the same full applicable catalogue in the shared editors. R5a selects
Event Read, controlled Profile and active registration for ordinary participant Finance. Both Finance audiences
reuse the existing invoice owners. R6 uses the same held Event/child lifecycle for Activity, Packing and Drivers.
The prepared Overview composition reuses the existing normalized contribution route. The active route registry
still needs coherent adoption with canonical creation, Duplicate, common Access and the other host commands.

The catalogue and browser Finance cases passed in their first focused invocations. MariaDB focused cases passed
for capacity and foreign/own proof delivery on their first attempts. The hosted lifecycle case's first attempt
failed at a bodyless archive request sent with JSON headers; attempt two passed after the fixture was corrected.
Participant Finance passed both invocations, including the final retraction ownership review correction. Owned
temporary databases were retired. The independent review covered the current repair scopes, and no R8 execution
was started. These findings do not establish complete cutover acceptance.

## 23 November inherited-source review and maintainer correction

The maintainer's single review baseline ran `npm run test:all:isolated` on the inherited checkout in 47m 41s.
Vitest reported 3,295 passes and 21 failures, including ten framework timeouts. The build, test contracts, tooling,
browser lanes and eight MariaDB conversion-preflight cases passed. The disposable fixture was removed. The run
covered the inherited composition, with no MySQL or performance execution and no installed operation.
The ignored receipt is `artifacts/test-runs/all-385e6139-d04b-40a0-8655-1ae036ee7d65.json`.

The maintainer stopped the audit's R1 transaction and interim-work proposal, requested direct cutover assessment,
and rejected R2's proposed restoration of the six removed provisional Event allocations. The existing production
removal stands. The maintainer also required final decision clusters to contain actual decisions only. The dated
authorization amendment and Development Policy hold the current rules.

## 24 November current drawer, linked resource and migration history checks

The maintainer rejected DC1. The Development Policy requires a genuine decision in every final decision cluster.
Its review procedure sends agents back to incomplete authorized work when no actual decision is ready.

Packing and Event mounted cases covered independent Settings and Access grants. Event covered metadata
withdrawal, a held regrant read and retained local input. The Packing audience conflict case reached its reviewed
POST on attempt three, which exposed that the drawer's own recovery lock invalidated its review generation.
The shared editor now retains valid reviews through its own read and fences them to the actual draft and scope.
The corrected save remains unverified in that exact case after the focused limit was reached.

The built Chromium attachment case showed that the owner receives the archived Event link and state, and an
independently admitted guest can read the child while the parent data remains protected. Its isolated application
and MariaDB fixture were closed. The standard application build passed.

MariaDB passed the current Event deadline-link final-use case with one stored winning attendance, two saved
link uses and the exact deadline rejection for the losing Profile. The mounted Event browser editor uses the
same reviewed attendance commands. The Packing association transport case passed the current
generated body-token contract with the existing request headers. Event no longer publishes the four replaced
attendance operations.

The conversion history guard's first two focused invocations selected zero cases. The third executed on MariaDB
and failed when TypeORM tried to load auxiliary metadata for an externally generated timestamp column. The guard
now reads physical metadata through the held runner. Read-only probes verified those metadata queries on
MariaDB 10.11.14 and MySQL 8.0.46. All owned fixtures were removed. The corrected generated-column refusal,
the installed transaction procedure and frozen-candidate verification remain open.

## 24 November history-free conversion and canonical Settings callers

MC1 superseded the plan to write a TypeORM execution record. The permission conversion was removed from
the history-writing registry and now uses one data-only transaction on a physically prepared schema. The
inherited transaction-mode overrides in the datasource and E2E initializer were removed.

The new focused history-free case passed on MariaDB. The extended case also passed on MySQL and MariaDB.
It verified a real prerequisite refusal and rollback, preservation of both legacy policy tables and all seven
target tables, absence of newly created history, a successful retry, and preservation of a seeded historical
record on exact continuation. All owned fixtures were removed. This is data-transaction evidence on prepared
schemas. The expanded post-write fault case retains its exhausted focused history, and the installed operation
must still address failure during schema preparation and switching.

The Activity, Drivers and Packing association replacements passed real disposable MariaDB cases. The Activity
test proved rollback on failed confirmation response preparation. The Drivers test proved that a private parent
stays hidden from an independently admitted child reader. The Packing test distinguished local and inherited
relink authority before permitting a no-op or changed association. The shared drawer now uses one Access and
one reviewed association adapter. The mounted Packing fixtures use the current controls for draft protection,
confirmed results, independent comparisons and unknown delivery. Focused cases also passed for Profile search
cooldown and explicit retry, and for withholding a denied Group's roster and candidate identities while retaining
local input. Some companion fixtures have source review only. The inherited baseline and each applicable
focused attempt retain their own scope.

## 24 November startup readiness and shared Profile lookup

MC2 rejected offline copy and switchover and directed eventual automatic migration on the configured database
during application startup. The read-only conversion preflight now checks the exact receiving Session column
before examining permission sources. The focused MariaDB case verified identical physical schema and rows on
refusal and an admissible plan after restoration. Its first attempt failed on an over-specific result assertion.
The second attempt passed and both fixtures were removed.

Event, Drivers and Packing retired the dormant Profile-search GET declarations and adapters after checking their
shared Access replacement. Focused Drivers and Packing cases passed on MariaDB, covering qualified Personal
search, minimal disclosure and same-Session revocation. The separate focused Survey lifecycle case passed on
MariaDB and observed owner-only archive and restore on the held row lock without either legacy permission-table
query. All owned fixtures were removed. These checks cover their focused cases and leave the original broad
baseline unchanged.

The old defaults and administrator paths had remained in the published API after all four Settings pages
adopted shared Access. The release contract now publishes the shared read, review and save operations for
those workflows. The unused Activity router and obsolete test HTTP helpers were removed. Direct legacy
comparison cases remain available as conversion evidence.

## 24 November startup migration deferral

The maintainer rejected MC3's retained-table proposal and stopped the future startup feature. TypeORM remains
the owner of migration application and tracking. The completed productive dataset must contain no obsolete
predecessor state. Source review found no startup hook, migration enrollment or retained-table change.
Prior conversion fixtures remain as preparation evidence. The current scope is recorded in [Authorization](../AUTHORIZATION.md).

## 24 November release-source follow-up

Event registration now applies the same generated URL token bound as the Event entry page. The focused mounted
case passed on its first attempt and verified ordinary review and confirmation when the URL value exceeded the
bound. The direct request schema and the native deadline, capacity and link-use checks were outside this change.

The three Permission Links failures in the inherited broad run were framework timeouts. The exact cases have
older focused passes against their unchanged owners. That evidence does not replace the inherited run's verdict.

Confirmed Access saves now request current detail through the shared query owner. The Packing case passed on
attempt two after correcting its initial notice assertion and extending the fixture to hold an older detail read.
It verified cancellation, fresh denial, no stale content restoration after late delivery, and a single confirmed
write. The Event case passed on attempt one. A fresh Things read withdrew Unlink while the card stayed visible,
and both admitted Finance panels stayed visible with no new Finance GET. These are mounted cases with controlled
HTTP responses. The existing Packing Audience overlap case retains its exhausted focused history separately.

## 24 November Packing Audience overlap verification

VR1 authorized a fourth invocation of the existing database-free mounted case after three recorded attempts.
The run selected exactly that case and passed against unchanged source and assertions. It verified the existing
`MetadataDraft` merge, deliberate Mine selection, the current comparison token and one confirmed sparse write.
The generic checker still reported its ordinary three-attempt limit. The recorded maintainer exception applied
only to the exact fourth invocation. This result leaves the inherited broad baseline separate.

The shared draft now adopts current values for untouched cells that become read-only while keeping a locally
edited lost field in explicit review. The distinct draft regression passed on its first attempt. For a known 412,
Settings and Overview hand the existing fresh read to the original Access editor through one shared reader.
The mounted Packing regression passed before and after consolidating those callers, on two recorded focused
attempts. It verified one rejected write, one conflict read, and a separate deliberate review and Save using
current comparison evidence. Both new cases are separate from the consumed VR1 invocation.

## 24 November permission documentation reconciliation

HG1 authorized the English and German Permissions and Sharing articles and reconciliation at the
existing documentation owners. The changes describe the shared Access and Overview entry points,
protected information and feature-specific qualification. They retain native Survey rules, the temporary
organizer Finance gate and independent participant access. Predecessor caller and conversion inventories
retain their original scope. Source documentation leaves installed activation and MC3's startup stop intact.

Independent reviews checked the bilingual Help and maintainers' references against the mounted owners and
closed the findings in those documents. The six Help images include both regenerated Packing figures,
which now show that other assignees' names require participant-information access. Full-size and 768px
and 298px previews were inspected. The trusted renderer checked 22 articles, 740 original headings and
236 internal fragment links. The architecture diagram was checked against 45 registered entities and
70 foreign-key relationships. This work did not exercise the application suite or an installed database.

## 24 November permission wording and Activity availability

PC1 established common localized names and descriptions for all 44 normalized capabilities. The existing locale
generator supplies the default and optional feature text used in Settings, creation, inheritance, links and
consequence reviews. Concealed contexts use the generic wording. The existing English API fields draw from the
same translations. The recorded conflict with R4a leaves selectable rows and policy data intact.

The focused permission-link case passed on its first recorded attempt. It covered English and German default
wording, the Packing override on an independently revealed context, and the existing explicit confirmation after
uncertain delivery. The generation-watcher case passed on its next recorded attempt and drained its detached
fixture. Its coordinated batch observed the catalogue rename and generated translation-key output.

The mounted Activity case first detected that an ordinary tooltip could suppress the current actor prerequisite.
It passed on attempt two after the shared button gave the prerequisite text priority. It distinguished neutral
unavailability, real full capacity and a missing active Profile. Packing and Drivers already share their
assignment control. Event registration retains its native reasons. The wider inherited verification remains
separate from these focused presentation checks.

## 24 November permission editor and action visibility

PV1 keeps owning feature permissions visible, including Event Overbooking, and preserves existing Event and
Finance presentation. Activity, Packing and Drivers use their declared operations to omit unused shared choices.
The editors retain those settings in existing drafts, inheritance and saves. AL1 withholds unavailable actions
while showing known prerequisites through the existing action presentation. Readable assignments, saved
settings and local drafts remain available within the current read and conflict rules.

Fourteen focused cases passed across catalogue and locale generation, Access and inheritance, creation, links,
Activity participation and drafts, shared list actions, Survey voting and Guest entry. The Activity warning
fixture now exercises its POST preview, and the Guest fixture restores authority through the visible Retry.
Each passed on its second focused attempt. The Drivers case exercises mounted controls under changed cached
authority. The detached generation watcher passed on its third recorded attempt. No new broad run or migration
was performed, and these checks did not exercise an installed database.

## 24 November Overview Duplicate prerequisite

DG1 brought ordinary Activity, Packing and Drivers Administrable cards onto the same Duplicate qualification
as Settings. The card sends the full-account hint only for a granted viewer who lacks a full account. Independent
review checked participation and Access-only disclosure, the separate source-copy and creation admissions, and
the retained Event and Survey behavior. Event organizer linked-tool rows have the analogous omission inside the
PV1 visibility exception.

The previously generated browser validator accepted the additive card field. The regenerated server validator
accepts literal true or an omitted field, and rejects false. The API compatibility family stays the same.
The mounted Overview case passed on its first attempt and observed the old link retire during Session change.
The native HTTP case passed on its first attempt through production Overview and persisted Sessions on a verified
disposable MariaDB schema. It covered granted and denied guests, a granted full account and the participation
collection for Packing. The test container and volume were retired. Both type checks, scoped development
diagnostics, the bilingual Help report and whitespace checks passed. No new broad run or installed database
operation was performed.

## 24 November Event Things to do card scope

The maintainer rejected EC1. The implementation at this checkpoint applied the restriction to both organizer
and participant presentation. The subsequent clarification limited it to participant cards.
At this checkpoint the card projection retained archival evidence and suppressed the two actions. The mounted cards
also withheld either action when an older response contained its flags. Ordinary child links, archival, reviewed
unlink and the independently guarded hosted API operation retained their scope. Help pointed readers to the child's
own Settings for authorized Duplicate and Delete actions.

Both mounted cases and both exact built Chromium cases passed. The mounted cases exercised retained action
hints and an unsaved attendance draft. The built cases checked actual child rows and response fields for all
three tools, as well as actual browser Forward draft veto and eventual deliberate departure. The native hosted
lifecycle case used its third recorded attempt. It passed the inherited card and archive checks, then stopped on
an expectation of explicit false where the existing direct-archive projection omits the inherited flag. The fixture
now requires that omission and the exact permitted actions. The remainder of that invocation did not execute.

## 24 November adoption of reviewed Profile transfer

The current Profile transfer routes and browser form now apply the existing R9 confirmation. The receiver sees
the same token-admitted Profile and prior-controller fields alongside the consequences their current authority
permits. The held identity transaction requires the current review before using the original move, token
consumption and cleanup. Existing email delivery remains after commit. Stale or uncertain completion leaves
the entered token for deliberate recovery and clears the old review. The API compatibility family was advanced
because confirmation now requires its review acknowledgement in the request.

The mounted case passed on its first attempt, exercising deliberate rereview after a confirmed conflict and no
replay after uncertain confirmation. The exact native HTTP guest-transfer case passed on its second recorded
attempt after setup and teardown timed out during the initial invocation. The successful run used fresh real
Sessions and a verified disposable MariaDB schema. It observed the previous-client update response, refusal
without review, another receiver's stale review, confirmed cleanup and consumed-token refusal. The build,
test type check, scoped development diagnostics and bilingual Help passed. The disposable targets were removed.

## 24 November Event organizer restoration and commit preparation

The maintainer clarified that **Things to do** refers to the participant cards. The organizer's linked-entity list
again presents qualified Duplicate and Delete with the existing confirmation, protected owner check and navigation
recovery. The participant cards omit both actions even if an older response advertises them. The Event and Finance
redesigns and installed activation remain outside this source work. PT1 was rejected, so R9 retains its existing
review comparison.

EV1 passed on its one authorized fourth invocation in an owned disposable MariaDB schema. It compared the
organizer and participant projections, independent Duplicate authority, native archive and restore, and direct
Delete refusals and success for the linked tools. The disposable container and volume were removed. Both exact
built Chromium cases passed. They verified three successful organizer Deletes and their Duplicate links, and
confirmed navigation recovery with an unsaved attendance draft. The two built fixtures were drained and removed.

The mounted organizer/participant case passed. Two mounted deletion cases had initially loaded the stale locale
catalog before the restored keys were generated. After regeneration, the allowed second attempt of the confirmed
navigation case passed. The other mounted case had reached its third attempt and was left at that recorded result.
The independent built case exercised the corresponding draft and navigation sequence. The build, test type check,
repository-wide development checker, Help report and whitespace checks passed. Integrated acceptance of the
final candidate remains separate from commit preparation.

## 24 November CV1 verification and Event and Finance parity review

The one approved CV1 batch ran against the unchanged candidate with source fingerprint
`sha256:6bce04030a7983e63c483b7420671cd77e56796503889ecd8506cead276708b7`. The full isolated MariaDB
command finished in 2,993,468 ms. The build and test contracts passed. Vitest recorded 3,264 passes and
73 failures. Built system Chromium recorded 116 passes and 49 failures. Isolated client Chromium recorded
66 passes and three failures. Authentication-disabled and source-browser checks passed.

The Event organizer cases passed, including linked-item deletion and draft recovery. Guest entry with a deadline
token and one successful spend also passed. Seven mounted cases stopped at outdated fixtures. The separate
native registration case timed out at its existing five-second limit. The built cancellation case expected a
roster count after the guest ceased to qualify for it. The anonymous link issuance request received generic
HTTP 403. The previous workflow and published contract used `401 EVENT_LINK_ACCOUNT_REQUIRED` for an otherwise
qualified caller. The source review also found that the current organizer list adds a remaining-use
count and suppresses inactive token text compared with `64f200a`. No separate approval for either display change was found.

The Finance comparison found no change to the native calculations, allocation, review or settlement rules.
The organizer HTTP fixture expected success and received 401. The upload race fixture observed no waiting SQL
and never reached its 409 assertion. Both lacked database-backed Sessions, and the race fixture also lacked
normalized Event Read. The CV1 launcher passed absolute Windows paths to the existing relative-path uploader.
That setup caused HTTP 500 for two built Event cases and for all fifteen failed built Finance cases. The two
Finance cases without proof upload passed. The upload-dependent journeys remain unverified in this batch.

The separate prepared MySQL command finished in 233,868 ms. Its tagged selection recorded 58 passes, one failure
and 239 out-of-selection cases. The post-rollback count expected one Drivers selection and returned zero.
The fixture reused an insert object that TypeORM populates with generated timestamps on MySQL as its count
predicate. The count therefore did not isolate the selection's primary key, and the later preservation assertions
were not reached. Both disposable fixtures drained and were removed. CV1 consumed 3,227,336 ms of broad execution.
The earlier inherited baseline retains its separate outcome. The application and test fingerprint matched before
and after the batch. Each command ran once.

## 24 November deadline-link and CV1 repairs

The first approved repair opportunity used a frozen candidate. The build and test contracts passed. MariaDB
passed all 3,337 named Vitest cases, including the native Event, Finance and conversion suites. A mounted
Overview fixture still produced an unhandled rejection by supplying a null Session while the app was marked ready.
Client Chromium passed all 69 cases. Built Chromium passed 163 of 165, including all 18 Event and all 17 Finance
cases. The remaining failures showed two unlocked controls during a Settings save and a Drivers browser journey
that timed out before dispatching its final deletion. The authentication-disabled and source-browser cases passed.

The isolated MariaDB command finished in 2,581,161 ms. Prepared MySQL passed all 59 selected cases in 210,703 ms,
including the conversion refusal and rollback case with its original preservation assertions. Both test databases
drained and were removed. Only frontend and browser test changes followed this first frozen pair.

The second approved opportunity ran the full isolated MariaDB command on
`sha256:eac9d2987a4c016c7ed19869c47263bc7ca11b3d41b705eac9493156523f2e66`. Its build, test contracts and
database-free Vitest lane passed. Vitest recorded 3,335 passes and three five-second timeouts. The timed-out cases
covered conversion orphan cleanup, Overview permission-aware pagination and description search, and account
retained-output delivery. Built Chromium recorded 164 passes and one failure. Settings passed its save lock case.
The Drivers journey reached an enabled Delete, with no native confirmation or DELETE. All 18 Event and 17 Finance
browser cases passed, as did the 45 native Event and Finance cases, 69 client browser cases, the authentication-disabled
case and all three source-browser cases. The wrapper and its isolated database finished in 2,698,406 ms. The frozen
source fingerprint matched at closure and the disposable container was removed. This consumed the second opportunity.

Source review found that an enabled Drivers Delete could be refused by the existing root departure guard while
the newly opened Settings dialog's Permission Links read was pending. The shared removal control now reflects
that same busy state before the confirmation step. The browser regression holds and releases the real Links request.
Conversion and Overview tests give independent proofs separate fixtures while preserving the assertions and time budgets. The
retained-output fixture drains its real response bodies before changing the audience grant or checking stored Session JSON.

All eight exact native cases passed on their first focused invocation using separate disposable MariaDB fixtures.
The conversion cases cover dry planning, physical identity refusal, target refusal, held rollback and exact continuation.
The Overview cases cover private description search, pagination and native source probes. Both retained-output cases
exercise saved Session identity, real response content and revocation. Each exact fixture drained and was removed.

The rebuilt Drivers browser case passed on its first focused invocation. It held the original Permission Links read,
observed a disabled Delete, delivered the real response, then observed one confirmation and one successful DELETE.
The rebuilt Event organizer deletion case passed on its second recorded invocation, preserving all three linked
tools' native commands and destination behavior. Both browser fixtures drained and were removed. Frontend builds,
test type checks, repository-wide development diagnostics and whitespace checks passed. Whole-workload acceptance
remains pending for the final revision.
