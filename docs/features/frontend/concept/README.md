# Frontend redesign concept
<!--
documentation-metadata
audience: maintainers; frontend and API developers; architecture reviewers
owner: frontend maintainers
status: current
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: recovered selected design and checked current responsibility boundaries against decision records and repository source
source-anchors: docs/decisions/DEC-006-FRONTEND-FRAMEWORK.md; docs/decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md; docs/ARCHITECTURE.md; docs/DEVELOPMENT.md; docs/TESTING_GUIDE.md; contracts/api/v1/; scripts/generate-api.mjs; scripts/generate-locales.mjs; src/backend/modules/frontend/; src/backend/routes/api/v1/; src/common/localization/; src/frontend/; vite.config.mts
next-review: frontend-design-or-ownership-change
-->

Surveyor's redesign set out to make interactive workflows easier to extend while preserving their business rules,
private-data boundaries and recognizable interface. Native Pug and imperative browser code had separate interactive
presentation responsibilities. One Vue component tree now owns interactive presentation across initial rendering and
in-app navigation. Express continues to admit requests and own the Session, while generated contracts let the browser
and server share a wire definition. Feature implementations and database services continue to own their respective
business and persistence responsibilities.

The [design history](AMENDMENTS.md) records the framework comparison, the design that followed, and what changed during
cutover and production review. This page describes the adopted design. Formal approval remains in the
[framework decision](../../../decisions/DEC-006-FRONTEND-FRAMEWORK.md) and the
[application architecture decisions](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md).

## Design objectives

- Deliver ordinary workflows in one document after authorized entry, while preserving intentional provider, token, print,
  download and external destinations.
- Make repeated interaction and accessibility behavior reusable. Keep domain-specific forms, permissions, drafts and
  completion rules in their feature owners.
- Protect actor scope and draft lifetime through navigation, background reads, language changes, retries and releases.
- Serve coherent, locally built client and server-rendering assets from the same Express deployment. Keep private server
  and dependency material outside the browser graph and public asset surface.

## Responsibilities

| Owner | Design responsibility |
|---|---|
| Express and explicit domain routes | Admit documents and external boundaries. Compose the API root, version and domain adapters explicitly. Keep render, redirect and download authority at their intended boundaries. |
| `src/backend/modules/frontend/` | Run the request-local Vue renderer and the local asset boundary. Supply server-rendered initial content, typed initial state and the matching browser resources. |
| Vue application and Router | Hydrate the same component tree, own client navigation and URL state, and coordinate session-aware updates and safe document recovery. |
| TanStack Vue Query and feature drafts | Query owns admitted server snapshots. Feature drafts keep original and edited values, conflict evidence and command state under the active resource and actor scope. |
| Shared Vue components and composables | Provide accessible controls, focus, loading geometry, feedback, guarded navigation and command/recovery behavior. Feature compositions own their distinct actions and presentation rules. |
| `contracts/api/v1/` and transport | One authored OpenAPI contract produces declarations, standalone validators and operation metadata. The browser and versioned HTTP adapters consume that contract. Controllers and domain owners apply actual permission and commit rules. |
| `src/common/` and `src/types/` | Share browser-safe implementations, catalogs and type contracts. Maintain the boundary between browser inputs and private backend or persistence data. |
| Controllers, feature modules and database services | Coordinate admission and results, apply business decisions, and own queries, locks and persistence respectively. Keep frontend transport and display changes outside each domain's existing authority. |

