# Permission design amendments

<!--
documentation-metadata
audience: permission maintainers; security reviewers; feature designers
owner: permission-system maintainers
status: current
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: substantive permissions choices, supersessions and retained limits reconciled with the original records
source-anchors: docs/features/permissions/concept/MODEL.md; docs/features/permissions/concept/WORKFLOWS.md; docs/features/permissions/history/HISTORY.md; docs/PERMISSIONS_REFERENCE.md; docs/DATABASE.md
next-review: approved-permission-concept-amendment-or-replacement
-->

[Resolution and storage](MODEL.md) and [workflows and feature boundaries](WORKFLOWS.md) describe the resulting design.
This record explains how it arrived there, including earlier choices that a maintainer might otherwise mistake for current
requirements. [Rework history](../history/HISTORY.md) holds verification and work-package closeout evidence.

## Original scope and production adoption

**27–30 October.** The reconstructed handover separated ordinary admission, an individual operation, information
disclosure, business facts and delegated administration. It retained finite, useful starter permissions for enabled
participant and own-action workflows and the expected Event coordinator inheritance. Legitimate predecessor behavior
would carry forward through explicit mappings where a finite replacement existed. An early loss-of-access proposal
considered prior interaction even in the absence of a saved contribution. Later commitment and notification decisions
replaced that broad audience. The approved first implementation was dormant TypeORM storage and exact identity.
An added policy hierarchy and root-level permission-revision counters were rejected. A passing report on those
departures carried no design approval. Generic definitions could support future hosts after an explicit binding
decision. Lifecycle management stayed with its existing owner. Concrete permission writes and permanent deletion
stayed with the feature commands and database owners that could apply their own rules. [Handover and original decisions][original] · [October corrections][october]

**8–23 November.** Read-only evaluation, domain operation contracts, and caller wiring were originally separate
increments. Detailed, prepared, batch and SQL results had to agree over the same facts. Preparing a guard or helper
supplied no approval to mount it. On 17 November, operation adoption, atomic creation and Access, links, consequences,
conversion preparation and verification were authorized as distinct work packages. The later CT1 decision selected one
normalized release target and withdrew the interim application and parallel release contracts. Mounted routes, commands,
API schemas, UI and readers use the shared owners together. Legacy runtime writers retire when their normal callers
are adopted. Installed database writes and startup migration remain separate operator decisions. Six provisional Event
allocations retired with their stable positions reserved. [Read and guard scope][read-scope] · [Release adoption][adoption]

## Storage, exact identity and concurrency

**30 October.** New relationships use owner-first compound identities and real foreign keys. Reuse application UUID
and timestamp bases. Separate dormant policy headers retain their IDs until validated conversion. Child acceptance
belongs directly to the current Event association. An existing writer that changes Event A to Event B clears acceptance
in the same transaction, while saving the same Event keeps it. Permanent deletion uses the real feature command and
established cascade. Scheduled orphan cleanup is limited to absent roots and leaves archived resources in place.
Existing transaction owners keep one manager. Where identity is material, lock the Session first when required, then
affected User IDs in numeric order and Guest IDs in UUID order, revalidate actual Profile control, and take the existing
Event and resource locks. Unexpected ownership drift refuses the operation. Creator-only evidence does not acquire
these shared authority locks. The reproduced deadlock was evidence for correcting lock coordination, with automatic
retry and partial success outside the approval. [Original locks and lifecycle decisions][october] · [Comparison and identity coordination][comparison]

**30 October and 5–6 November.** Compare accepted current values under existing locks. The comparison covers whole
responsibility blocks, complete membership or acceptance sets, submitted link metadata, or the Personal cells selected
by the link, as applicable. A conflicting submitted value rejects the whole ordinary Save and the draft can be
reconciled. A value restored before the comparison is judged by its current value. The approved implementation uses
ordinary row tracking and no extra counters or draft mirrors. The initial normalized child-cell shape was superseded by
inline canonical JSON and separate compiled Allow and Deny projections on the same policy row. Full payload, both
vectors and physical encoding identifier are required, including for empty policies. Empty group and Personal policies
remain durable entries. Profile subjects use their required actual foreign key and cascade. Optional attribution keeps
its own lifetime. Link and association selections keep exact binary UTF-8 symbolic keys and finite logical bounds.
Pair IDs are permanent, retired positions stay reserved, and vectors treat an absent suffix as zero. Fixed widths,
renumbering, obsolete collation shortcuts and cross-policy rewrites were rejected. Writers retain actual containment
and capacity checks with their established allocation and insert path. An additional container projection, namespace
proof and retry mechanism were declined. [Exact comparison][comparison] · [Row layout and catalogue amendments][representation]

