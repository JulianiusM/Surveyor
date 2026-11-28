# Permission workflows and feature boundaries
<!--
documentation-metadata
audience: permission maintainers; feature designers; security reviewers
owner: permission-system maintainers
status: current
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: recovered workflow invariants and effective amendments, tied to current catalogue and deployment owners
source-anchors: docs/PERMISSIONS_REFERENCE.md; docs/UPGRADING.md; src/backend/modules/permissions/; src/backend/modules/invoice/authority.ts; src/backend/routes/api/v1/access.ts; src/backend/migrations/; contracts/api/v1/permission-links.yaml
next-review: permission-workflow-host-or-conversion-amendment
-->

## Entry, information and action

Ordinary entry requires ordinary Read for the exact resource. An identified visitor is evaluated with their actual actor and
applicable sources. An anonymous visitor with a conclusive ordinary Read denial can take the shared identity path. Unavailable
source evidence and a missing resource still produce distinct outcomes. Event registration and deadline-link context retain their
independent native rules. An applicable Everyone grant can admit a signed-out reader. [Original Read design][entry] · [Shared entry and adoption][cutover]

An admitted context comes before protected information, and each operation additionally checks its own authority and business
facts. Rules distinguish ordinary entry, a qualified administrative context and surviving own-record reading. Disclosure applies
before response construction, including previews, search, counts, pagination, forms, exports and Duplicate. Complete internal
source facts still drive canonical occupancy, totals, eligibility and business calculation. Expose only the qualified subset.
Event attendance, contacts and dietary outputs carry the contextual identities needed for that output, without opening an
unrelated directory or exposing the same data through another context. [Original information and Activity rules][information]

The three Event information outputs are distinct. Attendance includes saved arrival and departure and permitted date
totals. Contacts includes available account or guest email in its existing Event and Invoice contexts. Dietary includes
complete saved choices, allergy/comments and existing food summaries. Each carries the names necessary for its own output.
In Activity, a permitted Event attendance field can enrich an independently visible local row without supplying an Event
page admission or adding a person to the local roster. An eligible roster can disclose the approved omitted-participant
count. Count distinct Profiles in that exact scope after admitted own, owner and counterpart rows. Hidden identities
and their searchable values stay outside the response. A permitted workload result may explain required, assigned
and remaining counts and their source labels, while private calculation inputs stay with the feature. [Information and workload scope][information-fields]

## Access and reviewed settings

Shared Settings admits General, Linked event, Access and Actions separately. Access requires ordinary Read and its own manager
qualification. A qualified manager sees applicable local explicit settings and accurate effective results even when some values
cannot be edited. Protected source attribution, roster membership and link secrets retain separate checks. Personal headers
include empty, guest and Deny-only entries, with minimal identity data. A Group summary may report its true distinct direct-member
count, while roster disclosure and group mutations have their own requirements. [Original inspection and Group design][inspection] · [Ordinary Read amendment][access-read]

Ordinary Read plus protected ownership or one applicable effective Share, Appoint or Pass qualifies inspection.
Corresponding business Use is unnecessary for inspection. Personal header changes and even empty Group maintenance
require protected ownership or a positive effective Use and management responsibility on the same capability.
Group maintenance and full roster disclosure additionally qualify every carried explicit cell. This includes Deny,
delegation and masked decisions. A command that combines Group maintenance with policy edits checks both the
current and proposed carried decisions. A policy-only edit checks authority for its actual submitted deltas.

A local policy is edited one admitted Audience, Group or Personal subject at a time. The shared editor stages values and enabled
presets into the same draft. Presentation detail and wording leave staged values, stable identities and actual authorization
intact. Current authority and the relevant comparison evidence are rechecked in the command transaction. Missing action authority
omits its control. An authorized action with a currently unmet business prerequisite can appear disabled with an explanation.
Event retains its applicable catalogue in the editor. Activity, Packing and Drivers use their approved host-qualified choices.
[Preset design][presets] · [Presentation choices][settings] · [Access contract](../../../../contracts/api/v1/access.yaml)

