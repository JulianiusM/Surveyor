# How the frontend design evolved
<!--
documentation-metadata
audience: maintainers; architecture and design reviewers
owner: frontend maintainers
status: historical
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: consolidated the framework comparison, foundation, dated amendments and cutover from original concept records and reconciled them with current decisions
source-anchors: docs/features/frontend/concept/README.md; docs/decisions/DEC-006-FRONTEND-FRAMEWORK.md; docs/decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md; docs/features/permissions/history/HISTORY.md; docs/policies/DOCUMENTATION_POLICY.md
next-review: frontend-design-or-provenance-change
-->

Surveyor moved from server templates and page-specific browser code to one interactive Vue frontend. The migration
preserved the existing business operations and recognizable workflows, with explicit amendments for places where the
new design needed different behavior. This account covers the design decisions from September through November
2026. Start with the
[current frontend concept](README.md) when changing the application. The formal decisions retain the original
authorizations, including their dated limits. [Frontend framework decision](../../../decisions/DEC-006-FRONTEND-FRAMEWORK.md) ·
[Application architecture decisions](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md)

## Why Vue was selected

On September 8, the opt-in framework comparison put Vue 3 and Svelte 5 into the same Express/Pug application.
The trial covered the connected Packing quick-add table and counters, existing Activity slot and role editing,
observation of already queued recommendation jobs, guarded navigation, reactive localization, and online installation.
The candidates used the same backend operations, read contracts, calendar formatting, and job lifecycle model. The
native frontend stayed the default. The opt-in selector was resolved before startup, and reversing it required a
restart without a schema change. A missing selected asset manifest failed visibly. The trial did not cover a planner
redesign, every application route, localized email or exports, offline writes, or physical installed windows.

Both implementations separated admitted snapshots, local drafts, pending and rejected commands, and display logic.
Vue used Composition API composables and a scoped snapshot helper. Svelte used feature-scoped rune classes. Vue
Router provided navigation guards and history integration directly. The Svelte 5 routing dependency required
additional handling for eligible links, route hooks, and restoring the history position after declined navigation.
SvelteKit's separate shell packaging was considered and set aside for the incremental Express-hosted trial. Neither
implementation needed a global entity store or a handwritten router.

The Vue trial used Vue I18n and reused the shared pipe-plural catalog. Svelte used reactive locale stores and ICU
messages through svelte-i18n, requiring catalog conversion and one shared locale store for the mounted root.
Paraglide was considered, but its generated setup would still have left rendering and document metadata with the
application. Both candidates kept language switches separate from drafts, filters, user-entered values, and machine
identifiers. Date-only values and local slot times stayed distinct from instants. Both built with a single Vite
pipeline and declared their files in an Express-served manifest. The later October design made a separate
localization choice for the application and extended the serving model.

The weighted comparison scored Vue 79 and Svelte 71. Maintainability, complex Activity fit, and localization were
rated equally. Vue had the easier router integration and lower observed integration effort for this workload.
Svelte had the smaller emitted payload. A repeat of the same small slot-presentation change across both accepted
implementations showed comparable extension boundaries. Those measurements supported the bounded framework choice.
They gave no general speed or productivity ranking. The shared browser scenario passed for both candidates, and
installation evidence covered online launch and login return. Physical installed-window and device use remained
unverified. The chosen scope remained an opt-in reference until the later application-wide design and cutover.

