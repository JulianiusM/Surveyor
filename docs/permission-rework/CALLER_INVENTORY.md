# Permission rework current caller inventory
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: CT1 release-source bindings and published Access operations, with the P0 predecessor inventory retained
source-anchors: src/backend/app.ts; src/backend/routes/; src/backend/middleware/; src/backend/modules/api/; src/backend/modules/frontendRenderer.ts; src/backend/controller/userController.ts; src/backend/modules/database/services/UserService.ts; src/frontend/; contracts/api/v1/; tests/
next-review: next-authorized-permission-rework-phase-or-source-change
-->

## Scope and evidence meaning

**2026-10-30 amendment:** The maintainer resumed P0/P1 correction and left operational adoption to a later phase
at that checkpoint. The baseline source facts below remain evidence. For current adoption use the release-source
summary and [implementation plan](IMPLEMENTATION_PLAN.md). Target meaning follows the
[exact handover audit](HANDOVER_AUDIT.md) and the later [authorization](AUTHORIZATION.md).
Shared capabilities remain valid across adopted hosts and are interpreted by them; specialized actions stay local.
Preserve approved target admission/information changes even where current code differs. These rows do not approve
new independently grantable Event splits, Event proxies, read tracking or the prior R1–R3 requests.

This is the P0 integration inventory for source commit `64f200a8eb5aa89f95f07b41cdfa4d066999257a`.
Read it with [authorization](AUTHORIZATION.md), the [plan](IMPLEMENTATION_PLAN.md) and
[domain operations](DOMAIN_OPERATIONS.md). The latter owns detailed module action/field mappings; this inventory
owns routing expansion, transport, discovery, delivery and integration surfaces. No application implementation,
database access, migrations, tests or builds were performed for this inventory.

**P** means preserve the current engineering/domain boundary. **T** means adopt a settled target permission or
projection change in a later authorized phase. **O** means the domain's product redesign is outside this rework;
its current implementation supplies the integration boundary. A row may be P/T or P/T/O: preserving a transaction
or finance calculation does not preserve an authorization rule expressly replaced by the concept. O is not a
pending external-contract prerequisite. No decisions/work followed the handover before this task; current-task
directions and the implementation stop are recorded separately in authorization.

The API appendix enumerates every operation declared by the authored OpenAPI root at the P0 baseline, resolves each referenced
path/method, and maps it to current route/factory configuration and selected controller hooks. That finite routing
reconciliation is not proof that every private field, race or supported database state is correct. The integration
matrix below records remaining adoption work explicitly. Existing tests are inspection anchors, not executed results
or claims that they already cover the target model.

## Current release-source adoption

