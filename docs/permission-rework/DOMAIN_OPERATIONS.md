# Permission rework: domain operation and adoption inventory
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: CT1 routing to current permission owners with original P0 operation and conversion evidence retained
source-anchors: docs/permission-rework/PROFILE.md; src/backend/routes/packingFlow.ts; src/backend/routes/driversFlow.ts; src/backend/routes/activityFlow.ts; src/backend/routes/eventFlow.ts; src/backend/routes/api/v1/packing.ts; src/backend/routes/api/v1/drivers.ts; src/backend/routes/api/v1/activity.ts; src/backend/routes/api/v1/events.ts; src/backend/routes/api/v1/finance.ts; src/backend/controller/packingController.ts; src/backend/controller/driversController.ts; src/backend/controller/activityController.ts; src/backend/controller/eventController.ts; src/backend/controller/eventPoolController.ts; src/backend/modules/event/linkage.ts; src/backend/modules/activity/allocation/autoAssignment.ts; src/backend/modules/activity/recommendations/recommendations.ts; src/backend/modules/invoice/operations/state.ts; contracts/api/v1/packing.yaml; contracts/api/v1/drivers.yaml; contracts/api/v1/activity.yaml; contracts/api/v1/events.yaml; contracts/api/v1/finance.yaml; contracts/api/v1/auth.yaml
next-review: domain-source-change-or-next-authorized-permission-phase
-->

## Purpose and evidence boundary

