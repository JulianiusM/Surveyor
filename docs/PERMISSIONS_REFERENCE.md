# Permission System Reference
<!--
documentation-metadata
audience: maintainers; security reviewers; advanced documentation contributors
owner: permission-system maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-05-d00
verification-scope: mounted release-source admission, normalized resolution, localized permission presentation, Survey, temporary Finance and predecessor conversion reference
source-anchors: contracts/api/v1/access.yaml; contracts/api/v1/permission-links.yaml; src/backend/modules/permissions/; src/backend/controller/entity/; src/frontend/components/entity/PermissionAccessEditor.vue; src/backend/modules/archive/lifecycle.ts; src/backend/modules/invoice/authority.ts; src/backend/middleware/guestFlowFactory.ts; src/common/localization/permissionLabels.ts; scripts/generate-locales.mjs; docs/features/permissions/history/HISTORY.md
next-review: permission-semantics-or-generated-reference-change
-->

This reference describes the current release source for Events, Packing lists, Drivers lists and Activity plans. It covers root permissions and the operation checks on their registrations, items and slots. The [user guide](user-guide/en/PERMISSIONS.md) covers common workflows.

For the design rationale and its dated amendments, see the [permission concept](features/permissions/concept/README.md).

**Surveys** retain their own invitation, participation, results and ownership rules. They have no general Access editor or Event association. Shared guest entry and settings layout leave those rules with the Survey controllers and service. See [Survey creation permissions](decisions/DEC-005-SURVEY-CREATION-PERMISSIONS.md) and [Survey combination authorization](decisions/DEC-001-SURVEY-COMBINATION-AUTHORIZATION.md).

## Authoritative model

The [catalogue](../src/backend/modules/permissions/catalogue/catalogue.ts) declares stable capability identities and applicable responsibility pairs for each resource type. Every policy cell has one value: **Inherit**, **Allow** or **Deny**. Inherit leaves that cell without an explicit local decision. Unresolved effective authority denies. Storage, evaluation and operation admission share the catalogue, while business prerequisites still belong to their feature operations.

### Capability wording

The common locale generator derives the name and description keys from the normalized catalogue. Each supported
language supplies both defaults. The catalogue can select a feature override for either field. Settings, creation,
inheritance, links, and consequence reviews use the same lookup. A review whose resource type is undisclosed uses
the default wording. The existing API label and help fields use the English fallback. Editors resolve the active
interface language from the wire identities. The display lookup has no role in evaluating permissions or selecting
policy cells.

Activity, Packing and Drivers editors show their own capabilities and shared capabilities used by that feature.
The Event editor keeps its full applicable catalogue, including Overbooking. Finance keeps its current presentation.
Complete stored choices remain available to reconciliation, existing link offers and consequence reviews.

### Action availability

An unavailable action has no control. An available action with a current unmet prerequisite can appear disabled
with an explanation, such as a public plan whose assignment action requires an active Profile. An editable control
can also be temporarily disabled while a write or deliberate draft review is pending. Readable values, commitments
and retained local drafts have their own presentation.

For Activity, Packing and Drivers, ordinary cards in Overview's **Administrable entities** collection use the
same Duplicate qualification as Settings. A granted guest gets the full-account explanation. Participation and
Source-copy reads and destination creation retain separate admission.

| Responsibility | Meaning |
|---|---|
| Use | Exercise the capability in its admitted context. |
| Share | Change another subject’s Use of that capability. |
| Appoint | Change another subject’s Share of that capability. |
| Pass | Change another subject’s Appoint or Pass of that capability. |

For a delegated cell change, the actor must effectively hold both Use on that capability and the management responsibility declared for the changed cell. The resource owner's protected authority follows the actual owner identity.

### Audience predicates

| Source | Qualification |
|---|---|
| Everyone | Applies without a controlled Profile. It also applies to identified readers. |
| Profile | A current controlled Profile, whether full account or guest. |
| Full account / Guest | The matching kind of the current controlled Profile. |
| Participant | A current participation fact for the resource, supplied by its feature owner. |
| Group | Current direct membership in the selected policy Group. |
| Personal | The exact controlled Profile selected by the policy. |