All four Settings pages and Overview use shared Access to read, review and save policies. Creation and
Duplicate use their canonical document and API paths, and generic Permission Links have a separate claim entry.
Overview and the qualified Event registration inspection project saved contributions through their shared owner.
The Profile transfer routes use the existing versioned preview and confirmation with the held identity and
qualified consequence review. Event uses participant cards and a separate administration list for linked tools.
The administration list, tool Settings and ordinary Overview cards present their own qualified Duplicate and Delete actions.
The [authored v1 contract](../../contracts/api/v1/openapi.yaml) and [mounted router](../../src/backend/routes/api/v1.ts)
own the exact current route inventory.
The old defaults, administrator and Profile-search HTTP paths are retired. Overview reads use
[the shared discovery owner](../../src/backend/modules/permissions/delivery/discovery.ts). Visibility rechecks
the captured Session and current card eligibility, under the same transaction as response preparation.
Survey eligibility remains native ownership or a saved response. Finance commands use captured Session evidence
and current organizer or participant admission. The [native converter](../../src/backend/migrations/1795564800000-ConvertPermissions.ts)
is in the ordinary TypeORM registry. The generated application registry registers the normalized storage. Historical
row fixtures use the [predecessor test datasource](../../tests/support/predecessorPermissionDatabase.ts).
The [MC3 amendment](AUTHORIZATION.md#operative-amendment-mc3-startup-migration-deferred--2026-11-24)
governs startup migration work separately.

## Pre-CT1 reconciliation baseline

This table records affected host boundaries before CT1. The P0 inventory below retains the original operations and provenance.

| Operation | Active caller at review | Prepared owner and pending adoption at review |
|---|---|---|
| Overview and Access | `routes/api/v1/overview.ts` and the active domain Settings routes retain current discovery and administration. | The four prepared Settings drawers use the shared Access transport, including the original Session, reviewed Save and Personal-change email. Shared discovery can supply Access-only results. The prepared Overview host still needs adoption for managers without ordinary entry. |
| Create and Duplicate | Existing guest-flow factories and each domain controller remain the live callers. | Shared entity creation and duplicate preparation reuse the source and destination writers. The actual normalized HTTP and browser caller switch remains a material adoption decision. |
| Generic links | Existing Event registration link routes retain their separate operation. | The prepared link controller uses current stored Session admission for management and claims. The generic link host remains unregistered. |
| Activity self-assignment and remedies | The active Activity routes run the original deadline and participant writers. | Prepared Activity commands authorize the same Take and Leave action through normalized Read and the shared native timing boundary. The final timing representation and activation remain separate. |
| Contributions and consequences | Existing domain pages, Finance and Profile routes keep their original navigation and writes. | Prepared Access and own-contribution owners qualify exact source outputs. Remedy handlers use the original qualified domain command or Finance's existing explicit review workflow. Integrate these at the matching prepared host before cutover. |
| Registration and Profile control | Event and identity routes retain their native writers and recovery paths. | Prepared Event own save, cancellation, organizer date correction and individual removal bind the original Session and current reviewed evidence on the prepared router. Prepared identity operations still need current host adoption. |
| Event outputs | Existing organizer, roster, cards, participant PDF and registration links retain their registered routes. | Prepared organizer entry and detail, roster, ordinary cards and current native link management select independent v054 authority and output. The participant PDF has an independent prepared document binding. |
| Event settings, connections and Finance | Current routes retain the existing Settings, lifecycle, attachment administration and Finance workflows. | Prepared metadata, header and archive use the existing endpoints and direct Save. The prepared organizer Finance panel and existing commands share Configure Event. Participant Finance keeps its own scope. The Event redesign owns separate connection inventory and unlink workflows. |
| Conversion and activation | Legacy mask readers and writers remain authoritative. | Read-only conversion preparation retains source and target evidence. Executable conversion, route adoption, stale-mask rejection and later legacy retirement require their actual reviewed scope. |

## Application and document routing expansion

The following expansion and operation tables preserve the P0 baseline. For release-source routes use the
[current release-source adoption](#current-release-source-adoption) summary and the authored API contract.

[app.ts](../../src/backend/app.ts) mounts `/api` before common document admission. The version router mounts only
`/v1`; the v1 router composes session/identity at its root and `/help`, `/overview`, `/packing-lists`, `/drivers-lists`,
`/surveys`, `/activity-plans` and `/events`. Events nest `/:eventId/finance` with `mergeParams` enabled. Unsupported
versions/operations and early body-parser errors keep their existing separate error boundaries.

| Document family | Actual expansion and owner | Classification / later adoption |
|---|---|---|
| `/`, `/message` | [index router](../../src/backend/routes/index.ts), frontend bootstrap/rendering | P; public shell/messages grant no entity authority. |
| `/users`, `/users/dashboard` | [users router](../../src/backend/routes/users.ts): `/users` redirects; Dashboard uses `frontendOverviewPageEntry` and sends its progressive shell. Mounted regions call API `readOverview` → `getOverviewRegion` | P/T; preserve account/Profile context and bounded overview navigation; replace discovery/projection authority as below. |
| `/users/profile`, `/users/profile/manage`, `/users/profile/create` | users router's finite profile-view loop and `getProfileAdministrationEntry` | P/O; current account/guest ownership and identity operations remain owners. |
| `/users/profile/migrate/request`, `/users/profile/migrate/show` | users router, `getProfileWorkflowEntry`, migration entry/token flow | P/T; preserve actual capability and Profile-control boundaries; later shared contribution/transfer review must use the real operation. |
| `/users/profile/delete`, `/users/account/delete` | users router's deletion-entry loop | P/T/O; preserve identity cleanup; assess access-changing consequences without inventing retention/deletion policy. |
| `/users/oidc/login`, `/users/oidc/callback`, `/users/logout` | users router, identity admission/provider/controller completion | P/O; provider handoff and existing Session ownership remain separate. |
| `/users/reset-password/:token`, `/users/activate/:token`, `/users/login`, `/users/register`, `/users/forgot-password` | users router, finite identity-page loop and current token admission | P/O; credential/token behavior is not permission-link behavior. |
| `/guest/recovery`, `/guest/:guestId/login/:token` | [guests router](../../src/backend/routes/guests.ts), `loginGuestWithSession` | P/O; existing credential-link GET login and isolated prepared completion remain; no general grant or group membership follows. |
| `/packing`, `/drivers`, `/activity`, `/event`, `/survey` | Per-domain router calls `createGuestFlowRouter` with its corresponding `*Flow.ts` configuration | P/T; exact common expansions below; Survey adoption remains O. |
| `/:resourceId/header` under each entity document root | `createGuestFlowHeaderRouter` → [entityHeaderDownloadHandler](../../src/backend/middleware/entityHeaderDownloadHandler.ts) → configured controller header read | P/T; actor-admitted bytes, confined storage and `private, no-store` already exist; change admission result without recreating the old snapshot's alleged unguarded route. |
| `/activity/:id/export/schedule` | [activity router](../../src/backend/routes/activity.ts), loaded plan, page admission, `DATA_EXPORT`, `getScheduleExport`, print renderer | P/T; current profile/linked admission becomes required context/Read plus export/information projection; canonical schedule calculations remain complete. |
| `/event/:id/export/participants` | [event router](../../src/backend/routes/event.ts), `eventMethodPermission('exportParticipants')`, `getParticipantsExtended`, participant PDF | P/T/O; split identity/attendance/contact/dietary outputs without changing Event registration/calculation semantics. |
| `/event/:id/export/invoice-pools/:poolId/shares` | event router, logged-in/profile and assignment-management method checks, finance saved-ledger PDF | P/T/O; preserve finance-owned calculation/export and contact projection; no generic finance export capability is inferred. |
| `/event/:eventId/invoice-pools/:poolId/invoices/:invoiceId/proof` | event router → `eventPoolController.readEventInvoiceProof` | P/T/O; source-owned proof authorization, confinement and private delivery; no raw proof path in new contribution summaries. |
| `/help`, `/help/:doc`, `/help/assets/:assetName` | [help router](../../src/backend/routes/help.ts), reviewed corpus/controller | P/O; trusted runtime Help and locale/fallback boundaries remain; Help grants no business access. |
| `/healthz`, `/app/*`, existing public images/print assets | app, frontend/public asset modules | P; public assets contain no private uploaded header/proof data; no entity ACL on immutable application assets. |

The shared [guest-flow factory](../../src/backend/middleware/guestFlowFactory.ts) expands document `GET /create`,
`GET /:parameter/duplicate`, `GET /:parameter`, `GET /:parameter/guest`, and only Event's `GET /:parameter/admin`.
Packing alone preloads its canonical document root. Domain [Packing](../../src/backend/routes/packingFlow.ts),
[Drivers](../../src/backend/routes/driversFlow.ts), [Activity](../../src/backend/routes/activityFlow.ts),
[Event](../../src/backend/routes/eventFlow.ts), and [Survey](../../src/backend/routes/surveyFlow.ts) configurations
bind those documents and their versioned equivalents to the same guarded controller hooks. Route spelling or
presence in a reusable factory is not itself an access grant.

## Factory-to-operation contracts

| Factory | Expanded versioned paths relative to domain root | Actual operation ownership / preserved difference |
|---|---|---|
| `createGuestFlowApiRouter` | `GET /create-entry`, `GET /:id/entry`; optional `GET /create-context` and `GET /events`; `POST /`; `GET /:id`; `GET /:id/duplicate`; `GET /:id/header`; `DELETE /:id` | Flow `readCreateEntry`/`readResourceEntry` compose configured context/root/admission; configured `create`, `detail`, `duplicate`, `header`, `remove` remain business owners. All detail transports currently require Profile. Duplicate/Header profile requirements differ by flow. Target anonymous Everyone Read must deliberately adapt relevant transport prerequisites. |
| `createGuestFlowGuestRouter` | `GET /:id/guest`, `POST /:id/guest` | Flow guest entry and guarded identity registration, identity mail admission, staged Session/result preparation. Creation of identity is not a personal permission grant. |
| [adminApiFactory](../../src/backend/middleware/adminApiFactory.ts) `createEntityAdminApiRouter` | `GET /:id/admins/:profileId/edit-baseline`, `POST /:id/admins`, `PATCH /:id/admins/:profileId`, `DELETE /:id/admins/:profileId` | Four nonsurvey feature configurations inject `read*AdminBaseline`/`set*Admin`. Current `permissions/legacy/administrators` business rules and EntityAdminService persistence remain shared; target AD/PA/D01-M replaces coarse authority. |
| `createEntityPropertyApiRouter` | `GET/PATCH /:id/metadata`; optional `PUT /:id/event` | Packing/Drivers/Activity/Survey inject metadata owners; only first three inject association change. Event retains explicit distinct metadata routes. |
| `createEntityArchiveApiRouter` | `POST /:id/archive`, `POST /:id/restore`; optional `PUT /:id/automatic-archive` | Feature wrappers → entityArchival feature → EntityLifecycleService locking/persistence. Only Event/Activity configure automatic scheduling. Permanent deletion remains guest-flow remove, not archival authority. |
| `createUserSearchApiRouter` | `GET /:id/profiles` | Context/contract admission, shared search limiter, configured feature search → `controller/entity/access.searchEntityProfiles`. Current account-only DB query and masked options remain explicit baseline; target AD existing headers/guest entries and group maintenance need their distinct authorized projections. |
| [entityHeaderUpdateHandler](../../src/backend/middleware/entityHeaderUpdateHandler.ts) | `PUT/DELETE /:id/header` | Feature baseline admission before upload; configured `set*Header` and feature response stage; request cleanup must not delete committed/uncertain files. |
| [assignFlowFactory](../../src/backend/middleware/assignFlowFactory.ts) `attachAssignRoutes` | Packing/Drivers `PUT/DELETE /:id/items/:itemId/self-assignment` | Captured actor → configured `set*SelfAssignment`; Packing result-first, Drivers transaction-prepared completion remain distinct current boundaries. |
| `attachAssignRoleRoutes` | Activity `PUT /:planId/slots/:slotId/self-assignment` | One body chooses take/leave/role; configured `setActivityAssignment`; invariant acknowledgement before inherited operation. No retired per-role take/leave route returns. |
| Finance finite registration helpers | Five invoice-review POST actions; participant/organizer takeovers; close/recalculate | [finance router](../../src/backend/routes/api/v1/finance.ts) expands each named operation to `eventPoolController` owners; no generic operation string from request input. |

Creation hooks deliberately differ: Packing root/default setup already shares its creation transaction; Drivers
prepares completion in its owner; Activity's root/slot commit precedes later policy setup and retains committed
image ownership; Event keeps its own image/receipt stage. The R8 target requires a reviewed coherent operation,
not a transport factory pretending these existing transactions are already identical.

## Integration, disclosure and transaction adoption matrix

The matrix describes the predecessor and the then-planned changes at the P0 baseline. Current release source
uses the bindings above.

| Surface and current production evidence | Current boundary | Later adoption / classification | Existing verification anchors |
|---|---|---|---|
| [API session](../../src/backend/modules/api/session.ts), `captureApiActor`, `checkStoredAdmission`, `requireApiContext` | Read-only stored-generation check; hydrated account/guest/Profile ownership; one plain captured actor; context, CSRF, Origin and compatibility on commands; no Session replacement during admission | P/T: preserve identity proof; distinguish anonymous authorized reads from profile-required actions; actor/context metadata cannot authorize business rights | [session admission](../../tests/integration/frontend-session-admission.spec.ts), [session renewal](../../tests/integration/session-renewal.spec.ts), [identity API E2E](../../tests/e2e/frontend-identity-api.spec.ts) |
| [API transport](../../src/backend/modules/api/transport.ts), generated contract/Problem owners | Closed request validation, authorized response validation, conditional reads after authority, field/whole comparisons, prepared JSON completion and confined binary delivery | P/T: extend relevant tuple/membership/association/material-consequence comparison; retain 428/412 outcomes; tokens grant no authority; no automatic command replay or postcommit mutable-context rejection | [API utilities](../../tests/unit/api-utilities.spec.ts), [Packing management](../../tests/integration/packing-management-api.spec.ts), [Drivers API](../../tests/integration/drivers-v1-api.spec.ts), [shared administration](../../tests/integration/shared-permission-administration.spec.ts) |
| [Identity feature](../../src/backend/modules/identity/), [userController](../../src/backend/controller/userController.ts), UserService identity transaction callbacks | Actual Profile control/UUID, owner-before-Profile locks, prepared identity/transfer completion, source-owned cleanup | P/T/O: shared consequence review integrates current transfer without replacing identity transaction/Session owner, inventing profile merge or changing account deletion/retention | [identity workflows](../../tests/unit/identity-workflows.spec.ts), [profile workflows](../../tests/integration/frontend-profile-workflows.spec.ts), [profile E2E](../../tests/e2e/frontend-profile-workflows.spec.ts) |
| [UserService](../../src/backend/modules/database/services/UserService.ts), `overviewMembershipQuery`, `overviewSource`, `addOverviewMatchProjection`, `overviewCardPage`, `loadOverviewCards`, `getOverviewPages` | Current owner/admin-presence or participation discovery; bounded native CTE/UNION grouping; title/description matching before counts/page; display hydration after page; same repeatable-read transaction | P/T: add target Read/group-aware eligibility before matches/counts/sort/LIMIT; gate description matching and returned text; bounded Access-only manager entry; protected parent grouping; preserve pagination/layout/private visibility owner | [entity overview](../../tests/integration/entity-overview.spec.ts), [archival](../../tests/integration/entity-archival.spec.ts), [overview UI](../../src/frontend/features/overview/OverviewRegion.vue) |
| [EntityAdminService](../../src/backend/modules/database/services/EntityAdminService.ts), `permissions/legacy/evaluation` batched inputs | Current ACL-presence discovery and grants/registration/parent-owner batches; supplied manager preserved | P/T: common relational winner contract, real direct membership, precise Event winner/qualification and source failures; no independent SQL policy interpreter or current-member snapshot | [permission workflows](../../tests/integration/permission-workflows.spec.ts), shared administration, overview integration |
| [Event linkage](../../src/backend/modules/event/linkage.ts), EntityLifecycleService | Current picker grant filtering, persisted old/new parent locks, child check and resulting admission; existing Event ownership is included by `isRegisteredForEvent` | P/T/O: genuine registration distinguished from ownership, two mandatory positive connection inputs, independent child/destination consent, exact optional pairs; three separate ordinary card predicates; adopt AE01/MC01 permission admission while excluding unrelated Event admission/lifecycle redesign | [plan interlinking](../../tests/integration/activity-plan-interlinking.spec.ts), [properties](../../tests/integration/entity-properties.spec.ts), [property integrity](../../tests/integration/activity-property-integrity.spec.ts) |
| [frontend renderer](../../src/backend/modules/frontendRenderer.ts), [frontend document middleware](../../src/backend/middleware/frontendDocuments.ts), [bootstrap serializer](../../src/frontend/app/hydration/serializeBootstrap.ts) | Request-local SSR app/query/client/locale; bootstrap only admitted seeds; escaped JSON; complete browser field validation | P/T: exclude denied source records, text/fields/counts from SSR and hydration seeds; no singleton actor or separate permission cache; keep genuine document links and denied-entry behavior | [frontend routing](../../tests/integration/shared-entity-routing.spec.ts), [contracts](../../tests/unit/frontend-contracts.spec.ts), [hydration drafts](../../tests/frontend/frontend-hydration-drafts.spec.ts) |
| [authored contracts](../../contracts/api/v1/openapi.yaml), [API generation](../../scripts/generate-api.mjs), [frontend API](../../src/frontend/app/transport/api.ts) | Finite authored operation schemas, validators, retry/precondition policy, compatibility version and typed consumers | P/T: replace mask DTOs with target decisions/projections through authored schemas/generation; target missing families need new explicit contracts, not arbitrary action endpoints | [generation](../../tests/unit/frontend-generation.spec.ts), [API routing](../../tests/integration/api-routing.spec.ts), [API E2E](../../tests/e2e/frontend-api.spec.ts) |
| [frontend context](../../src/frontend/app/context.ts), [query cache](../../src/frontend/app/queries/queryCache.ts), command composable | Actor/resource/context key scopes, admitted automatic reads, current read receipts, denial retirement, draft preservation, no command replay | P/T: accurate explicit/effective/editable projections; retire stale policy, tokens, counts and protected variants on validated denial/context change; locale does not grant authority; retain readable drafts on temporary failure | [command recovery](../../tests/frontend/frontend-command-recovery.spec.ts), [entry retirement](../../tests/frontend/frontend-entry-retirement.spec.ts), [refresh navigation](../../tests/frontend/frontend-refresh-navigation.spec.ts), [cross lifecycle E2E](../../tests/e2e/frontend-cross-application-lifecycle.spec.ts) |
| P0 Access editor (`EntityAccessEditor.vue` in the frontend components folder), permission components, settings dialog | Numeric mask audience/admin editor, one dialog command, MetadataDraft and current baselines | P/T: one policy with trinary/four-responsibility controls, broad AD inspection, bounded mutation, protected G03 rosters/PL tokens, finite presets/bulk, complete draft across degrees of detail | [admin draft](../../tests/frontend/frontend-admin-draft.spec.ts), [Packing UI](../../tests/frontend/packing-management-ui.spec.ts), shared administration |
| Header/document/binary routes above; file helpers | Actor-admitted controller path, storage confinement, private response; upload cleanup tracks actual ownership | P/T: every route remains independently authorized; method-only header baseline does not disclose bytes; retain file lifetime, not new storage roots | [retained outputs](../../tests/integration/retained-output-authorization.spec.ts), [stored files](../../tests/unit/stored-files.spec.ts), [header E2E](../../tests/e2e/frontend-entity-header.spec.ts) |
| [eventPoolController](../../src/backend/controller/eventPoolController.ts), invoice projection/export/proof modules | Separate participant/organizer context, Event permission fence, guarded proof, complete canonical/saved financial calculations and delivery | P/T/O: apply Event contacts and surviving own-obligation projection to their actual consumers; no new finance authority, recalculation, mail authority or retention policy | [finance concurrency](../../tests/integration/finance-permission-concurrency.spec.ts), [finance API](../../tests/integration/finance-api.spec.ts), [proof lifecycle](../../tests/integration/invoice-proof-lifecycle.spec.ts), [invoice history](../../tests/integration/invoice-history-changes.spec.ts) |
| Activity recommendation entry/preview/apply/generate/poll; [job coordinator](../../src/backend/modules/activity/recommendations/recommendationJobs.ts) and recommendation/calculation owners | Explicit mutating workspace entry differs from read recovery; plan/job identity; complete inputs, fingerprints, guarded Apply and source-owned persistence | P/T/O: current capability checked at real persistence boundaries; target role/action/information splits; stale job cannot write from launch authority alone; transferred ST work stays outside scope | [production boundaries](../../tests/integration/activity-production-boundaries.spec.ts), [jobs](../../tests/unit/activity-recommendation-jobs.spec.ts), [recommendations UI](../../tests/frontend/frontend-activity-recommendations.spec.ts), [advanced E2E](../../tests/e2e/frontend-activity-advanced.spec.ts) |
| [entityArchival](../../src/backend/modules/entityArchival.ts), [server bootstrap](../../src/backend/server.ts) | Hourly metadata sweep; separate explicit archive/restore/automation; personal visibility membership rechecked in write transaction | P/T/O: separate archive capability from broad metadata; preserve scheduler behavior, inherited archival, private visibility and permanent deletion/file retention distinctions; automatic sweep has no human access-review actor | [archival unit](../../tests/unit/entity-archival.spec.ts), archival/overview integration, [cross application E2E](../../tests/e2e/frontend-cross-application.spec.ts) |
| Invoice mail/identity mail/proof recovery/background cleanup | Existing source-owned delivery, identity admission budgets, proof lifecycle and maintenance ownership | P/T/O: internal recipient resolution and actor contact disclosure have separate authority. Personal permission changes use existing mail delivery after commit. The denied entry supplies only the owner display name for the viewer's actual commitment. | [invoice notifications](../../tests/unit/invoice-notifications.spec.ts), [settlement mail](../../tests/unit/invoice-settlement-email.spec.ts), [identity admission](../../tests/unit/identity-admission.spec.ts), proof lifecycle |

## Coverage dispositions and missing target families

The appendix covers the authored operations at the P0 predecessor. That checkout lacked the target-normalized
group administration, generic permission links, shared saved-contribution interface and complete access-change
review family. Event registration links and guest credentials retained separate owners. Use the current mounted
router and contract above for the release-source families.

The predecessor `MANAGE_PERMISSIONS`, item-parent fallback, fixed-audience Group Permissions label and broad
metadata/assignment consumers are conversion evidence. The guarded header delivery already superseded earlier
exposure at that baseline. Use the [current conversion boundary](CONVERSION_BASELINE.md) for preservation and refusal.
P0 does not infer actual installed rows from these routes.

Every later action slice must close both its direct controller/API route and any document/export, discovery,
prefill, async persistence or retained output caller named here. Route enumeration cannot certify complete field
redaction, every possible source interaction, query performance or installed-schema distribution. Those remain
explicit implementation verification, not an unexplained missing-contract dependency or authority to run production
inventory. All current test links require inspection/adaptation and later execution under their actual runner layer.

## Complete authored v1 operation inventory

This appendix preserves the complete authored `/api/v1` operation inventory at P0. Paths, counts and adapter labels
are predecessor evidence. Each row gives its method/path, baseline adapter and selected guarded controller hooks.
`GF` expands through the guest-flow contract above; other factory names
expand through the corresponding factory row. P/T/O classification follows the integration and document matrices:
Survey operations preserve existing behavior (O adoption); identity/Help/session preserve current ownership;
Finance preserves finance rules while adopting relevant permission/information projections; the four general
permission modules adopt target evaluation and finite actions. Owner names in this appendix identify the callers
at that baseline.

### session — 2 operations

Contract: [session.yaml](../../contracts/api/v1/session.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getSession` | `GET /session` | [session.ts:12](../../src/backend/routes/api/v1/session.ts) · direct → sessionView | P |
| `setLocale` | `PUT /locale` | [session.ts:18](../../src/backend/routes/api/v1/session.ts) · direct → sessionView | P |

### help — 1 operation

Contract: [help.yaml](../../contracts/api/v1/help.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getHelpPage` | `GET /help` | [help.ts:12](../../src/backend/routes/api/v1/help.ts) · direct → fetchHelpSearch / fetchHelpDoc / fetchHelpIndex | P |

### auth — 18 operations

Contract: [auth.yaml](../../contracts/api/v1/auth.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getProfileWorkflowEntry` | `GET /profiles/workflow-entry` | [auth.ts:16](../../src/backend/routes/api/v1/auth.ts) · direct → getProfileWorkflowEntry | P/O |
| `requestProfileMigrationToken` | `POST /profiles/migration/token` | [auth.ts:23](../../src/backend/routes/api/v1/auth.ts) · direct → requestProfileMigrationToken | P/O |
| `executeIdentityProfileMigration` | `POST /profiles/migration/execute` | [auth.ts:34](../../src/backend/routes/api/v1/auth.ts) · direct → executeIdentityProfileMigration | P/T/O |
| `deactivateIdentityProfile` | `POST /profiles/current/deactivate` | [auth.ts:45](../../src/backend/routes/api/v1/auth.ts) · direct → deactivateIdentityProfile | P/T/O |
| `deleteIdentityAccount` | `DELETE /account` | [auth.ts:52](../../src/backend/routes/api/v1/auth.ts) · direct → deleteIdentityAccount | P/T/O |
| `loginIdentity` | `POST /auth/login` | [auth.ts:84](../../src/backend/routes/api/v1/auth.ts) · direct → loginUserWithSession | P/O |
| `logoutIdentity` | `POST /auth/logout` | [auth.ts:72](../../src/backend/routes/api/v1/auth.ts) · direct → logoutUserWithSession / logoutUserOidc | P/O |
| `registerAccount` | `POST /auth/register` | [auth.ts:144](../../src/backend/routes/api/v1/auth.ts) · direct → registerUserWithSession | P/O |
| `requestPasswordReset` | `POST /auth/forgot-password` | [auth.ts:162](../../src/backend/routes/api/v1/auth.ts) · direct → requestPasswordResetWithSession | P/O |
| `checkPasswordReset` | `GET /auth/reset-password` | [auth.ts:175](../../src/backend/routes/api/v1/auth.ts) · direct → checkPasswordForgotToken | P/O |
| `resetAccountPassword` | `POST /auth/reset-password` | [auth.ts:184](../../src/backend/routes/api/v1/auth.ts) · direct → resetPasswordWithSession | P/O |
| `activateIdentity` | `POST /auth/activate` | [auth.ts:197](../../src/backend/routes/api/v1/auth.ts) · direct → activateAccountWithSession | P/O |
| `loginGuestIdentity` | `POST /auth/guest-login` | [auth.ts:213](../../src/backend/routes/api/v1/auth.ts) · direct → loginGuestWithSession | P/O |
| `recoverGuestIdentity` | `POST /auth/guest-recovery` | [auth.ts:226](../../src/backend/routes/api/v1/auth.ts) · direct → recoverGuestAccount | P/O |
| `findGuestEmail` | `POST /auth/guest-email-exists` | [auth.ts:233](../../src/backend/routes/api/v1/auth.ts) · direct → hasGuestAccountForEmail | P/O |
| `switchIdentityProfile` | `PUT /auth/profile` | [auth.ts:240](../../src/backend/routes/api/v1/auth.ts) · direct → changeActiveProfileWithSession | P/O |
| `getPackingGuestEntry` | `GET /packing-lists/{listId}/guest` | [packingFlow.ts:46](../../src/backend/routes/packingFlow.ts) · GF guest → flow.readGuestEntry → configured root/address + public guest projection | P/T |
| `registerPackingGuest` | `POST /packing-lists/{listId}/guest` | [packingFlow.ts:47](../../src/backend/routes/packingFlow.ts) · GF registerGuest → guest router → userController.registerGuestWithSession | P/T |

### profiles — 6 operations

Contract: [profiles.yaml](../../contracts/api/v1/profiles.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getIdentityProfiles` | `GET /profiles` | [auth.ts:277](../../src/backend/routes/api/v1/auth.ts) · direct → getIdentityProfiles | P/O |
| `createIdentityProfile` | `POST /profiles` | [auth.ts:301](../../src/backend/routes/api/v1/auth.ts) · direct → createProfile | P/O |
| `getProfileAdministrationEntry` | `GET /profiles/entry` | [auth.ts:254](../../src/backend/routes/api/v1/auth.ts) · direct → getProfileAdministrationEntry | P/O |
| `getIdentityProfile` | `GET /profiles/current` | [auth.ts:271](../../src/backend/routes/api/v1/auth.ts) · direct → getIdentityProfile | P/O |
| `updateIdentityProfile` | `PATCH /profiles/current` | [auth.ts:283](../../src/backend/routes/api/v1/auth.ts) · direct → updateProfileWithSession | P/O |
| `previewIdentityProfileMigration` | `POST /profiles/migration/preview` | [auth.ts:262](../../src/backend/routes/api/v1/auth.ts) · direct → getProfileMigrationPreview | P/T/O |

### overview — 2 operations

Contract: [overview.yaml](../../contracts/api/v1/overview.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getOverview` | `GET /overview` | [overview.ts:11](../../src/backend/routes/api/v1/overview.ts) · direct → readOverview | P/T |
| `setOverviewVisibility` | `PUT /overview/{entityType}/{entityId}/visibility` | [overview.ts:19](../../src/backend/routes/api/v1/overview.ts) · direct → setOverviewVisibility | P/T |

### packing — 36 operations

Contract: [packing.yaml](../../contracts/api/v1/packing.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getPackingCreateEntry` | `GET /packing-lists/create-entry` | [packingFlow.ts:38](../../src/backend/routes/packingFlow.ts) · GF createEntry → flow.readCreateEntry → account admission + configured form/context and optional Event selection | P/T |
| `getPackingResourceEntry` | `GET /packing-lists/{listId}/entry` | [packingFlow.ts:39](../../src/backend/routes/packingFlow.ts) · GF resourceEntry → flow.readResourceEntry → configured root/page admission + optional admin admission | P/T |
| `getPackingList` | `GET /packing-lists/{listId}` | [packingFlow.ts:44](../../src/backend/routes/packingFlow.ts) · GF detail → readPackingList | P/T |
| `deletePackingList` | `DELETE /packing-lists/{listId}` | [packingFlow.ts:45](../../src/backend/routes/packingFlow.ts) · GF remove → deletePackingList | P/T |
| `getPackingMetadata` | `GET /packing-lists/{listId}/metadata` | [packing.ts:29](../../src/backend/routes/api/v1/packing.ts) · createEntityPropertyApiRouter → readPackingMetadata | P/T |
| `updatePackingMetadata` | `PATCH /packing-lists/{listId}/metadata` | [packing.ts:31](../../src/backend/routes/api/v1/packing.ts) · createEntityPropertyApiRouter → patchPackingMetadata | P/T |
| `getPackingDescription` | `GET /packing-lists/{listId}/description` | [packing.ts:44](../../src/backend/routes/api/v1/packing.ts) · direct → readPackingDescription | P/T |
| `updatePackingDescription` | `PATCH /packing-lists/{listId}/description` | [packing.ts:51](../../src/backend/routes/api/v1/packing.ts) · direct → patchPackingDescription | P/T |
| `assignPackingItem` | `PUT /packing-lists/{listId}/items/{itemId}/self-assignment` | [packing.ts:59](../../src/backend/routes/api/v1/packing.ts) · attachAssignRoutes → setPackingSelfAssignment | P/T |
| `unassignPackingItem` | `DELETE /packing-lists/{listId}/items/{itemId}/self-assignment` | [packing.ts:61](../../src/backend/routes/api/v1/packing.ts) · attachAssignRoutes → setPackingSelfAssignment | P/T |
| `getPackingCreateContext` | `GET /packing-lists/create-context` | [packingFlow.ts:40](../../src/backend/routes/packingFlow.ts) · GF createContext → readPackingCreateContext | P/T |
| `createPackingList` | `POST /packing-lists` | [packingFlow.ts:42](../../src/backend/routes/packingFlow.ts) · GF create → createPackingList | P/T |
| `searchPackingEvents` | `GET /packing-lists/events` | [packingFlow.ts:41](../../src/backend/routes/packingFlow.ts) · GF events → searchEntityEvents | P/T |
| `getPackingDuplicate` | `GET /packing-lists/{listId}/duplicate` | [packingFlow.ts:43](../../src/backend/routes/packingFlow.ts) · GF duplicate → readPackingDuplicate | P/T |
| `getPackingSettings` | `GET /packing-lists/{listId}/settings` | [packing.ts:67](../../src/backend/routes/api/v1/packing.ts) · direct → readPackingSettings | P/T |
| `createPackingItem` | `POST /packing-lists/{listId}/items` | [packing.ts:73](../../src/backend/routes/api/v1/packing.ts) · direct → createPackingItem | P/T |
| `getPackingItemEditBaseline` | `GET /packing-lists/{listId}/items/{itemId}/edit-baseline` | [packing.ts:86](../../src/backend/routes/api/v1/packing.ts) · direct → readPackingItemEditBaseline | P/T |
| `updatePackingItem` | `PATCH /packing-lists/{listId}/items/{itemId}` | [packing.ts:93](../../src/backend/routes/api/v1/packing.ts) · direct → updatePackingItem | P/T |
| `deletePackingItem` | `DELETE /packing-lists/{listId}/items/{itemId}` | [packing.ts:99](../../src/backend/routes/api/v1/packing.ts) · direct → deletePackingItem | P/T |
| `getPackingItemOrderBaseline` | `GET /packing-lists/{listId}/item-order` | [packing.ts:105](../../src/backend/routes/api/v1/packing.ts) · direct → readPackingItemOrderBaseline | P/T |
| `reorderPackingItems` | `PUT /packing-lists/{listId}/item-order` | [packing.ts:112](../../src/backend/routes/api/v1/packing.ts) · direct → reorderPackingItems | P/T |
| `deletePackingAssignment` | `DELETE /packing-lists/{listId}/assignments/{assignmentId}` | [packing.ts:118](../../src/backend/routes/api/v1/packing.ts) · direct → deletePackingAssignment | P/T |
| `changePackingEvent` | `PUT /packing-lists/{listId}/event` | [packing.ts:34](../../src/backend/routes/api/v1/packing.ts) · createEntityPropertyApiRouter → changePackingEvent | P/T |
| `getPackingDefaultsBaseline` | `GET /packing-lists/{listId}/default-permissions` | [packing.ts:124](../../src/backend/routes/api/v1/packing.ts) · direct → readPackingDefaultsBaseline | P/T |
| `updatePackingDefaults` | `PUT /packing-lists/{listId}/default-permissions` | [packing.ts:131](../../src/backend/routes/api/v1/packing.ts) · direct → updatePackingDefaults | P/T |
| `addPackingAdmin` | `POST /packing-lists/{listId}/admins` | [packing.ts:142](../../src/backend/routes/api/v1/packing.ts) · createEntityAdminApiRouter → setPackingAdmin | P/T |
| `getPackingAdminBaseline` | `GET /packing-lists/{listId}/admins/{profileId}/edit-baseline` | [packing.ts:137](../../src/backend/routes/api/v1/packing.ts) · createEntityAdminApiRouter → readPackingAdminBaseline | P/T |
| `updatePackingAdmin` | `PATCH /packing-lists/{listId}/admins/{profileId}` | [packing.ts:146](../../src/backend/routes/api/v1/packing.ts) · createEntityAdminApiRouter → setPackingAdmin | P/T |
| `deletePackingAdmin` | `DELETE /packing-lists/{listId}/admins/{profileId}` | [packing.ts:150](../../src/backend/routes/api/v1/packing.ts) · createEntityAdminApiRouter → setPackingAdmin | P/T |
| `searchPackingProfiles` | `GET /packing-lists/{listId}/profiles` | [packing.ts:158](../../src/backend/routes/api/v1/packing.ts) · createUserSearchApiRouter → searchPackingProfiles | P/T |
| `getPackingHeaderBaseline` | `GET /packing-lists/{listId}/header/edit-baseline` | [packing.ts:166](../../src/backend/routes/api/v1/packing.ts) · direct → readPackingHeaderBaseline | P/T |
| `uploadPackingHeader` | `PUT /packing-lists/{listId}/header` | [packing.ts:172](../../src/backend/routes/api/v1/packing.ts) · createEntityHeaderUpdateRouter → setPackingHeader | P/T |
| `deletePackingHeader` | `DELETE /packing-lists/{listId}/header` | [packing.ts:172](../../src/backend/routes/api/v1/packing.ts) · createEntityHeaderUpdateRouter → setPackingHeader | P/T |
| `getPackingHeader` | `GET /packing-lists/{listId}/header` | [packingFlow.ts:47](../../src/backend/routes/packingFlow.ts) · GF header → readPackingHeaderPath | P/T |
| `archivePackingList` | `POST /packing-lists/{listId}/archive` | [packing.ts:184](../../src/backend/routes/api/v1/packing.ts) · createEntityArchiveApiRouter → setPackingArchived | P/T |
| `restorePackingList` | `POST /packing-lists/{listId}/restore` | [packing.ts:186](../../src/backend/routes/api/v1/packing.ts) · createEntityArchiveApiRouter → setPackingArchived | P/T |

### drivers — 38 operations

Contract: [drivers.yaml](../../contracts/api/v1/drivers.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getDriversCreateEntry` | `GET /drivers-lists/create-entry` | [driversFlow.ts:38](../../src/backend/routes/driversFlow.ts) · GF createEntry → flow.readCreateEntry → account admission + configured form/context and optional Event selection | P/T |
| `getDriversResourceEntry` | `GET /drivers-lists/{listId}/entry` | [driversFlow.ts:39](../../src/backend/routes/driversFlow.ts) · GF resourceEntry → flow.readResourceEntry → configured root/page admission + optional admin admission | P/T |
| `getDriversGuestEntry` | `GET /drivers-lists/{listId}/guest` | [driversFlow.ts:46](../../src/backend/routes/driversFlow.ts) · GF guest → flow.readGuestEntry → configured root/address + public guest projection | P/T |
| `registerDriversGuest` | `POST /drivers-lists/{listId}/guest` | [driversFlow.ts:47](../../src/backend/routes/driversFlow.ts) · GF registerGuest → guest router → userController.registerGuestWithSession | P/T |
| `getDriversList` | `GET /drivers-lists/{listId}` | [driversFlow.ts:44](../../src/backend/routes/driversFlow.ts) · GF detail → readDriversList | P/T |
| `deleteDriversList` | `DELETE /drivers-lists/{listId}` | [driversFlow.ts:45](../../src/backend/routes/driversFlow.ts) · GF remove → deleteDriversList | P/T |
| `getDriversMetadata` | `GET /drivers-lists/{listId}/metadata` | [drivers.ts:30](../../src/backend/routes/api/v1/drivers.ts) · createEntityPropertyApiRouter → readDriversMetadata | P/T |
| `updateDriversMetadata` | `PATCH /drivers-lists/{listId}/metadata` | [drivers.ts:32](../../src/backend/routes/api/v1/drivers.ts) · createEntityPropertyApiRouter → patchDriversMetadata | P/T |
| `getDriversDescription` | `GET /drivers-lists/{listId}/description` | [drivers.ts:50](../../src/backend/routes/api/v1/drivers.ts) · direct → readDriversDescription | P/T |
| `updateDriversDescription` | `PATCH /drivers-lists/{listId}/description` | [drivers.ts:58](../../src/backend/routes/api/v1/drivers.ts) · direct → patchDriversDescription | P/T |
| `assignDriversItem` | `PUT /drivers-lists/{listId}/items/{itemId}/self-assignment` | [drivers.ts:71](../../src/backend/routes/api/v1/drivers.ts) · attachAssignRoutes → setDriversSelfAssignment | P/T |
| `unassignDriversItem` | `DELETE /drivers-lists/{listId}/items/{itemId}/self-assignment` | [drivers.ts:73](../../src/backend/routes/api/v1/drivers.ts) · attachAssignRoutes → setDriversSelfAssignment | P/T |
| `getDriversCreateContext` | `GET /drivers-lists/create-context` | [driversFlow.ts:40](../../src/backend/routes/driversFlow.ts) · GF createContext → readDriversCreateContext | P/T |
| `createDriversList` | `POST /drivers-lists` | [driversFlow.ts:42](../../src/backend/routes/driversFlow.ts) · GF create → createDriversList | P/T |
| `searchDriversEvents` | `GET /drivers-lists/events` | [driversFlow.ts:41](../../src/backend/routes/driversFlow.ts) · GF events → searchEntityEvents | P/T |
| `getDriversDuplicate` | `GET /drivers-lists/{listId}/duplicate` | [driversFlow.ts:43](../../src/backend/routes/driversFlow.ts) · GF duplicate → readDriversDuplicate | P/T |
| `getDriversSettings` | `GET /drivers-lists/{listId}/settings` | [drivers.ts:79](../../src/backend/routes/api/v1/drivers.ts) · direct → readDriversSettings | P/T |
| `createDriversItem` | `POST /drivers-lists/{listId}/items` | [drivers.ts:85](../../src/backend/routes/api/v1/drivers.ts) · direct → createDriversItem | P/T |
| `getDriversItemEditBaseline` | `GET /drivers-lists/{listId}/items/{itemId}/edit-baseline` | [drivers.ts:100](../../src/backend/routes/api/v1/drivers.ts) · direct → readDriversItemEditBaseline | P/T |
| `updateDriversItem` | `PATCH /drivers-lists/{listId}/items/{itemId}` | [drivers.ts:108](../../src/backend/routes/api/v1/drivers.ts) · direct → updateDriversItem | P/T |
| `deleteDriversItem` | `DELETE /drivers-lists/{listId}/items/{itemId}` | [drivers.ts:118](../../src/backend/routes/api/v1/drivers.ts) · direct → deleteDriversItem | P/T |
| `getDriversItemOrderBaseline` | `GET /drivers-lists/{listId}/item-order` | [drivers.ts:127](../../src/backend/routes/api/v1/drivers.ts) · direct → readDriversItemOrderBaseline | P/T |
| `reorderDriversItems` | `PUT /drivers-lists/{listId}/item-order` | [drivers.ts:135](../../src/backend/routes/api/v1/drivers.ts) · direct → reorderDriversItems | P/T |
| `deleteDriversAssignment` | `DELETE /drivers-lists/{listId}/assignments/{assignmentId}` | [drivers.ts:145](../../src/backend/routes/api/v1/drivers.ts) · direct → deleteDriversAssignment | P/T |
| `changeDriversEvent` | `PUT /drivers-lists/{listId}/event` | [drivers.ts:40](../../src/backend/routes/api/v1/drivers.ts) · createEntityPropertyApiRouter → changeDriversEvent | P/T |
| `getDriversDefaultsBaseline` | `GET /drivers-lists/{listId}/default-permissions` | [drivers.ts:154](../../src/backend/routes/api/v1/drivers.ts) · direct → readDriversDefaultsBaseline | P/T |
| `updateDriversDefaults` | `PUT /drivers-lists/{listId}/default-permissions` | [drivers.ts:162](../../src/backend/routes/api/v1/drivers.ts) · direct → updateDriversDefaults | P/T |
| `addDriversAdmin` | `POST /drivers-lists/{listId}/admins` | [drivers.ts:176](../../src/backend/routes/api/v1/drivers.ts) · createEntityAdminApiRouter → setDriversAdmin | P/T |
| `getDriversAdminBaseline` | `GET /drivers-lists/{listId}/admins/{profileId}/edit-baseline` | [drivers.ts:171](../../src/backend/routes/api/v1/drivers.ts) · createEntityAdminApiRouter → readDriversAdminBaseline | P/T |
| `updateDriversAdmin` | `PATCH /drivers-lists/{listId}/admins/{profileId}` | [drivers.ts:180](../../src/backend/routes/api/v1/drivers.ts) · createEntityAdminApiRouter → setDriversAdmin | P/T |
| `deleteDriversAdmin` | `DELETE /drivers-lists/{listId}/admins/{profileId}` | [drivers.ts:184](../../src/backend/routes/api/v1/drivers.ts) · createEntityAdminApiRouter → setDriversAdmin | P/T |
| `searchDriversProfiles` | `GET /drivers-lists/{listId}/profiles` | [drivers.ts:192](../../src/backend/routes/api/v1/drivers.ts) · createUserSearchApiRouter → searchDriversProfiles | P/T |
| `getDriversHeaderBaseline` | `GET /drivers-lists/{listId}/header/edit-baseline` | [drivers.ts:200](../../src/backend/routes/api/v1/drivers.ts) · direct → readDriversHeaderBaseline | P/T |
| `uploadDriversHeader` | `PUT /drivers-lists/{listId}/header` | [drivers.ts:206](../../src/backend/routes/api/v1/drivers.ts) · createEntityHeaderUpdateRouter → setDriversHeader | P/T |
| `deleteDriversHeader` | `DELETE /drivers-lists/{listId}/header` | [drivers.ts:206](../../src/backend/routes/api/v1/drivers.ts) · createEntityHeaderUpdateRouter → setDriversHeader | P/T |
| `getDriversHeader` | `GET /drivers-lists/{listId}/header` | [driversFlow.ts:47](../../src/backend/routes/driversFlow.ts) · GF header → readDriversHeaderPath | P/T |
| `archiveDriversList` | `POST /drivers-lists/{listId}/archive` | [drivers.ts:218](../../src/backend/routes/api/v1/drivers.ts) · createEntityArchiveApiRouter → setDriversArchived | P/T |
| `restoreDriversList` | `POST /drivers-lists/{listId}/restore` | [drivers.ts:220](../../src/backend/routes/api/v1/drivers.ts) · createEntityArchiveApiRouter → setDriversArchived | P/T |

### activity — 50 operations

Contract: [activity.yaml](../../contracts/api/v1/activity.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getActivityRequirements` | `GET /activity-plans/{planId}/requirements` | [activity.ts:248](../../src/backend/routes/api/v1/activity.ts) · direct → readActivityRequirements | P/T |
| `updateActivityRequirements` | `PUT /activity-plans/{planId}/requirements` | [activity.ts:258](../../src/backend/routes/api/v1/activity.ts) · direct → saveActivityRequirements | P/T |
| `getActivityRecommendations` | `GET /activity-plans/{planId}/recommendations` | [activity.ts:267](../../src/backend/routes/api/v1/activity.ts) · direct → readActivityRecommendations | P/T |
| `enterActivityRecommendations` | `POST /activity-plans/{planId}/recommendations/entry` | [activity.ts:275](../../src/backend/routes/api/v1/activity.ts) · direct → readActivityRecommendations | P/T |
| `previewActivityRecommendations` | `POST /activity-plans/{planId}/recommendations/warnings` | [activity.ts:283](../../src/backend/routes/api/v1/activity.ts) · direct → previewActivityRecommendations | P/T |
| `applyActivityRecommendations` | `POST /activity-plans/{planId}/recommendations/apply` | [activity.ts:291](../../src/backend/routes/api/v1/activity.ts) · direct → applyActivityRecommendations | P/T |
| `generateActivityRecommendations` | `POST /activity-plans/{planId}/recommendations/auto` | [activity.ts:305](../../src/backend/routes/api/v1/activity.ts) · direct → generateActivityRecommendations | P/T |
| `getActivityRecommendationJob` | `GET /activity-plans/{planId}/recommendations/auto/{jobId}` | [activity.ts:313](../../src/backend/routes/api/v1/activity.ts) · direct → readActivityRecommendationJob | P/T |
| `setActivityAutomaticArchival` | `PUT /activity-plans/{planId}/automatic-archive` | [activity.ts:206](../../src/backend/routes/api/v1/activity.ts) · createEntityArchiveApiRouter → setActivityAutomaticArchival | P/T |
| `getActivityCreateEntry` | `GET /activity-plans/create-entry` | [activityFlow.ts:39](../../src/backend/routes/activityFlow.ts) · GF createEntry → flow.readCreateEntry → account admission + configured form/context and optional Event selection | P/T |
| `getActivityCreateContext` | `GET /activity-plans/create-context` | [activityFlow.ts:41](../../src/backend/routes/activityFlow.ts) · GF createContext → readActivityCreateContext | P/T |
| `searchActivityEvents` | `GET /activity-plans/events` | [activityFlow.ts:42](../../src/backend/routes/activityFlow.ts) · GF events → searchActivityEvents | P/T |
| `getActivityResourceEntry` | `GET /activity-plans/{planId}/entry` | [activityFlow.ts:40](../../src/backend/routes/activityFlow.ts) · GF resourceEntry → flow.readResourceEntry → configured root/page admission + optional admin admission | P/T |
| `getActivityGuestEntry` | `GET /activity-plans/{planId}/guest` | [activityFlow.ts:47](../../src/backend/routes/activityFlow.ts) · GF guest → flow.readGuestEntry → configured root/address + public guest projection | P/T |
| `registerActivityGuest` | `POST /activity-plans/{planId}/guest` | [activityFlow.ts:48](../../src/backend/routes/activityFlow.ts) · GF registerGuest → guest router → userController.registerGuestWithSession | P/T |
| `createActivityPlan` | `POST /activity-plans` | [activityFlow.ts:43](../../src/backend/routes/activityFlow.ts) · GF create → createActivityPlan | P/T |
| `getActivityPlan` | `GET /activity-plans/{planId}` | [activityFlow.ts:45](../../src/backend/routes/activityFlow.ts) · GF detail → readActivityPlan | P/T |
| `deleteActivityPlan` | `DELETE /activity-plans/{planId}` | [activityFlow.ts:46](../../src/backend/routes/activityFlow.ts) · GF remove → deleteActivityPlan | P/T |
| `getActivityDuplicate` | `GET /activity-plans/{planId}/duplicate` | [activityFlow.ts:44](../../src/backend/routes/activityFlow.ts) · GF duplicate → readActivityDuplicate | P/T |
| `getActivityMetadata` | `GET /activity-plans/{planId}/metadata` | [activity.ts:39](../../src/backend/routes/api/v1/activity.ts) · createEntityPropertyApiRouter → readActivityMetadata | P/T |
| `updateActivityMetadata` | `PATCH /activity-plans/{planId}/metadata` | [activity.ts:41](../../src/backend/routes/api/v1/activity.ts) · createEntityPropertyApiRouter → patchActivityMetadata | P/T |
| `getActivitySettings` | `GET /activity-plans/{planId}/settings` | [activity.ts:54](../../src/backend/routes/api/v1/activity.ts) · direct → readActivitySettings | P/T |
| `updateActivityEvent` | `PUT /activity-plans/{planId}/event` | [activity.ts:46](../../src/backend/routes/api/v1/activity.ts) · createEntityPropertyApiRouter → changeActivityEvent | P/T |
| `getActivityDefaultsBaseline` | `GET /activity-plans/{planId}/default-permissions` | [activity.ts:60](../../src/backend/routes/api/v1/activity.ts) · direct → readActivityDefaultsBaseline | P/T |
| `updateActivityDefaults` | `PUT /activity-plans/{planId}/default-permissions` | [activity.ts:104](../../src/backend/routes/api/v1/activity.ts) · direct → setActivityDefaults | P/T |
| `addActivityAdmin` | `POST /activity-plans/{planId}/admins` | [activity.ts:72](../../src/backend/routes/api/v1/activity.ts) · createEntityAdminApiRouter → setActivityAdmin | P/T |
| `getActivityAdminBaseline` | `GET /activity-plans/{planId}/admins/{profileId}/edit-baseline` | [activity.ts:67](../../src/backend/routes/api/v1/activity.ts) · createEntityAdminApiRouter → readActivityAdminBaseline | P/T |
| `updateActivityAdmin` | `PATCH /activity-plans/{planId}/admins/{profileId}` | [activity.ts:74](../../src/backend/routes/api/v1/activity.ts) · createEntityAdminApiRouter → setActivityAdmin | P/T |
| `deleteActivityAdmin` | `DELETE /activity-plans/{planId}/admins/{profileId}` | [activity.ts:76](../../src/backend/routes/api/v1/activity.ts) · createEntityAdminApiRouter → setActivityAdmin | P/T |
| `searchActivityProfiles` | `GET /activity-plans/{planId}/profiles` | [activity.ts:223](../../src/backend/routes/api/v1/activity.ts) · createUserSearchApiRouter → searchActivityProfiles | P/T |
| `getActivityHeaderBaseline` | `GET /activity-plans/{planId}/header/edit-baseline` | [activity.ts:82](../../src/backend/routes/api/v1/activity.ts) · direct → readActivityHeaderBaseline | P/T |
| `getActivityHeader` | `GET /activity-plans/{planId}/header` | [activityFlow.ts:48](../../src/backend/routes/activityFlow.ts) · GF header → readActivityHeaderPath | P/T |
| `uploadActivityHeader` | `PUT /activity-plans/{planId}/header` | [activity.ts:211](../../src/backend/routes/api/v1/activity.ts) · createEntityHeaderUpdateRouter → setActivityHeader | P/T |
| `deleteActivityHeader` | `DELETE /activity-plans/{planId}/header` | [activity.ts:211](../../src/backend/routes/api/v1/activity.ts) · createEntityHeaderUpdateRouter → setActivityHeader | P/T |
| `archiveActivityPlan` | `POST /activity-plans/{planId}/archive` | [activity.ts:202](../../src/backend/routes/api/v1/activity.ts) · createEntityArchiveApiRouter → setActivityArchived | P/T |
| `restoreActivityPlan` | `POST /activity-plans/{planId}/restore` | [activity.ts:204](../../src/backend/routes/api/v1/activity.ts) · createEntityArchiveApiRouter → setActivityArchived | P/T |
| `addActivitySlot` | `POST /activity-plans/{planId}/slots` | [activity.ts:113](../../src/backend/routes/api/v1/activity.ts) · direct → createActivitySlot | P/T |
| `getActivitySlotBaseline` | `GET /activity-plans/{planId}/slots/{slotId}/edit-baseline` | [activity.ts:89](../../src/backend/routes/api/v1/activity.ts) · direct → readActivitySlotBaseline | P/T |
| `updateActivitySlot` | `PATCH /activity-plans/{planId}/slots/{slotId}` | [activity.ts:122](../../src/backend/routes/api/v1/activity.ts) · direct → patchActivitySlot | P/T |
| `deleteActivitySlot` | `DELETE /activity-plans/{planId}/slots/{slotId}` | [activity.ts:131](../../src/backend/routes/api/v1/activity.ts) · direct → removeActivitySlot | P/T |
| `getActivityOrderBaseline` | `GET /activity-plans/{planId}/slot-order` | [activity.ts:96](../../src/backend/routes/api/v1/activity.ts) · direct → readActivityOrderBaseline | P/T |
| `updateActivityOrder` | `PUT /activity-plans/{planId}/slot-order` | [activity.ts:140](../../src/backend/routes/api/v1/activity.ts) · direct → setActivityOrder | P/T |
| `previewActivityAssignment` | `POST /activity-plans/{planId}/slots/{slotId}/warnings` | [activity.ts:231](../../src/backend/routes/api/v1/activity.ts) · direct → previewActivityAssignment | P/T |
| `setActivityAssignment` | `PUT /activity-plans/{planId}/slots/{slotId}/self-assignment` | [activity.ts:151](../../src/backend/routes/api/v1/activity.ts) · attachAssignRoleRoutes → setActivityAssignment | P/T |
| `removeActivityAssignment` | `DELETE /activity-plans/{planId}/assignments/{assignmentId}` | [activity.ts:158](../../src/backend/routes/api/v1/activity.ts) · direct → removeActivityAssignment | P/T |
| `addActivityRole` | `POST /activity-plans/{planId}/roles` | [activity.ts:167](../../src/backend/routes/api/v1/activity.ts) · direct → createActivityRole | P/T |
| `updateActivityRoleAssignments` | `PUT /activity-plans/{planId}/slots/{slotId}/role-assignments` | [activity.ts:176](../../src/backend/routes/api/v1/activity.ts) · direct → setActivityRoleAssignments | P/T |
| `addActivityTextField` | `POST /activity-plans/{planId}/text-fields` | [activity.ts:239](../../src/backend/routes/api/v1/activity.ts) · direct → createActivityTextField | P/T |
| `updateActivityTextField` | `PUT /activity-plans/{planId}/text-fields/{textFieldId}` | [activity.ts:185](../../src/backend/routes/api/v1/activity.ts) · direct → patchActivityTextField | P/T |
| `deleteActivityTextField` | `DELETE /activity-plans/{planId}/text-fields/{textFieldId}` | [activity.ts:194](../../src/backend/routes/api/v1/activity.ts) · direct → removeActivityTextField | P/T |

### events — 39 operations

Contract: [events.yaml](../../contracts/api/v1/events.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `createEvent` | `POST /events` | [eventFlow.ts:36](../../src/backend/routes/eventFlow.ts) · GF create → createEvent | P/T |
| `deleteEventChild` | `DELETE /events/{eventId}/things-to-do/{entityType}/{entityId}` | [events.ts:21](../../src/backend/routes/api/v1/events.ts) · direct → deleteEventChild | P/T |
| `getEventCreateEntry` | `GET /events/create-entry` | [eventFlow.ts:33](../../src/backend/routes/eventFlow.ts) · GF createEntry → flow.readCreateEntry → account admission + configured form/context and optional Event selection | P/T |
| `getEventCreateContext` | `GET /events/create-context` | [eventFlow.ts:35](../../src/backend/routes/eventFlow.ts) · GF createContext → readEventCreateContext | P/T |
| `getEventResourceEntry` | `GET /events/{eventId}/entry` | [eventFlow.ts:34](../../src/backend/routes/eventFlow.ts) · GF resourceEntry → flow.readResourceEntry → configured root/page admission + optional admin admission | P/T |
| `getEvent` | `GET /events/{eventId}` | [eventFlow.ts:38](../../src/backend/routes/eventFlow.ts) · GF detail → readEvent | P/T |
| `deleteEvent` | `DELETE /events/{eventId}` | [eventFlow.ts:39](../../src/backend/routes/eventFlow.ts) · GF remove → removeEvent | P/T |
| `getEventDuplicate` | `GET /events/{eventId}/duplicate` | [eventFlow.ts:37](../../src/backend/routes/eventFlow.ts) · GF duplicate → readEventDuplicate | P/T |
| `getEventMetadata` | `GET /events/{eventId}/metadata` | [events.ts:30](../../src/backend/routes/api/v1/events.ts) · direct → readEventMetadata | P/T |
| `updateEventMetadata` | `PATCH /events/{eventId}/metadata` | [events.ts:37](../../src/backend/routes/api/v1/events.ts) · direct → patchEventMetadata | P/T |
| `getEventSettings` | `GET /events/{eventId}/settings` | [events.ts:49](../../src/backend/routes/api/v1/events.ts) · direct → readEventSettings | P/T |
| `saveEventRegistration` | `PUT /events/{eventId}/registration` | [events.ts:56](../../src/backend/routes/api/v1/events.ts) · direct → saveEventRegistration | P/T |
| `cancelEventRegistration` | `DELETE /events/{eventId}/registration` | [events.ts:63](../../src/backend/routes/api/v1/events.ts) · direct → cancelEventRegistration | P/T |
| `getEventParticipants` | `GET /events/{eventId}/participants` | [events.ts:70](../../src/backend/routes/api/v1/events.ts) · direct → readEventParticipants | P/T |
| `updateEventRegistrationDates` | `PATCH /events/{eventId}/registrations/{registrationId}` | [events.ts:77](../../src/backend/routes/api/v1/events.ts) · direct → editEventRegistration | P/T |
| `removeEventRegistration` | `DELETE /events/{eventId}/registrations/{registrationId}` | [events.ts:84](../../src/backend/routes/api/v1/events.ts) · direct → removeEventRegistration | P/T |
| `listEventRegistrationLinks` | `GET /events/{eventId}/links` | [events.ts:91](../../src/backend/routes/api/v1/events.ts) · direct → readEventRegistrationLinks | P/T |
| `createEventRegistrationLink` | `POST /events/{eventId}/links` | [events.ts:98](../../src/backend/routes/api/v1/events.ts) · direct → addEventRegistrationLink | P/T |
| `revokeEventRegistrationLink` | `DELETE /events/{eventId}/links/{linkId}` | [events.ts:105](../../src/backend/routes/api/v1/events.ts) · direct → revokeEventRegistrationLink | P/T |
| `getEventThingsToDo` | `GET /events/{eventId}/things-to-do` | [events.ts:112](../../src/backend/routes/api/v1/events.ts) · direct → readEventThingsToDo | P/T |
| `getEventDefaultsBaseline` | `GET /events/{eventId}/default-permissions` | [events.ts:119](../../src/backend/routes/api/v1/events.ts) · direct → readEventDefaultsBaseline | P/T |
| `updateEventDefaults` | `PUT /events/{eventId}/default-permissions` | [events.ts:126](../../src/backend/routes/api/v1/events.ts) · direct → updateEventDefaults | P/T |
| `getEventAdminBaseline` | `GET /events/{eventId}/admins/{profileId}/edit-baseline` | [events.ts:133](../../src/backend/routes/api/v1/events.ts) · createEntityAdminApiRouter → readEventAdminBaseline | P/T |
| `addEventAdmin` | `POST /events/{eventId}/admins` | [events.ts:138](../../src/backend/routes/api/v1/events.ts) · createEntityAdminApiRouter → setEventAdmin | P/T |
| `updateEventAdmin` | `PATCH /events/{eventId}/admins/{profileId}` | [events.ts:142](../../src/backend/routes/api/v1/events.ts) · createEntityAdminApiRouter → setEventAdmin | P/T |
| `deleteEventAdmin` | `DELETE /events/{eventId}/admins/{profileId}` | [events.ts:146](../../src/backend/routes/api/v1/events.ts) · createEntityAdminApiRouter → setEventAdmin | P/T |
| `searchEventProfiles` | `GET /events/{eventId}/profiles` | [events.ts:182](../../src/backend/routes/api/v1/events.ts) · createUserSearchApiRouter → searchEventProfiles | P/T |
| `getEventHeaderBaseline` | `GET /events/{eventId}/header/edit-baseline` | [events.ts:154](../../src/backend/routes/api/v1/events.ts) · direct → readEventHeaderBaseline | P/T |
| `uploadEventHeader` | `PUT /events/{eventId}/header` | [events.ts:160](../../src/backend/routes/api/v1/events.ts) · createEntityHeaderUpdateRouter → setEventHeader | P/T |
| `deleteEventHeader` | `DELETE /events/{eventId}/header` | [events.ts:160](../../src/backend/routes/api/v1/events.ts) · createEntityHeaderUpdateRouter → setEventHeader | P/T |
| `getEventHeader` | `GET /events/{eventId}/header` | [eventFlow.ts:41](../../src/backend/routes/eventFlow.ts) · GF header → readEventHeaderPath | P/T |
| `archiveEvent` | `POST /events/{eventId}/archive` | [events.ts:172](../../src/backend/routes/api/v1/events.ts) · createEntityArchiveApiRouter → setEventArchived | P/T |
| `restoreEvent` | `POST /events/{eventId}/restore` | [events.ts:174](../../src/backend/routes/api/v1/events.ts) · createEntityArchiveApiRouter → setEventArchived | P/T |
| `archiveEventChild` | `POST /events/{eventId}/things-to-do/{entityType}/{entityId}/archive` | [events.ts:190](../../src/backend/routes/api/v1/events.ts) · direct → setEventChildArchived | P/T |
| `restoreEventChild` | `POST /events/{eventId}/things-to-do/{entityType}/{entityId}/restore` | [events.ts:198](../../src/backend/routes/api/v1/events.ts) · direct → setEventChildArchived | P/T |
| `setEventChildAutomaticArchival` | `PUT /events/{eventId}/things-to-do/{entityType}/{entityId}/automatic-archive` | [events.ts:206](../../src/backend/routes/api/v1/events.ts) · direct → setEventChildAutomaticArchival | P/T |
| `setEventAutomaticArchival` | `PUT /events/{eventId}/automatic-archive` | [events.ts:176](../../src/backend/routes/api/v1/events.ts) · createEntityArchiveApiRouter → setEventAutomaticArchival | P/T |
| `getEventGuestEntry` | `GET /events/{eventId}/guest` | [eventFlow.ts:40](../../src/backend/routes/eventFlow.ts) · GF guest → flow.readGuestEntry → configured root/address + public guest projection | P/T |
| `registerEventGuest` | `POST /events/{eventId}/guest` | [eventFlow.ts:41](../../src/backend/routes/eventFlow.ts) · GF registerGuest → guest router → userController.registerGuestWithSession | P/T |

### finance — 27 operations

Contract: [finance.yaml](../../contracts/api/v1/finance.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `previewEventFinancePool` | `GET /events/{eventId}/finance/pools/{poolId}/preview` | [finance.ts:130](../../src/backend/routes/api/v1/finance.ts) · direct → previewEventFinancePool | P/T/O |
| `closeEventFinancePool` | `POST /events/{eventId}/finance/pools/{poolId}/close` | [finance.ts:138](../../src/backend/routes/api/v1/finance.ts) · direct → calculateEventFinancePool | P/T/O |
| `recalculateEventFinancePool` | `POST /events/{eventId}/finance/pools/{poolId}/recalculate` | [finance.ts:138](../../src/backend/routes/api/v1/finance.ts) · direct → calculateEventFinancePool | P/T/O |
| `rollbackEventFinancePool` | `POST /events/{eventId}/finance/pools/{poolId}/rollback` | [finance.ts:154](../../src/backend/routes/api/v1/finance.ts) · direct → rollbackEventFinancePool | P/T/O |
| `notifyEventFinancePool` | `POST /events/{eventId}/finance/pools/{poolId}/notify` | [finance.ts:161](../../src/backend/routes/api/v1/finance.ts) · direct → notifyEventFinancePool | P/T/O |
| `settleEventFinanceShare` | `POST /events/{eventId}/finance/pools/{poolId}/shares/{shareId}/settlement` | [finance.ts:168](../../src/backend/routes/api/v1/finance.ts) · direct → settleEventFinanceShare | P/T/O |
| `updateEventFinanceAssignments` | `POST /events/{eventId}/finance/pools/{poolId}/assignments` | [finance.ts:89](../../src/backend/routes/api/v1/finance.ts) · direct → updateEventFinanceAssignments | P/T/O |
| `addEventFinanceAdjustment` | `POST /events/{eventId}/finance/pools/{poolId}/adjustments` | [finance.ts:97](../../src/backend/routes/api/v1/finance.ts) · direct → addEventFinanceAdjustment | P/T/O |
| `removeEventFinanceAdjustment` | `POST /events/{eventId}/finance/pools/{poolId}/adjustments/{surchargeId}/remove` | [finance.ts:105](../../src/backend/routes/api/v1/finance.ts) · direct → removeEventFinanceAdjustment | P/T/O |
| `updateEventParticipantFinanceTakeovers` | `POST /events/{eventId}/finance/pools/{poolId}/takeovers` | [finance.ts:113](../../src/backend/routes/api/v1/finance.ts) · direct → updateEventFinanceTakeovers | P/T/O |
| `updateEventOrganizerFinanceTakeovers` | `POST /events/{eventId}/finance/pools/{poolId}/takeovers/manage` | [finance.ts:113](../../src/backend/routes/api/v1/finance.ts) · direct → updateEventFinanceTakeovers | P/T/O |
| `createEventFinancePool` | `POST /events/{eventId}/finance/pools` | [finance.ts:23](../../src/backend/routes/api/v1/finance.ts) · direct → createEventFinancePool | P/T/O |
| `updateEventFinanceSettings` | `POST /events/{eventId}/finance/pools/{poolId}/settings` | [finance.ts:31](../../src/backend/routes/api/v1/finance.ts) · direct → updateEventFinanceSettings | P/T/O |
| `changeEventFinanceSubmissionState` | `POST /events/{eventId}/finance/pools/{poolId}/submission-state` | [finance.ts:39](../../src/backend/routes/api/v1/finance.ts) · direct → changeEventFinanceSubmissionState | P/T/O |
| `recordEventOrganizerInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/organizer` | [finance.ts:55](../../src/backend/routes/api/v1/finance.ts) · direct → admitEventFinanceOrganizer / recordEventOrganizerInvoice | P/T/O |
| `approveEventFinanceInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/approve` | [finance.ts:67](../../src/backend/routes/api/v1/finance.ts) · direct → reviewEventFinanceInvoice | P/T/O |
| `declineEventFinanceInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/decline` | [finance.ts:67](../../src/backend/routes/api/v1/finance.ts) · direct → reviewEventFinanceInvoice | P/T/O |
| `closeEventOrganizerInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/organizer-close` | [finance.ts:68](../../src/backend/routes/api/v1/finance.ts) · direct → reviewEventFinanceInvoice | P/T/O |
| `reviseEventFinanceInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/revise` | [finance.ts:68](../../src/backend/routes/api/v1/finance.ts) · direct → reviewEventFinanceInvoice | P/T/O |
| `rejectAcceptedEventFinanceInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/reject-accepted` | [finance.ts:68](../../src/backend/routes/api/v1/finance.ts) · direct → reviewEventFinanceInvoice | P/T/O |
| `getEventFinance` | `GET /events/{eventId}/finance` | [finance.ts:176](../../src/backend/routes/api/v1/finance.ts) · direct → readEventFinance | P/T/O |
| `getEventOrganizerFinance` | `GET /events/{eventId}/finance/organizer` | [finance.ts:184](../../src/backend/routes/api/v1/finance.ts) · direct → readEventFinance | P/T/O |
| `getEventFinanceBreakdown` | `GET /events/{eventId}/finance/pools/{poolId}/shares/{shareId}` | [finance.ts:192](../../src/backend/routes/api/v1/finance.ts) · direct → readEventFinanceBreakdown | P/T/O |
| `submitEventInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices` | [finance.ts:209](../../src/backend/routes/api/v1/finance.ts) · direct → admitEventInvoiceSubmission / submitInvoice | P/T/O |
| `retractEventInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/retract` | [finance.ts:229](../../src/backend/routes/api/v1/finance.ts) · direct → retractEventInvoice | P/T/O |
| `closeEventInvoice` | `POST /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/close` | [finance.ts:237](../../src/backend/routes/api/v1/finance.ts) · direct → closeEventInvoice | P/T/O |
| `getEventInvoiceProof` | `GET /events/{eventId}/finance/pools/{poolId}/invoices/{invoiceId}/proof` | [finance.ts:245](../../src/backend/routes/api/v1/finance.ts) · direct → readEventInvoiceProof | P/T/O |

### surveys — 18 operations

Contract: [surveys.yaml](../../contracts/api/v1/surveys.yaml). Paths are root-resolved; adapter links identify the current configuration.

| Operation | Method and path | Adapter / current owner | Classification |
|---|---|---|---|
| `getSurveyCreateEntry` | `GET /surveys/create-entry` | [surveyFlow.ts:24](../../src/backend/routes/surveyFlow.ts) · GF createEntry → flow.readCreateEntry → account admission + configured form/context and optional Event selection | P/O |
| `getSurveyResourceEntry` | `GET /surveys/{surveyId}/entry` | [surveyFlow.ts:25](../../src/backend/routes/surveyFlow.ts) · GF resourceEntry → flow.readResourceEntry → configured root/page admission + optional admin admission | P/O |
| `getSurveyGuestEntry` | `GET /surveys/{surveyId}/guest` | [surveyFlow.ts:30](../../src/backend/routes/surveyFlow.ts) · GF guest → flow.readGuestEntry → configured root/address + public guest projection | P/O |
| `registerSurveyGuest` | `POST /surveys/{surveyId}/guest` | [surveyFlow.ts:31](../../src/backend/routes/surveyFlow.ts) · GF registerGuest → guest router → userController.registerGuestWithSession | P/O |
| `createSurvey` | `POST /surveys` | [surveyFlow.ts:26](../../src/backend/routes/surveyFlow.ts) · GF create → createSurvey | P/O |
| `getSurvey` | `GET /surveys/{surveyId}` | [surveyFlow.ts:28](../../src/backend/routes/surveyFlow.ts) · GF detail → readSurvey | P/O |
| `deleteSurvey` | `DELETE /surveys/{surveyId}` | [surveyFlow.ts:29](../../src/backend/routes/surveyFlow.ts) · GF remove → deleteSurvey | P/O |
| `getSurveyDuplicate` | `GET /surveys/{surveyId}/duplicate` | [surveyFlow.ts:27](../../src/backend/routes/surveyFlow.ts) · GF duplicate → readSurveyDuplicate | P/O |
| `getSurveySettings` | `GET /surveys/{surveyId}/settings` | [surveys.ts:24](../../src/backend/routes/api/v1/surveys.ts) · direct → readSurveySettings | P/O |
| `getSurveyMetadata` | `GET /surveys/{surveyId}/metadata` | [surveys.ts:30](../../src/backend/routes/api/v1/surveys.ts) · createEntityPropertyApiRouter → readSurveyMetadata | P/O |
| `updateSurveyMetadata` | `PATCH /surveys/{surveyId}/metadata` | [surveys.ts:32](../../src/backend/routes/api/v1/surveys.ts) · createEntityPropertyApiRouter → patchSurveyMetadata | P/O |
| `submitSurveyBallot` | `PUT /surveys/{surveyId}/ballot` | [surveys.ts:40](../../src/backend/routes/api/v1/surveys.ts) · direct → submitSurveyBallot | P/O |
| `addSurveyCombination` | `POST /surveys/{surveyId}/combinations` | [surveys.ts:51](../../src/backend/routes/api/v1/surveys.ts) · direct → addSurveyCombination | P/O |
| `getSurveyHeader` | `GET /surveys/{surveyId}/header` | [surveyFlow.ts:31](../../src/backend/routes/surveyFlow.ts) · GF header → readSurveyHeaderPath | P/O |
| `uploadSurveyHeader` | `PUT /surveys/{surveyId}/header` | [surveys.ts:60](../../src/backend/routes/api/v1/surveys.ts) · createEntityHeaderUpdateRouter → setSurveyHeader | P/O |
| `deleteSurveyHeader` | `DELETE /surveys/{surveyId}/header` | [surveys.ts:60](../../src/backend/routes/api/v1/surveys.ts) · createEntityHeaderUpdateRouter → setSurveyHeader | P/O |
| `archiveSurvey` | `POST /surveys/{surveyId}/archive` | [surveys.ts:72](../../src/backend/routes/api/v1/surveys.ts) · createEntityArchiveApiRouter → setSurveyArchived | P/O |
| `restoreSurvey` | `POST /surveys/{surveyId}/restore` | [surveys.ts:74](../../src/backend/routes/api/v1/surveys.ts) · createEntityArchiveApiRouter → setSurveyArchived | P/O |
