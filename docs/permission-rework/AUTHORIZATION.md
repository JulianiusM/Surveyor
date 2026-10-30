# Permission rework authorization and provenance
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-10-30
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: exact R7 approval adds existing identity-reference coordination to P2; R2/R3/R4/R6 approvals and R5 rejection retained; no installed conversion or cutover authority
source-anchors: docs/policies/DOCUMENTATION_POLICY.md; docs/policies/DEVELOPMENT_POLICY.md; docs/permission-rework/PROFILE.md; docs/permission-rework/HANDOVER_AUDIT.md
next-review: explicit-maintainer-resumption-or-source-change
-->

## Operative amendment: correct rejected lifecycle ownership — 2026-10-30

The maintainer expressly rejects concrete permission implementations inside EntityLifecycleService, which is
entity-lifecycle DBAL only. That placement had no individual approval. Existing R4/R6 cleanup behavior and R7
identity/source coordination do not authorize combining module responsibilities. Correct placement and actual
callers under the already established separation rules while preserving their approved effects; no retrospective
approval is inferred. The affected completion/compliance and independent acceptance are withdrawn. A new lifecycle
policy, registry, changed transaction/lock sequence or changed retention behavior remains outside this correction
and would require its own direct decision before dependent implementation.

## Operative amendment: R7 approved — 2026-10-30

The maintainer explicitly says “R7: approved” while requiring full P2 implementation and strong independent
in-depth critical review. This is the actual preceding final-answer request for complete admitted Profile-reference
coordination, not an unrelated earlier R7 or an approval inferred from this record. Reuse EntityAdminService's
normalized operation owner, UserService's existing identity owner/Session primitives and EntityLifecycleService's
existing fresh transaction entry. An applicable existing Session stage precedes all User owners in numeric order,
then Guest owners in UUID order, shared current Profile reads/revalidation, and existing Event/resource locks on
one manager. Unplanned ownership drift rejects the entire Save, while planned-owner changes receive normal current
validation. No automatic retry, late retrofit, persistent marker, writable mirror or version counter is approved.
Creator UUID evidence without an actual Profile FK is excluded. The reproduced default/member schedule must now
require both operations to commit; fresh nonauthor review replaces the affected invalidated acceptance. Prior
R2/R3/R4/R6 approvals and R5 rejection keep their exact scopes. No installed conversion, deployment or later-phase
runtime activation follows from R7.

## Earlier operative amendment: implement P2 under explicit decisions — 2026-10-30

**Subsequent execution finding, not a new approval:** the actual Profile-default/member-insertion schedule
reproduced a native deadlock with one whole operation rolled back. Atomicity is established; accepting that
consequence or introducing new identity coordination is not authorized by a passing diagnostic. The earlier plan
expressly reserves a new identity-lock protocol for an individual decision. Root prepares R7 using existing
UserService owner fences and EntityLifecycleService's transaction entry; no such protocol or automatic retry is
implemented before approval. P2 remains incomplete on this boundary. R2/R3/R4/R6 stay approved and R5 stays rejected;
their implemented storage/lifecycle work and other qualified checks retain their actual scope.

The maintainer now explicitly instructs implementing P2 fully with strong, independent, in-depth critical reviews.
This resumes source/entity/migration/DBAL/testing work within P2 and supersedes the preceding planning-only stop.
It also explicitly corrects global-policy scope: global rules must apply universally without assuming permission
work or even a handover/design document exists. Narrow rules and task history belong in the corresponding profile.
The permission-specific amendment therefore remains here; the older architecture/convention scopes are preserved
in their own classified profile without granting new implementation authority.

The decisions refer to the five complete requests in the immediately preceding final answer, not identifiers from
another answer or approval inferred from this record:

| Request | Actual decision and additional scope |
|---|---|
| R2 — separate dormant target policy stores | **Approved**, with complete removal of additional/deprecated/legacy tables upon eventual cutover. Both forward and reverse migrations must preserve all data. No installed conversion or cutover is requested now; P10 must establish a complete lossless representation before retiring storage. |
| R3 — composite identities for new tuple rows | **Approved** at the requested owner-first key, real-FK/shared-tracking scope. Existing personal/audience header IDs are not rekeyed. |
| R4 — direct resource-owned optional inheritance with real-writer cleanup | **Approved** at the requested atomic relationship/reset owner, unchanged-Event preservation, approved initialization and current-value R1 scope. No association UUID/header/Event mirror remains in the target. |
| R5 — delete links on issuer-Profile erasure | **Rejected**. Permission-link definitions and fixed operations must survive creator deletion; creator lifecycle must not make a link unusable. No FK cascade or other deletion/invalidity rule may reinstate the rejected dependence. |
| R6 — cleanup on permanent resource deletion | **Approved**, additionally requiring an independently scheduled worker that regularly cleans all records. Adopt actual direct/cascade deletion owners and shared cleanup persistence; archive/restore and valid resources are not deletion candidates. |

R1's exact existing comparison/draft mechanism remains approved and is not reopened. The new R2/R3/R4/R6 approvals
govern future implementation at their stated scope; they do not validate earlier unauthorized actions or restore
review acceptance that missed them. Report actual implementation and executed tests separately from this authority.

The earlier R5 inference was not a handover deletion rule. The actual consolidated concept Part I section 9 says
the issuing Profile remains the subject of application-time current underlying Use/matching-management checks,
while keeping the selected grant definition fixed. It does not prescribe a creator FK or deletion of its links.
The latest maintainer instruction expressly rejects creator-lifecycle coupling and governs P2 retention. Preserve
the definition/issuer evidence; do not invent a replacement application-time evaluator or a new fallback issuer to
silently reconcile the separate P3/P8 semantics. Source questions and unresolved implementation decisions, if any,
are presented in the final answer under the general approval policy, while independent P2 work continues.

Root owns DBAL/source/worker integration and P2 status; schema and test delegates own assigned entity/migration and
focused test files. The policy/authority delegate owns both global policies, this profile/provenance/plan, the
corresponding architecture and Help profiles, generic checker review criteria and the necessary owner-routing
amendments in DEC-004, DEC-007, the Help visual reference and Development guide. No installed schema/data, applied
migration history, dependencies, deployment or P3+ runtime activation is authorized. Guarded disposable-database
checks and current source/schema review are authorized. The task's saved-plan/summary presentation exception remains;
every actual outstanding question still belongs completely in the final answer.

## Earlier amendment: critical review and five-year redesign — 2026-10-30

The maintainer explicitly identifies repeated deviations missed by independent review, directs strengthening the
policies to enforce thorough critical review, and requires reassessing implemented choices for roughly five years
of maintenance. Keep sound parts, redesign poor parts, and request individual approval for choices outside the
handover or actual decisions, including retaining an already implemented unapproved choice. This authorizes the
policy amendment, source-grounded assessment and concrete design/decision preparation. It does not approve the
new physical staging, row identity or lifecycle choices being proposed. No runtime source, schema or test changes
are made under this reassessment. Existing dormant unapproved code is evidence awaiting correction, not acceptance.

The Development Policy owns substantive nonauthor review and retrospective authority; the Documentation Policy
routes there, and this profile applies it. Source-first reconstruction, the complete material-delta ledger,
adversarial cases, five-year consequences, root reconciliation and fresh review after missed deviations are
required. Previous acceptance is invalid for the missed header identity, source-association lifecycle, consistency,
shared-owner and future-bootstrap responsibilities. No policy edit or fresh review retrospectively approves them.

Root owns the saved implementation plan, this provenance record and current P2 review ledger. design_review owns
the bounded policy/profile amendment; critical_redesign supplies read-only design alternatives; p2_approval_audit
and fresh_adversarial_review independently challenge the source and decision explanations without authoring runtime
corrections. The fresh reviewer reconstructs source requirements before receiving the proposed rationale. Authors
cannot supply their own independent acceptance. Exact final-answer wording also requires nonauthor and root review.