Evaluate human access-changing operations from actual before and proposed facts. Fixed general audience edits explain possible
effects without enumerating affected people. Named Personal changes assess exact effective results for the selected Profile, including
rights that survive through independent sources. Group and association changes retain their own qualified review. Independent source
actions may be separately confirmed and committed before the outer operation. Refresh the assessment afterward. A remaining or
locked commitment does not veto an otherwise valid outer change. Protected identities, hidden resource counts and organizer contact
data stay scoped to the real viewer. [Original contribution and consequence review][review] · [Audience and Personal disposition][notices]

Run the complete assessment for the operation. A report's disclosure coverage depends on its possible scope and
the viewer's authority, regardless of whether hidden consequences exist. A fully qualified report can say there is
no effect. An empty report with limited coverage remains a limited result. During an Event review, lock actual
dependent children in the common order before downstream source owners take their locks and refuse stale associations. Organizer
removal of an already confirmed registration can proceed when only inaccessible Finance detail changes. Present
the independent warning about dependent deletion and retain the actual target and transaction checks.
[Scope and cascade decisions][review-coverage]

After an actual named Personal cell change commits, existing mail delivery can notify the recipient with acting Profile and
change time. Preview, rollback, unchanged values, empty headers and general-only changes do not issue that email. If the actual
controlled Profile has a saved commitment on an ordinarily unreadable resource, the shared entry can guide that Profile to its
existing retained information and owner referral. This replaces proposed prior-read tracking, a generalized notice store and
the earlier audience-wide notice workflow. [Personal change and notice replacement][notices]

## Generic links and native deadline links

A generic Permission Link is a transferable offer for fixed eligible pairs. A new offer starts with one use and no claim expiry.
An authorized manager can set a different finite or unlimited budget, set expiry, or discontinue the offer. Management and
token delivery need current authority for every selected pair and apply before pagination. The limited hidden-link aggregate
discloses only the approved total. Creation or possession supplies no permanent management authority.

The recipient confirms in the original receiving Session with its one-use marker after identity and current offer checks.
An initial-access recipient can redeem an eligible offer without already holding the offered Use. For selected Personal
cells, Inherit can become Allow, existing Allow stays, and explicit Deny is preserved. Explain the skipped capability
and responsibility to the recipient and direct them to the coordinator. A successful
committed confirmation rotates the marker even when the policy is unchanged. It consumes one finite use only if it creates
at least one new Allow. Confirmation, cell update, and use accounting share a transaction. Issuance checks the issuer's
current authority. Discontinuing the offer affects future claims. Accepted Personal Allows continue under ordinary policy
rules, with no issuer dependency, automatic refunds or per-recipient claim ledger. Event-native registration and deadline
links keep their separate business and expiry checks. [Original link rules][links] · [Shared claim clarification][claim] · [Permission link API](../../../../contracts/api/v1/permission-links.yaml)

## Creation, connections and host operations

Creation and Duplicate build one new resource with its finite host starter and deliberate policy adjustments in the same guarded
operation. Duplicate separately checks source reads, ordinary authority and a full account with a Profile that can own the new
resource. It uses destination defaults and selected draft inputs, without copying source grants, personal settings, Groups, links,
participants or archival state. Only independently readable source fields enter the draft. New Event-linked Packing, Drivers
or Activity can use their finite optional Use starter. A later link or replacement does not reset the child's local values or
silently reinstate an ended acceptance. [Original starter and conversion chapters][host-model] · [Creation and inheritance recipes](../../../../src/backend/modules/permissions/catalogue/defaults.ts)

### Finite starter values

The table records the deliberate local Use Allows. The other cells in each finite recipe start at Inherit, including
the selected Share, Appoint and Pass cells. Later catalogue additions need their own selection. The initial draft can
be changed by an authorized creator, with explicit entries preserved through validation and saved with the resource.
Previously saved resources keep their own policies. [Recovered starter matrix][starters]