**6–18 November.** Relational selection uses canonical prepared evidence and a statement per existing read chunk.
Binding and decoding remain behind the database read boundary, including valid numeric forms returned by drivers.
Reuse the supplied manager, use snapshot-local Overview integrity checks, and load complete allowance evidence in the
approved batch attachments. Broader multi-query performance architecture was declined. Eligible ordinary single-resource
results can use bounded RAM, from successful return, over the exact detached Session actor and scope. Equal pending
keys can coalesce within bounded admission. Full detail, protected reads, explicit batches, access assessment and
command admission stay fresh. Writers leave ordinary cache expiry independent, with no global database admission
queue or fallback from incomplete evidence. A foreground browser Session refresh arriving during an active visible
refresh can queue one follow-up. This is scheduling, while the admitted identity continues to come from the current
Session. [Cache and read design][cache] · [Performance scope][performance]

**6–27 November.** Approved UUID work applied to classified actual identifiers. UUID values compare case-insensitively
and use lowercase ASCII storage for MySQL and MariaDB. Opaque provider, token and Session keys retain exact
identity. Known permission resource and supported item selectors follow the UUID representation. Numeric Survey and
Event registration item selectors and opaque or unclassified values stay as recorded. Browser-local Packing marks
account for equivalent spellings without creating server state. An initial ORM-generated creation path gave way to
the shared explicit ID generator on the existing insert path and ordinary duplicate protection. Runtime comparison
and allocation stay with those owners. The original operator backup and manifest-assisted transition gave way to the
frozen native migration and controlled resume described below. [UUID persistence and creation][uuid] · [Native UUID recovery][uuid-recovery]

## Private management, link claiming and consequences

**8 and 18 November.** Event inheritance retains the ordinary registration rule for broad inputs. The specific
mandatory positive Read Event connections and Manage Event connections Uses may reach an identified nonregistrant
through an applicable positive Event grant. Local Deny cannot erase that floor. Its scope ends at qualified
connection operations and information. Group, Personal and owner inputs still take their own positions and no
independent protected field becomes visible through the floor. [Connection exception and its review][connection]

**30 October and 18 November.** An earlier link model considered current issuer authority on receipt. The adopted
model checks issuance authority when issuing. Subsequent issuer deletion, loss of authority or absence does not
invalidate an otherwise usable offer. Transferable tokens support the ordinary receiving identity path. Confirmation
uses a one-use marker from the receiving Session and requires current expiry, use budget, recipient and selected
policy values under the applicable locks. A successful no-op still renews the marker, while only a committed new
Allow consumes a use. Explicit Deny survives and ordinary policy owns the accepted Allow. The UI can acknowledge the
acceptance to the actual recipient. The design rejected a per-recipient ledger, automatic refund, and further issuer
reauthorization during receipt. Event-native deadline links retain issuance authority, direct expiry and usability
checks, and business rules. [Issuance and claim decisions][claim] · [Deadline-link and acceptance follow-ups][registration]

**18–19 November.** Material confirmations use actual qualified before and after evidence. A changed linked Event
invalidates association confirmation even when it would show equivalent qualified effects. Incidental attendance
alone does not. A named Personal edit evaluates the selected Profile's effective access and checks for surviving
independent rights. Fixed audiences receive an informational explanation in a mixed draft, including audiences other
than Everyone. Group and association actions retain their own qualified review. A person may exercise an admitted
independent source action before the outer operation, then request a fresh assessment. A remote or otherwise
unactionable commitment stays recorded and cannot veto an otherwise authorized change. Inaccessible Finance detail
does not independently block an admitted organizer removal. Destructive deletion uses its own warning. Transfer
keeps the same Profile and evaluates the actual receiving Session and fresh qualified effects during confirmation.
A departed controller's audience is never carried into the receiving report. The all-subject lock proposal was
declined. Existing locks protect identity changes and the protected comparison. Detaching control preserves the
Profile, including its existing ownership and relationships. [Qualified review and transfer][consequences] · [Audience and Personal changes][audiences]