The concrete pending decisions are R2 isolated target-header staging, R3 natural composite identities for new
child rows, R4 resource-owned optional pairs and actual association-writer cleanup, R5 issuer-Profile hard-delete behavior,
and R6 normalized-state cleanup on permanent resource deletion. These identifiers describe requests, not decisions.
Their complete explanations and questions belong in the final answer. Separate personal/audience ownership,
existing identity/attribution preservation, application-wide UUID/resource owners, actual DBAL reuse and coherent
reads are required corrections; they do not depend on inventing additional product approvals. P10's audience-merge
identity mapping remains a separate future implementation prerequisite, not an invented survivor rule approved here.

R1 below remains approved and unimplemented at its exact scope. The prior task-scoped direction to save the full
plan here and present its summary/significant decisions remains; every actual outstanding question is still
presented completely in the final answer. Installed schemas/data, dependencies, P3+ runtime adoption and cutover
remain outside this reassessment. P2 is incomplete.

## Earlier amendment: R1 approval and bounded database audit — 2026-10-30

The maintainer explicitly approves **R1 — Reuse existing conflict handling**, the request presented in the
immediately preceding final answer. This is that request's approval, not an approval inferred from its identifier,
an earlier draft, a saved plan or a review. Its exact scope is existing server comparison helpers under existing
locks and the existing Access draft/command/review owners for policy, group, membership, inheritance and link
operations. Policy comparison groups by responsibility; memberships/selections compare complete sets; link
metadata compares only submitted fields; claims compare only link-selected personal settings. A conflict in any
submitted section rejects the ordinary Save, retaining the already approved claim exceptions.

The accepted implications include conservative conflicts between different capabilities in the same responsibility
and current-value comparison: a value changed and restored is not rejected solely for its history. Existing token
format/bounds, deliberate resubmission, unsaved-draft retention, current authorization/privacy checks and planned
verification remain. No revision counter, writable mirror, second draft engine or runtime cutover is approved.
The mechanism has not yet been implemented. Earlier NOT APPROVED/pending statements below are preserved as history
and are superseded only for this actual R1 request.

The same new instruction separately authorizes moving permission abstract files into the existing database entity
abstract directory and a forensic comparison of proposed entities against current production design, the handover
and actual decisions. It does not approve a new database redesign or retrospectively validate the current proposed
physical layout. The audit must distinguish existing logical/row identities, tracking, uniqueness, relations and
lifecycle rules from proposed changes, and establish the real authority for each difference. Any unresolved
departure needs its own decision before dependent implementation; R1 supplies no additional schema authority.

Root owns the current audit facts and P2 status; storage_schema owns the bounded abstract relocation; design_review
owns this amendment, the profile and saved plan. The separate entity audit remains read-only unless its owner
receives an actual implementation decision. P2 is incomplete while audit authority is unresolved or required actual
implementation is missing. No installed schema, legacy policy evidence, dependencies or runtime cutover change is
authorized by this audit. All prior valid decisions remain within their original scope.

## Earlier direction: universal implementation and conflict planning — 2026-10-30

The maintainer now explicitly rejects the latest correction's duplicated resource identity and current-host limits.
Generic permission semantics, declarations, storage and helpers must reuse the application-wide owners and support
current/future resources; later Survey adoption must not require undoing private permission allowlists or identity
enums. Correcting these independent reuse defects is authorized; Survey business behavior and runtime activation
are not. Existing finite module operations and approved defaults remain their source owners' decisions.

The maintainer also requires a concrete plan for conflict rejection using the same application/frontend machinery.
The actual implementation mechanism is explicitly NOT APPROVED. Prepare its exact source-grounded reuse scope,
comparison granularity, consequences and verification for a separately reviewed individual decision in the final
answer. No new comparison protocol, root revision, token consumer or browser conflict integration is implemented
under this instruction before that decision. Phase boundaries do not waive or complete the required behavior.