Resolution proceeds from Everyone through Profile, the matching account branch, Participant, Group and Personal. A more specific explicit decision wins. At a tied decision position, Deny wins. Actual resource ownership is protected. For a linked child, eligible Event winners occupy their defined position before the matching local position. Optional inheritance needs acceptance of that exact pair, and broad Event winners require current Event participation. A mandatory connection Allow is separate from optional acceptance and survives an ordinary local Deny. A visitor without a controlled Profile receives no Event inheritance. See the [resolution owner](../src/backend/modules/permissions/evaluation/resolution.ts).

## Session establishment and page admission

An ordinary page requires effective **Read** for the exact root. Event registration supplies a policy fact where applicable. A typed or document entry that has conclusively denied an anonymous visitor ordinary Read offers the shared guest/login journey. A signed-in actor, an unavailable read and a missing resource retain their distinct outcomes. Optional Event deadline-link context can travel with the entry. It leaves the ordinary Read decision and native registration checks independent.

The server checks each action and private field separately from page admission. Registration windows, capacity, own-item identity and other domain rules still apply. Event organizer pages require ordinary Read and Coordination. Temporary organizer Finance uses Event Read and Configure Event through the existing Finance owner and its current action-specific prerequisites. Participant Finance requires ordinary Event Read and the current registration of the controlled Profile. Retained or own-proof access uses its existing separately scoped checks. See the [Finance authority owner](../src/backend/modules/invoice/authority.ts).

## Persistence

Normalized storage keeps Audience and Personal policies, Groups and direct members, accepted inheritance pairs, and permission links and their fixed pairs. The exact root is identified by resource type and canonical UUID. Persisted decisions encode stable symbolic pairs; compiled Allow/Deny vectors are evaluator representations. The [storage service](../src/backend/modules/database/services/permissions/PermissionStorageService.ts) owns persistence. The permission converter remains separate from installed execution. See [Database and Migrations](DATABASE.md) for the operator boundary.

### Archival authority and personal visibility

Events, Packing lists, Drivers lists and Activity plans require ordinary Read and effective archive-management authority for archive and restore. These commands can use an applicable Everyone grant. A Survey command requires actual ownership through the controlled Profile. Automatic archival has its existing Event and standalone Activity scope. An archived Event governs linked children. Child restore conflicts while the Event remains archived. Parent details are withheld without independent Event Read. Archival preserves applicable ordinary access, policy and files.

A personal visibility preference requires current membership in the caller’s applicable Overview collection, checked again in the write transaction. The caller’s current Profile supplies the preference identity. A preference changes personal placement and grants no access or shared authority. See the [Overview visibility owner](../src/backend/modules/overview/visibility.ts).

## Entity and item evaluation

Operation bindings in the catalogue combine the corresponding Use pair with the applicable requirements, including ordinary Read where specified. The root, target identity, field or own-item relationship and feature state are checked by the existing operation owner. Private fields, participant lists, downloads and exports each keep their own response qualification. A relational discovery query applies eligibility before limiting results and rechecks candidates on the same authoritative read. Feature visibility, an assignment or a parent relationship by itself grants no unrelated action.

## Middleware and rendering contracts

The backend captures the original Session and verifies the current actor for authorized reads and writes. Settings, protected data and command rechecks use fresh evidence. Mutations retain their root locks, authorization rechecks, comparison evidence and response preparation in the existing business/DBAL owners. The browser receives qualified fields and actions. Component visibility and cached client state supply no server authority.

## UI contract

### Entity settings

The shared Settings dialog composes independently admitted General, Linked event, Access and Actions sections. An exact capability governs each editable field or operation, including title, description, header, archive, duplicate, Delete and Event configuration. Permanent deletion requires ordinary Read followed by Delete. Everyone grants can admit a viewer without an active Profile for both checks. Duplicate still requires an account with a Profile that can own the new resource. When an Event deletion also removes linked tools, each tool requires its own ordinary Read and a Delete decision independent of Event inheritance. Delete can be explicitly inherited for ordinary operations and granted through eligible permission links. It starts at Inherit and is absent from inheritance defaults. Standalone Survey settings keep owner-only properties and lifecycle actions.

