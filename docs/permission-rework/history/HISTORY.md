# Consolidated permission rework history
<!--
documentation-metadata
audience: maintainers investigating prior decisions, defects and verification
owner: permission rework maintainers
status: historical
last-verified: 2026-11-09
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: consolidated authority and native verification evidence with failed and withdrawn outcomes preserved; no complete-workload acceptance
source-anchors: docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/HANDOVER_AUDIT.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; docs/permission-rework/IMPLEMENTATION_PLAN.md
next-review: material-new-history-or-correction
-->

This is the single consolidated evidence record for the permission rework. Current rules belong in the
[profile](../PROFILE.md), planned actions in the [plan](../IMPLEMENTATION_PLAN.md), technical requirements in the
[concept](../SURVEYOR_PERMISSION_CONCEPT.md) and [phase contracts](../FUTURE_PHASE_CONTRACTS.md), and actual decision
scope in [authorization](../AUTHORIZATION.md). Historical execution and review do not grant implementation authority.
The current repair request rejects earlier blanket compliance claims; nothing here restores them.

## Provenance and consolidation boundary

On 8 November the maintainer explicitly required consolidated history and prohibited completed-work ledgers in
profiles, plans and similar documents. This record consolidates the earlier profile/status narratives and the
26 entries formerly under this directory. Their exact committed originals remain recoverable from repository
commit `b96741a09a4845d49c283b63a138ccf66ac8818c`, under the same `docs/permission-rework/` paths. The consolidation's
source inventory and original bytes are additionally retained in ignored `artifacts/governance-repair/` during
this task. Those artifacts are working evidence, not another maintained historical publication.

The source groups were pre/post-handover AUTHORIZATION, PROFILE, P0/P1/P2 status, caller/domain/conversion and
decision-support snapshots; their PRE_AUDIT_SNAPSHOTS and P1_COMPLETION manifests; the 5 November mixed plan and
its section manifest; the 6 November C-repair mixed plan and its manifest; the foundation review/results; the
full-suite workload record; and the P3, P4 and P4/P5 review records. The former README only routed those records.
Original concept input and approved authority documents remain at their existing owners.

The 9 November authority cleanup additionally classified the former 880-line authorization narrative. Its
80,489-byte source has SHA-256 `901f26ba8423e2829935a74f88ad2972e9094b18638b1c059ce0a82fb0a9aadc` and is preserved
in the task's ignored caller-held context source at `artifacts/governance-repair/context-final-docs.json`.
Current approval scopes, dated conversational provenance, referenced anchors and immutable input identities remain
in AUTHORIZATION. Its original integration baseline was commit `64f200a8eb5aa89f95f07b41cdfa4d066999257a`, package
0.2.3; that provenance does not identify the present worktree. Commit 5415992 supplied only an example of a former
frontend profile, never authority to activate that profile's frozen-guide rules here.

The 5 November plan snapshot had 239,215 bytes and SHA-256
`5856acd79b732999b7a1c3d59680ee19683e7cfed40ea183c3099604facea0e6`. The 6 November C-repair snapshot had
33,028 bytes and SHA-256 `ab70144da7a5955014c792deeda45c29f88525df954e9954a2938dd55f2a783f`.
These identities establish those original files, not the accuracy or approval of their contents. Links in the
original snapshots resolved relative to `docs/permission-rework/`. Original pending statements need the later
actual dispositions before interpretation.

## Handover correction and P0/P1

The repository-wide 8 November repair also classified the architecture-remediation profile. Its chronological
approval narrative was removed from the profile; current scoped rules remain there, and the original decisions
are retained at DEC-007's architecture/convention boundary section. The source profile is recoverable at the same
commit identified above and backed during this task as `artifacts/governance-repair/original/ARCHITECTURE_PROFILE.md`.
This changes document responsibility only; no earlier R-number approval transfers to another answer, no previously
rejected patch becomes accepted, and no new runtime implementation or rehearsal is authorized.