| Creation scope | Everyone Use Allow | Profile Use Allow | Participant Use Allow |
|---|---|---|---|
| Packing | Read general description | Ordinary Read, Read participants, Contribute for oneself, Manage own items | |
| Drivers | Read general description | Ordinary Read, Read participants, Contribute for oneself, Add offers, Manage own items, Manage assignments for own offers | |
| Activity | Read general description | Ordinary Read, Manage own items, Read shared-text fields, edit existing shared-text content, Manage own assignments, Manage assignments for own slots | |
| Event Registration | Read description | Ordinary Read, own contribution | Read attached cards |
| Event Casual | Read description | Ordinary Read, own contribution, Read participants, Read attached cards | |

For Packing, Drivers and Activity, deliberate Use Inherit covers the applicable root title, description and header
edits, archival, Duplicate, common management of other people's assignments, general item title, description and
removal, and each host's collection ordering and capacity edits. It also covers Add items for Packing and Activity,
Packing needed-by-everyone, and Activity Read participants, export, whole-plan dates, slot times, offered-role
configuration, role creation, shared-text structure, and requirements management. The general header and both Event
connection cells start at Inherit where supported. The two mandatory positive Event connection inputs remain
independent of local starters. The recovered existing-Event description initialization selected one-time Profile
Allow with Everyone at Inherit and remains separate from these new Event starters. [Recovered starter matrix][starters]

The optional new Event-tool acceptance covers Use for ordinary Read, general-description Read, participant Read,
management of others' assignments, root title, description and header edits, archival, and Duplicate. It adds
Packing or Drivers self-contribution, or Activity schedule export. Where attendance is required, the new child's
local ordinary Read starter uses Participant in place of Profile. A genuine later attachment or Event replacement
preserves the established local policy. [New Event-tool acceptance][new-event-tools]

Connection Read supplies the deliberately bounded child title, kind, current Event relationship and owner referral. Independent
child and destination connection rights qualify an attachment or move. Unlink can proceed through an authorized child or the
matching authorized Event relationship. Ordinary linked content requires its own Read. Event attendee cards also require the
Event card-display authority, while organizer inspection and commands stay in their corresponding contexts. Participant cards
offer ordinary entry and exclude administrative actions. The organizer list retains independently qualified Duplicate, Delete and
unlink, including the reviewed unlink consequence. [Connection and attachment matrix][connections] · [Organizer and participant choices][views]

| Host | Design boundaries that affect shared adoption |
|---|---|
| Packing | Taking a personal assignment, editing an owned item and changing the shared Everyone-needed flag have separate checks. The shared flag has no creator shortcut. Browser-local packing marks do not establish a saved commitment. |
| Drivers | A driver's owned offer and a passenger's assignment are separate relationships. The offer owner can see their own passengers in the qualified context. A passenger does not receive the full roster. |
| Activity | Taking or leaving one's own assignment uses ordinary Read, the finite assignment operation, current identity, containment and business checks. Event registration is a policy fact, without a second blanket self-assignment gate. Shared-text read, text structure, content edit, role creation, offered-role configuration, assignment management and requirements have distinct scopes. Recommendation loading, generation, review and Apply share the assignment-management boundary and separate requirements guards. Linked-plan recommendation population uses actual registrants plus committed local assignees. Standalone recommendations keep the transferred assignment-based population and workload rules. |
| Event | The Registration starter grants Profile ordinary Read and own contribution, Everyone description Read, and Participant attached-card display. The Casual starter retains its selected finite differences for its separate Event mode. Capacity, deadline links, existing registration changes and scoped organizer workflows retain their actual business rules. Overbooking remains a catalogue choice with no capacity bypass for current registration. Decisions on future applications, holds, deliberate messages and collective ending remain with the separate Event design. |
| Finance | Organizer Finance uses the interim ordinary Event Read and Configure Event gate. Participant Finance requires ordinary Event Read, current controlled Profile and active registration. Own-proof and retained records have independently scoped checks. Existing calculations, recorded obligations, proof lifetimes and notices remain source-owned. |
| Survey | Native ownership, invitations, voting and results remain separate. A shared identity, page layout, capability registry or generic future connection rule does not add the general Access workflow or an Event association. |

An identified Profile receives the same missing response for an absent proof and an explicitly unauthorized
foreign proof. Independently qualified owner and organizer retrieval retain their existing paths, and operational
failures keep their separate outcomes. This prevents proof existence from being disclosed through a denied request.
[Proof response decision][proof-response]