The Development Policy's shared-ownership amendment and the profile's current procedure implement this explicit
governance instruction. Prior passing tests and corrected-hierarchy reviews remain evidence of their subjects;
they did not establish universal reuse or implementation of conflicting-edit rejection. The prior acceptance is
superseded on those grounds, with original rejection/authority records retained below.

Root owns generic declarations/catalogue/DBAL and current status/policy/profile records; storage_schema owns
normalized entity/migration reuse; persistence_tests owns focused generic unit/storage regressions; design_review
researches the existing conflict mechanism and owns its saved plan, without implementing it. Independent nonauthor
review and root review cover actual source adoption, policy/approval provenance and the exact final decision text.

## Previous correction: rejected hierarchy and counters — 2026-10-30

After the preceding P2 delivery and review, the maintainer explicitly rejects the untracked permission hierarchy
and root permission-revision counters as serious unapproved policy violations and directs reverting those additions,
implementing P2 properly and strengthening permission-rework enforcement. That rejection is the current decision;
the earlier completion and independent/root acceptance were mistaken. Their passing tests establish only the
behavior they exercised, not permission to make those changes.

The correction removes root `permission_version`/`permissionVersion`, increment/comparison contracts and dependent
tests, without replacing them with renamed/moved permission-revision counters, writable mirrors or new runtime
tracking. The approved link remaining-use budget and inherited conventional tracking retain their existing scope.
A separate explicit maintainer decision is required for a replacement revision scheme. P2's normalized-storage
authorization does not extend to cross-owner runtime schema or lifecycle writes. It uses current locked source
facts; the future P4 feature remains responsible for conflicting-edit rejection without a newly selected version
algorithm in P2.