The 30 October audit withdrew a 50-key prototype's semantic acceptance. It had confused universally valid common
capabilities with current host operations, proposed four untraced Event proxies and introduced unsupported notice
tracking. The corrected foundation has 46 definitions, separates common semantic identities from nullable host
bindings, and keeps specialized capabilities at their actual owners. Its new-association initializer uses 70
optional shared pairs plus two mandatory connection Use inputs; it grants no new role or authority.

The source inventories recorded 237 unique authored API operations, 192 relevant domain operations and 21 legacy
bit positions at their stated baseline. No installed database was inspected. The corrected static foundation's
76-case suite and server/test typechecks passed at that checkpoint. Earlier 62-case/prototype acceptance remains
superseded. Three source owners cross-reviewed nonowned work; a fresh handover reviewer examined actual concept
evidence, source and inventories. That bounded review did not establish later operational or schema adoption.

## P2 ownership, identity and persistence corrections

Earlier P2 compliance acceptance was withdrawn when concrete permission tables, optional-source reset and cleanup
eligibility were placed inside generic EntityLifecycleService and ArchiveTypes. R4/R6 authorized cleanup effects,
not mixed ownership. Corrections restored generic lifecycle facts/locks/transactions, concrete permission DBAL,
and feature-owned cleanup/linkage composition at real deletion/relink callers. The corrected boundary passed 74
real-database cases, including Event-hosted children; those observations did not validate the rejected placement.

Other earlier reviews missed physical cleanup-scope preservation, header identity/attribution, universal resource
reuse, read overfetch/consistency, actual writer adoption and migration bootstrap compatibility. The five-year
assessment separated required corrections from individual mechanisms; later R2/R3/R4/R6/R7 approvals govern only
their presented scope. The proposed issuer-deletion R5 was rejected: creator deletion must not erase permission
links or their fixed pairs. Current issuer authority at application remains distinct from the link's lifetime.

The rejected hierarchy and permission-revision counters were removed; neither normal tracking nor another mirror
may substitute for them. Existing UuidBase/TrackedBase, application-wide root identities and actual metadata remain
owners. Personal/audience headers preserve their own identities, attribution and empty-policy lifetimes.

R7 resolved a reproduced Profile-default/member lock cycle through existing account/Profile/resource coordination.
Corrections covered scalar-FK header locking without a late Profile upgrade, physical UUID spelling for FK writes,
current recipient facts under pinned snapshots, Guest physical aliases and unplanned owner movement. Migration
review also found extra FK, future cascade, uniqueness and index-prefix/type hazards; refusal-before-DDL and
harmless-extension controls were added. Historical native/text and race checks support their actual exercised
boundaries; no installed schema, distribution or applied migration history was inspected or changed.

## Representation, freshness and extensibility decisions

The 5 November D1/D2/G1 answers approved canonical JSON inline on real policy rows, row-only tracking, persisted
writer-produced Allow/Deny compilation and ordered dormant P2/P3 foundation work after concept reconciliation.
They did not approve six fixed physical words, a catalogue capacity ceiling or rewriting unchanged policies on
catalogue additions. Their later attribution to those choices was withdrawn.

The repair retains compact self-contained canonical tuples, permanent pair identities, variable binary vectors
and a static encoding format; missing pairs inherit and retired pairs are ignored. Reads do not compile or repair
storage. Early compact measurements found 12.188 MiB for tuples, 13.734 MiB for normalized string-key cells and
24.234 MiB for verbose JSON on the recorded matched prototype. That evidence did not independently reverse D1
or establish final SQL/runtime performance. The foundation's 239 unit, 77 current database and 13 migration cases
passed at their stated checkpoint; a 22/22 physical subset had 98 skipped cases and was never a full legacy-matrix
pass. Larger interrupted fixture attempts retain no complete verdict.