**18–19 November.** Initial in-app notices were proposed as default-off, finite and configurable. A 10,080-minute
default was then approved for that design. Broader notice discovery contemplated continuing commitments affected by
indirect changes. The adopted replacement has two independent parts. After an actual committed named Personal cell
change, notify the affected Profile through existing mail with the acting Profile and change time. After conclusive
ordinary entry denial, guide a viewer with a current, saved, retained own commitment to the available information
and actual owner referral. This uses no previous-read tracking, generic notice store or audience discovery on Save.
General, Group and association changes can affect commitments without issuing Personal-change mail. A preview,
unchanged selection, rollback, or empty policy/header change carries no notification. A missing mail address or
delivery failure leaves the saved commitment and organizer controls intact. The referral names the owner without
private contact data or a new grant. [In-app proposal and revised scope][consequences] · [Replacement design][notice]

## Event, host treatment and presentation

**18–24 November.** The private provisional Event starter proposal and the larger optional initializer were
superseded. Registration starts with Profile ordinary Read and own contribution, Everyone description Read, and
Participant attached-card display. Casual uses Profile on the selected attendee and card outputs. New tools
linked at creation can grant the finite optional selection of common Uses and the host-specific own contribution
or Activity Export. An attendance-required Event uses Participant ordinary Read on the new tool. Other new linked-tool creations
use Profile ordinary Read. A later attachment preserves all local settings and applies the actual new association.
The v054 selection covers the current Event workflows only. Applications, holds, messaging, collective ending,
new capacity previews, attendance redesign, and independent Finance policy remain separate. [Event and starter selections][event] · [Removed provisional catalogue][adoption]

**19–24 November.** For current Event operations, ordinary Read and Coordination delimit organizer contexts.
Registration information and own-record information keep their separate checks. Date correction needs Attendance
Read, whole registration removal needs Participants or Attendance Read, and self-registration needs Self and its
native prerequisites. Deadline-link administration can show compatibility fields for a stored inactive token,
with Copy exposed only during actual usability. A displayed remaining budget does not supply validity. Overbooking
is a finite declaration, with application of ordinary capacity still required in current workflows. Temporary
organizer Finance originally included Coordination and was narrowed to ordinary Event Read and Configure Event.
Participant Finance needs ordinary Event Read and an active registration for the controlled Profile. Own proof
remains independently scoped. Current Event contribution inspection checks ordinary Read, Coordination, the selected
registration and each admitted output. Authenticate a stored Session when present. Configure Event independently
qualifies the Finance portions. Participant cards omit Duplicate and Delete for every viewer. Independently qualified
organizer actions stay in the organizer list. Activity's assignment cutoff closes ordinary Take and Leave for all
viewers. Management retains its independent rules. [Event and Finance amendments][finance] · [Event inspection and card decisions][inspection]

**23–28 November.** A conclusive ordinary Read denial for an anonymous visitor can open the shared Login/Guest
path. Public Everyone admission, absent resources and unavailable evidence retain different outcomes. Shared Access
initially had independent admission, with ordinary Read added as a prerequisite on 26 November. Access presets
use shared capability wording and only actually supported, disclosed feature options. Editor choices limit what
can be touched, without discarding other persisted values or existing drafts. Qualified actions can show known
independent prerequisites. Duplicate retains full-account destination ownership checks. An isolated Overview Access
entry retired. My commitments was initially collapsed, then the 28 November amendment made it open by default.
Group a linked commitment under its Event only when both independently qualify. The direct Event shortcut stays
deferred. Access inspection opens to all admitted actions, and Profile disambiguation can use the short identifier
for an already admitted identity. Novice settings and link controls use ordinary labels. Settings departure follows
the existing pending-change guard. Closeout adopted a maintainable desktop heading presentation and shorter German
Finance wording. The exact pending-title skeleton height and waiting arrangement were declined. [Admission and editor choices][presentation] · [Overview and closeout decisions][overview]