New permission records reuse the existing database entity bases: `UuidBase` for UUID records and `TrackedBase`
for scalar/composite decision, pair and membership records, preserving their declared identities and matching
inherited migration columns. The correction must inspect existing owners before edits and the actual diff without
permission-revision counters afterwards, including untracked files. The migration must leave domain tables unchanged.
Focused real database checks, source/dependency searches and independent nonauthor/root review must establish the
corrected result.
The [profile](PROFILE.md#current-correction-rejected-p2-additions--2026-10-30) applies that procedure; the general
policies continue to own approval, modularization and engineering rules.

Root owns DBAL/types/P2 status and overall acceptance; storage_schema owns entities/migration; design_review owns
this file, the profile and saved plan; persistence_tests owns the affected real database tests. Each delegate receives
this rejection and its assigned files. No evaluator, API/UI activation, conversion, notice, dependency, deployment
or installed-data change is authorized. The previous summary-only presentation direction remains in effect.

## Earlier P2 authorization and rejected completion interpretation — 2026-10-30

The original phase request below remains valid only within its actual normalized-storage boundary. Its claim that
there were no new product choices and the later full-completion/review assertions did not establish approval for
the rejected hierarchy or root counters. Preserve this history without using it as current acceptance.

The maintainer explicitly requests fully implementing permission rework P2, with independent review against all
policies and the authoritative attached handover. P2 is the existing plan's normalized storage, identity and DBAL
phase, following completed P0/P1. This authorizes new matching entities, an additive ordinary TypeORM migration,
pure DBAL transaction/lock/read/write primitives, declaration contracts, real disposable-database tests and these
task records. It supersedes earlier P0/P1-only restrictions for P2. It does not authorize P3+ evaluation, guarded
policy administration, routes/UI, conversion/activation, notices, dependencies, deployment or installed-data work.

Root owns writes/locks/types/task records and reviews the complete result; storage_schema owns schema/migration;
design_review owns reads and reviews other authors; persistence_tests owns tests and reviews reads. Independent
reviewers read both policies, the selected profile and actual handover sections. Their findings and actual evidence
are recorded in [P2_STATUS.md](P2_STATUS.md); neither passing checks nor this record creates further approval.
The prior summary-only final-answer direction remains in effect. There are no new product choices in P2.

## Previous amendment: resume and complete P0/P1 — 2026-10-30

The maintainer now explicitly requests revising the existing code, fully completing P0/P1 against the handover,
and performing a full independent review afterwards. This authorizes correction of the static catalogue, shared
declaration contracts, pure defaults/inheritance/presets/bulk helpers and meaningful focused tests, plus this
directory's inventories/plan/status. It supersedes the preceding stop within those phases. No P2+ runtime adoption,
evaluator/query implementation, persistent schema/migration, API/UI activation, notice processing, dependency or
installed-data change follows. Focused database-free tests and typechecks are authorized; no database is needed.

Root owns tests/factory and task documents; core_review owns catalogue/PermissionPolicyTypes; module_review owns
defaults/presets/PermissionDraftTypes. integration_review is read-only. Independent semantic review against the full
actual handover follows the completed implementation; root also reviews all changes and executed evidence.
The user's summary-only final presentation and rejection of invented questions/proxies/tracking remain current.

## Previous stop-and-audit amendment, preserved — 2026-10-30

The latest direct maintainer message stops implementation and authorizes exact handover review, correction of the
saved implementation plan against the current baseline, status updates and independent reviews. No source/test,
schema, runtime, migration, deployment or installed-data change is authorized now. Earlier P1 permission does not
survive this stop as an instruction to continue. Existing dormant work is preserved for review, not removed.

The maintainer explicitly resolves the disputed meaning:

- **R1 rejected:** shared capabilities must never be limited by their host entity; hosts interpret them. Manage own
  items is valid for Activity, Event and Packing. Genuinely entity-owned capabilities remain local; Events must not
  receive copies merely to select/inherit them. Audit actual handover passages and reasoning instead.
- **R2 settled by handover:** apply actual approved conversion rules and exceptions. Do not ask again because current
  code behaves differently. The handover governs the new implementation.
- **R3 rejected:** replace the invented notice/interaction design with what the handover actually says.
- **R4 “Better”:** this is the actual response. It is not blanket approval of numeric retention, a first-read evidence
  store, a cleanup scheduler, automatic triggers or implementation.
- Reask only an actual conflict inside the concept. Missing implementation evidence, intentional differences from
  old code and unselected implementation mechanics are not manufactured product contradictions.

The same message explicitly changes presentation: maintain the full plan in its file and give only a summary,
significant changes and decisions in conversation. This is the direct, task-scoped amendment to the general policy
requiring whole-plan repetition. It does not change global policy or the rule placing any questions in the final answer.

## Historical task authorization, retained at its actual scope

The first request authorized saving the plan, creating this temporary profile under docs, completing P0 and running
independent reviews. The later request authorized P1 after D1-D3. Those actions and their previous interpretations
remain in the exact [pre-audit snapshots](history/PRE_AUDIT_SNAPSHOTS.json), now superseded where corrected here.
Assistant-authored proposals and prior PASS reviews confer no additional authority.

| Maintainer direction | Current interpretation |
|---|---|
| No decisions/work after the handover before this task | Use the complete supplied chronology and later dispositions; do not invent missing decisions or reopen approvals because an original packet is unavailable. |
| Current baseline; normal TypeORM migrations; no data loss | Preserve identities, business data, files and original policy evidence. New migrations, matching entities, controlled refusal of unsupported states and forward repair; no reset/replay or destructive restore over later writes. |
| No approved external contracts beyond baseline; unrelated work excluded | Existing domain owners are integration boundaries. Do not implement Event/Survey/deadline/ST redesigns or wait for hypothetical contracts. |
| No privacy assessment; use judgment and present necessary decision | Apply the actual RF01 condition and PN01 scope with a proportionate implementation assessment. Neither delete the required notice feature nor invent processing authority. |
| D1 typical enabled participant/own-action configuration and Event-coordinator inheritance | Use this direction when deriving the finite common default selection. Shared identities are available without Event proxies for module-owned actions. Do not reinstate the rejected empty-default recommendation or infer hierarchy among responsibilities. |
| D2 mirror current behavior | OI02 already preserves legitimate ongoing behavior with explicit approved exceptions. Apply its actual finite maps, live audiences/ownership and exceptions; do not restore rejected entry/owner/flag shortcuts. |
| D3 removed-access notice after interaction, even without contribution | A contribution is not an eligibility prerequisite. Use known affected subjects and existing source relationships as the handover directs; no approved prior-read ledger follows. |

## Baseline and input identities

Current application baseline: commit `64f200a8eb5aa89f95f07b41cdfa4d066999257a`, package 0.2.3.
Current source/tests and contracts establish integration facts. The documentation verification baseline in metadata
is not a claim that the application equals an older release. P0 inventories describe current Vue/Express/TypeORM
owners, not a retired frontend or installed data distribution.

Attached source: `C:/Users/jmal/Downloads/Surveyor_Handover_Audited_2026_10_27.zip`, 49,103,069 bytes.
The attachment remains unchanged. Documentary evidence was read in a temporary extraction; archive application
code was not executed and no database was accessed.

| Input | SHA-256 |
|---|---|
| Attached ZIP | 7a2a8aa524d4e163d88473564b7f0b01ccb56f1d84d32530ce2c0e4cc580a5a4 |
| Surveyor_Permission_Handover/SURVEYOR_PERMISSION_CONCEPT.md | 3e42d50764f11e2a0dadab668a73a5b0c9ed7f60782c20fc2f3437d3d06ad8e8 |
| Surveyor_Permission_Handover/DECISIONS.json | c662297e07cc8b5f63792303d391995452257e0e1fab00e47dffee9ffa7db1f3 |
| Surveyor_Permission_Handover/evidence/anchors/CURRENT_MODEL_R38.md | c26e0c9f8387922e7fffd33d1675b5ff9cffe45365a16a86b2ecee5b345f6432 |
| Surveyor_Permission_Handover/policy/CURRENT_CLUSTER_AND_HANDOVER_RULES.md | 7842745b0dbc064d48a5bf1beaadc3a4c1a9324734a6777371e54774164f8b2b |

The current synthesis, decision index, exact replies and source-routing records govern their attributed scopes.
An older proposal, old Pending status or old PASS must be reconciled with later replies before interpretation.
B-qualified reconstructed details remain attributed as such; missing original packet bytes do not revoke their
recorded approvals and do not permit invented details. The archive as a whole is not authenticated by one member's hash.

The handover's old documentary-only continuation boundary does not retrospectively erase the user's subsequent
P0/P1 authorization. The explicit stop governed the audit turn; the subsequent explicit instruction resumes only
P0/P1. This chronology preserves both target design
authority and the actual current permission to act. No remote artifact with an unknown version is overwritten,
no replacement handover ZIP is created and no whole-feature closure is asserted.

## Continuation and documentation ownership

[PROFILE.md](PROFILE.md) is explicitly selected. A caller-held JSON receipt carries current authorization, selected
profile, owned docs paths and unresolved decisions. Refresh/check identities and read changed context before
dependent edits; selection/hashes alone are not approval or proof of delivery.

At the user's original request, commit 5415992 was inspected as an example of the former frontend profile's setup,
working references and retirement. Its native-reference/freeze/staging rules do not apply here. This directory
remains the authorized temporary destination. Durable results retain canonical owners when promotion is authorized.

Current findings and corrected reasoning are in [HANDOVER_AUDIT.md](HANDOVER_AUDIT.md); the resulting complete phased
plan is [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). No new internal concept contradiction requiring a question
has been established by the audit. Its result granted no implicit resumption; the later explicit P0/P1 instruction
above supplies the current implementation authority.