Ordinary point reads use the approved eventual process TTL, common getter, existing settings/jobs, successful-return
timestamps and periodic cleanup without writer invalidation. Detailed, batch, collection, command, credential and
assessment evidence stays fresh. A1 specifically approved bounded ordinary-miss batching, not neighboring
optimizations or a performance target. U/C decisions retained MySQL, exact UUID-value comparison, opaque token/provider
text and actual containment while rejecting additional namespace qualifications and two SQL shortcuts. Their exact
individual scopes remain in AUTHORIZATION; earlier faulty acceptance was not retrospectively restored.

## Complete test workload

The investigated workload covered 186 files, 2,587 registrations, 3,347 expanded cases and 19,243 authored assertion
sites at that checkpoint. Forty-six investigated cuts and two added regressions left 44 fewer expanded cases than
the earlier 3,391. Distinct physical-type, race, authorization, geometry, generator, Git/index and source-server
witnesses remained; retained cases stayed in routine CI. These are historical counts, not future catalogue limits.

| Earlier full run | Actual primary verdict | Measured local stage sum |
|---|---|---|
| 1 | 3,344 passed; 3 failed | 20m32.763s |
| 2 | 3,343 passed; 1 failed; 3 without verdict | 18m55.532s, incomplete |
| 3 | 3,346 passed; 1 failed | 19m50.069s |
| 4, separately approved R1 | 3,344 passed; 3 invoice timeouts | 20m42.247s |

Run 4's measured stages included build/typechecks (3m35.054s), 16 MySQL compatibility witnesses (1m18.050s) and
the primary controller (15m49.143s). All 3,347 primary cases had native verdicts; advisory stages also ran. The later
49-case invoice pass took 43.040s after fixture repairs, including the final three cases individually; it does not
relabel run 4 as passing. No clean whole-suite result on those final sources or hosted complete-CI timing was
established. Local summed stages exclude ordinary gaps, service/install/transfer overhead and hosted analysis.

Repairs retained meaningful assertions and ordinary case budgets: Activity recommendation readiness and explicit
navigation Retry; Event committed restore/resume synchronization; real generator watcher output in isolated
copies; populated migration cohort restoration; and direct invoice credit-mode fixtures without redundant empty
transactions/reads. The largest recorded cases included release checkout/branch protection (179s), staged Git/index
checks (159s) and generator determinism (95s). Nested/parallel timings overlap and cannot be summed as wall time.
Thirty-two earlier redundant task dumps totalling 82.67 MiB had already been removed under the maintainer's instruction.

Old absolute deadline/controller interpretations caused interruptions and missing verdicts. The 7 November
relative-verification amendment superseded them prospectively: actual broad execution starts its clock, active
admitted runs finish naturally, and one-test repairs have a separate shared three-invocation ledger. Old V1/V2 and
interruption bounds remain historical; they are not new allowances. The present 8 November repair request provides
three new full verification runs, tracked separately from the four historical outcomes above.

The superseded procedure's long quotation was also removed from the active Development Policy under the current
consolidated-history correction. Its original source is recoverable at the policy path in commit
`b96741a09a4845d49c283b63a138ccf66ac8818c`. It formerly began the allowance at the first executable check, counted
interactive repair/review, admitted one final batch and specified absolute stops/cancellation plus bounded cleanup.
Those rules are historical, not an alternative to the current relative non-cancelling phase contract.

Earlier V1/V2 and interruption-resumption approvals covered bounded tooling, historical-migration and Survey
verification continuations, not standing permission to repeat them. Their observed UTC windows, selected groups,
closed clocks and agent-stop interpretations were removed from live authorization during consolidation. The later
relative-policy amendment governs prospectively; neither relocating those records nor a remaining full-run slot
creates another time allowance or changes an earlier failed or missing verdict.

## P3 inheritance review

The exact Activity example passed through detailed/batch, fresh compiled and SQL paths on MySQL and MariaDB:
registered Profiles inherit Event Profile-audience Read, nonregistrants do not, and an unregistered named recipient
does. Removing registration revokes the former while the named grant survives. Unrelated named information cannot
qualify ordinary broad Read. Local equivalent explicit values win; failures are not absence.