The shared transport validates authored request constraints before dispatch, including serialized parameters, headers
and multipart metadata. Server adapters validate received input, and the operation's existing business owners apply
admission and write rules. Response validation allows compatible additions. Discovery, command availability and read
projection remain distinct decisions. [Contract and transport architecture](../../../ARCHITECTURE.md#shared-contracts-state-and-commands)

The selected application stack is Vue 3 with TypeScript, Vite, Vue Router, TanStack Vue Query and
shared i18next with i18next-vue. Native semantic controls, Bootstrap-compatible styling and suitable Reka UI primitives
sit behind application-owned components. Vue's HTML-oriented components fit Surveyor's existing composition patterns.
Vue Router handles navigation, Vue Query owns private snapshots, and the existing Express deployment remains the
HTTP authority. [Framework selection history](AMENDMENTS.md#why-vue-was-selected)

## Main workflows and invariants

**Initial and in-app navigation.** Express admits the document and creates a request-local Vue context. The shared
renderer serves static content that works independently, a route-shaped skeleton for initial interactive content and
a separate initialization failure message. After hydration, normal navigation and generated JSON/multipart commands
stay in the current document. Direct loads, modified clicks and explicit external or standalone outputs retain their
document destinations. Help keeps its admitted native GET search, reading and link behavior. Its approved language
fallback selects an entire reviewed article and its own assets. [Architecture](../../../ARCHITECTURE.md#request-local-rendering-and-initialization) · [Help trust decision](../../../decisions/DEC-004-HELP-MARKDOWN-TRUST-MODEL.md)

**Reads, edits and conflicts.** Scope private queries to the admitted actor and resource. Commands independently recheck
authority using the existing domain operations. Capture the original and entered values required to compare and
reconcile the affected operation. Packing compares touched current values, Activity recommendations check the review
fingerprint, and Finance commands use the applicable saved revision. Healthy background reads preserve admitted
content and draft inputs. A confirmed write stays confirmed through failed refresh or navigation. An uncertain write
retains the evidence needed for explicit review, with recovery limited to the required reads and delivery.
Archive, restore, automation, private visibility and Delete in Overview share the real query-invalidation boundary.
[Shared contracts, state and commands](../../../ARCHITECTURE.md#shared-contracts-state-and-commands)

**Actor and session scope.** Express owns the writable request Session. Captured actor and context evidence qualify reads
and actions under existing admission. A document or Session read without an existing session or pending feedback
projects null context and CSRF and leaves storage uninitialized. A deliberate one-time redirect notice uses ordinary
anonymous Session persistence. Explicit identity transitions prepare and save their required completion within the
approved operation boundary. Route exit, resource change or actual actor retirement ends the appropriate query and draft scope.
Transient read suspension preserves an already confirmed result. Private fields and capabilities appear only in
admitted projections and their intended lifetimes. [Identity and session architecture](../../../ARCHITECTURE.md#identity-and-session-architecture)

The repository-backed Session store binds to the caller's database manager. The [store ownership amendment](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md#session-store-ownership-amendment-2026-11-28)
records its renewal and destruction boundary alongside identity transaction coordination.

**Localization and shared interface.** Author interface wording in the shared catalogs and keep user content as data.
The generator validates parameters, plural variants and declared component placeholders. The shared rendering owner
interpolates scalar text and allows only the application components declared for a message. Locale changes refresh
the affected translated projections while language-independent values, edit authority and drafts retain their scope.
Responsive controls, menus and feedback preserve reachable actions, keyboard behavior and viewport context. Principal
language persistence and complete email and PDF localization remain recorded future targets.
[Localization amendments](../../../decisions/DEC-006-FRONTEND-FRAMEWORK.md#deferred-localization-and-domain-integration-targets)

**Development and release.** One root package builds Express, Vite client and SSR outputs plus retained print assets.
Express-hosted Vite supports development and HMR. The watcher observes contracts, catalogs and the permission registry.
It generates API outputs and then locales, publishing readiness for a successful current batch before restart.
The same public-file eligibility protects source development requests and the browser build graph. After a release
changes, the update coordinator admits an automatic full-document reload only on an eligible clean, idle dynamic
view with working attempt protection. Explicit recovery retains the existing draft and
command guards. Operator procedures and current checks remain with their maintained owners.
[Development](../../../DEVELOPMENT.md) · [Testing](../../../TESTING_GUIDE.md) · [Upgrading](../../../UPGRADING.md)

## Using and changing this concept

Review the affected workflow here, the formal decision that supplies its authority and the current production owner.
Extend the shared owner where its contract fits. Check the information disclosed, the owning actor and resource,
which drafts or receipts survive, and what additional work a read, command or retry can trigger. Trace approvals to their
specific scope when changing one of these boundaries. Record the resulting design in this concept and preserve the
rationale for a changed or retired choice in the [design history](AMENDMENTS.md). Current execution requirements
belong to the [Testing Guide](../../../TESTING_GUIDE.md).
