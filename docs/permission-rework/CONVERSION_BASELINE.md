# Permission conversion baseline and preservation contract
<!--
documentation-metadata
audience: permission rework maintainers; database migration authors; reviewers
owner: permission rework maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: historical P0 mask, schema and conversion-state inventory with current MC3 preservation boundary
source-anchors: docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; src/backend/modules/lib/permissions.ts; src/backend/migrations/1795564800000-ConvertPermissions.ts; tests/fixtures/permissions/predecessorEntities.ts; src/backend/modules/database/utils/migrations/; contracts/api/v1/common.yaml; package.json
next-review: next-authorized-permission-rework-phase-or-source-change
-->

## Scope, authority and completion meaning

The inventory below records the P0 predecessor, including each stored legacy bit and consumer. The current
normalized release uses the [permission reference](../PERMISSIONS_REFERENCE.md) and [current source plan](IMPLEMENTATION_PLAN.md).
The [MC3 amendment](AUTHORIZATION.md#operative-amendment-mc3-startup-migration-deferred--2026-11-24)
keeps future startup migration stopped and TypeORM responsible for application and tracking. Preserve exact
business data and conversion evidence during preparation. Any later authorized completed migration must leave
no obsolete predecessor state in the productive dataset.

**2026-10-30 correction:** P0/P1 is explicitly resumed; migration remains a later phase. The [exact audit](HANDOVER_AUDIT.md)
withdraws the manufactured MC01/PC03-versus-D2 conflict. OI02 explicitly preserves legitimate ongoing behavior
with approved exceptions; MC01's removed admission bypass is one of them. Apply the actual finite maps and
exceptions, not blanket legacy boolean equality. Shared capability validity does not make an unused old bit a
consumed migration source. No migration, source-row change or installed-data inspection has occurred.

This is P0's source and representable-state contract at commit
`64f200a8eb5aa89f95f07b41cdfa4d066999257a`. The maintainer's 2026-10-30 answers select the current implemented
baseline only, normal TypeORM migration delivery and **no data loss**. No later work or decisions followed the
27 October handover before this task; current-task amendments remain separately recorded. This document authorizes
no entity, migration, runtime or database change. P0 completes the
inventory and conversion requirements; it does not perform conversion or certify production data.

The selected [profile](PROFILE.md) and [authorization](AUTHORIZATION.md) own task scope. The complete future
sequence belongs to the [implementation plan](IMPLEMENTATION_PLAN.md). Detailed current business operations and
transport adoption belong to [domain operations](DOMAIN_OPERATIONS.md) and [caller inventory](CALLER_INVENTORY.md).
Those inventories complement this document's exhaustive 21-bit and storage-state classification; they do not
establish a second permission interpretation.

No installed-data export, historical-release survey or private database inspection is a P0 prerequisite. The
baseline schema and its validators can represent more states than ordinary screens usually create. Future
migration preflight must classify the actual target data itself against this finite contract. Unexpected states
must remain intact and cause a controlled refusal; their possible existence does not block recording P0 now.

Data preservation and effective authority are separate. Approved removal of an entry bypass, the item-owner
Packing flag shortcut or a generic item-policy layer changes authorization; it does not authorize deleting original
policy evidence, business records, identity, timestamps or files. Unknown policy meaning must not be silently
invented to make a conversion complete. The [O1 amendment](AUTHORIZATION.md#operative-amendment-verified-legacy-orphan-cleanup--2026-11-19)
permits narrowly scoped removal of legacy rows for verified absent objects before conversion.
The [R12 amendment](AUTHORIZATION.md#operative-amendment-r12-verified-live-item-permission-disposition--2026-11-25)
permits retirement of permission rows for verified live items after reconciliation, including their original masks and metadata.

## Current sources and exact evaluation

This section uses “current” in the sense of the recorded P0 source commit. The normalized release uses the
permission reference linked above.

The predecessor mask catalogue is [permissions.ts](../../src/backend/modules/lib/permissions.ts). Its 21 bits cover
positions 0 through 20, with `ALL_MASK = 2097151` (`0x1fffff`). The seven preset names are `FULL_EDIT`, `FULL_ITEM`,
`FULL_MANAGE`, `FULL_DATA`, `FULL_ACCESS`, `ADMIN` and `DEFAULT_ENTITY`. Preset selection is an input transformation;
the database stores the resulting number, not its preset origin.

At P0, creation supplies Public `DEFAULT_ENTITY = 552960` (`0x87000`: registration, View, Create and Items),
with Event additionally supplying Participant `ACCESS_PARTICIPANTS = 131072`. Other creation audience keys are
absent. The complete generated preset composition remains in the existing
[permission reference](../PERMISSIONS_REFERENCE.md); it is not duplicated as another normative catalogue here.
Creation inputs are distinct from saved existing-resource sources and must not be retroactively reapplied.

At P0, the predecessor evaluator combined the original mask sources. A matching
active Profile owner immediately receives `ALL_MASK`. Otherwise the effective mask ORs the same subject's named
Profile row, Public row, broad Guest row when the Profile belongs to a Guest **or** User, Authenticated row when it
belongs to a User, and Participant row when `isRegisteredForEvent` qualifies at the subject's Event. That helper
also treats Event ownership as registration. A standalone subject has no Participant input. Event registration
activates the child's own Participant mask; it does not import the Event's policy mask.

The predecessor evaluates items independently from the containing root. Their `profile_id` supplies item ownership;
item audience/personal rows use the item's type and ID. `PermView.has` sees the item's own mask only; `allow` accepts
the item mask or a route-declared parent alternative. Composite `hasPerm` checks require all requested bits.
Batch evaluation preloads named/audience rows, registrations and owned Events into actor-local caches. The target
must replace these semantics coherently, including their SQL discovery equivalents.

Predecessor ordinary admission is not equivalent to `ACCESS_VIEW`: standalone active Profiles and linked Event members
can enter without that bit. The target's approved Read checks remove that bypass. No conversion may turn those
entry facts, owner masks, prior visits, control visibility or an empty personal row into an invented Read grant.

## Complete bit and consumer classification

Each row identifies all current semantic consumer families, including shared method/property declarations and
projection-only uses. Within a family, the domain/caller inventories identify individual public operations. A bit
being stored or displayed is not evidence of a corresponding guarded operation on every resource. Survey handling
remains its existing feature-specific contract under DEC-001/DEC-005.

| Legacy key / decimal / hex | Current consumers and boundaries | Approved target disposition or explicitly unresolved remainder |
|---|---|---|
| `EDIT_TITLE` / 1 / `0x1` | Shared root title property; Activity slot title has this item bit or parent `ITEM_EDIT`. Packing/Drivers item titles instead use item `EDIT_META`. | Equivalent supported root title edit; root `ITEM_EDIT` mappings cover child titles. Actual item rows remain subject to PC01, never promoted to roots. |
| `EDIT_DESC` / 2 / `0x2` | Shared root description property and dedicated Packing/Drivers root description; all three item descriptions accept item `EDIT_DESC` or parent `ITEM_EDIT`/`ITEM_EDIT_DESC`. | Root general-description edit at that source; child-description authority comes from approved root mappings or finite ownership. Information Read is independent. Item-only source treatment remains PC01 residual. |
| `EDIT_CAPACITY` / 4 / `0x4` | Event `maxParticipants`; Activity slot `maxAssignees` through item bit or parent `ITEM_EDIT`. Packing/Drivers capacity uses item `EDIT_META`. | Preserve Event capacity validation/authority within its existing owner; finite root `ITEM_EDIT` splits module item capacities. No cross-module capacity alias. Item row residual remains explicit. |
| `EDIT_META` / 8 / `0x8` | Header upload/removal; child Event association; archival/restore and applicable scheduling; Activity whole-plan dates; Event dates/location/deadline/timezone and date/cancellation settings; Packing/Drivers item title/capacity/attributes and Packing flag; Activity slot times and inline metadata admission. Activity UI also uses this for role-creation admission in addition to server `MANAGE_ASSIGNMENTS`. | Split header, archival and Activity plan dates. Connection rights replace association authority. A complete original Event Configure bundle includes this bit; an incomplete row has no separate location or paired-date grant under the later R4 approval. Item sources cannot become generic ACL or root grants. |
| `ITEM_ADD` / 16 / `0x10` | Packing item, Drivers offer and Activity slot creation; output capabilities/controls. Ordinary valid initial payload does not require every later edit bit. | Common Add items only on the supported containing roots. Packing flag retains its separately required ordinary authority. |
| `ITEM_EDIT` / 32 / `0x20` | Three collection reorder operations; broad parent alternative for child fields. Activity slot reorder/day-order and field mutations retain actual chronology/containment rules. | Packing: title/description/capacity/order/flag; Drivers: title/description/capacity/order; Activity: title/description/capacity/order/times/offered-role configuration, at the original root/source. No global ordering/capacity capability. |
| `ITEM_DELETE` / 64 / `0x40` | Whole child deletion on Packing/Drivers/Activity through item or parent; controls. Dependency cascades are source-owned. | Common whole-entry removal at supported roots, preserving exact cascades and finite own-item alternative. Item-only grants require PC01 classification. |
| `MANAGE_ASSIGNMENTS` / 128 / `0x80` | Packing/Drivers remove another saved assignment/passenger; Activity assignment/role coordination, plan-role creation, offered-role edits, recommendation generation/review/apply and deadline bypass; Event attachment destination/selector and associated projection; Event Finance management, proof access and organizer projections. | Common existing others-assignment coordination at original source; Activity role creation/offered-role mapping as approved. Connection operations split to their finite rights. Finance/deadline behavior stays in current guarded owners; no generic role or finance redesign. Each consumer must be accounted for before retirement. |
| `MANAGE_REQUIREMENTS` / 256 / `0x100` | Event dietary-required/comment/post-deadline dietary settings; Activity requirement rules, overrides, workload settings and shared-text structural/title administration; workspace/control projections. | Split Activity participation requirements from shared-text field management. Preserve Event dietary settings within current owner; information Read never authorizes edits. |
| `MANAGE_REGISTRATIONS` / 512 / `0x200` | Event registration-link creation/administration and supported registration administration, through the shared Event method map and controller. | Existing Event registration operations remain independently guarded. Generic permission links are new independent objects; do not convert registration-link rows into them. |
| `DATA_EXPORT` / 1024 / `0x400` | Activity schedule document route/settings export URL; Event participant PDF requires this **and** `ACCESS_PARTICIPANTS`. | Supported Activity/Event export only, with independent content/information reads and actual output filtering. No invented Packing/Drivers or generic finance export. |
| `DATA_DUPLICATE` / 2048 / `0x800` | Event/Packing/Drivers/Activity duplicate-source flows, settings/control projection; completion also has full-account creation requirements. | Existing Duplicate with source ordinary/information Read and normal destination initialization. Do not copy source policies, groups, memberships or generic links. |
| `ACCESS_REGISTRATION` / 4096 / `0x1000` | Event registration method and matching client feedback. Stored in all-module global presets/defaults although other roots do not acquire Event registration from it. | Preserve existing Event admission/registration owner and rules. Non-Event stored selection is retained as original evidence, not converted into Add/self-contribution/Read by name. |
| `ACCESS_VIEW` / 8192 / `0x2000` | Nonparticipant linked-resource admission; Packing/Drivers self take/release; Activity self-assignment and shared-text content edit; parent Event URL/archival link projection; recommendation sibling visibility with participant Read; ordinary overview links. | Actual supported root selections map to ordinary Read; Packing/Drivers also self-contribution and PV03 participant Read; Activity also own assignments and existing shared-text content edit. Preserve original source/audience, not current person snapshots. |
| `ACCESS_CREATE` / 16384 / `0x4000` | Registry, default/preset and matrix/wire data; no current sole top-level-create guard. | Preserve stored input evidence; do not invent a new create/management grant. Actual top-level creation remains its current account/feature workflow. |
| `ACCESS_ADMIN` / 32768 / `0x8000` | Event administration-dashboard admission; private organizer Finance projection also requires `MANAGE_ASSIGNMENTS`; UI admin capability. It is not the permission-management bit. | Existing Event administration and organizer-view boundary remains independently represented in caller mapping. Do not expand this into all Share/Appoint/Pass or protected ownership. |
| `MANAGE_PERMISSIONS` / 65536 / `0x10000` | All four supported root audience and personal administration methods, settings visibility, narrow baselines and controller mutations; no groups exist yet. | AM01 finite independent Share/Appoint/Pass Allows at actual original source for applicable approved target capabilities, without Use/Read or future wildcard. AD inspection is derived separately. |
| `ACCESS_PARTICIPANTS` / 131072 / `0x20000` | Event participant rows/names/contact/dietary/attendance/API/PDF; Activity participant/slot-assignee output and counts, sibling recommendation visibility; Event export compound predicate. Packing/Drivers currently emit assignment names without this bit after page admission. | Common local participant Read from actual supported Event/Activity sources. Actual Event selections additionally attendance/contacts/dietary Read, at original personal/audience source. Packing/Drivers participant Read instead follows approved root View/PV03 mapping; do not invent a consumed meaning for their unused participant bit. Information contexts remain independent. Actual item/slot rows are PC01 residual rather than silently widened. |
| `ITEM_EDIT_DESC` / 262144 / `0x40000` | Narrow parent alternative for Packing/Drivers/Activity item descriptions. | Supported root item-description edit only. It does not grant root-description edit or other item fields. |
| `ACCESS_ITEMS` / 524288 / `0x80000` | Event related-entity list/card display method and projection; globally stored in defaults. | Preserve Event ordinary-card capability with Event Read **and** child Read. It is not connection inventory, attachment management or blanket child access. Non-Event unused values remain evidence. |
| `ITEM_EDIT_META` / 1048576 / `0x100000` | Activity slot time/metadata narrow parent alternative. Packing/Drivers deliberately do not accept it for item attributes. | Supported Activity root slot-time edit only. No inferred Packing/Drivers grant. |

The P0 property and method declarations and these feature paths grounded the original mask families. The
[native converter](../../src/backend/migrations/1795564800000-ConvertPermissions.ts) owns the release mappings.
Feature paths include the
[Packing controller](../../src/backend/controller/packingController.ts),
[Drivers controller](../../src/backend/controller/driversController.ts),
[Activity controller](../../src/backend/controller/activityController.ts),
[Activity slot policy](../../src/backend/modules/activity/participation/slots.ts),
[recommendations](../../src/backend/modules/activity/recommendations/recommendations.ts),
[Event linkage](../../src/backend/modules/event/linkage.ts),
[Event controller](../../src/backend/controller/eventController.ts),
[Invoice controller](../../src/backend/controller/eventPoolController.ts),
[Invoice state](../../src/backend/modules/invoice/operations/state.ts),
[archival feature](../../src/backend/modules/entityArchival.ts),
[Activity export route](../../src/backend/routes/activity.ts) and
[shared entity access/property projections](../../src/backend/controller/entity/) and
[list settings projection](../../src/backend/modules/lists/metadata.ts).
The frontend and retained print consumers are identified separately in the caller inventory. Display-only uses
cannot upgrade a storage bit into a semantic grant.

## Policy tables, keys and related identity

The table below records the historical source definitions and the related application entities. Exact physical UUID storage, timestamp precision,
character set/collation and generated foreign-key names depend on the actual baseline schema and existing migrations;
future preflight inspects those attributes rather than blindly converting them to a presumed `varchar(36)`.

| Owner/table | Current stored columns and keys | Referential/lifetime facts |
|---|---|---|
| [EntityPermissions](../../tests/fixtures/permissions/predecessorEntities.ts), `entity_permissions` | Numeric generated `id`; `entity_type varchar(32)`; `entity_id char(36)`; enum `audience` = participant/guest/authenticated/public; unsigned INT `perms`, default 0; inherited created/updated timestamps. Unique index `uk_entity_perm_audience(entityType,entityId,audience)`. | No resource/item foreign key: polymorphic type/ID integrity is not enforced by a root FK. A zero row is real saved evidence. |
| [EntityAdminAssignment](../../tests/fixtures/permissions/predecessorEntities.ts), `entity_admin_assignments` | Numeric generated `id`; same polymorphic type/ID and unsigned mask; Profile relation `profile_id`; nullable INT `created_by`; timestamps. Unique `uk_entity_admin_assignment_user(entityType,entityId,profile)`. | `profile_id` references the retained Profile. `created_by` is scalar account attribution. No declared issuer or root/item FK. |
| [Profile](../../src/backend/modules/database/entities/user/Profile.ts), `profiles` | UUID `id`, name, nullable migration token/expiry, default flag; nullable `user_id`/`guest_id`; timestamps. | User relation and one-to-one Guest relation SET NULL on deletion, CASCADE on update. Transfer moves control of the same UUID; it does not move grants to a different Profile or merge Profiles. |
| [BaseEntity](../../src/backend/modules/database/entities/abstract/resources.ts), root tables `events`, `activity_plans`, `packing_lists`, `drivers_lists`, `surveys` | UUID root ID, actual `owner_id`, title, nullable description/header path, archival timestamp; feature fields stay in their entities. | Root ownership references the retained Profile independently of stored policies, administrators and assignments. |
| [UuidProfileEntityItem](../../src/backend/modules/database/entities/abstract/profiles.ts), `packing_items`, `drivers_items`, `activity_slots` | UUID item ID; stored `profile_id` owner, title/description/tracking, `entity_id` containing root; actual module fields. | Items follow their containing root. Initial Packing/Activity items can remain ownerless. Preserve actual ownership independently of assignees and root creator. |
| [EventRegistration](../../src/backend/modules/database/entities/event/EventRegistration.ts), `event_registrations` | Numeric registration ID; Profile/Event relations; arrival/departure dates and saved dietary relations. | Genuine registration is an actual row. Helper-implied Event-owner membership is not an extra row to manufacture. Preserve numeric registration identity used by Finance. |
| [EventRegBypassLink](../../src/backend/modules/database/entities/event/EventRegBypassLink.ts), `event_reg_links` | UUID, Profile/Event, token varchar64 (unique), `created_by`, smallint `max_uses`/`used_count`, nullable expiry/revocation/use timestamps. Unique `uk_event_token(event,token)`. | Existing Event registration capability follows the Event. Profile detachment preserves the link. Preserve its counters with the original credential. |

The root association columns `event_id` on Packing, Drivers and Activity reference the real Event with DELETE/UPDATE
CASCADE. Association alone stores no optional accepted-pair selection and no new protected child ownership.
The polymorphic `char(36)` target also accommodates stringified numeric item identities such as an Event registration;
it is not proof that every target is a UUID. Resolve target kind and real identity before comparison. Reuse existing
UUID equivalence only for UUID identities; never reinterpret decimal IDs, token bytes or opaque comparison evidence.
Current schema contains no resource-owned permission groups, generic permission links, normalized Allow/Deny
decisions or optional accepted-pair store. Future migration must not pretend those target objects already exist.

### Relevant migration identities and physical constraints

Current entities plus the baseline migration registry are the input. This is not a requirement to support or replay
older release schemas. No new migration timestamp/name is selected in P0. No applied migration is rewritten, renamed,
removed from history or replayed by this work.

| Existing identity | Relevance and constraint |
|---|---|
| [AddItemOwners1785163809347](https://github.com/JulianiusM/Surveyor/blob/3590f85ffca4a933679f8393bf3d6bbbc3258650/src/migrations/1785163809347-AddItemOwners.ts) | Historical nullable Packing/Activity User/Guest ownership references; helper preflight preserves physical reference storage and refuses populated destructive reversal. Its legacy columns are not a second current permission source to invent. |
| [AddProfiles1785610467095](https://github.com/JulianiusM/Surveyor/blob/3590f85ffca4a933679f8393bf3d6bbbc3258650/src/migrations/1785610467095-AddProfiles.ts) | Introduces Profile ownership/membership mappings and current profile-based uniqueness/FKs. Existing application baseline is the post-conversion Profile model. |
| [UpdateTracking1785614240136](https://github.com/JulianiusM/Surveyor/blob/3590f85ffca4a933679f8393bf3d6bbbc3258650/src/migrations/1785614240136-UpdateTracking.ts) | Policy and other tracking columns use historical `timestamp(6)` preservation. Future copying must not reset timestamps through ORM save/upsert side effects. |
| [AddRegistrationDeadlineSettings1786335515684](https://github.com/JulianiusM/Surveyor/blob/3590f85ffca4a933679f8393bf3d6bbbc3258650/src/migrations/1786335515684-AddRegistrationDeadlineSettings.ts) | Existing Event settings consumed through `EDIT_META`/requirements authority; preserve migration identity and approved R7 historical correction, do not replay it. |
| [IncreaseFreeTextLimits1789776000000](https://github.com/JulianiusM/Surveyor/blob/3590f85ffca4a933679f8393bf3d6bbbc3258650/src/migrations/1789776000000-IncreaseFreeTextLimits.ts) | Current full descriptions/text can exceed older widths. Migration evidence must preserve full text bytes/values and file references. |
| [AddEntityArchival1789862400000](https://github.com/JulianiusM/Surveyor/blob/3590f85ffca4a933679f8393bf3d6bbbc3258650/src/migrations/1789862400000-AddEntityArchival.ts) | Current archival/preference storage and related queries remain; changing permission semantics does not delete or move business/lifecycle data. |
| [AddInvoiceProofFiles1793059200000](../../src/backend/migrations/1793059200000-AddInvoiceProofFiles.ts) and [AddActivityRecommendationPairing1793232000000](../../src/backend/migrations/1793232000000-AddActivityRecommendationPairing.ts) | Existing proof and recommendation dependents are preservation sentinels. Permission migration neither reimports files nor rewrites recommendation/financial histories. |

`AddProfiles` names current personal uniqueness `uk_entity_admin_assignment_user` and Profile FK
`FK_8c6662705ae5eb730b1fb9c9a61`. It records Profile control FKs
`FK_9e432b7df0d182f8d292902d1a2` (User) and `FK_74c607202390168d8cb82bfd1eb` (Guest).
Recorded item-owner FKs are `FK_d6105c3023345bcce04315a5348` (Packing),
`FK_65f5d44f8502c7993c5909abf46` (Drivers), and `FK_e579c5629494fd4d816c50c667b` (Activity).
Their root-containment FKs are respectively `FK_4071e785ceac4c6d7099dba956c`,
`FK_60fe7fbeb7989e3d57e25497433` and `FK_68a28d504f04eec65cf934c90ea`.
Names identify source evidence, not permission to drop a differently named equivalent FK. Inspect actual structure.

The current migration files do not constitute an independent historical CREATE migration for every baseline table;
empty-schema initialization also uses entity metadata. No fabricated permission-table creation migration is assumed.
The future upgrade must be tested from the current baseline's real schema and migration state, not only by running
schema synchronization against target entities.

## Representable source states and non-loss disposition

| Source state possible at this baseline | Required conversion handling |
|---|---|
| Personal or audience row absent | Preserve absence. Do not create a positive decision from runtime default rendering or previous page admission. |
| Real personal mask 0 | Preserve logical personal header and original row/metadata; no decision rows are required. `getIds(mask=0)`/managed discovery currently observes presence. |
| Real audience mask 0 | Preserve original row evidence; target Inherit is not explicit Deny. Do not report original zero and original absence as identical stored evidence. |
| Public and broad Guest both contain mapped selections | Merge their positive semantic results into one Profile policy without overwriting either original input or duplicating target decisions. Keep both original rows. |
| Every known bit independently set, all-mask, overlapping sources | Decompose exact saved selections at their original source; no expansion by preset label or owner shortcut. Resolve target specificity through the new evaluator. |
| Reserved bit positions 21–30 | Authored v1 numeric inputs admit up to 2147483647 and the numeric collector deliberately preserves future bits. Retain entire mask; classify unsupported meaning and refuse activation where conversion is unresolved. |
| Bit31 / unsigned value up to 4294967295 | Current unsigned INT storage and direct nonnegative mask adapters can represent values above the v1 signed cap. Preserve unsigned value exactly; avoid JavaScript signed bitwise truncation during conversion/reconciliation. A known-mask AND is insufficient preservation. |
| Item personal/audience rows, including owner or nonowner recipient | R12 retires the original rows for verified live Packing items, Drivers items and Activity slots. PC01 and R9 prohibit a target item policy or promotion to a root. Preserve actual ownership, assignments and business records. |
| `eventRegistration`/`surveyItem` or Survey root policy rows | These are declared `CombEntityType` values and storage accepts them, though current Survey workflow excludes the general system. Preserve originals; do not silently adopt general Survey permissions or create operations from type availability. |
| Verified missing legacy policy target | Under O1, check the canonical UUID directly in the owning table with writers stopped. Only Event, Packing, Drivers and Activity roots, Packing and Drivers items, and Activity slots qualify. Delete only the original row in either legacy permission table and create no target policy. |
| Unsupported type spelling, inconsistent identity or existing item with a broken parent link | `entity_type` is varchar32 and root ID has no FK. Preserve the row and refuse unexplained states. A failed parent join cannot prove that the item itself is missing. |
| Missing/invalid Profile FK or duplicate semantic keys | Current valid constraints disallow many such cases, but disabled/mismatched constraints are schema deviations to refuse before mutation. Preserve the evidence and avoid choosing an arbitrary winner. |
| Ownerless Packing item/Activity slot | Retain NULL/missing owner and business records. Do not derive ownership from a grant, assignee or root owner. Genuine later ownership remains live source-owned fact. |
| Existing real Event association | Apply mandatory CN01 positive connection floor on activation. Preserve actual association. Optional initialization follows the current D2 behavior-preserving direction and exact source mapping, separately from D1 new starters; no blanket all/none fallback from missing rows. |
| Profile changes between Guest/full-account control | Preserve same Profile UUID, personal policy and relationships. New audience branch follows current control; no membership or accepted personal grant copying. |
| Legacy grant no longer sufficient for ordinary entry/action | Preserve original evidence and apply explicitly approved target Read/finite-action rules. Record intended authority difference, not a claim of identical old/new behavior. |

## Finite conversion rules and remaining source evidence

At the same supported root and original subject, approved mappings create positive **Use** decisions for their
finite target actions. Public and broad Guest map to Profile; Authenticated maps to Full account. Participant remains
the actual supported live relation. Everyone has no new ordinary-decision rows on migrated resources. Original masks
are not Deny masks, and an unset bit is not an explicit Deny to manufacture.

The 21-bit table supplies each finite action split. Separately, OI02 initializes the specified existing-root Profile
own-item actions and formerly always-readable root-description/shared-text information. These are targeted approved
initializers, not creation-default copying or general Read manufacture. AM01 maps actual permission-management
selections to independent finite Share/Appoint/Pass decisions without automatic underlying Use. No future capability
wildcard follows. Existing Event description and connection mappings retain GC02/CN02's attributed scope, while
every existing supported association receives CN01's mandatory floor.

R12 supersedes M7's original-row retention for verified live items. Verify the canonical item identity and its
actual parent of the expected type. Keep the item, actual ownership and assignments. The permission row supplies
no item or parent grant. An existing item with a broken parent link refuses conversion. O1 separately governs
directly verified absence of the typed item.

The handover originally left optional initialization unselected. The current task's D1 supplies a typical enabled
participant/own-action and Event-coordinator inheritance direction for new links; D2 separately supplies legitimate
behavior preservation for existing links. Derive the exact finite implementation against those directions and
actual sources, with shared identities available and module-only definitions local. Do not reask the rejected
Event-proxy or admission-compatibility proposals. CN01 remains mandatory on every qualifying link. Migration
does not send Personal-change mail. The approved mail follows an actual committed Personal edit.

M2–M5 replace the earlier individual Event confirmations. Partial Configure stays unset, old Admin creates no
organizer grant, and existing Event Read and Configure govern both organizer Finance views and commands.
The later [R4 approval](AUTHORIZATION.md#operative-amendment-reconciliation-decisions-r1r4--2026-11-24)
supersedes GC01 for an original Edit Meta row lacking capacity or requirements authority
on that same row. Preflight records the exact source omission without asserting a recipient has lost effective
authority from other sources. Preserve header, archive and all other independent mapped grants and the original
source evidence. M6 retains the local child policy and mandatory connection authority while
omitting an optional pair if its full current and future scope cannot be preserved without expansion. Preserve
existing optional selections on an exactly admitted populated target, including empty selections. The approved
Public-to-Profile mapping still governs requests without a selected Profile.

## Future normal TypeORM migration safeguards

These requirements constrain later authorized migration work; no executable implementation is included in P0.
The [MC3 startup deferral](AUTHORIZATION.md#operative-amendment-mc3-startup-migration-deferred--2026-11-24)
keeps startup migration outside current work. The established owner for migration application and tracking is TypeORM.
Use [package scripts](../../package.json), [the settings wrapper](../../scripts/runMigration.ts),
[migration datasource](../../migrationDataSource.ts), the generated DB index and existing
[migration guards](../../src/backend/modules/database/utils/migrations/). Schema writes use explicit
QueryRunner SQL in the existing migration conventions. Do not call schema sync/reset for installed data, change
applied migration records, or implement a second conversion runner.

1. **Inspect before writing.** Verify the configured target, actual current-baseline tables/columns, unsigned masks,
   Profile/target references, engine, keys, physical identifier storage, relevant triggers/dependencies and full source
   row classification. Capture bounded reconciliation inputs without logging contacts/tokens. Refuse incompatible
   schema/state before the first conversion data write. Migration preflight runs on its real target during the
   normal workflow; an earlier production-data collection exercise is not required.
2. **Expand without erasing.** Add new normalized storage with matching entities. With writers stopped, prove any
   O1 absence before deleting the exact predecessor row. Preserve other original policy rows, full masks, IDs,
   subject/target keys, attribution and timestamps until reconciliation verifies the existing conversion or R12
   retirement rules. Keep all business,
   identity, registration, financial, recommendation, preference, session and file data in their existing owners.
   New tables must neither cascade into deletion of original evidence nor copy sources into a permanent effective-right
   store. Data evidence is not a second active policy engine.
3. **Convert deterministically.** Use actual saved source inputs and finite mapping, not current audience members.
   Many-to-one Public/Guest mapping inserts each unique target decision once and reconciles both originals. Detect
   pre-existing target data: prove it is an identical admitted continuation or refuse; never overwrite an intervening
   Deny, membership, budget or authored policy as a retry strategy. Preserve timestamps explicitly where required.
4. **Reconcile before authority changes.** Prove complete source coverage, expected target decisions and header
   counts, exact O1 deletions, exact R12 retirements and unchanged business/file sentinels. Represent
   unresolved source classes explicitly and refuse activation. Check target runtime queries and direct evaluator
   results against the approved scenario set, since counts alone cannot establish equivalent authority.
5. **Activate one authority.** Stop competing writers through the normal release maintenance sequence. Match runtime,
   schema and generated wire compatibility; reject old mask mutation clients after target activation. Do not dual-write
   incompatible models. Restore service only with consistent target reads/writes/discovery/information projections.
6. **Recover to a known state.** A failed conversion transaction restores the original rows. MariaDB DDL can commit
   a prefix even if later statements fail. Verify committed normalized state and empty predecessor tables before
   continuing table retirement. Use forward repair for unresolved states.
   The [best-effort reversal amendment](AUTHORIZATION.md#operative-amendment-best-effort-native-reversal) requires
   rebuilding predecessor permissions from representable current data and completing reversal with newer-only state
   present. Group and Link records and incompatible decisions have no predecessor storage. An operator backup protects
   exact recovery separately from native reversal.

The [native migration replacement](AUTHORIZATION.md#operative-amendment-native-permission-migration-replacement--2026-11-25)
uses the ordinary migration command. It writes normalized rows and consumes the covered source rows in one data
transaction, then drops the proven empty tables. A refusal before commit leaves original rows in place. R12 rows
may be retired only after verifying the live item and parent. Only TypeORM supplies migration tracking. Startup
migration remains deferred.

The maintainer's no-data-loss direction is specific to this rework and its new migration. It does not silently
rewrite existing historical migration behavior or the general operational guide. Existing permanent operator-rehearsal
deferrals remain. Controlled refusal and preservation are valid safety outcomes; they are not a completed conversion
or a successful activation claim.

## Future fixture matrix and reconciliation evidence

Reuse tests already exercising the conditions below. The [permission storage tests](../../tests/integration/permission-storage-migration.spec.ts)
cover the registered additive schema and partial application. The [conversion tests](../../tests/integration/permission-conversion-preflight.spec.ts)
cover original and normalized rows, unchanged business and Session sentinels, exact replay, and rollback after real
data writes. The [UUID migration tests](../../tests/integration/uuid-canonicalization-migration.spec.ts) exercise
TypeORM history and DDL interruption in their own migration. Each assertion stays with its actual operation.
The final permission retirement still needs proof of its own executor-level refusal and continuation and of creation
after the predecessor dependency is removed.

Use the [testing guide](../TESTING_GUIDE.md), guarded disposable credentials and verified effective targets.
Historical-schema fixtures represent the supported source state of the new migration. The production upgrade
uses the configured installed database under the [R5 clarification](AUTHORIZATION.md#operative-clarification-r5-migration-target-and-verification--2026-11-24).

Reuse the established [full schema/row/trigger snapshot helper](../../tests/support/migrationSnapshot.ts) and
the preservation and refusal cases in the [active permission conversion tests](../../tests/integration/permission-conversion-preflight.spec.ts).
Their SQL timestamp projection preserves six fractional digits. The [historical record](history/HISTORY.md)
retains earlier evidence from the owner and item-reference migration suites.

| Fixture family | Required observable evidence |
|---|---|
| Empty/current baseline, normal migration history | New storage matches entities; baseline history identities unchanged; no fake replay; empty conversion succeeds without creating arbitrary grants. |
| Each of 21 bits separately at each applicable root and source | Exact finite target decisions; actual unsupported consumer classified; compound Event export still requires both authorities. |
| Absent/zero personal and audience rows | Header-presence distinction preserved; zero does not become Deny; original IDs/attribution/timestamps unchanged. |
| Overlapping Public/Guest/Authenticated/Participant/personal | Correct merge and subject identity; no overwrite, audience snapshot or new Everyone ordinary decisions. |
| Full masks, reserved bits and unsigned high bit | Original complete unsigned values unchanged; unsupported bits refused before destructive writes, without JS truncation or cleanup. |
| Every supported item type, ownership present/absent, nonowner item ACL | Genuine ownership and assignments survive. R12 retires a verified live item's old policy row and adds no grant on the item or parent. |
| Verified absent target within O1 scope | No target policy. Only the row in the original permission table qualifies for cleanup. Existing item rows with broken parent links remain outside the cleanup. |
| Unknown type or mismatched key/FK/dependency | Controlled preflight refusal with original evidence and unrelated rows intact. |
| Existing associations, same/different owners, registered/unregistered Profiles | Mandatory connection floor and recipient rules; no child ownership/Read invention; optional values are tested only after their individual decisions. |
| Profile transfer and numeric Event registrations/Finance relationships | Same UUID and business references survive; branch re-evaluation is live; no registration or financial identity reassignment. |
| Target populated before retry, matching and conflicting states | Identical continuation is reconciled; conflicting authored decisions preserved and refused; no duplicate rows or reset link budgets. |
| Injected failure after each additive DDL and conversion stage | Known partial-state inventory, no unintended loss of originals or business data, safe continuation and exact history status. |
| Populated native downgrade | Revert each native step after new writes. Preserve compatible rows and grants, retire newer-only state, and verify the original application schema and ledger. |
| Source descriptions/files/finance/recommendations/preferences/session sentinels | Full values, IDs, tracking and file references remain; no application-side deletion or permission migration rewrite of canonical domain data. |
| Activation client/query agreement | Stale mask commands rejected; direct/batch/SQL results agree; intentional approved differences documented, every unexplained difference blocks activation. |

The reconciliation record should identify source commit, settings-safe target identity, migration names/order,
schema metadata, source and target row counts keyed by type/source, exact unsigned-mask coverage, preserved header
identity, deterministic mapping results, pre/post business/file sentinel digests and expected authority differences.
Store temporary test evidence under the task's ignored artifacts, not credentials or raw personal records in source.
Inspect values and referential invariants in addition to counts. A passing report is evidence for exercised fixtures,
not approval or proof about an uninspected deployment.

## P0 verification and handoff

This inventory was established by reading the current catalogue, evaluator, DBAL, shared/domain consumers, entities,
authored wire validators, migration identities/guards and package scripts. No migration, schema inspection, database
test, application build or runtime command was executed. Documentation/engineering checks are recorded by the root
in the task's actual verification record after independent review; this document makes no unrun-check claim.

P0 handoff is complete when root/independent review reconciles this state contract with the domain/caller inventories
and direct maintainer answers. Before later implementation, refresh the selected profile/context identities and
resolve only decisions that the dependent change actually needs. Preserve the current no-data-loss amendment,
item-source evidence gaps, finite initialization work and the separate notice design. The completed inventory grants no
implementation authority for P1 or any later phase.