The maintainer subsequently rejected R1 narrowing the deliberate connection exception. Broad positive connection
Read/Use and Manage/Use may qualify identified nonregistrants, independently of ordinary content. Limited connection
title/type, relationship/Event context and owner display remain deliberate; content/description/roster/files/finance
do not follow. Approved ordinary TTL can briefly retain registration-derived access; fresh contexts do not.

The batch passed 203 unit and 84 MariaDB cases; MySQL passed 54 and failed one PAD SPACE fixture assertion. The
fixture was corrected for actual MySQL NO PAD defaults and restored its column in finally; the exact case then
passed on both engines. Three focused invocations were used, including an initial no-case selector. Broad execution
was 355,891 ms; the original failed verdict was preserved. Owned fixtures were retired; no live activation occurred.

## P4 guarded operations and later privacy correction

P4 added dormant guarded policy/Group/association operations using captured actors, fresh manager-bound authority,
existing R7 locks, pre-change qualification, atomic ordinary Save and current-value comparisons. No counter, mirror,
second draft/token engine or mutation replay was authorized. Survey exercised generic policy storage without
inventing Survey association operations. Access visibility and group-roster disclosure remained separate.

Independent review corrected empty-header qualification to allow independently effective Appoint as well as Share,
protected private comparison values with configured-secret/field/resource/actor HMAC, and moved association consent
before local writes. The batch passed 76 unit cases; each engine passed 18 integration cases and failed one header
fixture lookup. The corrected header and an added Guest control case each passed once per engine, giving 20 distinct
integration cases current passing evidence. Broad execution was 224,148 ms. These scoped results were never a clean
whole-workload result.

The next critical review invalidated association/optional-selection privacy acceptance: unchanged association probes
skipped connection authorization; unchanged optional sets bypassed AD qualification; optional-only editors received
private Event identity in responses/tokens. Corrections require appropriate authorization before no-op diagnostics,
keep optional-only response data to `changed`, and protect both token fields. The operation discriminator is chosen
internally, never from request data; actual relationship changes cannot enter the optional-only path.

## P5 staged source and delivery work

Staged reading captures actor/control before waiting, uses one fresh snapshot, requires ordinary Read before real
source callbacks and preserves physical root spelling after logical UUID admission. Anonymous Everyone Read is
supported; readable independent children do not require parent content Read. Known-attachment reads separately
require actual matching association and Event attachment authority.

Source/query work covered pre-count/search/page overview authorization, title-only connection selection, roster-scoped
omission counts, complete occupancy calculations, independently protected Event information, Activity text and
workload, Survey answer omission and retained-own invoice/proof boundaries. Shared PDF/Pug projections omit denied
families. Read contracts and Vue consumers distinguish omitted private fields from admitted null and preserve genuine
drafts while retiring revoked protected source fields. This did not establish live normalized route/view adoption.

Selected read/privacy runs passed 18 cases per engine, then 21 expanded integration cases per engine. Three rendered
Vue and two PDF/Pug cases passed after two test-fixture corrections; later two real HTTP/file cases per engine and
one SSR/bootstrap case passed. Some first exact-case commands selected no case; their corrected second attempts
passed and original invocations remained recorded. Broad execution totalled 523,913 ms. A batch was incorrectly
started before a static unknown-object narrowing failure was resolved; it finished naturally, then typechecking
passed after correction. This sequencing error is preserved, not relabelled as valid ordering.

P5 remained partial: staged DTOs/source delivery were not actual full HTML/JSON/SSR assembly, live route production,
mounted interactive hydration, Survey response ownership or finance organizer admission. P6/P7 action/Access owners,
P9 assessment and P10 lossless conversion/coherent activation remained real dependencies. No flag, dual-read fallback,
installed-data operation or implicit waiver was introduced. Four owned containers/volumes were removed after writers
exited and ignored credentials redacted. Native reports/attempt ledgers stayed in ignored `artifacts/p5-review/`.

## Repository-wide conformance repair — 8 November 2026