The October framework decision also considered React, Angular, Solid and progressively enhanced Pug. React and
Solid introduced JSX without an established advantage for this repository. Angular's integrated routing and forms
would have changed more of the application's organization. Continued Pug enhancement would have kept separate
interactive presentation owners. Vue could use the existing Express process for SSR, session and HTTP handling.
[Framework decision](../../../decisions/DEC-006-FRONTEND-FRAMEWORK.md#alternatives-considered)

## Foundation and transport

**October 4.** The foundation chose Vue and TypeScript, Vite, Vue Router, TanStack Vue Query, and i18next with
i18next-vue under the existing Express process. Suitable Reka UI primitives and native semantic controls supported
Bootstrap-compatible presentation. The proposal used same-tree request-local SSR and hydration, one root package and
lockfile, and a versioned authored OpenAPI 3.1 contract. Generated declarations and standalone Ajv validators gave
both sides the same wire definitions. Reusable code belonged in app-owned components and composables. Business
operations, permissions, persistence and files stayed with their existing owners. The plan favored equivalent
workflows, reusable presentation and bounded feature drafts over an additional application server, a universal field
engine or duplicated private query data.

The inherited baseline documented ordinary routes and their edge cases before choosing what to preserve. It
distinguished page admission from instance and method grants, shared archival from personal visibility,
account identity from active Profile, and actual financial state from previews. Important examples were capacity
checks that distinguish new and existing assignments, role and permission fences, unknown submission delivery,
and deactivation or transfer whose later stages could fail separately. These constraints explain the scoped
projections, feature-owned comparisons and explicit completion states in the new design.

The original API design proposed separate strong view and edit tags. Conditional reads give freshness evidence
only after authorization. Partial writes carry only the explicitly editable fields that changed, preserving
the difference between omitted values, null, false and zero. Exposing an optional label, identifier or action
in a projection depends on its disclosure authority. Release-wide contract generation keeps those wire shapes
and structured error identities consistent without exposing service entities or validation internals.

The refresh design separates the original saved value, the live input and the latest admitted result. A clean
field can follow the refreshed record. A locally changed field keeps its draft while the saved value remains
the same, and matching local and remote changes converge. Conflicting edits require review of the original,
entered and current values. Logically coupled values, such as a deadline and time zone, are reconciled together
where the operation couples them. Assignment capacity, relationship moves, permissions, files, reviewed
financial actions and recommendations use their own authority and review rules.

**October 7.** The maintainer restored the selected i18next-vue integration after an unauthorized substitute.
A conditional thin provide/inject adapter remained an alternative only if the chosen binding failed its isolation,
hydration and reactive-locale proof. The same review corrected unreleased v1 in place. It replaced the original
monotonic Packing revision with comparisons against touched current values under existing locks. An away-and-back
edit may match because the contract describes current values. Unrelated edits and draft inputs survive reconciliation,
and capacity and assignment checks remain atomic. Financial saved revisions and Activity review fingerprints keep
their distinct meaning. Delivery failures use read reconciliation, without automatic command replay or an operation
registry. An unknown creation may require explicit review or guarded departure because ordinary reads cannot always
identify its outcome.

**October 14–15.** The original transport selection included runtime decoding of repeated-query arrays and plain-text
API output. The maintainer later approved retiring those unused HTTP branches. An overbroad generator correction
also forbade related authored OpenAPI definitions. The maintainer withdrew that prohibition, preserving the
difference between a valid definition and a transport path that currently exercises it. Declared consumers retain
JSON arrays and scoped binary or standalone delivery. The constrained harness combining actual Express middleware,
Vite and SSR with HTTP asset delivery belongs to database-free integration because it exercises no persistence.
Isolated client/browser fixtures and built server/database E2E retain separate evidence scopes.

**October 16.** Ordinary admitted workflows use generated JSON or multipart commands and client navigation.
The maintainer rejected native document POST for ordinary Event creation and duplication. This also covers matching
profile workflows, Event-rendered child removal and normal links between admitted views. Internal capability
issuance is an explicit command. The admitting mounted view owns the private capability lifetime, outside URLs,
query caches and persistent storage. Provider and external capability arrivals, initial direct loads, print, exports
and downloads keep document boundaries. A frontend transport change leaves the underlying operation order,
authorization and possible partial outcomes with their existing owners.

**October 20.** Finance restored the original decimal-string transport after an editorial change had mislabeled it as
future work. Saved money uses two decimal places and factors use four. Existing positive-amount commands retain their
already admitted input precision. The adapter keeps values textual across the wire and delegates arithmetic and
rounding to their existing owners. Numeric record identifiers retain their positive decimal-string wire format and
convert with range checks at the owning server boundary. UUID identifiers keep their UUID format. The correction
preserved existing finance effects and allowed older mounted clients to follow the ordinary update and draft-protection
process.

**October 26.** The renewed transport direction extended generated, shared pre-dispatch validation to every
frontend operation, including parameters, headers, multipart metadata and Finance's upload transport. Request
and response schema roles follow authored operation usage. Request validation protects inputs, while response
validation allows additive compatible fields. A validator acquisition failure stays local, and dispatch checks
the captured actor and cancellation again after loading. [Framework and transport decisions](../../../decisions/DEC-006-FRONTEND-FRAMEWORK.md) ·
[Architecture remediation decisions](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md)

## Rendering, navigation, and release replacement

**October 8.** The first migration covered Help, Packing and the shared entry flows needed by them. The maintainer
replaced the original requirement for equivalent no-JavaScript interactions with a visible JavaScript requirement
or a genuinely read-only state. The earlier Packing card-image obligation ended with that decision. Overview's
active regions load independently and render as ready. Closed hidden regions start on opening. Unknown membership
does not yield a proved empty count. Eligible healthy reads target a 30-second cadence, with distinct recovery,
cooldown, visibility and disposal rules. An existing readable snapshot and its drafts survive background refresh.
Actual denial retires private content. The renderer uses scoped application calls without self-HTTP dispatch.

Shared entry, form, admission, departure and navigation owners carry matching flows. The approved Duplicate behavior
returns the user after sign-in to the exact requested duplicate destination. The owner still rechecks creation and
duplication grants.

**October 13.** Same-tree hydration was kept and the initial interactive shell changed to shared route-shaped
skeletons until initialization succeeds. Genuine static text, links and disclosures can work immediately. Help
retains native GET search, articles, navigation and anchors. A localized initialization notice is available when the
client entry fails, without depending on that entry. The approval retired eight unused interactive POST fallback
adapters. Identity, provider and capability entry GETs retained their distinct roles.

Early text input can exist before route chunks or mounted draft guards are usable. After review reproduced data loss,
the startup owner was required to protect this input until draft restoration completes. Automatic replacement
requires clean idle state and working attempt protection. Unavailable attempt storage leads to deliberate recovery.
Explicit recovery may bypass a previous automatic attempt while respecting current dirty input and pending or
unknown commands. A confirmed header upload releases its file selection. Rejection, ordinary refresh and unknown
delivery preserve the chosen file in its active editor. Confirmed creation or duplication clears the shared file
control and the feature-owned file selection together. Canceled departure and unresolved delivery keep both
selections in the active draft.

The same review required the development watcher to observe the exact permission registry read by locale generation,
alongside contracts and catalogs. It generates the API and then the locales in sequence. Express restarts for those
inputs only after the successful current batch publishes its readiness marker. Other watched library changes retain
their ordinary restart behavior.

**October 7, refined October 15.** The original plan retained older fingerprinted assets so mounted clients could
finish loading that release. The approved replacement adopted current-folder deployment and ordinary session
update detection. A compatible mounted edit can finish. A missing chunk or incompatible command exposes recovery
while preserving mounted work. October 15 limits automatic document reload to admitted dynamic content on routes
that opt in through metadata. Overview and Packing detail supplied the original dynamic examples. Creation,
duplication, user management and Help require deliberate recovery, as do static errors or completions on a dynamic
URL. A one-attempt marker prevents automatic loops. Document reload, periodic resource refresh and security
revalidation have separate admission and effects.

**October 26.** The separation of frontend, backend and browser-safe common code established one backend-owned
public-file inventory for both development HTTP serving and the browser module graph. It covers private workspace
files, dependency delivery, alternate filesystem paths and symlinks. Browser dependency exceptions are bounded
to the admitted optimized graph and required browser runtime or font assets. Installed server and SSR artifacts
stay out of the public root. Express-hosted Vite middleware and HMR replaced manual-refresh watch behavior.

The duplicate Bootstrap CDN stylesheet was removed. The Vite graph and existing Express path now deliver Bootstrap
CSS, icons, fonts and application assets locally, including styling before JavaScript initialization. The original
one-second first draw and skeleton goal remains an internal optimization target. The maintained Development Guide
owns the production thresholds and evidence. [Rendering](../../../ARCHITECTURE.md#request-local-rendering-and-initialization) ·
[Serving and build decisions](../../../decisions/DEC-006-FRONTEND-FRAMEWORK.md#build-and-development-integration)

## Identity, admission, and completion

**October 13.** The bounded identity-completion design uses one locked transaction for its named Vue/API and
document entry workflows. Guest signup prepares guest and Profile writes, stored Session and serialized success
under the same completion boundary. Account signup prepares account, Profile, token, mail and reply while leaving
the caller's active identity alone. Activation prepares the response before token consumption. Captured login,
private guest-link login, Profile selection and local token-free logout prepare their required reply or feedback
against current locked evidence before finalizing the Session. The token-free logout check repeats under the lock.
Recovery initiation prepares generic output before commit and handles mail delivery afterward. A failure after a
confirmed write has its own delivery result. Provider paths and general native token, transfer, deactivation or
deletion repairs had separate authority.

**October 14.** The initial ordinary Profile edit and creation adapters were given stronger transaction and roster
guarantees without supporting approval. The correction reused the existing operations with a prepared simple
acknowledgement and subsequent display reconciliation. That interpretation did not relax the separately approved
atomic identity flows. Later approval on October 29 added a bounded edit-only completion transaction, keeping
Profile creation separate. October 25 corrected the English and German deactivation confirmation so it distinguishes
deactivating a Profile from deleting an account with no profiles remaining. The confirmation and uncertain
completion rules stayed with their existing owners.

**October 15.** Original bootstrap created a context and CSRF pair even for anonymous visits. The early admission
flow replaced the request Session with stored state and could allow an older response to overwrite a newer
generation. A later attempted remedy introduced a writable request mirror, save interception and lifecycle merging.
Its claimed acceptance was withdrawn. The replacement leaves Express's request Session as the writable owner.
Admission may compare stored generation evidence and capture a read-only operation actor. It neither installs a
new request Session nor persists authority on a message-free public read. Sessionless state projects a null
context and CSRF pair. Authenticated older sessions may derive a bounded read-only compatibility projection where
pair fields are incomplete. The next explicit identity write persists ordinary context evidence. This does not
establish a global compare-and-swap rule.

That decision preserved actual public method grants and separate protected projections. Sessionless public writes
use the admitted request-origin evidence and generated transport defenses. Context-bearing requests must match
their Session evidence, and domain operations independently recheck action authority. The maintainer chose the
existing anonymous Session and one-time flash for account-required redirects. A repeatable message in the URL was
rejected. Ordinary anonymous reads do not create a stored Session. An intentional redirect with feedback may do so
as part of its one-time delivery effect.

**October 16–29.** Catalog-based Profile transfer, deactivation and account/guest deletion notices replaced inherited
controller prose. Typed completion facts retain former-owner cleanup details and allow reactive locale changes.
Profile-transfer issuance and consumption gained current ownership and token checks under their existing locks.
Transfer, former-owner database cleanup and the prepared completion share the operation, with mail after commit
and the recipient's current profile selection intact. Local account and guest deletion gained atomic completion
first. A later decision extends that boundary to provider-bearing account deletion and reports post-commit mail
and provider outcomes separately. After confirmed local logout, unavailable provider discovery yields a confirmed
local sign-out and a warning about provider sign-out. Deactivation has a shorter ownership fence: the captured
owner is checked before detach under the established owner-before-Profile locks. Remaining-Profile selection,
local sign-out if the account is deleted, cleanup and notification retain their own stages.

The built-in OIDC callback now follows the mounted callback route. Provider email binding remains an explicit
configuration choice, default off. Rebinding an existing provider identity is separately opt-in. The identity
owner uses byte-exact issuer and subject matching, then processes any opted-in email behavior. Client-side and
server-side registration validation share the authored name and credential rules. Newly set local passwords use a
15-code-point minimum and 72-byte UTF-8 maximum without a character-class rule. The shared 50-code-point name
limit was first approved for local registration and later extended to guest and profile creation and editing.
New provider accounts project at most 50 code points for display names. The production review also introduced
configurable budgets for identities' login, signup, guest creation, mail and advisory email lookup operations.
[Production-review and completion decisions](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md#production-review-decisions-2026-10-28)

**November 28.** The approved Session store move gave the factory and its expiry-only renewal and awaited soft
deletion callbacks a dedicated DBAL owner. Bootstrap, API admission and identity completion supply their existing
managers directly. The Session transaction and Profile lock-order owners remain distinct from store construction.
[Session store decision](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md#session-store-ownership-amendment-2026-11-28)

## Feature and interaction decisions

**Packing and shared methods.** The October 12 correction centralized method policy and business operations under
the shared backend, with distinct adapter coercion and response shapes. Public action eligibility follows its actual
method grant and independent disclosure and identity requirements. The approved Packing assignment exception
acquires the existing root lock before the item lock. The separately approved automatic-archival exception locks
the root before the existing conditional write. The October 13 same-Event link request is a checked no-op after
source and target admission, with no write or comparison check. Changing the association still checks the current
relationship under the existing locks and comparison policy. Packing Packed checks preserve their browser-local
keys. Storage failure can retain a temporary mounted value with visible warning and explicit Retry. Only Retry
replays outstanding storage writes, and leaving the visit or changing actor can discard unsaved selections.

**Drafts and command lifetimes.** October 13 barred new dispatch after the command owner unmounts. Work already
admitted retains its captured actor and result or unknown-outcome protection. The server may finish an
admitted write after the browser leaves or cancels a read. October 15 preserved confirmed results through a
paused follow-up read, while actual actor retirement ends the old scope. Subsequent refresh and navigation failures recover
without writing again. October 23 made departure consent expire after the first confirmed deletion delivery
attempt. A later Retry checks then-current drafts and attempts only required reads or navigation. A retained
deletion receipt prevents another permanent deletion. Overview blocks archive, restore, automation, private
visibility and Delete on actual query invalidation. Readable cards, navigation, filtering, paging and eligible
Refresh retain their own rules. Locale invalidation and a prolonged background read failure can keep writes paused.

**Controls and feedback.** October 18 required shared route-shaped skeletons and natural-flow sticky feedback.
The October 19 refinement shared notification presentation and rejected scripted focus and scroll jumps from
submissions, Refresh and locale-only changes. Actual navigation, article anchors and browser history preserve their
intended behavior. Refresh controls reuse the admitted read owner's pending and cooldown rules. Activity retains
manual Refresh after a recoverable cold detail failure, while validated denial retires its private view.
The October 23–24 corrections covered shared loading geometry, heading/action and reorder placement, responsive
menus and mobile action rows, one result receipt, and contextual validation reasons. Retry preserves genuine
read-error identity. Generated diagnostics identify visible fields, rules and limits without exposing submitted
values. Inline Enter shortcuts yield to active text composition. Confirmed invoice-pool creation closes its dialog
automatically and preserves the shared result receipt. Rejected and uncertain commands keep their active feedback
and applicable correction or review controls.

**Public Home and creation.** October 23 restored the public landing separately from personal Overview. Creation
and Duplicate use a shared permission disclosure that starts closed and retains mounted values. Survey deliberately
has no general permission matrix. Survey creation keeps a minimum combination and reports a conflicting recurrence
without discarding inputs. The October 18 Survey amendments made saved voting instructions visible with safe escaping
and line breaks. Duplicates prefill the saved description and canonical occurrence values while omitting ballots
and the header. Survey remains governed by its existing voting, combinations and ownership decisions.

**Activity.** Basic migration adapted creation, duplication, settings, schedule, text, named-role and slot
management, participation, warning review and print through existing shared operations. Advanced migration added
requirements and progress, recommendations, and reviewed batch changes. October 19 allowed observing an already
queued automatic recommendation job and reading its saved proposals without starting more work. Explicit workspace
entry, Reload and generation/application completion retain their own recorded maintenance triggers. October 20
placed Event and Activity date-only displays and Activity weeks under one civil-date presentation owner. The
schedule total counts every admitted saved slot independently of the filter. Local swaps retain explicit pair
identity. Existing saved legs choose a mutually unique eligible reciprocal partner or require a specific organizer
selection before changing the review. When a selected tab loses its admitted panel, Schedule becomes active.
Explicit removal of saved former-participant overrides is supported while ordinary omission preserves those rows.

The October 28 production remediation amended saved pairing after reproducing the backend defect. Persisted review
rows now distinguish explicitly paired swaps from independent moves. Legacy reciprocal moves need explicit organizer
resolution. The same review made the maximum duration configurable, initially 366 inclusive days, for new plans
and length increases. Saved longer plans can shorten toward the cap. Above the configured threshold, calendar and
print use selectable windows of up to 42 days, and saved requirements remain readable in pages of at most 100 rows.
Whole-plan requirement editing and calculation wait until the plan is within the threshold. These choices preserve
existing saved records and participation. [Activity remediation decisions](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md#approved-production-remediation-2026-10-28)

**Finance.** The participant migration covered admitted snapshots, submission progress, invoice history, retraction
and closing. Organizer work added independent saves for pool settings, review, assignments, factors, exemptions,
signed adjustments and coverage. Reviewed calculation and signed saved-share settlement followed under a separate
October 22 decision, reusing captured revisions, stored transfers, rollback, notification and output boundaries.
Editing a closed-pool input retains saved shares and recorded transfers until recalculation. The migration preserved
specific native public organizer method grants while keeping identity requirements for organizer expenses,
retroactive changes, participant operations, and private finance reads. The later permission rework governs the
current host-specific gates. The October 20 Operations wording also preserved optional participant payer
attribution and the separately recorded organizer. [Permission concept](../../permissions/concept/README.md)

## Localization and Help

The October design chose one shared typed i18next catalog and a request-local server translator. User-authored record
values stay data. The renderer preloads an isolated locale and catalog for each request, and hydration begins with
the chosen state. The app distinguishes grammar locale from number and date formats, and parses locale only
through supported configurations. Structured API results carry safe, typed message parameters so the browser
can translate known results again on a language change. A scope or visibility decision uses stable outcome
identifiers. On October 19 the maintainer required every non-user-authored interface string in the migrated
workflows to use the shared catalogs, including the Activity source labels. The same amendment permitted explicitly
declared and checked Vue component slots while preserving ordinary escaping. Responsive fixes serve all supported
languages. Functional parity protects meaningful data, available steps and keyboard use while allowing responsive
layouts to differ. October 24 clarified that Activity wording covers activities
such as talks and group activities. Survey ordinals describe occurrences of a weekday. Runtime Help follows those
labels. Principal-persisted language and broad email/PDF localization remain separately scoped design targets.

October 12 required all runtime Help to use the established user-guide tree. It replaced a complete-corpus prerequisite
with disclosed reviewed English fallback for missing localized content. October 13 replaced figure-level fallback
with whole-article selection. The renderer selects the complete localized article with its own assets or its complete
reviewed English counterpart. Interface locale remains selected and the actual content language is disclosed.
Article titles, search and logical topic links use the same source selection. Individual assets never fall back by
themselves. Unsafe or malformed existing source fails through its normal read boundary. The separate Help trust
decision governs the fixed reviewed corpus and asset boundary. [Help trust decision](../../../decisions/DEC-004-HELP-MARKDOWN-TRUST-MODEL.md) ·
[Localization decisions](../../../decisions/DEC-006-FRONTEND-FRAMEWORK.md#state-forms-and-localization)

## Cutover, verification, and durable ownership

The migration progressed from the bounded Help/Packing and shared identity slice to Events, Drivers, standalone
Surveys, basic and advanced Activity, participant and organizer Finance, and cross-application integration.
The October 16 readiness approval stopped at the implemented slice of the time. Later direct approvals started
Drivers and Survey on October 18, followed by basic and advanced Activity. Participant and organizer Finance
received separate October 20 approvals, reviewed calculation and settlement on October 22, and cross-application
integration on October 23. Each approval covered its own requirements. A phase label or successful review did not
authorize another phase or deployment.

Native code and Help remained a temporary comparison reference. October 15–20 confirmed that Vue should implement
required behavior in its own shared presentation owners while continuing to share domain operations, contracts,
catalogs and common assets. The maintainer rejected a shared native/Vue frontend helper and excluded simultaneous
production use of the two frontends. The resulting Event coexistence scheduling concern closed by scope rather than
repair. General identity, token, finality and administrator remedies remained independent until specifically
authorized. The bounded October 26 administration decision lifted one recorded deferral. Corrected behavior and
reviewed improvements do not confer approval on unrelated prior changes.

During the migration, production guides were protected from premature technical changes. The initial text-delta
approach was briefly replaced with full staged copies. October 14 restored maintained fragments, reviewed
reconciliation and verbatim publication of the prepared output. Governance, AI routing and trusted runtime Help
kept their established owners throughout. The optional profile and comparison instructions were temporary.
Publication and application delivery remained separate, and documentation diagnostics stayed advisory.

The cutover approved on October 25 adopted ordinary routes, retired native interactive views, browser modules,
styles and comparison Help, and published reviewed guide bytes. Standalone Pug print templates, print styles,
common images, catalogs and the validator generator retained existing uses. The maintainer rejected unapproved
English rewording and mixed-domain routing, then removed unused pilot prefixes and Home, registration and proof
aliases. Public Home mounts at / and private Overview at /users/dashboard, alongside explicit domain routers.
October 26 restored app-to-API-root-to-version-to-domain composition and shared guest-flow middleware. Version
registries retain early error ownership. Domain routes own their guest endpoints. HTTP helpers live with their
actual middleware owners. The October 28 decision ended former-frontend comparison as a check on new work.

The migration distinguished authorization, implementation and verification. Managed E2E owns a built application
and disposable database. A browser-controlled isolated fixture belongs to the client layer. The legacy dietary
comparison was corrected to verify each actual response's order, choices and counts in its own UI, then compare the
meaningful payload across variants. No runtime ordering rule changed. The credential-inspection parser was removed
after independent review found it occurred too late to ensure fixture safety and overclaimed its verification.
Disposable setup checks and exact cleanup remained. October 23 authorization to use the configured local test
target was bounded to those runs. October 25 authorization to observe a fictional Activity recommendation workspace
kept its normal maintenance and excluded other business actions. October 29 permanently deferred the separate
operator rehearsals. These records support scoped judgments without certifying installed deployment.

After the permission cutover, shared user journeys, Access and contribution visibility follow their current owners.
November 28 established a dedicated Overview read controller and persistence service and confirmed the mounted
private visibility split. Permission delivery owns actor-scoped reads and permitted projections. The locked
visibility operation owns membership and placement decisions, using the repository service for saved preferences.
[Overview concept](../../overview/concept/README.md) ·
[Cutover and continued architecture decisions](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md)

## Supplemental upstream sources

The [inherited behavior baseline](https://github.com/JulianiusM/Surveyor/tree/654e92d9b57bf8ac1e2795bd285f0b439c1eb799/docs/frontend-migration)
preserves the October route, behavior, identity, invoice and participation inventories. The
[October foundation](https://github.com/JulianiusM/Surveyor/blob/688bca5aec17f7fe1cfa5edcfb88459fdb84582a/docs/FRONTEND_FOUNDATION_DESIGN.md)
and [final pre-cutover design](https://github.com/JulianiusM/Surveyor/blob/bc4d5b0926c98f202bb80c5f22fcfc5563a3148a/docs/frontend-migration/FRONTEND_FOUNDATION_DESIGN.md)
preserve the original wording and section history. The
[cutover and retirement diff](https://github.com/JulianiusM/Surveyor/commit/0f613565106f0be1896449d0fa3c5b8808fb3485)
preserves the release transition. These sources are reachable from the shared repository. The September comparison's
substantive choices and evidence limits are recorded above for direct use.