**26–28 November.** Shared Delete superseded the earlier protected-owner deletion gate for the approved normalized
hosts. Eligible viewers, including viewers with applicable Everyone configuration, still need ordinary Read and
the shared Delete grant. A blanket controlled-Profile rule for Delete was declined. Each child subject to a linked
cascade needs independent ordinary Read and its own local Delete decision. Explicit ordinary Event inheritance
and an eligible generic link may include Delete. New selections start at Inherit. Independently protected-owner
operations keep their owner gate, and other feature commands retain identity, relationship and lifecycle conditions.
The later Overview ownership decision gave Overview a dedicated database service and GET adapter, with the API
route and feature command splitting private visibility. It preserved the existing admission, query, locking and
response contracts. [Access, Delete and alternate actor decision][deletion] · [Overview ownership amendment](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md#overview-ownership-amendment-2026-11-28)

### Recovered manual presets and earlier Event draft decisions

The recorded approvals cover SC02, GC03, BP01–BP05 and BU01–BU03. The original later request packets are unavailable.
The repository reconstruction supports the following detailed interpretation at that evidential limit. These are
manual actions for supported, disclosed pairs. The declared presets change only Use to Allow and preserve other
cells. A fixed preset does not shrink to match a partial manager's current authority. The whole Save revalidates
every submitted change with current authority and comparison evidence. [Recovered preset and bulk scope][manual]

| Choice | Recovered scope |
|---|---|
| BP01 Basic reading | Ordinary Read and Read general description. Activity adds Read shared-text fields. |
| BP02 Self-contribution | BP01 plus Packing or Drivers self-contribution, or Activity Manage own assignments. |
| BP03 Own-item authoring | BP01 plus Add items and Manage own items. |
| BP04 Assignment coordination | BP01 plus local Read participants and shared Manage others' assignments. |
| BP05 Retirement | Remove Full Edit, Full Item, Full Manage, Full Data, Full Access, Admin and Default Entity from manual choices, preserving stored grants and creation defaults. |

BU01 offers direct Use Allow, Deny and Inherit. BU02 offers those values for one deliberately selected responsibility
from Share, Appoint and Pass. BU03 applies the chosen value to the currently editable cells of one local audience,
Personal or Group policy for that responsibility. The editor identifies editable and excluded scope. Collapsing a
section does not alter scope, and a qualified manager can still inspect locked values. [Recovered preset and bulk scope][manual]

The earlier Event-specific R3–R9 decisions belong to Event. Editable built-in starting configurations and the guided
and complete settings views use one draft. Reversible navigation preserves unfinished and unusual choices. A guided
completion has a final overview and explicit confirmation. After customization, Reset or Compare uses the current draft,
including unsaved edits. Compare places New / Use new on the left and Current / Retain on the right, with Retain
initially selected for each difference. Either path returns an editable unsaved draft. Cancellation keeps the current
draft. Reset preserves title, description, location and header-image content in both new and existing drafts,
including unsaved descriptive changes. Event timing and behavior remain within its defined reset scope. Normal Settings
owns validation, consequence review and atomic Save. Built-in configurations do not select unspecified Event
values or automatically reconfigure existing linked tools. [Recovered Event draft choices][manual]

### Standalone Activity design transferred to Activity

The maintainer approved ST01–ST04 and assigned them to a separate Activity feature. These handoff constraints preserve
the boundary with shared permissions. [Recovered transfer decisions][activity-transfer]

- **ST01.** The existing Rules & auto-assign workspace can serve an existing or new standalone plan under the
  assignment-management permission and independently admitted information. The live schedule workspace uses the
  existing full review submission and Apply. Free mode, incomplete saved requirements, capacity, named-role and
  overlap constraints still limit generation or Apply through their existing validations. Existing backend save-only
  support did not authorize a new browser action.
- **ST02.** The standalone candidate is a Guest or full-account Profile with a current saved assignment in that plan.
  Use this one population for the picker and projection, generation, stale warnings, complete active review validation
  and persistence, and locked Apply. Owning the plan, holding a grant/group membership or having an offer, header,
  override or suggestion supplies no assignment. An empty plan has no candidates. An existing independently qualified
  assignment establishes the first commitment, without a new roster, search or invitation. Apply uses the committed
  pre-change population so a valid UNASSIGN or REASSIGN can remove or move the final assignment. Revalidate every
  active pending and approved row, including unchanged rows. An ineligible row must be resolved through existing review
  controls before saving/applying. Existing fulfilled work, generated rejection history and applied history retain
  their existing reconciliation. Manual removals and reciprocal manual swaps follow their existing handling. Old rows
  enroll nobody and do not trigger a blanket purge. Linked recommendation population follows its own Event rule.
- **ST03.** The five nonpersonal inputs are assignment mode (Free or Required), the general count and rounding
  used to build the stay-duration table, saved nonnegative whole-number counts for each duration from one through
  plan length in Required mode, and exact counts for existing roles. A missing arrival/departure uses the full plan
  window. Required resolves personal override, then applicable role count, then the saved stay row with no second
  rounding. Zero is valid, and new plans keep Free. Preserve binding deadline, external assignees, overfill, arrival-day evening and
  departure-day morning values outside this form. Reject unauthorized submitted changes as a whole and leave
  committed assignments intact. Role creation and offered-role configuration are independent.
- **ST04.** Standalone personal overrides target actual current committed local assignees. The held write verifies
  eligibility, existing row ownership, unique person/role targets, valid plan roles and nonnegative integer counts
  including zero. Omitting a currently editable saved row removes it under existing rules. Omitting a hidden,
  noneditable or former-target row preserves it. A new or changed row for a former target refuses. A returning actual
  assignment can make an applicable retained override effective again. An override cannot enroll a candidate.
  Linked overrides require the narrower Event registration basis. The override workflow does not depend on the
  recommendation workspace.

## Predecessor conversion and native migration

**19–25 November.** Earlier Public and broad Guest inputs map to Profile, with Everyone at Inherit. Configure Event
requires the approved complete same-row metadata, capacity and registration-requirements bundle. A partial bundle,
even if assembled from separate rows, grants no Configure. Standalone header and archive rights use their own
mappings. Event Manage Registrations produces Coordination, and Event Access Registration produces Self at
its original source. Event Admin alone supplies no organizer entry.
Temporary organizer Finance follows independently converted Event Read and Configure. CV4 approved an individually
confirmed loss of organizer Finance Read under that interim rule and preserved independently qualifying Read and
nonfinancial grants. Finance commands keep their own comparison. CV5 separately addressed organizer entry from
old Admin alone. Preserve qualifying local Participant behavior and existing selected acceptance. A conversion
that would newly inherit a conflicting Event-side right leaves the proposed acceptance
unset. Verified orphan removal permits only rows from the two old stores whose supported resource is proved absent
with competing writers stopped. Unknown roots or item identities, broken relationships and ambiguity refuse.
The original retention decision for actual item-only permissions was superseded by verified retirement for same-parent
live item policies. Record conversion dispositions and keep the real items, ownership and assignments. No item
permission is promoted into whole-resource authority or generalized to new item-policy storage. [Mapping and orphan decisions][mapping] · [Live item retirement][retirement]

The original recovered finite root map below records how the concept split broad legacy rights. Each target is a
separate Use at that same resource and actual mapped audience or named Profile. Old Authenticated maps to Full
account. Actual owner, participant and audience membership remain live relationships. The map never derives
ordinary Read from a bypass, prior payload, item ownership or visible page. Targeted existing-root initialization
separately preserves selected Profile own-item, own-offer/slot management and description or shared-text reading
without opening the root. The actual installed conversion uses the final rules and frozen inputs owned by its
migration entry. [Recovered source map][root-map] · [Current operator contract](../../../DATABASE.md)

| Predecessor root source | Recovered target scope |
|---|---|
| Packing or Drivers View | Ordinary Read, own contribution and local participant Read. |
| Activity View | Ordinary Read, Manage own assignments and editing existing shared-text content. |
| Activity or Event Participants | Local participant Read, plus Event attendance, contacts and dietary information on Event. |
| Activity Manage Requirements | Shared-text structure and participation-requirements management independently. |
| Activity Manage Assignments | Common management of others, including recommendations, plus Create plan roles and Configure offered slot roles. |
| Packing or Drivers Manage Assignments | Common management of others in its actual saved-assignment or passenger-removal scope. |
| Packing Item Edit | Item title, description, capacity, collection order and needed-by-everyone. |
| Drivers Item Edit | Offer title, description, capacity and collection order. |
| Activity Item Edit | Slot title, description, capacity, collection order, times and offered-role configuration. |
| Narrow Item Description or supported Activity Item Metadata | Item description or Activity slot times, respectively. |
| Supported root Item Add or Item Delete | Add items or Remove items at the containing root. |
| Root Title or Description | The corresponding root edit. |
| Root Metadata | Header image and archival where supported, plus Activity whole-plan dates. Event Configure follows the complete same-row bundle described above. |
| Supported Duplicate or Activity/Event Export | The existing action with independent source information and destination or output checks. |
| Actual permission management | The approved finite applicable Share, Appoint and Pass cells without an implied Use, Read or future wildcard. |

The early same-item mappings contemplated title, description, capacity, type-specific metadata, Activity assignment
management and removal at those exact items. They never implied promotion to the root. PC01 rejected that item
policy design. R12 later replaced M7's retention choice for the proved live-item rows. The earlier composite P04
remains recorded as Revision requested with selected approved subparts, and P18 remains unresolved as a whole.
The recovery records their status without implying authority beyond the finite decisions above. [Item proposals and status][root-map]

**24–27 November.** Controlled conversion refusal preserves genuine prior migration success facts. An initial
startup proposal was deferred. An in-place TypeORM candidate and a separate operator conversion step then gave
way to one standard native TypeORM sequence for supported MySQL and MariaDB. No parallel schema history,
application runtime for the predecessor or permanent extra evidence store is needed. A completed post-Guest baseline
is the direct upgrade floor. An earlier install with partially manual Guest exclusion remains outside this sequence.
Fresh setup and the supported installed ledger share the later entries. Frozen per-entry helpers preserve the
recorded schema and input layout. An existing ordered Activity recommendation shape and enforced role limits
are substantive. Incidental column placement, listing order and layout-only differences do not justify a DDL pass.
The first admission checks the needed InnoDB and trigger capability for Activity limits. Application checks and
the native trigger both preserve the role constraint. [Startup and refusal amendments][startup] · [Native baseline and helpers][native]

**26–27 November.** A fresh interruption can resume only from a certain empty prefix with the expected table
shapes and any present trigger already matching. Live forward UUID continuation verifies the frozen predecessor
layout and classifies current persisted state. Complete consistent work can be recognized, while mixed or ambiguous
evidence refuses. Predecessor source data and established native records drive recovery. Native reversal restores
representable current data and uses live reverse inputs. Finishing an interrupted fresh baseline reversal requires the
sole native record and no remaining application objects. New-only evidence, including proof fields unavailable in
the earlier representation, has approved loss on reversal. Required external archives, extra stores and
operator-created manifests were rejected for native reversal. Backups, service resumption and deployment approval
are operational procedures independent of native down. Startup automation remains deferred. [Baseline interruption and UUID continuation][uuid-recovery] · [Reversal and approval boundary][reversal] · [Operator contract](../../../DATABASE.md)

[original]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/HANDOVER_AUDIT.md#L55-L181
[october]: https://github.com/JulianiusM/Surveyor/blob/b96741a09a4845d49c283b63a138ccf66ac8818c/docs/permission-rework/AUTHORIZATION.md#L536-L800
[read-scope]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1374-L1399
[adoption]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L692-L764
[comparison]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1511-L1565
[representation]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1419-L1510
[cache]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1467-L1485
[performance]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1042-L1148
[uuid]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1242-L1302
[uuid-recovery]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L139-L163
[connection]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1374-L1399
[claim]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1062-L1091
[registration]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L559-L588
[consequences]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L993-L1041
[audiences]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L951-L980
[notice]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L862-L905
[event]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L924-L950
[finance]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L724-L749
[inspection]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L123-L155
[presentation]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L597-L691
[overview]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L20-L122
[deletion]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L410-L448
[manual]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L810-L835
[activity-transfer]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L745-L792
[mapping]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L765-L861
[root-map]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L606-L659
[retirement]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L500-L521
[startup]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L657-L682
[native]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L273-L316
[reversal]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L218-L240
