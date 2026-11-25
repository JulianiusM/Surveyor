# Current permission phase contracts
<!--
documentation-metadata
audience: permission implementation agents; concept agent; maintainers
owner: permission rework maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: current P3-P11 requirements, with P10 startup work deferred under MC3
source-anchors: docs/permission-rework/HANDOVER_AUDIT.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/CONVERSION_BASELINE.md; docs/permission-rework/CALLER_INVENTORY.md; docs/permission-rework/DOMAIN_OPERATIONS.md
next-review: authorized-phase-adoption-or-concept-amendment
-->

These are **current future requirements**, not an implementation history or permission to activate later phases.
The [central plan](IMPLEMENTATION_PLAN.md) owns order and clearance. Read only the phase needed for the current task.
The [concept handoff](CONCEPT_ADAPTATION_HANDOFF.md) specifies the approved D1/D2 storage/compilation amendment and
ordinary TTL boundary. D1 uses inline policy records with row-only TypeORM timestamps and no per-cell tracking or
extra payload/header row; G1 permits the P2/P3 foundation after concept reconciliation. These precise amendments
supersede only the identified representation/freshness clauses, preserving all other requirements below.
P0/P1 source and finite semantics remain at the audit/inventories/status owners; P2's approved representation is
fully specified in that handoff. No historical delivery verdict is imported as current acceptance.

