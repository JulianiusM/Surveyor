# Permission rework implementation plan
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-10-30
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: completed P0/P1 foundation correction against handover; later phases planned and inactive; independent full verification
source-anchors: docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/HANDOVER_AUDIT.md; docs/permission-rework/CALLER_INVENTORY.md; docs/permission-rework/DOMAIN_OPERATIONS.md; docs/permission-rework/CONVERSION_BASELINE.md
next-review: explicit-maintainer-resumption-or-new-concept-evidence
-->

## Current status and governing correction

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
| P2 — normalized storage and DBAL | Planned; not implemented | Matching entities/new ordinary TypeORM migrations, identities, constraints, locks and no-loss preflight. |
| P3 — effective evaluation and query authorization | Planned; not implemented | One meaning across direct, batch and SQL discovery paths, with source completeness and protected explanations. |
| P4 — guarded policy/group/association mutations | Planned; not implemented | Lock-time D01-M, broad AD inspection, exact atomic mutations and consequence integration. |
| P5 — read admission, discovery and information | Planned; not implemented | All delivery surfaces honor the intended contexts and independent projections. |
| P6 — domain action adoption | Planned; not implemented | Actual supported operations consume common results with finite ownership alternatives and intended exceptions. |
| P7 — common Access and atomic creation/Duplicate | Planned; not implemented | One feature draft/control model, exact starters and authority, retry preservation and joint saves. |
| P8 — generic permission links | Planned; not implemented | Confirmed current grants, atomic use accounting and bounded management without claim history. |
| P9 — contributions, access-change review and notices | Planned; not implemented | Complete source composition, nonveto review and actual RF01/PN01 scope, including affected noncontributors. |
| P10 — baseline conversion and coherent activation | Planned; no migration executed | Approved finite maps, preserved originals/business data/files and one authoritative live model. |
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
Use current-state/version checks to reject stale conflicting saves, including group membership/association changes.
Do not use an in-memory mutex as cross-transaction authority.

Migrations use explicit QueryRunner SQL and the repository's settings-aware TypeORM wrapper, generated entity index
and shared target guards. Pair every persistent change with the matching entity. MariaDB DDL can implicitly commit:
do not advertise a single transaction as universal schema rollback. Specify recoverable partial application and
idempotent reconciliation without rewriting applied migration history. Preserve source evidence additively; unknown
states cause controlled refusal rather than destructive cleanup.

Verify constraints, empty-header retention, concurrent insert/update/delete, group deletion and association/link
references using the real guarded disposable schema. No schema synchronization/reset substitutes for migration SQL.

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
foundation. No migration, active evaluator, route, schema or notice processing is claimed delivered; later phases
remain planned and outside this P0/P1 implementation.