For the four general hosts, [Access](../contracts/api/v1/access.yaml) owns exact policy GET, read-only POST review and the reviewed PATCH. Ordinary Read is required before Access inspection or administration. Audience, eligible Personal targets and Groups use controlled projections, with separate candidate discovery and Group qualification. Fixed task presets and scoped bulk changes stage editable policy cells in the existing draft. The browser submits exact targets and opaque edit evidence. After a conflict it reconciles against a fresh authorized read before a new review. Unknown results use reconciliation and do not replay a write. The review owner prepares email for actual committed Personal policy changes through the existing sender.

The Event picker publishes authorized destinations, including eligible ended or archived Events. Creating or switching an association checks the actual selected Event, the child’s operation and the expected prior association as applicable. Later changes use reviewed consequences and recheck the exact association under parent/child locks. A supported Event-side unlink checks the Event authority and the exact known child relationship. Optional inheritance editing only changes applicable optional pairs. Review, policy change, and link to an Event are distinct operations.

Participant **Things to do** cards open available resources. Event administration lists retain qualified
Duplicate, Delete, and unlink actions. The organizer reviews unlink consequences in a confirmation dialog.
A tool's own **Entity settings** and Overview retain their action checks.

### Creation and permission links

[Creation defaults](../src/backend/modules/permissions/catalogue/defaults.ts) supply a bounded, host-specific starting policy. Mounted Event creation and duplication use the registration starter. The catalogue also defines the casual starter for the separate Event mode. Creation and duplication validate and commit the submitted initial policy with the new resource. The host keeps its own identity, fields, file handling, association admission and duplicate exclusions.

The [permission link API](../contracts/api/v1/permission-links.yaml) maintains exact grantable pairs and budget and expiry decisions. A signed-out recipient can sign in separately or create a Guest and continue in the original claim tab. Generic link confirmation is held by the original Session and current actor. A successful eligible claim changes applicable Personal Inherit cells to Allow, leaves explicit Deny untouched and shows the result on screen. A claim with no policy change does not consume a use. Registration deadline links remain a separate Event operation.

## Legacy mask conversion reference