**2026-11-24 reconciliation:** use the [current caller inventory](CALLER_INVENTORY.md#current-release-source-adoption)
and [permission reference](../PERMISSIONS_REFERENCE.md) for CT1. The tables below retain P0's original operations
and scope. Shared Access serves Activity, Event, Packing and Drivers in the canonical release source.

**2026-10-30 amendment:** P0/P1 correction was explicitly resumed, with operational adoption scheduled later. Preserve
the operation facts at that baseline. Apply target
meaning from the [exact handover audit](HANDOVER_AUDIT.md) and [corrected plan](IMPLEMENTATION_PLAN.md).
Common capability validity is independent of current host operation availability; specialized definitions stay
local. Existing code cannot reintroduce explicitly removed entry, owner, flag or Activity self-assignment shortcuts.
Current rows do not approve Event proxies, independently invented Event splits or notice/read-history processing.

This is P0 working evidence under the [selected profile](PROFILE.md), not production documentation or runtime implementation.
Read it with the [authorization](AUTHORIZATION.md), [complete plan](IMPLEMENTATION_PLAN.md),
[caller/routing inventory](CALLER_INVENTORY.md) and [conversion baseline](CONVERSION_BASELINE.md).
The source baseline is **64f200a8eb5aa89f95f07b41cdfa4d066999257a**. The Vue application at that commit is the source reference;
the attached 27 October handover supplies intended permission semantics and attributed decisions. Its historical source
findings do not establish current defects. No installed database was inspected, and no application, build, migration or
database-backed test was run for this inventory. Source and contract inspection does not certify runtime conformance.

The tables identify HTTP operations in the five domain contracts at that baseline, their shared composition and the
non-JSON outputs. They group equivalent operations without treating a generated operation identifier as authority.
There are 190 operation identifiers in the five domain YAML files, plus the two Packing guest operations authored in
the auth contract. The routes and flow configurations account for all 192. These counts are a reproducible source
inventory, not a claim that there are 192 distinct business rules. A shared owner often serves several operations.

The target dispositions used below are:

- **Adopt:** consume the new common evaluator, applicable capability/responsibility and permitted projection.
- **Preserve:** retain current containment, validation, business effects, identity, file and transaction guarantees
  except for an explicitly identified intended target change.
- **Boundary:** adapt the existing implementation where permissions touch it; do not invent an external future
  contract or take ownership of unrelated Event, Survey, finance, deadline or standalone Activity work.
- **Evidence:** retain unresolved installed-data representability or unselected behavior as an explicit dependency;
  no silent data loss, root promotion of item grants or fabricated approval follows.

## Existing owners and HTTP composition

[Packing flow](../../src/backend/routes/packingFlow.ts), [Drivers flow](../../src/backend/routes/driversFlow.ts),
[Activity flow](../../src/backend/routes/activityFlow.ts) and [Event flow](../../src/backend/routes/eventFlow.ts) bind
the existing controllers to [guestFlowFactory](../../src/backend/middleware/guestFlowFactory.ts). That factory owns
document/create/resource/guest entry, multipart creation, duplicate, detail, permanent delete and header composition.
It does not own module authorization semantics. Packing/Drivers/Event supply read snapshots; Activity's root wrapper
retains its existing independent read. These differences matter when adopting a coherent new permission snapshot.

Interactive document paths remain `/packing`, `/drivers`, `/activity`, `/event`; versioned roots are
`/api/v1/packing-lists`, `/api/v1/drivers-lists`, `/api/v1/activity-plans`, `/api/v1/events`. The Event API nests finance
at `/:eventId/finance`. Document and API flows use the same controller operations rather than a second permission
implementation. [adminApiFactory](../../src/backend/middleware/adminApiFactory.ts),
[assignFlowFactory](../../src/backend/middleware/assignFlowFactory.ts) and
[entityHeaderUpdateHandler](../../src/backend/middleware/entityHeaderUpdateHandler.ts) retain explicit admission,
actor/context checks, validation and response preparation. Shared declaration contracts live under `src/types/shared/`;
private server/browser, test-only and tooling declarations retain their separate owners under `src/types/`.
Authored wire schemas remain in `contracts/api/v1/`, with generated consumers regenerated rather than hand edited.

Feature business rules belong in existing modules; controllers coordinate admission and responses; Services own
queries, transactions and persistence. In particular, shared permission-administration decisions already belong to
`permissions/legacy/administrators` and `permissions/legacy/defaults`, matching item request coordination to
`controller/lists/{authority,reading,commands}.ts`, shared administration request adapters to
`controller/entity/access.ts`, property adapters to `controller/entity/properties.ts`, Event links to `event/linkage`,
list metadata/membership to `lists/metadata` and `lists/membership`, Activity work to `modules/activity`, and finance
to `modules/invoice`. P0 does not authorize moving these responsibilities or introducing forwarding layers.

## Packing and Drivers: complete supported operations

Evidence owners are the [Packing router](../../src/backend/routes/api/v1/packing.ts),
[Drivers router](../../src/backend/routes/api/v1/drivers.ts),
[Packing controller](../../src/backend/controller/packingController.ts),
[Drivers controller](../../src/backend/controller/driversController.ts),
[Packing contract](../../contracts/api/v1/packing.yaml), [Drivers contract](../../contracts/api/v1/drivers.yaml)
and the Packing guest paths in [auth contract](../../contracts/api/v1/auth.yaml). Route suffixes below are relative
to the corresponding versioned root; the flow owners also supply matching document entry routes.

| Supported operations and current route | Current authority, facts and output | Target adoption and preserved effects |
|---|---|---|
| `getPackingCreateEntry`, `getDriversCreateEntry`; `GET /create-entry` | Identity-aware entry navigation; static form context and optional independently admitted Event selection. | Preserve identity navigation; no nonexistent-resource Read check. Use one applicable starter across creation, contextual entry and recovery. |
| `getPackingResourceEntry`, `getDriversResourceEntry`; `GET /:listId/entry` | Existing flow admission resolves root and guest/detail destination. Linked admission differs from unlinked active-Profile admission. | Ordinary Read must govern actual current viewer; no registration/session bypass or anonymous retry. Entry does not itself grant an action. |
| `getPackingGuestEntry`, `registerPackingGuest`, `getDriversGuestEntry`, `registerDriversGuest`; `GET/POST /:listId/guest` | Shared guest identity workflow, resource admission and session completion. Packing's schema owner is auth YAML. | Preserve account/guest/Profile distinctions and identity transaction/completion owner. Identification makes Profile audience applicable; it is not a stored permission grant. |
| `getPackingCreateContext`, `getDriversCreateContext`; `GET /create-context` | Account-backed active Profile required for normal top-level creation; context includes generated legacy definitions/defaults. | Preserve creation prerequisite; replace definitions/defaults with finite applicable initializer, including ND10. |
| `searchPackingEvents`, `searchDriversEvents`; `GET /events` | `event/linkage` filters candidates through permission query scope, reevaluates results, protects cursors and selected values. | Use destination connection Read + Manage and permitted identifying projection before pagination/disclosure; submitted destination is rechecked under lock. |
| `createPackingList`, `createDriversList`; `POST /` | Account/Profile, image and feature normalization; optional parent lock; root and authored defaults share `withListCreationTransaction`. Packing can create initial items; Drivers creates its empty list. | Preserve rows, identity and file ownership; save new policy and submitted content together. Initial true Packing flag is valid under genuine new root ownership; initial ownerless items stay ownerless. |
| `getPackingDuplicate`, `getDriversDuplicate`; `GET /:listId/duplicate` | Separate Duplicate method; current response copies source default masks. Packing copies supported item content; Drivers does not copy offers. Source assignments, administrators, image, archive and Event association are excluded. | Require source Read/information and Duplicate, then normal destination creation. DP01 selects destination audience defaults; PC02 excludes personal/group/link copies. Preserve exact supported content and independently admitted destination selection. |
| `getPackingList`, `getDriversList`; `GET /:listId` | Root/read snapshot, old admission, root/item permission results; descriptions, items, names, counts and action flags. Drivers provider identity is Profile-derived; stored offer title is separate. | Adopt ordinary Read, independent description/participant output and exact own/provider exceptions. Do not send hidden identities or handles. Calculate complete occupancy before permitted projection; preserve Packing Everyone counter exclusions. |
| `getPackingMetadata`, `updatePackingMetadata`, `getDriversMetadata`, `updateDriversMetadata`; `GET/PATCH /:listId/metadata` | Profile-only root settings transport, field-specific legacy checks, current parent context and compared sparse values. `lists/metadata` owns shared business decisions. | Root title/description edits remain distinct; authoring needs required current Read/information. Preserve omitted fields, root/parent coordination and comparison scope. Drivers prepares success before commit. |
| `getPackingDescription`, `updatePackingDescription`, `getDriversDescription`, `updateDriversDescription`; `GET/PATCH /:listId/description` | Independently grantable method-only description editor, including public context; narrow field/token projection. | Intentionally adopt target ordinary authoring Read and separate description information rule. Preserve bounded baseline/token and sparse persistence; do not infer general page access from a control. |
| `assignPackingItem`, `unassignPackingItem`, `assignDriversItem`, `unassignDriversItem`; `PUT/DELETE /:listId/items/:itemId/self-assignment` | Active Profile, actual containment; old View bit; item lock, existing membership/idempotence and capacity. Commands operate on actor's own Profile. | Read plus separate self-contribution for taking and leaving; capacity constrains taking/joining. Preserve actual assignments and duplicate-removal handling, Drivers precommit receipt, separate provider/passenger facts. |
| `getPackingSettings`, `getDriversSettings`; `GET /:listId/settings` | Admitted settings projection includes only allowed metadata/lifecycle/header/duplicate and old ACL sections. | Distinguish common Access inspection from business Read; do not reduce AD manager inspection to editable cells. Preserve unrelated settings and state. |
| `createPackingItem`, `createDriversItem`; `POST /:listId/items` | Active Profile and root Add; saved creator/provider relationship, position and ordinary valid initial payload. Packing Quick Add omits flag input. | Add covers its finite initial payload without demanding every later edit capability. Keep existing Profile ownership and no new participant enrollment; preserve validation and position semantics. |
| `getPackingItemEditBaseline`, `getDriversItemEditBaseline`; `GET /:listId/items/:itemId/edit-baseline` | Root/item scope, old item/parent fallback; only method-editable fields and actor/resource-bound comparison token. | Root capability or finite live own-item route plus required Read; no generic item ACL. Baseline must not leak hidden fields, assignments or unrelated context. |
| `updatePackingItem`, `updateDriversItem`; `PATCH /:listId/items/:itemId` | Fresh locked field checks; sparse title/description/capacity; Packing also `requiredByAll`. Current broad metadata fallback controls several fields. | Independent root fields or precise live ownership alternative; whole patch rejects unauthorized changes. FD04 flag requires distinct ordinary authority even for creator, on and off. Capacity reduction preserves assignments. |
| `deletePackingItem`, `deleteDriversItem`; `DELETE /:listId/items/:itemId` | Actual locked containment and delete method; existing hard-delete/cascade operation. | Ordinary Remove or finite own-item route; whole owned-entry deletion retains dependent assignment/passenger effects without inventing an extra participant-Read or coordination requirement. |
| `getPackingItemOrderBaseline`, `reorderPackingItems`, `getDriversItemOrderBaseline`, `reorderDriversItems`; `GET/PUT /:listId/item-order` | Root ordering method, complete stored ID/position comparison; management holds root/item locks. | Separate module ordering capability; owning all entries never supplies it. Preserve explicit complete versus direct partial-order contracts. |
| `deletePackingAssignment`, `deleteDriversAssignment`; `DELETE /:listId/assignments/:assignmentId` | Opaque assignment handle is resolved within actual root/item; old assignment-management method. | Common coordination permits only supported existing removal. Drivers has separate finite own-offer removal; Packing item ownership supplies no per-person removal shortcut. No add/transfer/impersonation is introduced. |
| `changePackingEvent`, `changeDriversEvent`; `PUT /:listId/event` | Existing shared association owner, expected old Event context, parent/root locks, fresh child metadata and destination assignment authority, prepared navigation. | Adopt independent connection checks and mandatory floor; preserve exact link lifetime, no-op, conflict, archival and navigation handling. Derive finite new/existing initialization separately from current D1/D2 directions. |
| `getPackingDefaultsBaseline`, `updatePackingDefaults`, `getDriversDefaultsBaseline`, `updateDriversDefaults`; `GET/PUT /:listId/default-permissions` | Old permission-manager guard, admitted masks, opaque current comparison. Omitted audience and explicit zero have different meanings. | Replace masks with applicable trinary policy/responsibility draft; current authority per changed cell, whole-Save validation and no self-authorizing proposed grant. Preserve original source evidence during conversion. |
| `addPackingAdmin`, `getPackingAdminBaseline`, `updatePackingAdmin`, `deletePackingAdmin`, `addDriversAdmin`, `getDriversAdminBaseline`, `updateDriversAdmin`, `deleteDriversAdmin`; `POST /:listId/admins`, `GET /:listId/admins/:profileId/edit-baseline`, `PATCH/DELETE /:listId/admins/:profileId` | Shared administration controller/engine, narrow row baseline, current method guard, account-only picker and source mask revision; zero row is not absence. | One personal policy per Profile; source header alone grants nothing. Separate Share/Appoint/Pass from Use. Retain data distinctions and current mutation checks; no fabricated additional personal policy through link claims. |
| `searchPackingProfiles`, `searchDriversProfiles`; `GET /:listId/profiles` | Shared scoped administrator search; full-account Profiles only, safe masked display, no unrestricted roster. | Adopt the approved named-entry/recipient rules without exposing account contacts or group membership; do not infer new global directory behavior from Profile audience. |
| `getPackingHeaderBaseline`, `getDriversHeaderBaseline`, `uploadPackingHeader`, `deletePackingHeader`, `uploadDriversHeader`, `deleteDriversHeader`; `GET /:listId/header/edit-baseline`, `PUT/DELETE /:listId/header` | Separate header method and comparison; uploader/file cleanup owns admitted temporary bytes; baseline contains hash rather than stored path. | Separate header maintenance capability and initial Inherit; retain replacement/removal lifecycle and storage confinement. |
| `getPackingHeader`, `getDriversHeader`; `GET /:listId/header` | Controller-admitted binary delivery, actor capture, path confinement and private/no-store. | Ordinary target Read at actual binary delivery; keep existing safe handler. Historical unguarded-header finding is superseded by current source. |
| `archivePackingList`, `restorePackingList`, `archiveDriversList`, `restoreDriversList`; `POST /:listId/archive`, `POST /:listId/restore` | Active Profile, `entityArchival` decision under DBAL lock; current metadata authority, inherited parent archival. | Separate Manage archival; preserve records/files and parent restriction. No independent Packing/Drivers scheduler is invented. |
| `deletePackingList`, `deleteDriversList`; `DELETE /:listId` | Actual root ownership; source hard-delete and image cleanup. Drivers receipt is prepared under its transaction; Packing keeps its established completion. | Preserve permanent deletion as distinct from archive/visibility. Access review does not acquire blind deletion authority or change finance retention. |

### List persistence, ownership and conversion evidence

[ListService](../../src/backend/modules/database/services/ListService.ts) owns the shared READ COMMITTED root lock,
locked assignment evidence and optional-parent creation transaction. [PackingService](../../src/backend/modules/database/services/PackingService.ts)
and [DriverService](../../src/backend/modules/database/services/DriverService.ts) retain their outer lock/snapshot/CRUD
differences. `lists/membership.applyListMembership` preserves idempotence before capacity and removes historical
duplicate own relationships through the correct DBAL. `lists/metadata` checks fields and expected association on the
same supplied manager; permission work must not turn DBAL into a second interpreter.

Packing/Drivers item records inherit saved `profileId` through
[UuidProfileEntityItem](../../src/backend/modules/database/entities/abstract/profiles.ts). Initial Packing items
can have no stored owner: `createPackingListTx` does not set a Profile for those rows. The target must use actual saved
relationships and must not infer ownership from parent creator, assignment or policy header. Drivers participation
query deliberately includes both providers and passengers; provider ownership consumes no passenger capacity.

Actual root View maps to ordinary Read, self-contribution and the specified participant Read. Actual root
`MANAGE_ASSIGNMENTS` maps only to supported other-person removal. `ITEM_EDIT` maps to module title/description/
capacity/ordering, plus Packing flag; narrow description maps stay narrow. Add/Delete/root title/root description/
Duplicate retain finite equivalents. Metadata maps to header/archive; remaining consumers stay classified. OI02
initializers for finite own-item behavior use live ownership and future qualifying members. PC01 forbids a new item
ACL. Any actual item policy rows require preserved original evidence and representability resolution before an
authorized conversion; neither omission of installed evidence nor a new root grant meets the no-data-loss direction.

## Activity: complete supported operations

The [Activity router](../../src/backend/routes/api/v1/activity.ts),
[controller](../../src/backend/controller/activityController.ts) and [contract](../../contracts/api/v1/activity.yaml)
define these operations. Existing feature owners are [slots](../../src/backend/modules/activity/participation/slots.ts),
[autoAssignment](../../src/backend/modules/activity/allocation/autoAssignment.ts),
[recommendations](../../src/backend/modules/activity/recommendations/recommendations.ts),
[recommendationJobs](../../src/backend/modules/activity/recommendations/recommendationJobs.ts),
[availability](../../src/backend/modules/activity/participation/availability.ts) and
[ActivityService](../../src/backend/modules/database/services/ActivityService.ts). Route suffixes are relative to
`/api/v1/activity-plans`.

| Supported operations and route | Current authority, reads/writes and lifecycle | Target adoption and preserved effects |
|---|---|---|
| `getActivityCreateEntry`, `getActivityCreateContext`; `GET /create-entry`, `GET /create-context` | Account/Profile creation; static permission catalogue; current initializer. | One finite initializer; Profile ordinary Read, own-assignment and existing text editing starters; general header Inherit; approved management starters only. Preserve normal top-level creation. |
| `getActivityResourceEntry`, `getActivityGuestEntry`, `registerActivityGuest`; `GET /:planId/entry`, `GET/POST /:planId/guest` | Shared identity navigation and old linked/unlinked page admission. | Adopt actual current-viewer ordinary Read; preserve identity/session completion and no implicit stored grants. |
| `searchActivityEvents`; `GET /events` | Shared Event linkage candidate/search owner. | Same connection selection and bounded projection contract as list creation. |
| `createActivityPlan`; `POST /` | Full feature normalization, image validation, destination admission; `createActivityPlanTx` commits root/slots and prepares result, then defaults save separately. Image-retention callback distinguishes committed root from failed defaults. | R8 requires submitted resource/content/policies to save together in a later authorized change. Preserve valid default roles, initial ownerless slots and file ownership; do not automatically delete a possibly committed root on network failure. |
| `getActivityDuplicate`; `GET /:planId/duplicate` | Current Duplicate method copies supported plan/slot content and source defaults; no assignments/history/image/archive state. | Source Read/information plus Duplicate; ordinary destination initializer, no personal/group/link copy; preserve supported content and explicit destination checks. |
| `getActivityPlan`; `GET /:planId` | Old detail admission, schedule window, local/Event participant composition, full calculation input, per-row capabilities and partial participant redaction. `canSelfAssign` still uses registration/external setting. | Separate ordinary Read, general description, shared-text, local roster and Event attendance output. Canonical calculations retain complete facts. Exact participant omission count contains no hidden IDs/names. AR01 replaces parallel permission eligibility. |
| `getActivityMetadata`, `updateActivityMetadata`; `GET/PATCH /:planId/metadata` | Sparse field projection, comparison and locked range/slot checks; title/description versus broad metadata dates. | Separate root title/description/whole-plan-date actions with required Read; preserve range that contains saved slots, no slot deletion/moving and recommendation invalidation. |
| `getActivitySettings`; `GET /:planId/settings` | Separate metadata, lifecycle, header/export/duplicate and permitted old ACL projection. | Common Access inspection independent from business contents; preserve remaining settings and one draft. |
| `updateActivityEvent`; `PUT /:planId/event` | `event/linkage.changeEntityEvent` with prepared Activity response/context invalidation. | Shared two-connection capability contract; no separate Activity interpreter or old-association optional-selection revival. |
| `getActivityDefaultsBaseline`, `updateActivityDefaults`, `getActivityAdminBaseline`, `addActivityAdmin`, `updateActivityAdmin`, `deleteActivityAdmin`, `searchActivityProfiles`; defaults/admin/profile paths | Existing shared engine and controller own policy comparisons and administration; Activity retains its existing lock/order and admitted manager. | Adopt same trinary, four-responsibility, inspection/current-cell authority rules as lists, with exact Activity applicability. Preserve whole-write and comparison guarantees. |
| `getActivityHeaderBaseline`, `uploadActivityHeader`, `deleteActivityHeader`; header baseline/upload/delete | Independent method and header token; file lifecycle; invariant reply prepared before command. | Header-maintenance capability, initial Inherit; preserve admitted file ownership and replacement handling. |
| `getActivityHeader`; `GET /:planId/header` | Controller checks detail admission before confined binary delivery. | Ordinary target Read at delivery; historical unguarded-header claim is not a current defect. |
| `archiveActivityPlan`, `restoreActivityPlan`, `setActivityAutomaticArchival`; archive/restore/automatic-archive paths | `entityArchival` uses current root lock and parent status; standalone automation only; inherited archival cannot be undone by child. | Manage archival distinct from date/header; preserve assignments/files, valid standalone schedule/pause behavior and no linked scheduler invention. |
| `addActivitySlot`; `POST /:planId/slots` | Existing Quick Add normalization and root Add; day/times/capacity and existing offered roles. | Add covers valid initial payload; no extra later-field permission. Plan-role creation remains separate. Preserve identity/containment/date validation. |
| `getActivitySlotBaseline`, `updateActivitySlot`; `GET /:planId/slots/:slotId/edit-baseline`, `PATCH /:planId/slots/:slotId` | Item/parent fallback controls sparse title/description/meta, roles/times/capacity; compared actor/scope. | Finite ordinary fields or shared Manage own items plus actual saved slot ownership; distinct from module-owned assignment coordination, with no generic slot policy. Remove obsolete extra metadata prerequisite for narrow granted actions. Preserve saved assignments and quota/business validation. |
| `deleteActivitySlot`; `DELETE /:planId/slots/:slotId` | Scoped removal with actual source cascades. | Remove or shared Manage own items plus actual saved slot ownership; preserve existing deletion/cleanup of dependent assignments/assignment roles/offered roles and recommendations referencing the deleted slot, without deleting unrelated plan roles. |
| `getActivityOrderBaseline`, `updateActivityOrder`; `GET/PUT /:planId/slot-order` | Window/order comparison and stored position update; chronology/day/time semantics stay source-owned. | Activity-specific ordering; ownership never grants collection order. Preserve current partial-order scope and containment. |
| `previewActivityAssignment`, `setActivityAssignment`; `POST /:planId/slots/:slotId/warnings`, `PUT /:planId/slots/:slotId/self-assignment` | Current actor/optional role, old View, deadline/management bypass, warning confirmation; slot/assignment role/capacity locking. `authorizeSelfAssignment` currently returns early for unassign and gates assign by registration/external setting. | AR01 current ordinary Read + Manage own assignments for take and leave. Remove only superseded parallel permission rules; preserve identity, actual containment, idempotence, capacity, offered-role quotas and independently owned deadlines. |
| `removeActivityAssignment`; `DELETE /:planId/assignments/:assignmentId` | Actual assignment/slot scope and management method. | Common others-assignment authority or separate finite own-slot route; recipient needs no independent self Use. No new assignee action is inferred. |
| `addActivityRole`; `POST /:planId/roles` | Existing plan-role ensure/create and source name rules; legacy management authorization differs from old browser admission. | Separate reachable Create plan roles; no slot-edit prerequisite. Internal default-role ensure for otherwise valid assignment adds no hidden creation prerequisite. |
| `updateActivityRoleAssignments`; `PUT /:planId/slots/:slotId/role-assignments` | Existing current-assignee role replacement under plan/slot/assignment locks with configured quotas. | Common coordination or finite own-slot coordination; no new assignees, offered-role edits or plan-role creation. |
| `addActivityTextField`, `updateActivityTextField`, `deleteActivityTextField`; `POST /:planId/text-fields`, `PUT/DELETE /:planId/text-fields/:textFieldId` | Field create/title/delete uses requirements; existing contents uses View; combined patch distinguishes components. | Separate Manage shared-text fields, Edit existing contents and Read shared-text fields; ordinary Read/information precede authoring. Preserve omitted content and whole patch validation. |
| `getActivityRequirements`, `updateActivityRequirements`; `GET/PUT /:planId/requirements` | Requirements-only management projection, complete calculations, bounded oversized paging; save uses source settings transaction, zero overrides and explicit removal IDs. | Separate retained requirements action and protected raw inputs; projected workload results do not expose raw overrides/calculation graph. Preserve hidden/former rows and excluded setting values. ST scope remains separate as below. |
| `getActivityRecommendations`; `GET /:planId/recommendations` | Recovery read deliberately does not reconcile or enqueue. | Common coordination plus required Read/information; preserve read-only behavior and safe projection. |
| `enterActivityRecommendations`; `POST /:planId/recommendations/entry` | Deliberate entry may reconcile persisted rows and enqueue generation. | Same common coordination; current authority must hold for effects, not just initial page admission. Preserve history/reconciliation distinctions. |
| `previewActivityRecommendations`; `POST /:planId/recommendations/warnings` | Read-only whole submitted review, full warning digest before disclosure filtering. | Same common authority; digest never grants rights. Hidden sibling fields/counts remain bounded by approved output. |
| `applyActivityRecommendations`; `POST /:planId/recommendations/apply` | Source locks plan/slots/assignments, checks review, applies selected operations, prepares every finite response before commit; later generation has distinct outcome. | Recheck current common authority/information under lock. Preserve committed Apply when follow-up generation fails; do not replay or reject committed assignments through later mutable context. |
| `generateActivityRecommendations`, `getActivityRecommendationJob`; `POST /:planId/recommendations/auto`, `GET /:planId/recommendations/auto/:jobId` | Explicit dispatch/coalescing and plan-scoped observation. Worker computes only; coordinator checks fingerprint/current job and persists via captured context. | Carry current authorized actor/context to actual async persistence and reevaluate there. Fingerprint is freshness evidence, not permission. Poll never dispatches. |
| `deleteActivityPlan`; `DELETE /:planId` | Genuine root ownership, source permanent-delete and file handling; invariant receipt before command. | Preserve source cascades and owner fact; no archive or contribution permission substitutes. |

Activity root View maps to ordinary Read, own assignments and existing text-content editing; actual participant
sources map to local participant Read. Requirements maps to field management and workload management; assignment
management maps to existing coordination/recommendations, role creation and offered-role configuration. `ITEM_EDIT`
maps to title/description/capacity/order/times/offered roles; narrow description and slot metadata sources stay narrow.
Root metadata supplies header/archive/whole-plan dates. Ownerless slots remain ownerless. Do not convert old
registration admission or headers into ordinary Read grants, or copy filtered roster input into canonical calculations.

The linked recommendation population is actual Event registrants plus current committed local assignees (AR03).
Pending suggestions, overrides, group/link membership and ownership do not enroll candidates. Linked personal
overrides retain their narrower registration rule. Approved ST01–ST04 remain separate Activity work: standalone
workspace; one current-assignee candidate population across validation/persistence; exactly five nonpersonal workload
inputs; and current-assignee override preservation. Permission adoption exposes shared decisions to existing
operations; it does not implement that separate feature or wait for a hypothetical future contract.

## Event and associations: complete supported operations

Evidence owners are [Event API router](../../src/backend/routes/api/v1/events.ts),
[Event controller](../../src/backend/controller/eventController.ts), [Event contract](../../contracts/api/v1/events.yaml),
[registration](../../src/backend/modules/event/participation/registration.ts), [linkage](../../src/backend/modules/event/linkage.ts)
and [EventService](../../src/backend/modules/database/services/EventService.ts). Route suffixes are relative to
`/api/v1/events`. Existing Event rules stay the integration boundary; unrelated Event redesign is not a P0 prerequisite.

| Supported operations and route | Current authority and lifecycle | Target adoption and boundary |
|---|---|---|
| `getEventCreateEntry`, `getEventCreateContext`, `createEvent`; create-entry/create-context/root POST | Account/Profile prerequisite, Event cross-field normalization; Event commits before defaults; uncertain later outcome retains possible image reference. | Applicable ND10 header Inherit and R8 joint Save must be adopted deliberately. Do not infer unselected Event catalogue/default values from list starters. Preserve Event validation and no speculative deletion. |
| `getEventResourceEntry`, `getEventGuestEntry`, `registerEventGuest`; entry/guest paths | Current Event page admission is an active Profile; guest workflow establishes identity. | Adopt settled permission Read/information at actual consumption; registration/identity semantics remain Event-owned. |
| `getEvent`; `GET /:eventId` | Detail/admin projection in Event snapshot, own registration and capacity counts; admin uses `ACCESS_ADMIN`. Description is currently included wholesale. | Independent ordinary Read and description output; own-registration context retains allowed logistics/dietary fields while GC02 gates description. No management bit implies all Event rights. |
| `getEventDuplicate`; `GET /:eventId/duplicate` | Current Duplicate copies finite Event form surface and source defaults; no attendance/invoices/image/archive; blank deadline draft follows current implementation. | Source Read/information + Duplicate, destination defaults and full-account creation; preserve supported content and Event-owned reset/preset semantics. |
| `getEventMetadata`, `updateEventMetadata`, `getEventSettings`; metadata GET/PATCH/settings GET | Field-filtered baselines, tokens, Event lock and cross-field checks; settings ACL is separate from normal metadata. | Finite title/description/header/archive plus approved location/paired dates; remaining registration/deadline/food/finance settings retain current owner. Common Access is not a business-content grant. |
| `saveEventRegistration`, `cancelEventRegistration`; `PUT/DELETE /:eventId/registration` | Actual actor's registration, capacity/dates/dietary checks, deadlines and bypass link rules. | Preserve source operations; new policy applicability uses live registration facts. Own saved dietary output survives hidden editing controls. No generic editable-item model for registration. |
| `getEventParticipants`; `GET /:eventId/participants` | One participants method currently returns name/email/arrival/departure/dietary plus date/food totals and allergy/comment lists. | Split local roster, INFO02 attendance, INFO03 contacts and INFO04 dietary output, including contextual names and complete respective derived totals. Do not filter canonical capacity/diet calculations or substitute zero for denied data. |
| `updateEventRegistrationDates`, `removeEventRegistration`; `PATCH/DELETE /:eventId/registrations/:registrationId` | Event-scoped management of actual saved registration; separate from self-cancellation and its deadlines. | Preserve guarded domain operations and containment; new permission does not absorb timing/deletion/finance decisions. |
| `listEventRegistrationLinks`, `createEventRegistrationLink`, `revokeEventRegistrationLink`; `GET/POST /:eventId/links`, `DELETE /:eventId/links/:linkId` | These are current Event deadline-bypass bearer links, guarded by registration management, not shared permission links. | Preserve exact owner and meanings. Never reuse their model to claim PL/CQ01 generic permission-link adoption. |
| `getEventThingsToDo`; `GET /:eventId/things-to-do` | Items/admin admission, then registration OR assignment-management prefilter, then linked child/card/lifecycle projection. | PN03 requires Event Read + child Read + Event card-display capability. Independently authorized nonregistrants may qualify. Connection inventory is separate, and private-parent grouping cannot expose parent context. |
| `deleteEventChild`; `DELETE /:eventId/things-to-do/:entityType/:entityId` | Host discovery then fresh actual matching Event relationship and child ownership; source child deletion owner retains cascades. | Preserve independent child ownership/containment; host visibility is not permanent-delete authority. No Event coordinator ownership transfer. |
| `archiveEventChild`, `restoreEventChild`, `setEventChildAutomaticArchival`; child lifecycle paths | Host discovery followed by source lifecycle operation; current parent/child locked authority decides. | Adopt child Manage archival and inherited-parent constraints; no connection grant becomes lifecycle permission. |
| `getEventDefaultsBaseline`, `updateEventDefaults`, `getEventAdminBaseline`, `addEventAdmin`, `updateEventAdmin`, `deleteEventAdmin`, `searchEventProfiles`; defaults/admin/profile paths | Shared current administration owner, masks/comparisons, finite safe profile picker. | Same personal/audience policy and independent management responsibilities; no future wildcard. Preserve Event lock fence for concurrent finance and policy writers. |
| `getEventHeaderBaseline`, `uploadEventHeader`, `deleteEventHeader`, `getEventHeader`; baseline/header paths | Independent header method, scoped token, safe upload and controller-admitted binary delivery. | Separate header maintenance/initial Inherit; ordinary Read controls binary content. Preserve file lifecycle and confinement. |
| `archiveEvent`, `restoreEvent`, `setEventAutomaticArchival`; lifecycle paths | `entityArchival`, current root lock and existing automatic schedule. Parent archival controls linked child lifecycle presentation. | Separate archival authority; preserve data/files and intentional lifecycle effects. |
| `deleteEvent`; `DELETE /:eventId` | Genuine ownership and existing Event source deletion/cascade/file behavior. | Preserve existing implementation boundary; permission review must not invent retention/destruction outcomes or silently broaden deletion authority. |

### Association transaction and disclosure contract

The live consumers are all three `search*Events`, creation flows, settings `changePackingEvent`/`changeDriversEvent`/
`updateActivityEvent`, current-parent projections, Event cards and lifecycle grouping. `event/linkage` already owns
candidate query scope, encrypted seek cursor, admitted selected option, recheck under source/destination locks,
expected old association and prepared completion. Replace its old child metadata/destination assignment rules with
the target connection operation contract rather than implementing parallel checks in each caller.

Attach requires independent child connection Read + Manage and destination Event connection Read + Manage;
replacement excludes Event-derived child consent; child unlink can use current mandatory source; Event-side unlink
rechecks both current Event rights and actual relationship. A connection Read panel exposes actual identifying
title/type/relationship/owner display, not descriptions, contents, contacts or financial records by implication.
Ordinary cards require their independent three predicates. A permission change to optional accepted pairs needs
current child Use plus matching management for every changed pair, and cannot authorize itself.

The mandatory positive two-Use connection floor applies to every qualifying actual link, including existing links;
local Deny/deselection cannot suppress it. Anonymous actors do not receive inheritance. Local values remain stored
for when the source ends. Derive finite new selections from current D1's typical enabled participant/own-action
and coordinator direction and existing selections from D2's actual behavior-preserving source map, without Event
proxies or blanket all/none fallback. Association lifetime must prevent old A→B→A selections from silently reviving.
This implementation specification does not reopen shared capability meaning or postpone the mandatory floor.

## Finance: complete supported permission touchpoints

Evidence owners are [finance router](../../src/backend/routes/api/v1/finance.ts),
[eventPoolController](../../src/backend/controller/eventPoolController.ts), [finance contract](../../contracts/api/v1/finance.yaml),
[invoice state](../../src/backend/modules/invoice/operations/state.ts),
[EventInvoiceService](../../src/backend/modules/database/services/EventInvoiceService.ts) and the existing
[invoice feature](../../src/backend/modules/invoice/). Finance remains source-owned; information gating and
contribution readers reuse its saved evidence/calculation/presentation rather than calculating new shares.
Routes below are relative to `/api/v1/events/:eventId/finance`.

| Supported operations and route | Existing admission and source effect | Permission integration disposition |
|---|---|---|
| `getEventFinance`, `getEventOrganizerFinance`; `GET /`, `GET /organizer` | Active Profile; participant requires actual registration; organizer requires `ACCESS_ADMIN` + `MANAGE_ASSIGNMENTS`. Own invoices/shares are distinct from organizer graph. | Preserve finance audience/ownership; INFO03 gates actor-visible email displays/selectors/search. Names needed for permitted saved financial meaning remain source-owned. No ordinary roster gate grants finance access. |
| `getEventFinanceBreakdown`; `GET /pools/:poolId/shares/:shareId` | Audience rechecked; actual Event/pool/share scope; participant sees own saved payer explanation. | Preserve signed saved evidence and payer/beneficiary distinction; retained contribution reading must not depend solely on current open participant pool. |
| `createEventFinancePool`; `POST /pools` | Current management method; Event fence for creation; feature validates actual registrations. | Adopt current evaluator within same fenced owner, not a new permission-owned pool operation. |
| `updateEventFinanceSettings`, `changeEventFinanceSubmissionState`; `POST /pools/:poolId/settings`, `/submission-state` | Management, pool revision/lifecycle; notification-only versus allocation input changes distinct. | Preserve validation and saved-share/recalculation semantics; permissions do not authorize broad finance redesign. |
| `recordEventOrganizerInvoice`; `POST /pools/:poolId/invoices/organizer` | Attributed Profile required before optional upload; source validates locked pool/event/attribution and proof ownership. | Preserve proof lifecycle and recorder versus beneficiary distinction; recording alone creates no surviving own financial entitlement. |
| `approveEventFinanceInvoice`, `declineEventFinanceInvoice`, `closeEventOrganizerInvoice`, `reviseEventFinanceInvoice`, `rejectAcceptedEventFinanceInvoice`; `POST /pools/:poolId/invoices/:invoiceId/{approve,decline,organizer-close,revise,reject-accepted}` | Current management; retroactive revise/reject additionally require actor Profile; source locked transition/revision checks and notification. | Preserve distinct finite operations, idempotence and audit records. Readable contacts do not authorize these writes or sending mail. |
| `updateEventFinanceAssignments`; `POST /pools/:poolId/assignments` | Management; saved enrollment/factors/exemptions, no automatic share recalculation. | Preserve complete canonical roster inputs and signed future/saved responsibilities; no viewer filtering of allocation inputs. |
| `addEventFinanceAdjustment`, `removeEventFinanceAdjustment`; adjustment POST/removal POST | Management, current event/pool membership, decimal precision/note checks; locked changes advance revision. | Preserve signed surcharge/rebate and idempotent removal effects; new Access inspection grants no mutation. |
| `updateEventParticipantFinanceTakeovers`, `updateEventOrganizerFinanceTakeovers`; `POST /pools/:poolId/takeovers`, `/takeovers/manage` | Participant own-coverage path versus management reassignment; current OPEN/assigned-payer/one-level checks repeated under lock. | Keep distinct actor/subject authority and source graph; no generic contribution transfer bypass. |
| `previewEventFinancePool`; `GET /pools/:poolId/preview` | Independent management preview, localized complete canonical decimal explanation and revision. | Preserve read-only preview; project contacts only if INFO03 permits. Preview/fingerprint is not authority to commit. |
| `closeEventFinancePool`, `recalculateEventFinancePool`; `POST /pools/:poolId/close`, `/recalculate` | Management; locked reviewed revision; saved snapshots, carried settlements, distinct postcommit notifications. | Preserve existing calculation owner and operation finality; no double execution or mutable postcommit admission. |
| `rollbackEventFinancePool`; `POST /pools/:poolId/rollback` | Management; restores saved local inputs without undoing settled transfers/shares. | Preserve accounting behavior; unrelated to permission-schema rollback or permission review cancellation. |
| `notifyEventFinancePool`; `POST /pools/:poolId/notify` | Management, saved revision/reachable payer selection; mail follows admitted transaction. | Preserve ordinary finance notifications. RF01/PN01 does not authorize a new access-change notice process, and INFO03 does not itself authorize email sending. |
| `settleEventFinanceShare`; `POST /pools/:poolId/shares/:shareId/settlement` | Management; signed saved balance, reversal/paid state and existing source lock. | Preserve actual saved obligation and settlement evidence; no summary-owned payment operation. |
| `submitEventInvoice`; `POST /pools/:poolId/invoices` | Active registered participant admitted before upload; source rechecks pool assignment/open state under lock, owns proof lifetime. | Preserve source action/eligibility; ordinary or retained Read alone grants no submit action. |
| `retractEventInvoice`, `closeEventInvoice`; `POST /pools/:poolId/invoices/:invoiceId/retract`, `/close` | Actual own invoice scoped before source operation; source revision/status rules and guarded own closure, no organizer override. | Preserve own-operation boundary; retained reading does not override a denied change/deadline. |
| `getEventInvoiceProof`; `GET /pools/:poolId/invoices/:invoiceId/proof` | Profile/context, actual Event/pool/invoice; submitter or independent management proof policy; confined storage/no-store. | Reuse guarded proof route in contributions, never expose raw path or unguarded URL. Preserve proof retention owner and saved attribution. |

`invoice/state.withInvoicePoolOperation` joins current management checks to DBAL Event-before-pool locking using the
captured actor and same manager. Event ACL/default writers share that Event fence. Participant/internal paths retain
their existing pool-only semantics; changing that scope needs evidence rather than an incidental summary wrapper.
Invariant responses are prepared before irreversible commands; some feature results are prepared under their
transaction. Existing notification delivery follows commit and does not make a successful mutation replayable.

Contact fields currently appear in `projectFinanceInvoice` and `projectFinanceParticipant` on organizer/chooser
paths; the future INFO03 guard belongs in the actual permitted output and match branches. Resolving an address
internally for an independently authorized delivery is not the same as disclosing it to the actor. Saved accounting,
proofs, correcting shares, covered beneficiaries without payer rows and recorder attribution must not be erased
to simplify a permission conversion or contribution reader.

## Document outputs, files, queries and background effects

| Current consumer and evidence | Current boundary | Required adoption / preserved boundary |
|---|---|---|
| [Activity document route](../../src/backend/routes/activity.ts): `GET /activity/:id/export/schedule` → `getScheduleExport` → `presentActivitySchedule` → [print template](../../src/backend/views/activity/export/schedule.pug) | Old linked/unlinked admission followed by Data export; complete slots/assignees/roles/shared text and source participant count. | Current ordinary Read + actual export action and each information output. Keep complete canonical calculations, safe schedule windows and the existing print pipeline; no invented Packing/Drivers export. |
| [Event document route](../../src/backend/routes/event.ts): `GET /event/:id/export/participants` → `getParticipantsExtended` → `createParticipantsPdf` | Profile admission and combined export/participant method; current PDF composes attendance/dietary/contact facts and totals. | Independently gate exact INFO02/03/04 outputs in API and PDF; export does not bypass information controls. Preserve source formatting/calculation owner. |
| Same Event route: `GET /event/:id/export/invoice-pools/:poolId/shares` → `getInvoiceSharesPdfData` → `invoice/exports.createInvoiceSharesPdf` | Login + management; complete saved ledger, private/no-store PDF. | Finance-owned export; preserve actual saved evidence and independently required contact output. No new generic finance export capability inferred. |
| All four `get*Header` operations and matching document header routes → [entityHeaderDownloadHandler](../../src/backend/middleware/entityHeaderDownloadHandler.ts) | Captured actor, controller read, storage confinement, readable-file check, private/no-store. | Replace only legacy admission semantics with target current Read. The current handler already authorizes; archive baseline's old unguarded delivery finding is retired as current defect. |
| Event document proof route and `getEventInvoiceProof` → `eventPoolController` → `invoice/proofs.getInvoiceProofPath` | Actual submitter/manager, event/pool/invoice containment and path confinement. | Reuse this route for own financial contributions; proof information and retention are source-owned, not copied into a permission record. |
| `event/linkage.getEventLinkOptions` → [EventService](../../src/backend/modules/database/services/EventService.ts) candidate query | Necessary candidate bit before LIMIT, complete reevaluation before projection; opaque cursor scoped to actor/filter, authorized lookahead. | Shared query/evaluator agreement for new exact capabilities; connection-identifying fields only. Count/paging cannot reveal disallowed source descriptions or private targets. |
| Overview → [userController](../../src/backend/controller/userController.ts) → [UserService](../../src/backend/modules/database/services/UserService.ts) participation/management/grouping/search/count/page query | Owned/delegated/actual-participation membership, existing layout/preferences; `addOverviewMatchProjection` currently matches description before display projection. | RF03 group discovery is eligibility, not access; ordinary cards need Read, manager-only Access route stays bounded. Guard description match before counts/paging. Private parents must not expose themselves or hide readable children. Existing overview owner retains layout/preferences. |
| `activity/autoAssignment` linked-plan context, requirements/availability engines, warning preview | Full source Event registrations, actual assignments, capacities, roles, saved overrides and sibling commitments; warning disclosure already separate. | Complete canonical facts first, permitted output second. Local roster Read does not grant Event attendance; permitted Event facts can appear in independently permitted Activity context without Event page entry. |
| `recommendationWorker` → `RecommendationJobCoordinator.run` → `autoAssignment` guarded persistence → [ActivityRecommendationService](../../src/backend/modules/database/services/ActivityRecommendationService.ts) | Worker computes only; coordinator fingerprint/current-job checks, captured Event/date context and root lock before replacing generated rows. | Add actual current actor permission/information at async write boundary. Keep job coalescing/TTL/staleness, source history and operation finality. Poll/read must not cause generation. |
| `invoice/notifications`, `invoice/settlementEmail`, `invoice/retention`, `invoice/proofs` and startup maintenance | Source business notifications, saved share/recipient context; proof/retention maintenance has dedicated ownership/locks and manifest evidence. | Do not convert background maintenance into request permission semantics or create historical contribution storage. Preserve files and durable evidence; RF01-specific processing remains unestablished and no new notices are implemented in P0. |

Live low-level helpers such as `fetchForView`, `fetchForDuplicate`, `createEntity`, `afterCreateItems`, direct
`updateProperties`/`updateItemAttr`/`updateItemDescription`/`deleteItem`, membership mappers, Event PDF composition and
Activity requirement/recommendation helpers are not additional public APIs. Their current callers are the feature
operations, flow composition and tests above. Future source contribution actions must reuse genuinely guarded
operations, not call a low-level DBAL/helper while omitting route/controller admission or locked authorization.
Removal of unused compatibility exports is not authorized merely by this inventory.

## Cross-domain contribution and access-change adoption

Source readers will be needed for real Packing assignments; owned Drivers offers even with no passengers;
passenger assignments; Activity assignments and assigned role descriptions; own Event registration; own invoices;
and saved financial payer/beneficiary responsibilities. Use source-owned live relationships rather than ordinary
overview membership as a completeness assumption. Browser-local Packed marks, suggestions, overrides and
needed-by-everyone grouping do not become saved personal commitments.

Retained reading is read-only and tied to control of the actual responsible Profile. It opens no prohibited page
and creates no Allow. A coordinator or proposed transfer recipient uses their own authority rather than borrowing
the subject's entitlement. Independently controlled root descriptions/shared text remain gated; exact own item/role
descriptions, counterparts and saved dietary/financial fields follow their approved finite scopes. Proof links
retain the source guard. Do not introduce a historical snapshot of removed assignments or private contact data.

General-audience policy edits explain possible effects without per-Profile discovery. Direct Personal changes assess
the actual edited Profiles; group, link, association and Profile-transfer operations retain their applicable assessment
and actor-facing projection. Remaining commitments warn without vetoing an otherwise valid
initiating change. Separately confirmed source actions commit separately, use existing guarded routes and retain
their results if the later draft is cancelled. Recheck current authority/material consequences before the initiating
commit. Neither a filtered review nor warning acknowledgement supplies hidden identity disclosure, mutation,
deadline exception or RF01 notice processing authorization.

## Verification anchors and work disposition

The following current test owners supply useful scenarios, not a claim that this inventory executed them. Later
authorized implementation should change assertions superseded by the handover and retain unrelated production
protections. Tests of old public method-only editing or registration/external signup cannot define the target by
themselves; current code likewise cannot override approved target decisions.

| Adoption boundary | Existing test owners and future observable checks |
|---|---|
| Shared policy source and current authority | [permission workflows](../../tests/integration/permission-workflows.spec.ts), [shared administration](../../tests/integration/shared-permission-administration.spec.ts): finite source conversion, zero versus absent evidence, no implicit Read, current authority per responsibility, atomic stale/unauthorized Save. |
| Packing operations | [public actions](../../tests/integration/packing-public-actions.spec.ts), [management API](../../tests/integration/packing-management-api.spec.ts), [Packing API](../../tests/integration/packing-api.spec.ts), [management UI](../../tests/frontend/packing-management-ui.spec.ts): target authoring Read, finite own-item/flag exception, full patch rejection, no hidden assignees, current comparisons/capacity/cascades. |
| Drivers operations | [Drivers v1](../../tests/integration/drivers-v1-api.spec.ts), [Drivers workflows](../../tests/integration/drivers-workflows.spec.ts), [Drivers UI](../../tests/frontend/frontend-drivers.spec.ts), [Drivers system](../../tests/e2e/frontend-drivers.spec.ts): provider/passenger separation, removal-only own-offer route, no capacity occupancy for provider, precommit preparation and private projection. |
| Activity data/actions/async | [Activity v1](../../tests/integration/activity-v1-api.spec.ts), [production boundaries](../../tests/integration/activity-production-boundaries.spec.ts), [interlinking](../../tests/integration/activity-plan-interlinking.spec.ts), [job unit tests](../../tests/unit/activity-recommendation-jobs.spec.ts), [recommendation UI](../../tests/frontend/frontend-activity-recommendations.spec.ts): AR01 take/leave, independent roles/text/fields, complete calculation versus permitted output, revocation before async persistence, final Apply and failed follow-up generation. |
| Event links/cards/information | [Event API](../../tests/integration/event-api.spec.ts), [Event workflows](../../tests/integration/event-workflows.spec.ts), [Event UI](../../tests/frontend/frontend-event-page.spec.ts), [Event system workflows](../../tests/e2e/frontend-event-workflows.spec.ts): new/existing mandatory floor, independent attach/replace/unlink, nonregistrant card eligibility, INFO02/03/04 and exact GC02 own-registration scope. |
| Finance boundary | [finance permission concurrency](../../tests/integration/finance-permission-concurrency.spec.ts), [invoice workflows](../../tests/integration/invoice-workflows.spec.ts), [proof lifecycle](../../tests/integration/invoice-proof-lifecycle.spec.ts), [history changes](../../tests/integration/invoice-history-changes.spec.ts): Event fence/revocation-before-lock, participant versus manager, contacts independent from mail authority, surviving signed evidence and guarded proofs. |
| Archival and files | [entity archival](../../tests/integration/entity-archival.spec.ts), [archival migration](../../tests/integration/entity-archival-migration.spec.ts), [Activity property integrity](../../tests/integration/activity-property-integrity.spec.ts): no archive data/file deletion, parent restrictions, exact independent schedule, title/date/header separation and preservation. |
| Existing retained document output authorization | [retained-output authorization](../../tests/integration/retained-output-authorization.spec.ts): real account/guest identity hydration, persisted Session without hydrated relation writes, Activity/Event/finance export audience grants, current revocation and PDF/HTML delivery. Preserve this current protection; the test does not establish the new shared surviving-contribution feature. |

P0 completes operation classification and a current-source adoption map. D1's new-association initializer now
implements the finite shared selection separately from mandatory connection inputs. Committed Personal-change email
and ordinary denial guidance use their existing access and entry owners. D2 conversion and actual legacy item-policy
representability remain later implementation/evidence work. P0 does not claim active
target callers exist.
All later conversion uses the normal settings-aware TypeORM process, explicit migration SQL/shared guards and
disposable historical-schema evidence. Preserve original stored policy evidence and business/identity/file records;
an unrepresentable state must refuse conversion and remain reviewable rather than be dropped or silently widened.
No hypothetical out-of-scope feature completion is required before technical work on the settled shared contracts.
