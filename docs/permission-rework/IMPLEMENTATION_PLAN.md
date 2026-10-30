# Permission rework implementation plan
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-10-30
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: rejected lifecycle responsibility mixing corrected at actual feature/DBAL owners; fresh source/caller review and 74 focused database cases pass; prior acceptance remains withdrawn
source-anchors: docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/HANDOVER_AUDIT.md; docs/permission-rework/CALLER_INVENTORY.md; docs/permission-rework/DOMAIN_OPERATIONS.md; docs/permission-rework/CONVERSION_BASELINE.md
next-review: explicit-maintainer-resumption-or-new-concept-evidence
-->

## Current status and governing correction

**2026-10-30 lifecycle ownership rejection:** the latest maintainer instruction identifies concrete permission
storage/cleanup inside EntityLifecycleService as an unapproved responsibility merge. Prior P2 completion/compliance
and affected independent acceptance are withdrawn. Correct the actual ownership and all callers under existing
policies while preserving approved R4/R6/R7 behavior: generic lifecycle DBAL facts/locks/writes; concrete permission
DBAL queries/mutations; existing cleanup and linkage feature decisions/composition; actual domain deletion DBAL
through its real controller hooks. The correction adds no registry, lifecycle policy or new retention/lock order.
[Current status](P2_STATUS.md) records actual source, review and focused verification rather than transferring old
test acceptance to the corrected owner. The correction is now implemented with fresh nonauthor/root review and
74 passing focused database cases; earlier result wording below retains its withdrawn subject.