The following tables describe retained predecessor evidence for conversion and historical comparisons. The current editor and operation bindings use the normalized catalogue above. `entity_permissions` stored one mask per resource/audience and `entity_admin_assignments` one per resource/Profile. The old evaluator ORed applicable masks and returned `ALL_MASK` for the owner. Preserve the difference between a missing grant and a recorded zero. The approved mapping sends predecessor Public and broad Guest to Profile. Everyone starts at Inherit for converted resources. Unresolved sources require controlled refusal unless a bounded disposition applies. See the [conversion decisions and original inventory](features/permissions/history/HISTORY.md#decisions-retained-from-the-rework).

### Generated permission-bit reference

The rows below are generated from the order and values in `PERM` in `src/backend/modules/lib/permissions.ts`. Descriptions are maintained interpretations of current route and view usage.

<!-- generated-from: src/backend/modules/lib/permissions.ts#PERM -->
| Key | UI label | Value | Hex | Category | Predecessor contract |
|---|---|---:|---:|---|---|
| `EDIT_TITLE` | Edit Title | 1 | `0x1` | Editing | Entity title mutation; item-title routes may instead use an item permission with parent fallback. |
| `EDIT_DESC` | Edit Desc | 2 | `0x2` | Editing | Entity description mutation; child descriptions commonly accept item EDIT_DESC or parent ITEM_EDIT / ITEM_EDIT_DESC. |
| `EDIT_CAPACITY` | Edit Capacity | 4 | `0x4` | Editing | Entity capacity mutation and supported child-capacity edits. |
| `EDIT_META` | Edit Meta | 8 | `0x8` | Editing | Entity metadata, header-image mutation, authoritative archive/restore, and supported automatic archival policy; supported child metadata checks use item EDIT_META with explicit parent fallback. |
| `ITEM_ADD` | Item Add | 16 | `0x10` | Items | Create a child item/slot/driver row on the parent entity. |
| `ITEM_EDIT` | Item Edit | 32 | `0x20` | Items | Reorder children and broad parent fallback for several child edit operations. |
| `ITEM_EDIT_DESC` | Item Edit Desc | 262144 | `0x40000` | Items | Narrow parent fallback for child description edits. |
| `ITEM_EDIT_META` | Item Edit Meta | 1048576 | `0x100000` | Items | Narrow parent fallback for activity-slot metadata edits. |
| `ITEM_DELETE` | Item Delete | 64 | `0x40` | Items | Delete a child item when the route accepts the same parent fallback. |
| `MANAGE_ASSIGNMENTS` | Manage Assignments | 128 | `0x80` | Management | Administrative assignment/role operations, event invoice-pool operations, linked-entity creation checks, and selected deadline bypasses. |
| `MANAGE_REQUIREMENTS` | Manage Requirements | 256 | `0x100` | Management | Event dietary requirement settings and activity requirement/rule/shared-field management. |
| `MANAGE_REGISTRATIONS` | Manage Registrations | 512 | `0x200` | Management | Event registration-link and participant-registration administration. |
| `MANAGE_PERMISSIONS` | Manage Permissions | 65536 | `0x10000` | Management | Audience-default and profile-specific grant administration. |
| `DATA_EXPORT` | Data Export | 1024 | `0x400` | Data | Feature exports; event participant export checks the combined mask DATA_EXPORT \| ACCESS_PARTICIPANTS. |
| `DATA_DUPLICATE` | Data Duplicate | 2048 | `0x800` | Data | Duplicate-page authorization before the normal creation flow. |
| `ACCESS_REGISTRATION` | Access Registration | 4096 | `0x1000` | Access | Event registration endpoint and matching browser-side precheck. |
| `ACCESS_VIEW` | Access View | 8192 | `0x2000` | Access | Nonparticipant admission to event-linked resources and several self-service/collaborative APIs. |
| `ACCESS_CREATE` | Access Create | 16384 | `0x4000` | Access | Stored and exposed in presets/defaults; no current request guard uses it as the sole top-level creation authorization. |
| `ACCESS_ADMIN` | Access Admin | 32768 | `0x8000` | Access | Event administration-dashboard admission. |
| `ACCESS_PARTICIPANTS` | Access Participants | 131072 | `0x20000` | Access | Participant/assignee visibility and event participant API access. |
| `ACCESS_ITEMS` | Access Items | 524288 | `0x80000` | Access | Visibility of an event’s related-entity lists. |
<!-- end-generated -->

`ALL_MASK` was `2097151` (`0x1fffff`), the OR of every predecessor bit.

#### Important non-equivalences

- `ACCESS_ADMIN` opened the Event administration dashboard.
- `MANAGE_PERMISSIONS` authorized audience and individual grant changes. On an Event, a delegated permission manager needed `ACCESS_ADMIN` to reach the dashboard.
- `MANAGE_ASSIGNMENTS` authorized administrative assignment operations. Several self-service assignments used `ACCESS_VIEW` and feature constraints.
- `ACCESS_CREATE` appeared in the old UI and defaults. Top-level creation required full-account and feature-specific route admission.
- Event participant export required the combined mask `DATA_EXPORT | ACCESS_PARTICIPANTS`.

### Generated preset reference

The rows below are generated from `DEFAULT_PERM` in `src/backend/modules/lib/permissions.ts`.

<!-- generated-from: src/backend/modules/lib/permissions.ts#DEFAULT_PERM -->
| Key | UI label | Value | Hex | Members |
|---|---|---:|---:|---|
| `FULL_EDIT` | Full Edit | 15 | `0xf` | `EDIT_TITLE`, `EDIT_DESC`, `EDIT_CAPACITY`, `EDIT_META` |
| `FULL_ITEM` | Full Item | 1310832 | `0x140070` | `ITEM_ADD`, `ITEM_EDIT`, `ITEM_EDIT_DESC`, `ITEM_EDIT_META`, `ITEM_DELETE` |
| `FULL_MANAGE` | Full Manage | 66432 | `0x10380` | `MANAGE_ASSIGNMENTS`, `MANAGE_REQUIREMENTS`, `MANAGE_REGISTRATIONS`, `MANAGE_PERMISSIONS` |
| `FULL_DATA` | Full Data | 3072 | `0xc00` | `DATA_EXPORT`, `DATA_DUPLICATE` |
| `FULL_ACCESS` | Full Access | 716800 | `0xaf000` | `ACCESS_REGISTRATION`, `ACCESS_CREATE`, `ACCESS_VIEW`, `ACCESS_ADMIN`, `ACCESS_PARTICIPANTS`, `ACCESS_ITEMS` |
| `ADMIN` | Admin | 2097151 | `0x1fffff` | `EDIT_TITLE`, `EDIT_DESC`, `EDIT_CAPACITY`, `EDIT_META`, `ITEM_ADD`, `ITEM_EDIT`, `ITEM_EDIT_DESC`, `ITEM_EDIT_META`, `ITEM_DELETE`, `MANAGE_ASSIGNMENTS`, `MANAGE_REQUIREMENTS`, `MANAGE_REGISTRATIONS`, `MANAGE_PERMISSIONS`, `DATA_EXPORT`, `DATA_DUPLICATE`, `ACCESS_REGISTRATION`, `ACCESS_CREATE`, `ACCESS_VIEW`, `ACCESS_ADMIN`, `ACCESS_PARTICIPANTS`, `ACCESS_ITEMS` |
| `DEFAULT_ENTITY` | Default Entity | 552960 | `0x87000` | `ACCESS_REGISTRATION`, `ACCESS_VIEW`, `ACCESS_CREATE`, `ACCESS_ITEMS` |
<!-- end-generated -->

The predecessor client-side matrix applied a preset by setting every checkbox in that one matrix section to whether its bit is present in the preset mask. Presets therefore **replace** the section’s selection. **All** sets every checkbox; **None** clears every checkbox.

### Initial defaults

`getInitialPerms` supplied predecessor creation-form defaults:

| Entity type | Initial masks |
|---|---|
| `event` | `public = DEFAULT_ENTITY`; `participant = ACCESS_PARTICIPANTS` |
| `activity` | `public = DEFAULT_ENTITY` |
| `packing` | `public = DEFAULT_ENTITY` |
| `drivers` | `public = DEFAULT_ENTITY` |

Other audience keys are absent and therefore render as zero. `DEFAULT_ENTITY` is `ACCESS_REGISTRATION | ACCESS_VIEW | ACCESS_CREATE | ACCESS_ITEMS`, value `552960` (`0x87000`).

Do not apply this table to surveys. Survey creation deliberately does not persist or render the general matrix.

## Change checklist

1. Identify the applicable catalogue pair and the feature operation that exercises it. Review ordinary Read, command and private presentation requirements independently.
2. Trace creation, discovery, Settings and post-command rechecks through their actual current callers. Preserve native resource and relationship identities and opaque comparison evidence.
3. Review persisted and compiled representations, inherited qualification and supported predecessor fixtures when changing storage or applicability.
4. Keep common API contracts and feature-qualified controls aligned with the server decision. Preserve the exact Survey and temporary Finance boundaries.
5. Use the existing verification rules to select coverage and update the affected canonical guides for actual behavior changes.

## Validation anchors

Use [resolution](../src/backend/modules/permissions/evaluation/resolution.ts) for source order and mandatory floors, [creation defaults](../src/backend/modules/permissions/catalogue/defaults.ts) for starters, [Access routes](../src/backend/routes/api/v1/access.ts) for independent admitted settings operations, [guest entry](../src/backend/middleware/guestFlowFactory.ts) for the ordinary Read handoff, and the preserved legacy definitions above for numeric conversion evidence. The [permission rework history](features/permissions/history/HISTORY.md) links to the original release-source decisions.