The maintainer explicitly required pre-existing as well as newly introduced cohesion, duplication, implementation
ownership, readability, authorization and history corrections, with 25 independent review/correction passes and at
most three new full verification runs. The passes examined separate responsibilities across declarations, actual
callers, source/privacy/lifecycle boundaries, migration preservation and governing documentation. They were scoped
semantic reviews, not 25 exhaustive rereads of every file; parser inventories and compiler results were supplementary.

Feature declarations were consolidated with direct imports and genuine browser/server/test boundaries. Review
withdrew an overbroad API declaration consolidation that pulled backend dependencies into browser compilation;
the corrected owners separate transport from server actors. Executable classes were separated without forwarding
facades, retaining registered ORM metadata. Shared capacity arithmetic, permission classification, source projection,
test fixtures and response builders replaced duplicated implementations at their actual consumers. A retired-worker
event race and failed-dispatch pending-request leak were corrected at the worker owner.

Missing no-loss downgrade refusals were added before writes in thirteen historical migrations. Their upgrade
implementations and identities remain unchanged; the separately approved destructive registration-settings exception
retains its exact scope. Installed data, applied history and archives were not modified.

Earlier blanket P5 and draft acceptance was invalidated again when independent review found discarded readable
drafts, restored selectors becoming unintended removals, and internal DTOs without actual response assembly.
Corrections retain independently admitted drafts, release only unavailable private sources, and require current
comparison/selector review before affected saves. Actual Overview, Survey, Event roster/attachment, selector and
finance responses now reuse live presentation owners; normalized source adapters omit unadmitted fields/actions.
Connection pagination uses admitted title/identity ordering and the shared encrypted cursor envelope, without
private calendar filtering. Active normalized route adoption remains the later coherent-cutover dependency.

Current profiles, status files and the plan were reduced to their present responsibilities; useful prior evidence
and original authority were consolidated here. Manually authored review-receipt JSON files were briefly created
even in ignored artifacts, then recognized as retrospective ledgers and removed after consolidating their useful
facts here. Raw machine diagnostics and execution/attempt receipts remain separate transient evidence. Neither
those receipts nor this history grants approval or establishes a verification result.

A further current-source review invalidated the earlier blanket documentation acceptance: AUTHORIZATION still
contained expired execution windows, repeated implementation/reviewer follow-through, obsolete pending/P0–P2
statuses and source claims later rejected by explicit decisions. Consolidation retained the live approvals there
and removed those historical claims, including preliminary UUID namespace vacancy searches superseded by C6 and
extra Profile proofs superseded by the C-series decisions. Earlier mechanical identity/caller repairs and their
withdrawn acceptance remain evidence of their examined scope; they cannot override the later explicit removals.
This changed documentation responsibility only, without new design approval or erasing original decisions.

The current repair's first full verification batch completed with a failed verdict after 1,232,978 ms
(20m32.978s) of actual broad execution. MySQL selected 29 cases, with 28 passed and one failed, rather than the
planned 40 because its selector omitted the historical-transition suite. The all-runner workload on the MariaDB
fixture recorded 3,256 passed, 22 failed, 57 skipped and four suite-level fixture errors. All four application browser suites
passed; advisory reports were clean at that frozen source. The original failed verdicts and incomplete coverage
remain preserved.

Subsequent exact one-case correction witnesses passed for migration preservation, actor/draft lifecycle, tracked
fixture hooks, catalogue isolation, discovery, invoice coordination, asset delivery and generator behavior.
An initial selector matched no case, and the first focused watcher/invoice-text checks failed before their corrected
checks passed. Two actual Node one-case passes were established separately from native spec summaries after the
TAP-only harness rejected their reports; those original controller outcomes and all attempt history remain intact.
Writers settled and owned cleanup completed. These scoped results do not establish a clean complete-workload result
or hosted CI timing. One of the three authorized full-run slots is used; the consumed relative allowance requires
a prospective extension before another broad batch, independently of the remaining slots.