The [18 November link decision](AUTHORIZATION.md#operative-amendment-link-issuance-and-provisional-event-creation--2026-11-18)
sets the issuance-only authority check. [P2 status](P2_STATUS.md) records the independent stored-link lifetime.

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
overbroad set and filtering one page afterwards fails the contract. Bound queries. Ordinary single-entity TTL reuse
follows the precise approved scope in the concept handoff;
batch/collection, manager-bound, command, credential and assessment contexts retain complete current evidence.
Never turn failure into absence or combine independently aged point-cache results into a batch.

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
Whole-header removal is all-or-nothing and may increase access by removing Deny. It retains the Profile,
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

The [Event preparation amendment](AUTHORIZATION.md#operative-amendment-event-preparation-and-personal-change-notifications--2026-11-19)
qualifies the existing organizer entry by Read and Coordination. Date correction also needs Attendance Read.
Whole removal needs Participants or Attendance Read and keeps its existing source consequences. The existing roster
endpoint selects each information family independently. Ordinary Event cards require Read, Cards and each child's
own Read. Keep administrative connection inventory independent of those cards.

Registration links retain their existing identities. Issuance checks current issuer authority at creation. Receiving
checks the current holder and applicable link and registration guards. A linked child's protected ownership remains
independent of Event ownership when removal would destroy that child. Preserve unresolved dependencies for their
native owners. Interim organizer Finance uses Configure Event for its existing reads and writes with ordinary Read.
Check the actual controlled Profile separately for recording and retroactive review. Attendance remains independently
admitted. Ordinary participant Finance uses Event Read, a controlled Profile and its current saved registration
under R5a. Own proofs and retained records keep their independent source checks. Permanent Finance permissions
and legacy Finance conversion remain separate.

Ordinary prepared commands check their own current effective Use and additional Reads. Commands that act on
the current Profile, store attribution, require a full account, or use an own-record alternative check that
condition independently on the held source. Use the corresponding missing-prerequisite reason to disable an
otherwise granted action. Keep resource and protected-field disclosure qualified on their own sources.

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
readable than its source; do not invent a private-clone mode or mandatory acknowledgement. Use the authorized
provisional current-default Event mapping until the Event rework selects the final catalogue and starter. Preserve the
actual finite copied content/relationships and separate creation authority.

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

At creation qualify every selected pair through the issuer's full current grant authority. At application recheck
offer validity, receiving Profile control and current personal settings. No later issuer authority or control enters
the offer. Preserve personal Deny and existing Allow; write only the explicitly confirmed eligible
Inherit-to-Allow remainder. This particular partial application does not weaken all-or-nothing ordinary saves.
Audience-derived effective Allow does not make a new personal Allow free.

Commit personal writes and finite decrement together only if at least one new personal Allow is written.
A valid no-change application consumes zero. Start with one use and no expiry under answered CQ01; retain authorized
finite/Unlimited/expiry edits without usage reconstruction. Leaving Unlimited needs an explicit present budget;
expiry-only changes preserve remaining uses. No metadata edit alters issuer/fixed selection, clears deliberate
revocation or reconstructs past totals. Accepted personal Allows survive later expiry/revocation/issuer-authority
loss, subject to ordinary authorized policy changes.

Under the [one-use confirmation amendment](AUTHORIZATION.md#operative-amendment-one-use-claim-confirmation-and-renewed-passes--2026-11-18),
successful confirmation, including a no-op, replaces one private receiving-Session field in the same transaction.
Preview only reads the field. Ordinary Session saves and unrelated editor comparisons leave it alone. Rollback
retains the prior value. A previously successful confirmation cannot become valid again after exact restoration.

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

The common review explains possible effects of actual general-audience changes from Everyone, Profile, Guest,
Full account and Participant settings. This part reads no affected cohort and makes no claim about actual effects.
Direct Personal changes assess each submitted changed Profile's actual before/after rights and surviving sources,
including an effective right that stays the same through another grant. Mixed drafts preserve both forms of review.
Group, membership, association, registration, ownership, Profile-control, generic-link and other inventoried
operations retain their applicable assessment and confirmation boundaries. An exact no-effect claim requires
assessment of its stated scope.

Display only what the actual reviewer may receive. Managers/prospective receivers cannot borrow the subject's
own-reading basis. No hidden-resource identities, placeholders, counts or owner referrals leak through review.
A same-UUID validated transfer preserves policies/memberships/source records and changes the live controller/
Guest-or-full-account branch; before commit the receiver has only current receiver authority.

Offer remedies only through their original guarded source operations with separate confirmations. Those results
commit immediately and survive abandonment of the later policy/transfer flow. Remaining or locked commitments
produce confirmable warnings, never a veto of an otherwise valid initiating action. Refresh and recheck material
consequences/authority before that final commit. No acknowledgement bypasses permissions/deadlines.

RF01 email follows a committed change to actual named Personal permission cells, including when another source
preserves the recipient's effective rights. The existing mail transport sends the affected Profile's current
controller the acting Profile's name and the change time. Preview, rollback, empty headers, unchanged cells and
purely general changes produce no mail. Audience, Group and association effects never select additional recipients.
Delivery stays independent of Save success and adds no notice job, store or receipts.

On an ordinary denied entry, the shared page may show guidance for a current controlled Profile's exact saved
commitment on that resource. Show the actual resource owner's display name when available, without exposing
addresses, unrelated source records or ordinary content. Other denied contexts retain their ordinary outcome.
Recorded commitments and the organizer's existing controls survive loss of access, lack of an address and delivery
failure. Use source-owned operations for remedies. RF02 and the superseded in-app design grant no implementation authority.

Verify retained fields after denial, correct current-controller routing, actor/time attribution, exact source
containment, absence of audience-triggered recipient discovery, nonveto continuation and same-UUID control changes.
Use the existing guarded finance/proof records and keep manager/receiver review disclosure independent.

## P10 — lossless conversion and coherent activation

The [MC3 startup deferral](AUTHORIZATION.md#operative-amendment-mc3-startup-migration-deferred--2026-11-24) applies.
TypeORM owns migration application and tracking. The finished productive dataset must be free of obsolete
predecessor state. When work is reopened, [MC1](AUTHORIZATION.md#operative-amendment-mc1-refusal-and-migration-persistence--2026-11-24)
requires verification of refusal and rollback across the authorized release path, including effects of schema changes
that commit independently. Installed actions retain their separate authority.

When authorized, write migrations from the current baseline after reviewing storage, source maps and actual caller
adoption. Use the database selected by application settings, matching release/source and redacted effective-target
checks. No production or private database inspection or schema mutation occurred in P0, P1 or the audit. Normal
migration fixtures supply evidence for known states.

Convert actual consumed stored sources at their original resource/Profile/mapped audience, with exact finite
targets from C II §5 and [the conversion inventory](CONVERSION_BASELINE.md). In particular:

- Public/broad Guest positives merge into Profile, Authenticated into Full account; genuine Participant remains
  dynamic. Migrated Everyone stays Inherit. Empty headers remain and unset bits do not become stored Deny.
- Packing/Drivers View supplies Read, self-contribution and finite PV03 local participant Read. Activity View supplies
  Read, AR01 own assignments and AT01 existing shared-text content edit.
- Actual Event participant sources supply local roster plus separate attendance/contacts/dietary Read at that
  same source. Existing description/shared-text Read initialization is separately targeted Profile Allow, never Read.
- Map Event metadata, capacity and requirements to Configure Event Use only when all three legacy bits coexist on
  the same original row. M2 leaves Configure unset for partial combinations. Under the later
  [R4 approval](AUTHORIZATION.md#operative-amendment-reconciliation-decisions-r1r4--2026-11-24), an
  incomplete Edit Meta source supplies no separate location or paired-date edit. Record the original affected
  row in the private conversion plan. Other sources can still independently supply Configure. Map registration
  management to Coordination Use and personal registration to Self Use at the original source. These mappings
  grant no delegation or Overbooking.
  Preserve separately mapped header/archive and connection behavior. Old Admin creates no organizer grant under M3.
  M4/M5 use the existing Read and Configure gate for organizer Finance views and commands.
- Actual ITEM_EDIT/description/meta/add/delete sources split into the exact host title/description/capacity/order/
  flag/times/offered-role actions. Activity requirements/assignment sources split only into the approved text,
  requirements, role and common coordination mappings. Root title/description/header/archive/Activity dates,
  Duplicate and actual exports retain exact source distinctions.
- Actual permission-management sources supply only independently mapped finite Share/Appoint/Pass, without
  Use/Read or future/unmapped wildcard. Own-item/own-coordination initializers use live Profile/ownership facts.
- Apply GC02/CN02 only at their attributed scope. R4 supersedes GC01 at the incomplete Edit Meta source boundary.
  Every qualifying actual Event association receives CN01's
  mandatory connection floor. M6 initializes optional pairs only where the finite map preserves current and future
  authority without expansion, independently from new D1 starters. Preserve matched existing optional sets.
  Do not manufacture grants from absent rows or rejected owner/entry shortcuts.

Honor the explicit AE/MC01, AT02, D01/D02/AM01, INFO/PV03, AR01/AR02, EC03, OI01 and FD04 exceptions listed in the audit.
Do not restore a bug for whole old/new boolean equality. Preserve future audience members/owned entries dynamically,
not just people qualifying on migration day. Universal common validity does not grant meaning to unused Event item
bits or a Packing participant bit without an actual approved source/consumer map.

Preflight every policy header, row, mask, target and relationship class. Retain raw identities, reserved and unknown
mask bits, empty and zero rows, and stale targets until their authorized disposition is proved. The
[O1 exception](AUTHORIZATION.md#operative-amendment-verified-legacy-orphan-cleanup--2026-11-19)
permits system-owned predecessor cleanup only for the specified missing typed objects, verified by direct
canonical UUID lookup with writers stopped. An item with a broken parent link is outside that scope.
The [R12 exception](AUTHORIZATION.md#operative-amendment-r12-verified-live-item-permission-disposition--2026-11-25)
retires original permission rows for verified live Packing items, Drivers items or Activity slots after checking
the item's actual parent. It supersedes M7's retention requirement for those rows. PC01 and R9 prohibit a generic
item policy layer, promoting item grants to roots or fabricating owners. Other unresolved or invalid source states
require controlled refusal with their original data intact. Absent objects produce no target rows. The
[native migration replacement](AUTHORIZATION.md#operative-amendment-native-permission-migration-replacement--2026-11-25)
requires no predecessor data on completion. R12 rows produce no normalized grant and retire in the same data
transaction that reconciles supported permissions.

Preserve all business records, assignments, registrations, roles/text, recommendations/overrides, invoices/proofs,
files, timestamps and relevant references, including later writes. Add reconciliation counts/identities and finite
expected decisions plus unchanged business/file sentinels to migration fixtures. Stop incompatible writers for
cutover unless a separately reviewed safe design proves another method. Avoid dual authority/dual writes and reject
old-client mask mutations after activation. MariaDB partial DDL is handled explicitly rather than called atomic.

After new Deny/group/delegation/link state exists, old masks cannot represent it losslessly. A destructive down
must refuse; keep complete state and use forward repair or a proven lossless reversal. Backup consistency remains
operational protection, never permission to restore over newer writes or discard policy evidence. Do not rewrite
old applied migrations or retire source data as incidental cleanup.

The [R5 clarification](AUTHORIZATION.md#operative-clarification-r5-migration-target-and-verification--2026-11-24)
requires an idempotent upgrade of the configured installed database and automatic proof on prepared disposable
test databases. Reuse the existing MariaDB and MySQL migration tests. Check every consumed source, changed
authority, unknown or stale state, partial failure and later target write. Prove the authorized upgrade transition
and restart through the TypeORM executor. The operator-rehearsal deferral and MC3 startup deferral retain their
separate scope.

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