**Earlier 2026-10-30 R7 approval before the lifecycle ownership rejection:** the maintainer message approves the actual preceding final-answer mechanism and
directs full P2 implementation with strong independent in-depth critical review. The fresh normalized operation
entry now composes existing Session admission when selected, complete admitted identity owner/Profile locking and
existing Event/resource locking on one transaction. All User owners precede Guest owners, then shared current
Profile reads revalidate the discovered set before resource work. Unplanned-owner movement rejects the entire
Save; plain creator UUID evidence has no FK/control scope. No late supplied-manager retrofit, automatic replay,
persistent marker or version counter is introduced. The old pending R7 finding below is historical; current
[authorization](AUTHORIZATION.md#operative-amendment-r7-approved--2026-10-30) and [executed status](P2_STATUS.md)
own its resolution. Strict both-commit, transfer-drift, combined-rollback, Session-order and scope-containment
regressions now pass with fresh nonauthor/root review of the actual implementation. P2 is complete at that bounded
source/verification scope; the status records all 88 distinct database cases, HTTP runner limitations and teardown.

**Earlier 2026-10-30 P2 resumption before R7 approval:** the maintainer directs full P2 implementation with strong independent
in-depth critical review. The exact preceding R2/R3/R4/R6 requests are approved; R5 creator-linked deletion is
rejected. R2 also requires complete removal of additional/deprecated/legacy tables at eventual cutover with no data
loss in up or down migration. R6 also requires an independently scheduled regular cleanup worker over all records.
Global policies must remain universally applicable; permission assumptions, handover and phase-specific rules live
only in this profile. [Earlier authorization](AUTHORIZATION.md#earlier-operative-amendment-implement-p2-under-explicit-decisions--2026-10-30)
owns exact provenance. Earlier planning-only and pending statements below retain history and are superseded at
these actual scopes. Approved source/storage/lifecycle work and focused tests are implemented. A real
Profile-default/member-insertion deadlock leaves P2 incomplete pending R7; [P2 status](P2_STATUS.md) owns the actual
evidence and invalidated affected concurrency acceptance. No new identity-lock sequence is implemented implicitly.

**Earlier 2026-10-30 critical reassessment:** that maintainer direction required stronger independent review,
five-year maintainability assessment, and individual decisions for retaining or replacing unapproved deviations.
The current design is the correction proposal below, not the earlier merged-header implementation. This turn
changes governance/design records only. [P2 status](P2_STATUS.md#five-year-reassessment-and-material-choice-ledger--2026-10-30)
records the complete material findings, authority and evidence limits. Earlier acceptance is invalid for the missed
responsibilities; neither current tests nor this proposal approves the dormant prototype. R2-R6 remain pending.

**2026-10-30 R1 approval and database-design audit:** the maintainer approves the exact immediately preceding
final-answer request **R1 — Reuse existing conflict handling**. Its existing transport helpers, Access draft and
command/review owners, responsibility-level grouping, whole membership/selection comparisons, submitted link
metadata and selected-only claim comparisons are approved. The disclosed conservative same-responsibility conflict
and current-value changed-and-restored behavior are accepted. No root revision counter, writable mirror, second
draft engine or runtime cutover follows. The mechanism is not yet implemented. Earlier pending wording below is
retained at its historical scope; it no longer describes the decision's current status.

The user separately authorizes relocating permission abstract files into the existing database abstract directory
and a forensic comparison with current production entities and handover requirements. This does not approve a new
physical design, header replacement, identity conversion or unrelated lifecycle change. P2 remains incomplete
while audit authority is unresolved or required implementation remains absent. Root's [P2 status](P2_STATUS.md)
owns current findings and verification; the approval and relocation do not retrospectively validate earlier
completion claims.

**2026-10-30 subsequent correction: conflict planning is required, implementation is unapproved.** The maintainer
rejects treating a vague P4 deferral as a complete conflict plan. The rework must plan reuse of the application's
existing comparison, draft and command implementations. The concrete proposal below remains subject to a separate
explicit maintainer decision; the instruction to plan it is not approval to implement that mechanism. The prior P2
completion claim is withdrawn. Current/future host coverage and single-owner definition corrections are also
required by the latest direction; the conflict proposal does not limit the shared system to current adapters.

**2026-10-30 explicit P2 rejection and correction:** the maintainer rejects the untracked permission hierarchy and
root permission-revision counters as unapproved policy violations and directs removal and correct implementation.
The prior P2 completion and review acceptance below are superseded; their test results remain evidence of the rejected
implementation only. The correction reuses existing `UuidBase`/`TrackedBase`, removes root permission-revision
counters and their callers, and keeps domain tables unchanged. It introduces no renamed/moved permission-revision
counter, writable mirror or replacement runtime tracking. The approved link remaining-use budget and inherited
conventional tracking retain their recorded owner and scope. Current locked source inputs supply persistence
evidence; this phase selects no version algorithm.
The [profile's correction procedure](PROFILE.md#current-correction-rejected-p2-additions--2026-10-30) requires actual
source/provenance review and fresh affected checks. [P2 status](P2_STATUS.md) owns the resulting execution evidence.

**2026-10-30 P2 authorization:** the maintainer explicitly requests full implementation of P2 and independent
policy/design review. Normalized entities, additive migration and dormant pure DBAL are implemented; verification
and review evidence are recorded in [P2_STATUS.md](P2_STATUS.md). P3+ remains planned and inactive. The earlier
P0/P1-only boundary below is historical and is superseded only for this phase.

**2026-10-30 subsequent amendment: P0/P1 explicitly resumed and implemented.** The maintainer directed revising
the prior code and completing these phases against the handover, followed by full independent verification. The
static foundation is corrected; later runtime/storage/migration phases remain inactive. Actual checks and reviews
are recorded in [P1_STATUS.md](P1_STATUS.md). The preceding stop governed the audit, not this resumption.
The previous plan and all other prior task drafts are preserved byte-for-byte in
[the historical snapshot manifest](history/PRE_AUDIT_SNAPSHOTS.json); they are not competing current instructions.
The exact post-audit plan/status are also preserved in [the completion snapshots](history/P1_COMPLETION_SNAPSHOTS.json).

The [audit](HANDOVER_AUDIT.md) supplies exact EC01/OI01/IH04 passages, conversion exceptions, notice chronology and
the complete dormant catalogue classification. The handover governs target semantics. Existing code determines
where to integrate them. Intentional differences are requirements to implement, not conflicts to reapprove.

| Phase | Current status | Result needed before its implementation can be accepted |
|---|---|---|
| P0 — source and authority baseline | Complete at its source-evidence boundary; interpretations corrected | Maintain the 237 API-operation, 192 domain-operation and 21-bit source maps against the unchanged baseline. |
| P1 — semantic contracts and static foundation | Corrected foundation implemented; no runtime activation | Universal shared identities, separate host bindings, 46 traced definitions, exact known starters, finite inheritance and presets/bulk contracts. |
| P2 — normalized storage and DBAL | Ownership corrected at actual feature/DBAL owners with fresh bounded acceptance; previous compliance claim remains withdrawn | Generic lifecycle DBAL, concrete permission persistence and existing cleanup/linkage feature composition are adopted at all live deletion hooks. Fresh nonauthor/root review and 74 focused database cases pass. Earlier 88-case behavior evidence does not certify ownership. R1 retains its later consumer scope. |
| P3 — effective evaluation and query authorization | Planned; not implemented | One meaning across direct, batch and SQL discovery paths, with source completeness and protected explanations. |
| P4 — guarded policy/group/association mutations | Planned; not implemented | Lock-time D01-M, broad AD inspection, exact atomic mutations and consequence integration. |
| P5 — read admission, discovery and information | Planned; not implemented | All delivery surfaces honor the intended contexts and independent projections. |
| P6 — domain action adoption | Planned; not implemented | Actual supported operations consume common results with finite ownership alternatives and intended exceptions. |
| P7 — common Access and atomic creation/Duplicate | Planned; not implemented | One feature draft/control model, exact starters and authority, retry preservation and joint saves. |
| P8 — generic permission links | Planned; not implemented | Confirmed current grants, atomic use accounting and bounded management without claim history. |
| P9 — contributions, access-change review and notices | Planned; not implemented | Complete source composition, nonveto review and actual RF01/PN01 scope, including affected noncontributors. |
| P10 — baseline conversion and coherent activation | Planned; no installed cutover authorized | Approved finite maps, all recoverable values/identities/business data/files, one active model and complete retirement of additional/deprecated/legacy tables with lossless up/down paths. |
| P11 — integrated acceptance and legacy retirement | Planned; not implemented | Complete caller adoption, appropriate real checks, independent review and authorized retirement. |

The user's current direction selects typical enabled participant/own-action defaults and Event-coordinator
inheritance, behavior-preserving conversion subject to actual approved exceptions, and removed-access notices even
without contribution. It rejects empty fallback/exclusion recommendations. It does not authorize module-only Event
proxies, old entry-bypass compensation or prior-read tracking. The subsequent explicit P0/P1 resumption supplies
current authority. No new internal concept question was found and no implicit whole-feature closure follows.

## Architecture and scope

Use the current baseline `64f200a8eb5aa89f95f07b41cdfa4d066999257a`. Preserve Surveyor's TypeScript/Express/Vue/
TypeORM architecture, authored OpenAPI/generation, feature-owned browser drafts and existing identity/session
transaction owner. No external authorization engine, runtime plugin language, record-generated catalogue or second
effective-permission engine is introduced.

Shared permission modules own semantics, evaluation, query authorization construction, policy mutation rules,
selection and common Access presentation. Controllers coordinate admitted operations/responses. Existing feature
modules own business checks/errors and permitted outputs. Services remain pure DBAL for queries, transactions,
locks and persistence; business decisions run under the service-managed lock without moving into DBAL.
Shared type-only contracts belong in `src/types/*.d.ts`; executable definitions belong in their actual module.

Events, Surveys, deadlines, finance and separately transferred ST01–ST04 retain current implemented owners. Adapt
their permission touchpoints; do not implement unrelated redesigns or invent external contract dependencies.
The historical handover's module-boundary descriptions are reconciled with the current repository's feature/DBAL
policy rather than used to put business logic back in services.

Use additive dormant work only where it is independently coherent. Do not activate new policy interpretation while
routes, query predicates, projections, writes or creation still use incompatible legacy authority. No new installed
database inventory questionnaire, operator rehearsal gate, documentation gate or dependency is created.

## P0 — retain source facts and finish authority reconciliation

The baseline inventories already identify the authored APIs, shared factories, admission middleware, domain
operations, browser/SSR use, files/exports and asynchronous boundaries. Retain these useful source facts and attach
target meaning only from the handover/current explicit directions. Source counts measure coverage, not distinct
business rules or semantic acceptance.

Use [CALLER_INVENTORY.md](CALLER_INVENTORY.md) for all 237 authored operations and shared/non-JSON surfaces,
[DOMAIN_OPERATIONS.md](DOMAIN_OPERATIONS.md) for the 192 domain operations and
[CONVERSION_BASELINE.md](CONVERSION_BASELINE.md) for all 21 old bits, identities and source-state classes.
During implementation each row must identify its target capability/responsibility, required information/context,
actual owner, transaction/asynchronous boundary, intended difference and verification case. An operation is adopted
only when its real caller consumes the shared owner; adding an unused helper or forwarding facade is insufficient.

The audit corrects capability classification, deliberate conversion exceptions and notice assumptions. Earlier
independent reviews and mechanical passes retain their old subjects. An unproved target separation is not made
approved by appearing in the old inventory or tests. Missing installed row distributions remain engineering
evidence gaps and no-data-loss preflight cases, not speculative conceptual decisions.

## P1 — repair the semantic contracts and finite foundation

**Status:** the resumed correction implements the static catalogue, defaults, presets and shared declarations,
verified by 76 focused tests and server/test typechecks. None serves active production routes yet. The previous
50-definition draft is superseded by 46 traced definitions; four unapproved Event splits were removed without
changing their existing source operations. Earlier passing tests remain historical only.

First separate three concepts: a reusable shared semantic identity, the actual host operation interpreting it, and
a module-owned specialized definition. Shared Add, item title/description, Remove and Manage own items remain valid
on Event, Activity, Packing and other adopted hosts. Existing host operations supply containment, saved ownership,
Read context and validation. A host without an existing corresponding operation does not gain invented CRUD.
Do not use `resourceTypes` or an equivalent lookup to invalidate shared rights. Keep specialized ordering,
capacity, Packing flag, Activity times/text/roles/requirements/dates and Drivers/Activity own-item coordination
scoped to their owners in the static catalogue. Their guarded operational adoption remains P6. Do not create
source-only Event copies or aliases for them.

Trace every target meaning to exact authority. The audit accounts for all 50 earlier keys. Four agent-created
Event splits—deadline editing, registration-policy editing, dietary-policy management and finance management—have
no traced approval as newly independent capabilities. They are absent from the corrected selectable catalogue;
retain their existing guarded operations at their owners. Do not silently remove those operations or adopt
new separations because old fields share a bit. Existing capacity/registration/admin/card boundaries and explicitly
approved INFO/GC definitions likewise retain their actual scope and evidence qualification.

Define four independent responsibilities Use, Share, Appoint and Pass. Effective management does not imply Use,
Read or lower management; D01-M checks current underlying Use plus the matching responsibility for each actual
cell. Keep local Allow/Deny/Inherit separate from effective Allow/Deny, exact selected policy setting, winning
source and protected explanation. Missing source is distinct from failed lookup. Model current validated Profile
control/audience facts rather than treating a structural request object as authority. Context-specific information
rules must not turn own-record access into a broad roster permission or business-page Read into a gate on
D01-M/initial-link underlying authority.

Derive new creation inputs from C II §4's exact matrix. Packing/Drivers/Activity ordinary Read starts Profile Allow;
Packing/Drivers local participant Read starts Profile Allow, Activity participant Read Inherit. Description Read
starts Everyone Allow for these three modules; Activity shared-text Read/content edit and own assignments start
Profile Allow. Packing/Drivers self-contribution, all three modules' own-item management, Drivers/Activity own-item
coordination and Drivers Add start Profile Allow. Other specified Add/field/order/capacity/flag/role/requirements/
date/archive/duplicate/export/header values and all three management responsibility starters retain their exact
Inherit scopes. ND10 is general for every applicable resource creation, including Event; it is not limited to three
modules. Do not fill unselected Event creation values by analogy or apply these starters to existing resources.

The initializer covers every settled current operation starter. Universal shared validity also exposes semantic-only
Use cells without a selected host starter: Packing/Drivers export and Activity common self-contribution. These are
explicitly unresolved and omitted, so overall policy coverage is partial rather than inventing Inherit. All current
finite list/plan management starters remain explicitly Inherit. Activity's actual self action remains its single
AR01 module operation, without a parallel generic action gate. Event retains only its three selected Use starters.

Implement D1's enabled direction as a finite explicit selection of valid shared pairs and the required coordinator
inheritance within IH04–IH07/CN01. Use the shared identities rather than “fixing” Event support with module proxies.
Document the resulting bundle/action interpretation as implementation of this direction, without inferring
Share/Appoint/Pass from Use, a new coordinator role or a wildcard for future keys. Mandatory connection inputs
remain distinct from optional inheritance and from ordinary child access. D2's existing-association behavior is a
separate conversion case; do not automatically reuse new-creation selections for old links.

D1's pure new-association initializer is implemented for Packing/Drivers/Activity. Its explicit current 18-common-ID
snapshot selects all four responsibilities independently: 70 optional pairs and the two mandatory connection Use
inputs kept separate. Optional storage/selection cannot suppress those required positive inputs. This implements
the user's enabled participant/coordinator direction without a new role, grant or future-key auto-enrollment; it is
not attributed to an earlier handover selection. Actual Event winner/recipient qualification remains the later
evaluator's responsibility. Unit tests verify the exact finite recipe, locality, partition and independent copies;
source evaluation is not claimed implemented in P1. D2 conversion remains separate.

Retain the four approved B-qualified manual task presets: Basic reading, Self-contribution, Own-item authoring and
Assignment coordination. Each is a fixed finite Use-Allow set with exact host binding; no creation/role/history
meaning follows. Their declared Packing/Drivers/Activity contents are:

| Preset | Exact finite Use-Allow contents |
|---|---|
| Basic reading | Ordinary Read and general-description Read; Activity additionally shared-text Read. |
| Self-contribution | Basic reading plus Packing/Drivers self-contribution or Activity Manage own assignments. |
| Own-item authoring | Basic reading plus Add items and Manage own items. |
| Assignment coordination | Basic reading plus local participant Read and common Manage others' assignments. |

They grant no automatic Event card display/cross-Event information, collection ordering, flag, role creation,
requirements or Share/Appoint/Pass. Do not shrink a preset to a partial manager's editable subset. Direct bulk Allow/Deny/Inherit
targets one selected local policy and one deliberately selected responsibility across exactly editable cells.
Show excluded/locked scope and preserve unrelated values. Retire old manual aggregate presets without resetting
saved grants or separately approved creation inputs.

Acceptance requires meaningful production-helper tests for shared semantic validity/host interpretation,
specialized isolation, exact presets/defaults, sparse omission versus explicit Inherit, independent responsibility
scope, unknown input rejection and immutable definitions. Replace assertions that encode Event common exclusion.
Typecheck both declaration consumers and tests; a transpiling unit suite alone is not declaration verification.

## P2 — normalized persistence, identity and DBAL

### Current redesign proposal and execution dependencies — 2026-10-30

**Earlier R7 proposal before explicit approval (retained history):** the default/member cycle is reproduced, not an assumed future risk.
Membership retains Profile FK shared locks from its first batch and waits for a later Profile; default editing
holds that Profile under its existing owner fence and waits for the earlier members. Native rollback preserves
atomicity but does not approve the consequence. This boundary blocks P2 acceptance while an actual new mechanism
requires the individually reviewed maintainer decision reserved in step 3 below.

R7 would extend the existing transaction entry with a mechanical phase before its Event/resource locks. At the
matching EntityAdminService permission-write owner, declare the complete server-admitted Profile reference scope
of the normal Save, including the Profile facts/FKs required by its actual operations.
Actor/Session admission retains its established order before this phase. Retained link-creator UUID evidence alone
is not a Profile dependency and is excluded; R7 changes no link validity/creator-existence rule. UserService owns minimal
Profile-owner discovery and reuses its existing owner-lock implementation: all referenced User owners in numeric
order, then Guest owners in shared UUID order, then shared locks on the Profile rows. Re-read owner facts before
proceeding; a reference that moved to an unplanned owner rejects the whole operation rather than acquiring another
owner out of order. Source admission and business qualification retain their actual feature owners; locked current
authorization/identity and comparisons remain necessary and never come from the planned reference list.

EntityLifecycleService remains the transaction/Event/child owner, with one pre-root lock phase composed by the
matching permission-write owner; do not nest another connection or copy parent discovery/lock order. Normalized
permission commands must enter before any resource/Profile-FK locks, preserving any existing actor/Session stage.
An already-root/FK-locked manager is not accepted as a late fallback; move the actual entry/callers instead of
claiming a structural marker proves their lock phase. Existing Profile/default/transfer operations retain their
behavior and lock owner. Group and personal persistence compose
on that same manager, after the complete scope is retained; newly encountered unplanned references reject before
writes rather than extending the set after acquiring Profile FK locks. This is transient database coordination,
not a revision counter, persistent planner record, Session mirror, structural proof marker, creator-lifetime FK
or automatic command replay. No unrelated permission/domain action is included merely because it shares a root.

After approval: implement shared reference coordination in UserService and actual transaction composition at the
existing owners, adopt it for normalized writes, tighten the reproduced fixture to require both commits, then test
reciprocal/multiple owners, transfer/default contention, owner changes between discovery and locking, combined
policy/member writes and whole rollback. Fresh nonauthor/root review must inspect the actual entry/callers and
these races. The corrected default-held fixture must observe waiting at the owner-lock attempt before any member
INSERT, release default editing and then require both commits; retaining the old second-INSERT barrier would hang
the correct owner-first sequence. No global deadlock-free claim or broad identity/session rewrite follows. Until that decision and
verification, the protocol remains a concrete proposal only.

**Current approval amendment:** the following P2 design is now selected by R2/R3/R4/R6, with the R2/R6 additions and
R5 rejection recorded above. Its original proposal label and earlier wording remain recognizable for source links;
the active implementation sequence below incorporates the actual decisions rather than treating them as pending.

This proposal supersedes earlier convenience choices, not the handover or actual approvals. The separate
personal/audience logical owners, old IDs/tracking/creator attribution, real Profile relation and empty personal
header meaning must survive. Existing production mask tables remain live until coherent P10 activation. Old broad
Public and Guest map to one target Profile audience: preserve both original rows/IDs as evidence, but do not claim
that one active target header can have both IDs. One-to-one identity preservation and explicit many-to-one lineage
must be verified by the later conversion; no survivor-ID allocation is selected here. Exact names/ordinary scalar
DDL encoding remain implementation discretion under M section 3.1, rather than a license to change owners/lifetimes.

1. **Implement the approved separate stores and tuple identities.** R2 selects separate dormant target
   personal/audience headers with their separate decision relations: ten new tables including three group relations,
   two link relations and direct resource-owned accepted pairs, replacing the nine-table mixed-header prototype.
   Reuse numeric tracking and
   personal Profile-base/creator conventions; restore production polymorphic `char(36)` resource references and
   CASCADE Profile update behavior. Legacy readers must never see target audience rows. No production target writes
   occur before an explicit ID/lineage-safe P10 conversion and coherent cutover; disposable tests may allocate IDs.
   This prevents a later conversion collision with independently generated target header IDs. In-place conversion
   at cutover was the alternative; the maintainer selects separate staging. At eventual cutover, remove every
   additional/deprecated/legacy table only after all its data has a lossless surviving representation. Do not rename
   a deprecated table or introduce another permanent legacy store merely to claim removal. P10 must prove forward
   and reverse preservation, including post-cutover values that old masks cannot directly express. That conversion
   mechanism is not invented or executed in P2; an unrepresentable rollback must refuse before destructive DDL.
   Do not infer installed nullability from `profile!`: any source null/invalid subject must be preserved or cause
   controlled conversion refusal, not be silently dropped to fit a stricter target relation.
   R3 selects owner-first composite keys for new child tuples instead of numeric surrogates plus uniqueness.
   Existing headers are never rekeyed by R3. R4 and R6 select the source lifecycle mechanisms below; rejected R5 is
   replaced by the maintainer's explicit independent link-definition retention requirement.
2. **Correct ownership and information boundaries.** Extend the existing `EntityAdminService` for its matching
   personal/audience header and decision persistence; retire competing normalized header APIs rather than leave
   forwarding façades. Group/link storage may remain separate only for genuinely distinct adopted responsibilities.
   Keep one private scalar-cell persistence implementation across real header/group FK owners. Personal and audience
   numeric IDs can coincide: use distinct typed owners/discriminators, never an ambiguous bare policy ID. Extract scalar
   runtime constants into their dependency-light actual owner, directly used by catalogue and entities, instead of
   entities loading the full capability catalogue/settings graph. Keep type-only contracts in `src/types/*.d.ts`.
   Use shared `sameUuid`/`uuidKey` for actual resource/Profile/group identities in draft helpers; case-sensitive token
   evidence remains opaque. Fail mechanically on missing/wrong subject identity and cross-root containment instead
   of allowing ignored undefined ORM predicates to broaden a policy lookup. The feature still owns business errors,
   authorization and applicability. No generic resource registry, new host allowlist or generic item ACL is added.
3. **Make consistency a property of the owning operation.** Replace the public caller-selectable snapshot/current
   mode and omnibus ORM snapshot with purpose-specific stored-fact reads: minimal evaluator/selector inputs,
   separately admitted Access/review details, and separately qualified link-token delivery. No default evaluator
   result loads all members or raw link tokens; shared mechanical query building is reused below those contracts.
   Use minimal control facts rather than full Profile entities carrying migration credentials.
   Reuse the actual read transaction owner for a coherent repeatable-read operation, and the actual source write
   transaction/manager for current locking queries. Do not claim that any active transaction suffices or nest a
   second coordinator after child locks are held. Trace real Event/child/account/Profile/default-transfer/FK lock
   order, not just sorting arbitrary Profile UUIDs in the new helper. Verify that graph with the actual operations;
   a necessary new identity lock protocol requires its own decision rather than an assumed global rewrite.
   Missing-root evidence cannot become an insert authorization; feature admission checks current existence/scope
   under the same locks, and storage enforces its exact identity/containment contract mechanically.
4. **Integrate selected lifetimes at actual source owners.** Under R4, optional accepted pairs belong directly to
   the resource, with its Event read only from the actual relationship. Remove the prototype association UUID/header
   and duplicate Event reference: neither prevents revival when real writers bypass cleanup. Existing creation,
   link/unlink/replacement writers, especially `changeEntityEvent` and
   `EntityLifecycleService.updateEventAssociation`, must remove old optional pairs atomically on a real change.
   The source/permission feature decides that intent; one actual source DBAL operation persists the relation and
   cleanup on the same manager, rather than requiring callers to remember a second operation. Services remain pure
   persistence. Without the duplicate Event mismatch check, an omitted writer could carry old pairs to the next
   Event immediately; full real-writer adoption and adverse tests are therefore necessary before activation;
   an A-to-A no-op preserves them. A new association inherits no old selections, but the approved context-specific
   D1 initializer or explicitly submitted authorized pairs may apply in that same Save. No new empty-default rule
   or unselected optional conversion is introduced. A-to-B-to-A does not revive former pairs automatically. If the
   same current Event and selections are deliberately restored, R1 still compares current values, without a
   historical lifetime signal. The new acceptance relation has the same polymorphic root-reference limitation as
   other root-owned normalized state; actual source lifecycle and R6 cleanup own it, not an invented registry.
   Remove `PermissionEventSourceFacts.associationId` rather than invent an epoch string. Comparison binds the real
   resource/Event tuple and current accepted-pair set, not the removed prototype association UUID.
   Retaining an Event-checking metadata header alongside the same atomic cleanup is a viable alternative; it adds
   a redundant reference/mismatch guard but still cannot solve A-to-B-to-A when a writer bypasses cleanup. New-root
   creation has no old pairs to clear and must apply the approved initializer/joint-save at its actual creation
   transaction owner; the shared relation setter alone does not cover those direct insertion paths.
   R5 deletion is rejected: permanently erasing a creator Profile must preserve the permission-link definition,
   fixed pairs and issuer evidence, and must not make the link unusable merely because its creator is gone. Do not
   add a Profile FK or cleanup predicate that recreates this lifecycle dependency. Part I section 9's actual
   application-time issuer-authority wording is recorded honestly; P2 does not invent the separate P3/P8 evaluator
   or a fallback issuer. Receiver control remains its own qualification. Accepted personal Allows have no link/issuer
   dependency. Under R6, actual permanent-deletion owners remove only new
   normalized resource state atomically, covering managed Event-to-child cascades as well as direct deletion.
   Inventory/recheck the affected roots in the actual source transaction. There is no current user-facing permanent
   Profile-erasure path; any future managed erasure must adopt that owner for Profile-to-owned-root cascades. Do not
   invent an erasure workflow or claim app-only hooks cover unsupported direct SQL. Reuse that mechanical cleanup
   in the additionally approved independently scheduled worker. It must traverse all normalized resource-owned
   records in bounded work, compare actual application root identities, clean confirmed orphans transactionally and
   preserve valid resources, archived resources and retained creator-independent link definitions. Follow existing
   worker registration/scheduling and transaction ownership; do not create a second cleanup implementation or an
   in-memory-only global guarantee. Root deletion and cleanup must be safe when they overlap or retry. No generic
   cascade registry or SQL trigger is introduced. Archive/restore and retained legacy/conversion evidence remain
   outside cleanup; eventual table retirement still follows the separate lossless P10 contract.
5. **Keep simple normalized state and forward-compatible migrations.** Keep stable UUIDs via existing bases for
   genuinely new group/link objects, scalar explicit decisions, sparse Inherit, direct group members,
   fixed link pairs and one current nonnegative integer/NULL budget (default one). Reuse the existing 64-character
   `generateUniqueToken()` output rather than the prototype's unexplained 128-character token column. Nullable UTC
   DATETIME expiry and an irreversible boolean revocation flag are disclosed physical encodings within the handover,
   with no added history, controller requirement or reversible revocation. Use set differences for membership and
   acceptance updates so unchanged rows retain `created_at`, rather than delete/reinsert whole sets. Frozen explicit
   SQL migrations must validate required owned shape and real compatibility while preserving harmless later schema
   additions. Exact column-count refusal breaks supported fresh bootstrap (synchronize current entities, then all
   historical migrations). Reject incompatible columns/FKs/checks/triggers that affect owned operations with clear
   evidence; do not destructively remove extensions. Keep down/drop guards strict and imports independent of live
   entities. MariaDB DDL partial-application/retry safety remains required; no universal transaction rollback claim.
6. **Verify corrected behavior, then obtain fresh independent acceptance.** Use focused production-helper tests for
   shared UUIDs, exact targets and scalar semantics, then real guarded MariaDB tests for ORM/actual migration parity,
   existing numeric IDs/tracking/creator and FK behavior, empty headers, set-difference tracking, mixed-isolation
   coherence, actual identity/source lock composition, association A-to-A/A-to-B-to-A, direct and indirect root
   deletion, issuer-independent link/pair retention across hard deletion/deactivation/transfer, accepted-grant
   independence, scheduled cleanup full traversal/valid-root preservation/overlap and purpose-specific secret/roster
   exclusion. Exercise preceding-schema upgrade, synchronized current schema plus harmless future
   extensions, incompatible-state refusal, partial retry and safe down. Use a noninitial host such as Survey without
   inventing its business/default recipe. Inspect query plans with realistic source cardinality before claiming
   bounded memory/work; parameter chunking alone proves neither. Run appropriate typechecks, engineering/whitespace
   checks and fresh nonauthor/root review of complete source and actual callers. These checks are planned, unrun
   until actually executed on the corrected implementation. R1 retains its approved P4/P7/P8 owner-adoption order and existing comparison/draft checks;
   P2 cannot claim those later guarded/browser consumers or a runtime cutover as delivered.

Keeping a good representation does not waive approval for its unapproved identity/lifetime choice. Conversely,
mandatory restoration of the handover and actual shared owners does not need a manufactured product vote. The
status ledger records both classifications and known limits. Later conversion, dependent runtime consumers and
any newly discovered lock/retention consequence remain subject to their actual phase authorization.

### Earlier P2 plan and audit context (historical where superseded)

**Current correction boundary:** broad P2 authorization does not authorize the rejected permission base hierarchy
or root revision scheme. Inventory existing owners and exact approval provenance first. Reuse the existing
`UuidBase` for UUID permission records and `TrackedBase` for decision/pair/membership records with scalar or
composite keys; preserve those keys and include inherited columns in the matching new migration. Do not recreate
identity/tracking through parallel bases. The migration must leave existing domain-root tables unchanged. No new
permission-revision counter, renamed/moved equivalent, writable mirror or replacement runtime tracking is selected.
Prior plan text or successful checks cannot supply a separate maintainer decision.

After P1's traced contracts are stable, add matching TypeORM entities and normal new migrations from the current
schema. Preserve logical personal header identity for one resource/Profile and audience header identity for one
resource/fixed audience. Store scalar capability/responsibility Allow-or-Deny rows; Inherit deletes only that
decision, not its header or other values. Empty personal headers remain until explicit authorized removal.
No competing link-grant overlay, generic item ACL, JSON/array decision language or record-generated capability is
introduced.

Store resource-owned groups with stable identity, direct Profile memberships, group decisions and explicit link
definitions. Store optional association acceptance as normalized finite capability/responsibility rows on the real
relationship. Enforce supported identity/uniqueness/foreign-key constraints with actual MariaDB behavior, retaining
polymorphic source evidence safely rather than inventing unverifiable cross-type foreign keys. Group semantics,
link definition, personal header and acceptance are different records.

The DBAL supplies bounded batch reads and query building blocks, lock/transaction mechanics and persistence.
The shared feature supplies the sole policy meaning. Choose a deterministic lock order for resource/policy/group/
association/link/current identity facts used by a command; verify it against current source transaction ownership.
Load current locked policy, group/membership, association, link and Profile facts through the supplied manager.
Expose that current evidence for future guarded conflict comparisons; do not add a version algorithm, root
permission-revision counter or replacement tracking schema. The concrete existing-mechanism reuse proposal below
received explicit approval only at the final-answer R1 scope; its actual P4/P7/P8 adoption remains unimplemented.
Do not use an in-memory mutex as cross-transaction authority.

Migrations use explicit QueryRunner SQL and the repository's settings-aware TypeORM wrapper, generated entity index
and shared target guards. Pair every persistent change with the matching entity. MariaDB DDL can implicitly commit:
do not advertise a single transaction as universal schema rollback. Specify recoverable partial application and
idempotent reconciliation without rewriting applied migration history. Preserve source evidence additively; unknown
states cause controlled refusal rather than destructive cleanup.

Verify constraints, empty-header retention, concurrent insert/update/delete, group deletion and association/link
references using the real guarded disposable schema. No schema synchronization/reset substitutes for migration SQL.
Search all source/declaration/migration/test callers for rejected fields and compare the actual complete diff,
including untracked files. Verify domain schema and business rows remain unchanged, run affected checks on the
corrected source, and independently review base adoption and actual authorization provenance before acceptance.

### Current physical-design audit and approved mechanism status

First complete the expressly requested abstract-file relocation through the existing abstract entity owner,
updating actual imports without changing schema or record identity. Separately compare each proposed permission
entity with the current production entities, exact handover requirements and actual conversational decisions.
The handover's historical section 3.1 retains existing personal/audience policy headers, their Policy IDs and
tracking, unique resource/subject identities and real child-row foreign keys. The current consolidated concept
also preserves logical header identities. Establish what each source requires rather than treating a matching
logical key or untouched legacy table as automatic approval for a replacement physical model.

The audit must identify any changed header/table ownership, numeric-versus-UUID identity, tracking, subject
representation, uniqueness, reference actions or deletion lifetime and explain its rationale and proven authority.
Where existing approval covers the change, record its actual scope; where authority remains unresolved, stop
dependent redesign and present the individual decision under the general policy. A successful migration test
cannot answer that authorization question. Root owns the current nine-entity comparison and P2 status, so this
plan does not invent conclusions or an implementation approval for those differences.

R1's earlier mechanism decision is now resolved by the user's explicit approval of the immediately preceding
final-answer request. Approval covers the shared existing helpers and browser owners, the declared grouping and
current-value behavior, atomic normal saves and bounded link exceptions. Actual consumers and verification remain
to be implemented at their authorized phase owners. No earlier detailed-plan sentence independently expands that
approval to a physical schema choice, new runtime lifecycle or cutover. The original proposal body below retains
its then-pending wording as history; its execution sequence is supporting planning, not proof of delivered work.

### Earlier conflict-mechanism proposal — pending when presented

The existing application already separates comparison evidence from authority. Its
[transport helpers](../../src/backend/modules/api/transport.ts) generate scoped hashes of current values and compare
only the requested fields, or require an exact whole-operation token. Missing evidence produces 428; malformed,
foreign or changed evidence produces 412. The token binds the operation/resource and admitted Profile, or an
available public context. Identified-session context and CSRF checks remain separately owned by
[API session admission](../../src/backend/modules/api/session.ts); token possession never grants authority.
[Shared administration adapters](../../src/backend/controller/entityAdminController.ts) already compare submitted
audience fields and distinguish an absent personal entry from a saved zero grant. Packing/Drivers/Event repeat
current authority under their existing transaction locks; these are useful implementation patterns, not proof
that normalized policy/group/link commands already exist.

Subject to the explicit mechanism decision, the shared permission feature would prepare one canonical comparison
projection for the selected resource and actual local policy or operation. Controllers would retain request
admission and response projection; the feature would own applicability, authorization, compared scope and errors;
DBAL would supply current locking reads and persistence on the same manager. Resource adapters would supply their
actual identities and source facts without separate comparison implementations. The same contracts would serve
later adopting resources, including Surveys when their owner integrates them.

The proposed policy granularity is the existing field-comparison mechanism applied to four independent
responsibility blocks, plus actual header identity/existence. Each block hashes its canonical sorted explicit
capability/value rows for the selected policy; absent rows retain Inherit meaning. Sparse changes compare only
the touched responsibilities and header identity. Whole-entry removal compares every carried decision and the
header. This deliberately permits a conservative conflict when two editors change different capabilities within
one responsibility. Different responsibilities remain independent. The current 4,096-character comparison-token
bound cannot carry a hash for every cell of a universal matrix; finite block hashes keep the existing format and
bound as capabilities grow. This granularity is proposed, not a decision inferred from the handover.

For group policy-only editing, compare the selected decision blocks and group identity without requiring group
maintenance authority or emitting hashes of a protected membership roster. For creation, renaming, membership
replacement and deletion, apply full current G03 checks to existing and proposed carried decisions before
comparison. Qualified maintenance compares the reviewed name, complete direct-member set and relevant carried
policy blocks; deletion compares the complete group state. Canonical member UUID sets disregard order and retain
actual identity. A newly added group or link receives no invented global-name uniqueness rule. Explicit personal
entry creation uses the selected resource/Profile absence marker; a concurrently existing entry must be reopened
and reviewed instead of overwritten. Source changes affecting authority or consequences are rechecked under the
lock independently of the submitted comparison fields.

Association commands compare the real current Event relation and current association identity. Optional-selection
replacement additionally compares the canonical accepted-pair set as one field. Relinking cannot revive an old
selection through A-to-B-to-A. A connection-only unlink compares its actual relation, without requiring authority
to inspect or edit unrelated optional policy values. The existing source relationship owner still performs the
relationship operation. Current source/target permission and consequence checks cannot use the proposed relation
or proposed grants to authorize themselves.

**2026-10-30 R4-approved amendment to the preceding historical wording:** the prototype association UUID is not a
separately approved R1 requirement. R4 removes that header/identity and its source-fact field; the proposed current
comparison uses only resource/actual Event and current optional-pair values. No stored lifetime/history comparison
survives in the current design. The maintainer subsequently approves this exact R4 mechanism; its P2 integration
is authorized at the current scope recorded above, while future guarded/browser consumers retain their phase scope.

Link management compares only submitted mutable metadata after current full-selection management qualification.
A remaining-budget edit compares the reviewed current budget; an expiry-only edit compares expiry and preserves
the actual remaining budget. Fixed scope, issuer and deliberate revocation remain independently checked and
cannot be changed through ordinary metadata edits. A confirmed application compares only the receiving Profile's
reviewed personal settings for the link-selected capability/responsibility pairs and the material offered-grant
facts. Its bounded claim projection does not include unrelated personal-policy blocks or private upstream sources
and does not require broad Access inspection authority. The same four responsibility fields hash only those
selected current personal tuples, with reviewed offered facts in bounded operation fields; the proposal does not
emit one token field per selected cell. Existing helper scope and target identity bind this comparison to the
operation, resource, link and confirmed receiving Profile without storing an intended recipient on the link.
Existing API admission retains captured session-context checks. The feature independently rechecks current Profile
control, link validity, issuer authority and remaining availability under its existing locks; a comparison match
cannot establish them. This adds no Session reread/save interceptor. The operation decrements the
actual current finite budget only when new personal Allows commit; it
never writes a preview budget back. A still-available concurrent claim does not create a refund or a new claim
ledger. Protected personal Deny and the specifically approved eligible-remainder behavior remain unchanged.

Every section submitted in one normal Save must pass current authorization and its comparisons before persistence;
one failed section leaves that submission wholly unsaved. Whole-set membership/acceptance commands compare their
sets rather than a viewer-filtered subset. Permission, membership and link hashes may expose only inputs the
viewer is authorized to inspect; a comparison token must not become a probe for hidden identities. Internal
current-state/consequence assessment remains complete without adding a snapshot store, root revision column,
session mirror or new frontend-state owner.

The browser would reuse [MetadataDraft](../../src/frontend/composables/metadataDraft.ts),
[useCommand](../../src/frontend/composables/command.ts), the existing
[Access editor](../../src/frontend/components/EntityAccessEditor.vue) and its containing settings workflow.
The Access feature would adapt normalized scalar cell values and operation-owned collection controls to those
existing draft/review owners; any necessary collection equality support belongs in the shared draft owner, with
existing behavior preserved. A validated 412 remains a definite rejection, refreshes admitted current values and
retains unsaved input. Existing reconciliation can adopt untouched remote values; overlapping edits require
deliberate review before a later Save. Refreshing cannot silently advance a dirty baseline. Confirmed success
remains separate from failed follow-up reads, and uncertain delivery never automatically replays a command.

Execution would start only after the mechanism is explicitly approved. First specify canonical source projections
and typed contracts through existing catalogue/API owners, keeping omission, Inherit and existence distinct. Then
adopt shared comparison helpers inside the P4 feature's existing locked transactions for policy, group and
association operations, followed by the corresponding P8 link paths. Adopt the same contracts in the common Access
draft/command workflow as its P7 controls become active; no incompatible partial route activation is authorized.
Baseline P2 storage remains counter-free while this approval is pending. P3 evaluation and source qualification
remain dependencies of actual guarded mutations, rather than being implied by a token match.

Planned verification covers existing-helper unit tests for canonical ordering, responsibility separation,
existence markers, token bounds, missing/foreign/stale evidence and unchanged-value semantics. Real MariaDB
integration would exercise two editors, same-block and disjoint edits, group membership/policy races, association
replacement, last-use claims versus metadata edits, current authority loss and complete rollback of combined
submissions. Frontend tests would extend current draft/Access/command coverage for retained input, explicit review,
read failure, confirmed-result handling, actor/context retirement and uncertain delivery without replay. Reuse
evidence includes [shared administration tests](../../tests/integration/shared-permission-administration.spec.ts),
[draft reconciliation tests](../../tests/frontend/frontend-core.spec.ts),
[Access draft tests](../../tests/frontend/frontend-admin-draft.spec.ts) and
[command recovery tests](../../tests/frontend/frontend-command-recovery.spec.ts). These are planned checks for the
proposed adoption, not results already achieved. Independent nonauthor and root review must examine the actual
proposal and authorization before implementation, and the resulting real callers and evidence afterwards.

## P3 — one effective evaluator and equivalent query authorization

Replace additive mask interpretation with one shared finite resolver. Use current fixed-audience facts, real
registrations, resource ownership, selected groups, personal settings and selected Event sources. Apply approved
specificity and group conflict rules, default terminal denial and protected actual resource ownership. A header,
membership, browser control, link origin or Event ownership is not protected ownership of another resource.

For inheritance, first evaluate the Event for the same viewer, capability and independent responsibility. Only the
winning result qualifies. Broad Event audience sources flow only to actual registrants; eligible selected groups,
named policies and actual Event owner follow their precise IH05 qualification. Event owner enters the child at
ordinary named position, never protected child ownership or synthetic Participant. Anonymous viewers receive no
Event source. At equivalent positions local explicit Allow/Deny wins over inherited explicit values under IH06;
within equal-origin groups Deny wins. Removing optional acceptance removes that source without adding Deny or
revoking continuing personal grants. A source failure is a controlled evaluation failure.

Implement IH07/CN01's two positive mandatory connection Use inputs separately from ordinary precedence. They apply
to every real qualifying existing or new association and cannot be locally suppressed; they grant no content Read,
registration access or unrelated management. The ordinary finite optional selection still uses same identity and
responsibility; no module-only proxy, capability translation or newly introduced key auto-enrollment.

Provide single-resource, batch and database-selection consumers of the same semantics. Build authorization
predicates before counts, grouping, representative selection, description search or pagination. Querying an
overbroad set and filtering one page afterwards fails the contract. Bound queries and cache only within a context
whose source/actor changes invalidate it; never turn failure into absence or reuse stale authority across writes.

Return accurate effective results and qualified explanations without exposing private upstream settings,
memberships or hidden identities. Broad local policy visibility under AD does not imply access to upstream private
sources. Tests compare direct, batch and real SQL results across actual owner, anonymous/guest/full-account,
registration, group, named, inheritance and Deny cases, including conflicting equivalent sources and lookup errors.

## P4 — shared guarded policy, group and association operations

Implement common feature operations for per-cell mutation, personal entry Add/Remove, group membership/policy and
optional inheritance changes. Admission/UI checks are provisional; lock and re-evaluate current authority, actual
targets, changed values and relevant source facts inside the command transaction. A draft/proposed association or
new grant cannot authorize its own save. Validate all actual changes and reject the entire ordinary save on an
unauthorized/conflicting component; do not silently drop submitted cells.

D01-M uses current underlying Use plus Share to change Use, Appoint to change Share, Pass to change Appoint and
explicit Pass delegation. No management hierarchy or owner-example prerequisite is invented. PA01 separately
qualifies personal-header Add/Remove: protected owner, or positive current Use plus matching management for at
least one applicable capability there. Every explicit affected decision additionally needs its cell authority.
Whole-header removal is all-or-nothing and may increase access by removing Deny. It never deletes a Profile,
membership or business record. Selecting an existing Profile opens its existing header and preserves omissions.

AD01 permits qualified actual owner or any effective Share/Appoint/Pass manager to inspect all local policies across
all four responsibilities without underlying Use merely for inspection. AD02 includes all local personal headers:
guest, empty, Deny-only and unrelated-only, with minimal authorized identity. AD03 gives exact distinct direct
member totals even if identities are hidden. Keep membership detail/candidate lookup protected; no global guest
directory, arbitrary membership probes or hidden roster in browser data. Management inspection does not grant
business Read, mutations outside qualification or link tokens.

G03 applies to group creation, rename, membership changes and deletion. Protected owner qualifies; a nonowner
needs a positive current Use-plus-management basis for at least one applicable home capability and current
underlying Use plus matching management for every explicit carried decision, including Deny, administrative and
currently masked values. Empty groups still need that positive basis. Combined maintenance/policy changes check
both current and proposed decisions; deleting a row in the draft cannot qualify its own maintenance. A policy-only
edit keeps its own D01-M scope. Direct roster identities/membership need protected owner or complete current G03
qualification; AD alone still shows policy values and exact member totals. Groups use stable direct Profile
identities, with no nesting or imported dynamic membership.

Association operations follow the actual IH08 matrix. Attaching requires independent child connection Read and
Manage plus both destination Event connection rights. Replacing A with B requires independent child rights excluding
Event-derived authority and both rights at B. Unlinking through the child may use its current mandatory source;
unlinking through the Event requires both Event connection rights and the matching relationship. Either authorized
side can unlink without second-side/per-recipient veto; it does not archive/delete/transfer the child. Optional pair
changes require current child Use plus matching management for each changed pair; proposed authority cannot
qualify itself. Connection inspection exposes the actual title/type, Event identity/relationship and child owner's
display name, with that consequence disclosed at linking, not sanitized alternate titles or child business content.
Adopt these checks through the current linkage owner and prevent ended/replaced selections reviving on A→B→A.

Every human access-changing path, including group deletion/membership, header removal, association and relevant
ownership/registration/control changes, consumes P9's common assessment before activation. Remedies remain separate
guarded source actions; they are not implicit side effects of policy persistence. Verify concurrent revocation,
stale drafts, partial managers, removed Deny, group conflicts and relationship replacement with real transactions.

## P5 — ordinary admission, discovery and protected information delivery

Adopt effective ordinary Read in both HTML/shared flow admission and typed JSON entry/read paths. Remove standalone/
session/registrant admission shortcuts deliberately rejected by AE01/MC01. Do not manufacture compatibility Read
or compensating Event membership. Registration, protected ownership, manager-only Access and retained-own contexts
each follow their exact approved basis instead of a common blanket bypass.

Replace current mask-based overview selection and browser flags at their real owners. RF03's qualified group-aware
discovery still requires business Read for ordinary cards; a manager without Read gets only bounded Access entry.
Membership supplies eligibility, not access. Preserve current overview layout/grouping/preferences and independently
readable children. Do not expose a private parent or hide a readable child because its parent cannot be read.

Ordinary Read, description Read, local participant Read, Event attendance/contacts/dietary, Activity shared-text Read,
card display and source-specific output checks are separate. Apply them before payload construction, SSR/client
hydration, prefill, selectors/search, totals, export/PDF, header/proof delivery and any other inventoried output.
Do not substitute a misleading zero/null or leak private data via hidden controls, cache, derived counts or
search predicates. Event information in Activity/Invoice uses the actual Event information permission without an
extra Event-page-entry prerequisite. An information permission does not itself open that page.

Honor INFO01's exact “+x participants you don't have the permission to view” context. Include permitted own/owner/
counterpart rows first and count distinct remaining Profiles only for the actual authorized roster/slot/offer.
Do not expose hidden identifiers, searchable names, per-hidden-resource placeholders or general omission counts.
AD03 and PL05 have separate explicit aggregate contexts, not a general aggregate permission.

Canonical capacity, attendance, food, finance, workload, eligibility and recommendation calculations retain complete
source inputs. Only their human-facing projection is permission-limited. A filtered roster never becomes canonical
calculation input. Test real endpoints/rendered snapshots and query pagination for hidden-only matches, embedded
information, independent readable children, source failure and denied files as their boundaries require.

## P6 — finite domain action adoption

Replace route/controller mask tests with common action results and host-owned operation adapters, retaining actual
target containment, identity, eligibility, quotas, capacity, timing, deadlines, file guarantees and business errors.
Preserve intended target differences rather than copying legacy shortcuts as validation. Whole saves check every
actual changed component; omitted values remain unchanged.

Packing/Drivers self-contribution covers taking/joining and releasing one's actual assignment/place with Read and
the exact action authority. Capacity constrains taking; releasing does not become an unconditional entitlement
after permission loss. Driver ownership alone occupies no passenger place. No new transfer/assignment operation
or ride model follows from common capability validity.

Shared Manage own items plus real saved item ownership is an independent finite alternative to ordinary field/
remove authority. It covers approved title/description/capacity and Activity times/offered-role edits and whole-item
removal at the actual host. Deny on one alternative does not cancel an independently valid other alternative.
It grants no collection ordering, plan-role creation, management delegation or generic item policy. Whole deletion
uses existing dependent-record cleanup without extra participant Read or leaking hidden assignees.

Drivers/Activity own-item assignment coordination is separate and module-owned: finite existing passenger/assignee
removal, and Activity role replacement among existing same-slot assignees. It does not add people, configure offered
roles or create plan roles. Packing own-item authoring does not permit removing another single assignment, though
authorized whole-item deletion can remove dependencies. FD04 excludes needed-by-everyone on/off/initial true from
the creator/own-item alternative; ordinary specific flag authority or protected root ownership remains sufficient.

Activity AR01 uses one own-assignment action with Read for taking and leaving. Remove the old extra
allowExternalAssignees/Event-registration gate and unconditional Leave shortcut; retain genuine registration as
the Participant fact. Do not invent a second parallel common-self grant route. Add accepts the complete supported
initial item/slot payload with existing roles without requiring every later field-edit permission. Creating a new
plan role remains separate; internal ensure of the reserved default role adds no hidden creation prerequisite.

Keep Activity structure/content distinct: create/rename/delete shared-text fields versus editing existing contents;
both actual plan/shared-text Reads precede authoring. Offered roles, new plan roles and current-person role
assignment are distinct. Narrow title/capacity controls must no longer require the old broad metadata bit. Slot
capacity/order/times and whole-plan dates preserve finite source effects, validation and freshness without a new
recommendation-management prerequisite or automatic reassignment.

All recommendation entry, reconcile/generation/review/save/Apply uses common Manage others' assignments and current
required information. No separate preparation/Apply capability. Recheck authorization at asynchronous persistence,
not merely input fingerprint. Linked candidates are real Event registrants plus committed local assignees; a
coordinator's recipient need not possess self-action Use. Pending drafts, owner/policy/group/link membership do not
enroll candidates. ST01–ST04 remain an unrelated implementation owner.

Adopt root title/description/header/archive/Duplicate/export boundaries. Archive does not delete or revoke ordinary
Read/actions; inherited Event archival and independent scheduling retain exact source behavior. Preserve Event
registration/bypass-link, finance/proof and deadline owners while adapting approved permission touchpoints. Tests
cover actual routes and finite alternatives, role/text payload changes, asynchronous revocation, dependencies and
the deliberate exceptions listed in the audit.

## P7 — common Access, creation and Duplicate

Build one common Access selection/draft/presentation contract consumed by current Vue feature pages and shared
server entries. The server remains authoritative. Use exact local values and separate effective/source explanation,
broad AD visibility, independent expandable management responsibilities and qualified identity lists.
Preserve unsaved drafts across valid reversible navigation, retries, partial-manager editing and validation errors;
invalidate released actor/locale/source contexts without silently resetting authorized unfinished values.

Use the same applicable initializer on initial display, contextual creation, Duplicate and validation recovery.
Preserve explicit submitted values including explicit Inherit. Apply D1's actual finite enabled common/inheritance
direction; do not revert to empty defaults because the old prototype excluded shared capabilities. Save resource
and all submitted authorized settings together under R8. Complete fallible validation, source checks, dependent
writes and reply preparation before commit under the current identity/session transaction owner. A later session
save must not reject an already committed creation and leave unintended records; delivery uncertainty is distinct.

Duplicate requires actual source content/info Read and Duplicate authority, current full-account creation and valid
destination ownership/association. DP01 initializes normal destination audiences, not source Allow or Deny.
PC02 does not copy personal/group policy/memberships or generic links. A valid duplicate may be more broadly
readable than its source; do not invent a private-clone mode or mandatory acknowledgement. Do not infer unselected
Event starters. Preserve the actual finite copied content/relationships and separate creation authority.

Consume existing Event guided/settings drafts at their implemented boundary. Preserve unfinished descriptive content
and exact reset/compare integration where already relevant; do not implement the broader Event redesign. Old Event
R3/R4/R5/R6/R8/R9 requirements do not create missing catalogue/default values or authorize source policy copying.

Verify control/server alignment, draft restoration, omission/Inherit, partial authority, stale actor/source state,
creation rollback, prepared results, duplicate-source information and destination defaults using focused frontend,
controller and real persistence tests at their actual boundary.

## P8 — generic permission-link workflow

Implement separate create/list/authorized Copy/metadata/discontinue/preview/confirm operations; existing Event
registration bypass links remain a distinct source feature. A generic link has fixed resource/selection and actual
issuer, is transferable without recipient binding, and confirms the receiving Profile explicitly. Switching
Profile invalidates the earlier confirmation. Initial claim does not require already possessing offered Use or
disclose unrelated business data.

At application recheck link validity, issuer's full current grant authority for every selected pair and current
personal settings. Preserve personal Deny and existing Allow; write only the explicitly confirmed eligible
Inherit-to-Allow remainder. This particular partial application does not weaken all-or-nothing ordinary saves.
Audience-derived effective Allow does not make a new personal Allow free.

Commit personal writes and finite decrement together only if at least one new personal Allow is written.
A valid no-change application consumes zero. Start with one use and no expiry under answered CQ01; retain authorized
finite/Unlimited/expiry edits without usage reconstruction. Leaving Unlimited needs an explicit present budget;
expiry-only changes preserve remaining uses. No metadata edit alters issuer/fixed selection, clears deliberate
revocation or reconstructs past totals. Accepted personal Allows survive later expiry/revocation/issuer-authority
loss, subject to ordinary authorized policy changes.

Token retrieval and management require current qualification over every selected pair. Filter manageable rows
before pagination. PL05's limited separate aggregate never exposes unmanageable rows, identifiers, metadata or
tokens. Store no claimant history, intended recipient, intervention tracker or secondary grant overlay.
Verify last-use contention, concurrent budget changes/revocation, Deny/no-op/Unlimited/expiry, rollback and disclosure
using actual DB transactions and source-owned responses.

## P9 — contributions, human access-change review and actual notice scope

Compose live contributions independently of ordinary dashboard/page access. Current control of the same Profile
and an actual source relationship establish retained read even with ordinary Deny; no new Allow, ordinary admission
or mutation follows. Discover Packing assignments; Drivers owned offers including no passengers and own passenger
places; Activity actual assignments/roles; own registrations; invoices and actual financial responsibilities.

Every permitted contribution includes its kind, current containing-resource title and actual owner's display/referral,
with exact source identity retained internally. Show ordinary Open only when ordinary entry is authorized; the
title is an identifier and the referral reveals no private contact fields. Support personal and Event-filtered self
views, separately authorized coordinator inspection and access/transfer review; the Event filter adds no authority.

Retain exact finite source fields: item/slot title and full descriptions, saved schedule/assigned-role instructions,
own assignments and permitted counterpart identities; owned Drivers offer capacity/passengers, passenger's driver
and own place without peer roster; own registration logistics/dietary facts; invoices/reference/date/amounts/
descriptions/status/recorder and guarded own proofs; actual obligations/settlement/warnings. Ordinary containing
description/Activity shared text and qualified GC02 Event whole description still use their separate information
Read. Broad Event attendance/dietary permission must not suppress independently guaranteed own saved facts.
Do not invent retained access to owned-but-unassigned Activity slots or raw financial calculation inputs.

Every human operation that can change access uses complete common assessment, including actual effective
before/after outcomes and surviving sources. Cover policy/header/group/membership/association and relevant
registration/ownership/Profile-control changes, generic-link application and other inventoried human sources.
An explicit no-affected-contributions result follows complete assessment. No contribution is not proof of no
affected person or no notice need.

Display only what the actual reviewer may receive. Managers/prospective receivers cannot borrow the subject's
own-reading basis. No hidden-resource identities, placeholders, counts or owner referrals leak through review.
A same-UUID validated transfer preserves policies/memberships/source records and changes the live controller/
Guest-or-full-account branch; before commit the receiver has only current receiver authority.

Offer remedies only through their original guarded source operations with separate confirmations. Those results
commit immediately and survive abandonment of the later policy/transfer flow. Remaining or locked commitments
produce confirmable warnings, never a veto of an otherwise valid initiating action. Refresh and recheck material
consequences/authority before that final commit. No acknowledgement bypasses permissions/deadlines.

For notices, implement the actual RF01/PN01 contract rather than the rejected prior-interaction design. The history
ties receipt creation to successful human access changes and grounds recipients in existing known source
relationships and exact affected subjects. Include known affected noncontributors; do not use contribution
presence as eligibility or claim missing visit evidence proves no interaction. A notice supplements own-record
reading and initiating confirmation; neither replaces it.

PN01's operative B-qualified scope is generic minimal content without historical actor/title snapshots, justified
finite lifetime and appropriate dismissal/expiry/erasure/controller-change deletion. RF01's actual processing
assessment must address purpose, necessity, basis, any real sensitive-data context, minimization, access control,
security and rights handling for the chosen operation. Establish it as part of this implementation work; do not
use the absence of a pre-existing assessment as permission to remove required notices. Its conditions are not
satisfied merely by a generic string or user approval.

Until the actual RF01 prerequisites are established, perform no notice-specific discovery, storage or sending.
This processing boundary does not veto unrelated otherwise-authorized changes or remove the required notice
work from the implementation plan.

Do not add a Profile×resource read-interest ledger, first-detail-GET write, indefinite interaction record, invented
30-day TTL, anonymous tracking scheme, blanket automatic Read-loss trigger or RF02 intervention workflow.
Finite deletion must actually be implemented, but a particular scheduler is not selected by the concept.
No universal retrospective delivery to arbitrary former visitors is promised. Distinguish required behavior,
source evidence and unselected implementation mechanics; only a demonstrated internal concept contradiction
justifies a new product question.

Verify retained fields after ordinary denial, known affected noncontributors, surviving grants, no-effect assessment,
hidden manager/receiver views, independently committed remedies, nonveto continuation, actual notice minimization/
lifetime/deletion and same-UUID control transfer. Use source-owned finance/proof records, not historic snapshots.

## P10 — normal TypeORM conversion and coherent activation with no data loss

Write new migrations from the current baseline after storage, source maps and actual caller adoption are reviewed.
Use the settings-aware wrapper, matching release/source and redacted effective-target checks. No production/private
database inspection or schema mutation has occurred in P0/P1/audit. Normal migration fixtures will supply evidence;
do not claim unknown installed row distributions are known.

Convert actual consumed stored sources at their original resource/Profile/mapped audience, with exact finite
targets from C II §5 and [the conversion inventory](CONVERSION_BASELINE.md). In particular:

- Public/broad Guest positives merge into Profile, Authenticated into Full account; genuine Participant remains
  dynamic. Migrated Everyone stays Inherit. Empty headers remain and unset bits do not become stored Deny.
- Packing/Drivers View supplies Read, self-contribution and finite PV03 local participant Read. Activity View supplies
  Read, AR01 own assignments and AT01 existing shared-text content edit.
- Actual Event participant sources supply local roster plus separate attendance/contacts/dietary Read at that
  same source. Existing description/shared-text Read initialization is separately targeted Profile Allow, never Read.
- Actual ITEM_EDIT/description/meta/add/delete sources split into the exact host title/description/capacity/order/
  flag/times/offered-role actions. Activity requirements/assignment sources split only into the approved text,
  requirements, role and common coordination mappings. Root title/description/header/archive/Activity dates,
  Duplicate and actual exports retain exact source distinctions.
- Actual permission-management sources supply only independently mapped finite Share/Appoint/Pass, without
  Use/Read or future/unmapped wildcard. Own-item/own-coordination initializers use live Profile/ownership facts.
- Apply GC01/GC02/CN02 only at their attributed scope. Every qualifying actual Event association receives CN01's
  mandatory connection floor; optional selection initialization follows D2's actual behavior-preserving mapping,
  independently from new D1 starters. Do not manufacture grants from absent rows or rejected owner/entry shortcuts.

Honor the explicit AE/MC01, AT02, D01/D02/AM01, INFO/PV03, AR01/AR02, EC03, OI01 and FD04 exceptions listed in the audit.
Do not restore a bug for whole old/new boolean equality. Preserve future audience members/owned entries dynamically,
not just people qualifying on migration day. Universal common validity does not grant meaning to unused Event item
bits or a Packing participant bit without an actual approved source/consumer map.

Preflight every policy header/row/mask/target and relationship class. Preserve raw identities, masks including
reserved/unknown bits, empty/zero rows, stale targets and legacy item policies. PC01 forbids implementing a new
generic item policy layer; do not promote item grants to roots, fabricate owners, delete them or claim their absence.
An actual unrepresentable state causes a descriptive controlled refusal before dependent conversion/activation,
with original state unchanged. Resolve an observed substantive contradiction using its exact evidence only.

Preserve all business records, assignments, registrations, roles/text, recommendations/overrides, invoices/proofs,
files, timestamps and relevant references, including later writes. Add reconciliation counts/identities and finite
expected decisions plus unchanged business/file sentinels to migration fixtures. Stop incompatible writers for
cutover unless a separately reviewed safe design proves another method. Avoid dual authority/dual writes and reject
old-client mask mutations after activation. MariaDB partial DDL is handled explicitly rather than called atomic.

After new Deny/group/delegation/link state exists, old masks cannot represent it losslessly. A destructive down
must refuse; keep complete state and use forward repair or a proven lossless reversal. Backup consistency remains
operational protection, never permission to restore over newer writes or discard policy evidence. Do not rewrite
old applied migrations or retire source data as incidental cleanup.

Acceptance uses real migration upgrade/refusal/reconciliation tests on the guarded disposable MariaDB schema:
each consumed bit/source, merged audiences, dynamic ownership/member changes, unknown/stale/item states, partial
failure and later target writes. Verify intended differences explicitly. No new operator rehearsal requirement is
added to the existing permanent deferral.

## P11 — integrated verification, legacy retirement and guidance

Track actual adoption in every P0 row. Remove legacy mask interpretation, generic item-policy evaluation, obsolete
manual presets and old wire mutations only after all matching live callers use the shared target meaning.
Do not leave a second evaluator, forwarding facade or fallback that reopens removed access.

Use focused unit tests for pure rules, frontend tests for controls/drafts/cache, real integration for ORM/query/
migration/transactions and selected built-application E2E for critical complete flows. Browser mocks are not system
authorization evidence. Adapt existing tests intentionally superseded by the concept while preserving independent
identity, business, finance-concurrency, file and data-safety protection.

Choose package commands from current executable configuration. Planned checks include relevant generators,
server/test typechecks, build where live consumers change, focused suites, affected real integration and selected
built E2E. Read target guards before database-backed execution. Run the engineering checker and whitespace scan
over all task-owned changes; advisory docs diagnostics remain nonblocking. Report every unrun check as unrun.

Independent nonauthor and root semantic review must cover authority provenance, shared/specialized classification,
actual caller adoption, current/SQL parity, private projections, concurrent mutation, own-reading, access review
and migration preservation. Passing helpers or counts do not replace that review.

Update current permission/architecture/development/database/testing/upgrade references, affected feature guides and
localized user Help at their established owners when implementation makes that behavior current. User Help remains
task-oriented and contains no internal capability identifiers or implementation detail. Formal approved decisions
retain original choices and dated amendments. Classify/preserve unique temporary material before separately
authorized profile retirement; do not use the general defect backlog as a plan or decision transcript store.

## Dependencies and completion criteria

The implementation sequence is semantic contracts → normalized storage and evaluator/query parity → guarded
mutations/read projections → actual module and Access/creation adoption → links/consequence/notice workflows →
lossless conversion and coherent activation → integrated acceptance/legacy retirement. P2 storage and P3 pure
resolution may proceed in parallel only against the same reviewed contracts. After parity, module/query/UI work
may be delegated by owner, with common wire/transaction/projection integration reviewed before activation.
Contribution adapters can be developed alongside domain adoption; human access-changing operations cannot be
accepted as complete while bypassing their required review.

Each phase is a reviewable work package, not permission to ship mixed authorization. Completion means the actual
authoritative handover behavior is implemented at its real callers and verified without data loss; it does not mean
tests match an assistant-authored catalogue. P0/P1 now provide the completed source baseline and corrected static
foundation, including the latest application-wide identity correction. P2's prior delivery remains rejected.
The generic counter-free storage foundation is freshly verified, but P2 is not complete: the concrete conflict
mechanism has the exact R1 approval but still awaits dependent implementation. The separate physical-design audit
has no blanket redesign approval. Source/provenance review and passing
foundation tests do not establish that approval or runtime adoption. Active evaluation, routes, conversion and
notices remain planned beyond this implementation scope.