The approved normalized Delete operation uses ordinary Read and configured Delete for any eligible viewer, including an applicable
Everyone grant. Each linked child that would be deleted needs its own current ordinary Read and independently evaluated local Delete
under the existing locks.
Explicit ordinary Event inheritance and eligible generic link grants can include Delete, while new Delete selections start at Inherit.
Other commands keep the actor and relationship prerequisites that their business effects require. [Feature chapters][host-model] · [Event adoption and Finance][event-finance] · [Delete qualification and follow-up][delete]

## Retained commitments and placement

The shared contribution view loads current saved source relationships. Exact current Profile control and a supported own relationship
can retain limited read-only context after ordinary Read is lost. The ordinary Open action, extra information and existing source
commands keep their own admission. A coordinator acts as themselves and cannot borrow the selected person's own-record basis.
Deletion removes a vanished source from the view. The summary records neither commitments nor new grants.

Own context includes the actual Packing assignment and item, a Drivers offer or passenger relationship, Activity slot and assigned
roles, Event logistics and saved own registration details, or the scoped actual invoice, share or settlement outcome. Event registration
inspection independently checks Event ordinary Read, Coordination, selected registration visibility and applicable record information. A
stored Session is rechecked when present. Finance-related details require the existing Configure Event check. An Event filter limits
eligible sources without extending admission. [Original retained fields and review rules][review] · [Event inspection amendment][inspection-event]

Overview opens to My commitments with bounded search, filters and pagination. Group by an independently admitted Event when both it
and the linked entity qualify in the current participation placement. Preserve other entities as their own groups. The separate Overview
Access shortcut retired. Access remains discoverable through an ordinary admitted resource card and Settings. Access-check results
open to all admitted actions together. A new Event shortcut to the Event-filtered view belongs to the deferred Event redesign.
[Closeout presentation and grouping][overview]

## Conversion and release boundary

Convert real predecessor records from their actual resource and subject with approved mappings. Legacy Public and broad Guest map to
Profile, while Everyone starts at Inherit. Merge mapped positive inputs without overwriting one preserved source with another. The
complete Configure Event bundle must exist on one predecessor row. Event Admin alone supplies no organizer entry through conversion.
Preserve exact associated identities, qualifying local Participant settings and the mandatory connection floor. Apply only the approved
finite optional mappings. Invalid or ambiguous evidence fails rather than receiving an invented fallback. After verified lookup the
bounded orphan exception permits retiring rows for absent objects. The later live-item exception retires legacy permission rows for
qualified Packing items, Drivers items and Activity slots while preserving business records. It supplies neither generic item policy nor
parent promotion. [Source-specific conversion][conversion] · [Verified live item retirement][live-items]

The single native TypeORM sequence starts from an empty installation or the supported post-Guest completed baseline according to the
applicable path. The installed path preserves genuine migration history and proves actual supported state before proceeding. Migration
entries own their frozen private inputs. Reusable mechanics remain in the shared migration utilities. Preserve representable data in
native reversal and keep startup migration automation deferred. Installed writes, service resumption on a previous release, and operator
backup restoration have separate procedures and authority. [Native sequence and reversal][migration] · [Database guide](../../../DATABASE.md) · [Upgrade guide](../../../UPGRADING.md)

[entry]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L124-L147
[cutover]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L683-L723
[information]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L711-L793
[information-fields]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L712-L731
[inspection]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L183-L216
[access-read]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L410-L425
[settings]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L597-L642
[presets]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L810-L835
[review]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L357-L405
[notices]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L838-L969
[links]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L217-L275
[claim]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1062-L1091
[host-model]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L458-L835
[starters]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L548-L602
[new-event-tools]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L906-L950
[connections]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L661-L700
[views]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L117-L130
[event-finance]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L701-L764
[delete]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L170-L182
[inspection-event]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L139-L155
[overview]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L62-L122
[conversion]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L765-L810
[live-items]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L500-L521
[migration]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L218-L316
[review-coverage]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L998-L1007
[proof-response]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L741-L742
