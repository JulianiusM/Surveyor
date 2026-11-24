# Permission concept adaptation handoff
<!--
documentation-metadata
audience: permission concept agent; maintainers; implementation agents
owner: permission rework maintainers
status: current
last-verified: 2026-11-06
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: exact C-series approvals reconciled, including portable sparse-pair bytes and UUID boundaries; runtime verification remains separate
source-anchors: docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/PROFILE.md; docs/permission-rework/HANDOVER_AUDIT.md; docs/permission-rework/IMPLEMENTATION_PLAN.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; src/backend/modules/permissions/; src/backend/modules/database/services/PermissionStorageService.ts; src/backend/modules/database/services/EntityAdminService.ts
next-review: returned-concept-reconciliation-and-approved-foundation-implementation
-->

## Assignment and release condition

The dated handoff below retains the decisions and constraints from that phase. The
[current plan](IMPLEMENTATION_PLAN.md) identifies adopted release-source owners and deferred work.

**Required fields, 6 November 2026:** apply the maintainer's explicit required-field instruction to the four
canonical/compiled fields on each policy row and the personal policy's Profile subject. Empty policies already
have empty canonical cells and zero-length vectors, written atomically; they require no NULL placeholder state.
The required subject foreign key references the retained Profile. The application detaches login control
and preserves the Profile and its policy. Keep raw transport/projection NULLs and failure checks: outer joins
and bounded SQL deliberately use them. Shared legacy bases, optional attribution and malformed legacy conversion
evidence retain their separate contracts. Independent/root model review precedes this constraint correction and
recreation of the same unpublished migration; no additional staged or installed conversion is introduced.

**Approved reconciliation, 6 November 2026 (C1–C12, C9b/C10b):** apply the
[actual individual approvals](AUTHORIZATION.md#operative-amendment-c-series-repair-approval--2026-11-06), which
supersede the pending statuses below. C1 selects variable binary UTF-8 sparse acceptance/link pair keys with the
same logical strings and identifier lengths. Extend the existing catalogue-free storage codec and TypeORM mappings;
decode raw projections through the same strict owner. Preserve tuple identities, FKs/tracking and no role count
ceiling. The byte bounds are 384/96 for 96/24 Unicode code points. Do not add a key grammar or normalize its case.

MySQL remains mandatory, with no new version/engine settings control, database-specific workaround or forced row
format/page-size prerequisite. Existing transaction/FK storage remains. Correct semantic JSON metadata inspection
independently, without engine/version branching; native JSON and its checked-text representation are physical
forms of the same required value. Recreate only the unpublished final migration after independent/root model
reconciliation. None of this changes writer-only compilation, permanent field allocation, short-policy Inherit,
retirement or complete-mask caching. C2's UUID admission and C3/C4's removal of optional SQL shortcuts retain their
exact scopes; preserve R6/R7 and U25/U26/U27 while applying the approved named workflow restorations.

**Current correction, 6 November 2026:** apply the latest [authority and operating constraints](AUTHORIZATION.md#operative-amendment-authority-audit-and-explicit-operating-constraints--2026-11-06).
Catalogue removals are ignored without rewriting stored policies. The permanent allocation ledger retains retired
identities; active metadata determines current eligibility. Known retired canonical cells and their derived bits
remain consistent on actual writes, while effective evaluation ignores them. The cache uses the existing shared
job and settings owners and never creates untracked duplicate loads at pending saturation. MySQL support remains
required. Earlier implementation/portability acceptance is withdrawn; specific physical and optimization choices
await individual decisions. A1 ordinary-miss grouping is now approved prospectively, without approving neighboring
SQL mechanisms. No performance target grants implementation authority or acts as a routine completion gate.

**Current reconciliation, 5 November 2026:** the maintainer rejects the fixed catalogue capacity, bulk policy
rewrites for additions and a four-responsibility ceiling. The retained original D2 request did not specify six
SQL words; this document's later physical encoding detail is not an independently approved requirement. Its
fixed-width/full-catalogue-rebuild clauses are superseded by the [latest repair direction](AUTHORIZATION.md#operative-amendment-reject-fixed-limits-and-repair-all-reviewed-findings--2026-11-05).
The returned replacement below was independently and root reconciled before dependent implementation and new migrations. D1 and D2
remain distinct: compilation does not require JSON, but matched storage evidence supports retaining D1 using compact
self-contained string tuples. No normalization reversal is selected or awaiting approval. Earlier bounded reviews
do not accept the new model or establish approval of the rejected limits. Preserve their actual scope/history.

The [adapted existing synthesis](SURVEYOR_PERMISSION_CONCEPT.md) returns the selected design below. It was produced
from the exact frozen original, preserving the unrelated core/module/default/conversion contracts. It is the
current repository adaptation, not a parallel concept or a replacement audited ZIP. The maintainer requires its
independent/root reconciliation **before** dependent runtime/schema source edits start. That reconciliation was
completed for this returned compact/extensible model before its source edits; it is not runtime acceptance.

**Approval provenance, 5 November 2026:** the maintainer explicitly approved the immediately preceding final
answer's **D1**, qualified it with no individual cell tracking, only automatic TypeORM creation/update timestamps
on the SQL entry, and no unnecessary header overhead; approved **D2**; and approved **G1**. D1 selects canonical
JSON replacing scalar decision children, D2 selects persisted writer-produced compiled policy vectors, and G1
clears the ordered P2/P3 foundation after concept reconciliation. None remains a pending adoption question.
See the dated [authorization amendment](AUTHORIZATION.md#operative-amendment-d1d2g1-approval-with-row-only-tracking--2026-11-05).
These identifiers apply to this handoff/clearance request only, not earlier uses of R1 or R2. The actual approval
does not certify implementation or extend to installed conversion/cutover, P4+ route/UI activation or deployment.

Already directed by the maintainer: global return-stamped TTL caching with configurable short expiry and periodic
cleanup; normal getter on a miss; no cache-owned SQL/database writes; no writer invalidation; writers update only
affected database records; existing locking/conflict/transaction mechanisms; no persisted Profile-by-entity mask
documents. Do not reopen these choices. Latest direction is an intended concept amendment, not proof of delivery.

## Required inputs and source identity

Read both repository policies and the selected [permission profile](PROFILE.md), then this handoff,
[authorization](AUTHORIZATION.md), the [handover audit](HANDOVER_AUDIT.md), and the current
[future-phase contracts](FUTURE_PHASE_CONTRACTS.md). The concise [implementation plan](IMPLEMENTATION_PLAN.md)
owns execution order. Consult source inventories by affected responsibility rather than loading review history.

The original audited archive remains unchanged: `Surveyor_Handover_Audited_2026_10_27.zip`, 49,103,069 bytes,
SHA-256 `7a2a8aa524d4e163d88473564b7f0b01ccb56f1d84d32530ce2c0e4cc580a5a4`.
Its original location is `C:/Users/jmal/Downloads/Surveyor_Handover_Audited_2026_10_27.zip`; that machine path is not
a portable dependency. The handoff includes local historical concept and decision copies under `concept-input/`.
The maintainer directed redaction of RF01 passages from those copies on 19 November 2026.

| Original archive member | Original member SHA-256 | Redacted portable input |
|---|---|---|
| `Surveyor_Permission_Handover/SURVEYOR_PERMISSION_CONCEPT.md` | `3e42d50764f11e2a0dadab668a73a5b0c9ed7f60782c20fc2f3437d3d06ad8e8` | [Concept copy](concept-input/SURVEYOR_PERMISSION_CONCEPT_2026_10_27.txt) |
| `Surveyor_Permission_Handover/DECISIONS.json` | `c662297e07cc8b5f63792303d391995452257e0e1fab00e47dffee9ffa7db1f3` | [Decision copy](concept-input/DECISIONS_2026_10_27.json) |

[The input manifest](concept-input/MANIFEST.json) records separate checksums for archived members and local copies.
The later explicit maintainer decisions in authorization and this handoff govern their
actual scope. The new synthesis preserves the original source notation and identifies archive-relative recovery
paths; those archived sources are evidence, not missing local production dependencies. If a separately maintained concept has changed, reconcile its
actual identity before editing; do not overwrite an unknown version or manufacture a replacement audited ZIP.
No archived application code needs to run. The source baseline is commit `64f200a8eb5aa89f95f07b41cdfa4d066999257a`;
current repository code establishes integration facts, not authority to change the concept.

## Selected storage amendment — D1

Replace only personal, fixed-audience and Group **decision-child** storage with one canonical JSON value directly
on each existing actual SQL policy row. Do not generate rows for every possible Profile/resource combination.
Preserve those rows' numeric or UUID identities, unique subject/resource keys, FKs/actions, attribution, creator
fields and empty-policy lifetimes, plus the Group's home/name and direct relations. These are functional data,
not additional wrapper overhead. Keep direct membership, optional acceptance, link selections/budgets and domain
relationships relational with their current owners/lifetimes.

Do not create the earlier proposed one-to-one payload child or any extra header/wrapper row. Canonical JSON and
compiled words/layout reside on the existing personal, audience and Group policy rows themselves. Removing a
last explicit cell leaves that row with an empty canonical value and zero compiled decisions; only an authorized
whole-policy removal removes it. No universal renamed identity pool, parallel base hierarchy, subject predicate
language or new Group nesting is introduced.

Canonical format version 1 is a deterministic ordered list of finite cells containing only capability identity,
independent responsibility and explicit Allow/Deny, packed as self-contained string tuples under the cells field.
Order follows the explicit permanent pair ledger. Internal object-cell DTOs are decoded views, not a second store;
the catalogue-free DBAL codec packs/unpacks shape while feature validation owns meaning. Pairs are unique; Inherit
is absence of that pair. The approved C1 sparse relational selections use varbinary(384)/varbinary(96), encoded
from the same exact UTF-8 capability/responsibility strings with existing logical 96/24-character limits and their
current tuple identities/FKs. The earlier varchar/exact-collation and DYNAMIC-row-format choices are superseded by
the dated amendment above. There is no role enum or numeric canonical identity dependency. Catalogue declarations
validate identifier lengths, not capability/responsibility counts; no row-format or page-size setting is required.
**No individual
cell tracking is retained:** no cell creation/update timestamps or substitute per-cell audit metadata in JSON,
child rows or another ledger. Keep the SQL policy entry's normal automatic TypeORM creation/update timestamps.
A policy edit updates that row's ordinary update timestamp; it is not a permission revision or conflict history.
This intentionally supersedes the earlier separate-payload/per-cell timestamp preservation proposal. It does not
erase essential row attribution or business/relationship metadata.

Store no memberships, actor facts, effective results or repeated resource/subject metadata in the canonical cell
document. Validate the whole changed policy using the existing finite catalogue and source identities. Preserve
actual decision values and all other required identities/data; unsupported retained state causes controlled
conversion refusal. The approved removal of cell tracking is the precise metadata exception, not authority to
discard unsupported grants or unrelated evidence.

This replaces the approved scalar representation in Part I sections 6 and 10, not the finite permission model.
The explicit D1 approval is the narrow amendment to C01-B's rejected JSON-map proposal and normalized/database-query
direction in the original decision input. C01-B remains preserved; it is not itself approval of the new JSON value.
Canonical JSON is authoritative; it is not an executable rule language. Normalized cells, a second full canonical
copy and compiled state must not remain competing permanent authorities. Discard both unpublished rework migrations
and create the seven final tables directly, without an intermediate scalar schema or conversion machinery. Preserve
the actually live legacy permission source until the separately authorized lossless conversion/cutover; it is not
abandoned code. No installed schema or migration history is rewritten.

## Selected compilation amendment — D2

Persist two disjoint variable-length Allow/Deny binary vectors and an immutable encoding-format identifier directly
on each actual policy row. The existing logical word contract uses unsigned 32-bit values; the physical codec writes
little-endian bytes and trims zero suffixes. Empty buffers are valid empty decisions, null frames are unavailable,
and missing suffix bytes/words mean zero/Inherit. Permanent pair IDs come from explicit append-only catalogue
metadata, independent of capability object order or role count; meanings are never renumbered/reused. Supported
pair lookup replaces a global capability-by-role cross-product. Runtime word extent follows the highest allocated
historical ID, including retired fields. Current eligibility and historical recognition are distinct views of
that one ledger; retirement cannot renumber or release an allocation for reuse.
Catalogue additions need no schema alteration or unchanged-policy rewrite; old short vectors remain valid. The
stored format is independent of runtime catalogue identity, which still namespaces RAM cache keys. Read all known
words when validating overlap/unsupported bits; overlong/malformed/unsupported evidence is unavailable, never an
omitted source or ordinary Deny. SQL decodes the same physical words and validates exact accepted tuples supplied
by the feature, not independent capability/global-role lists. Recognized retired positions are ignored by active
resolution rather than classified as unknown bits. A future physical-format change requires its own explicit
migration decision; no bulk rewrite, counter, dependency cache or read-side repair is authorized here.

The existing permission feature compiles each distinct changed policy once after all its authorized changes.
Existing DBAL services persist canonical and compiled values atomically on the command's manager. Do not place
the compiler or permission business rules in DBAL. Membership, registration, owner and association writes change
their actual facts; they do not recompile unrelated definitions. Event policy writes update that policy once,
without child or actor-document fanout. Do not rebuild a resource's entire canonical corpus for a single cell edit.

Readers validate the compiled frame, supported bits and expected layout, then decode/use it. Missing, incomplete
or incompatible compiled evidence is unavailable, never ordinary Deny/Allow or a source silently omitted. Reads
perform no raw-policy compilation, persisted repair, DML or writer scheduling. Writer-owned initial backfill and
genuine encoding upgrades include unchanged policies before readers switch; ordinary catalogue additions do not.
Maintenance/import/migration writers obey
the same atomic canonical/compiled contract. A valid frame alone does not detect arbitrary same-layout corruption;
complete actual writer adoption and consistency tests are essential, not replaced by TTL.
Canonical-only maintenance is unsupported while serving compiled reads: quiesce those reads until a validated
rebuild is complete. Do not add a digest/revision mirror and claim it proves agreement without reading authority.

## Ordinary read cache and prepared policy

All operational reads enter the existing evaluator's single dispatcher and generic cache boundary. Ordinary
eligible modes reuse complete masks; detailed, manager-bound, batch and collection modes select fresh loading
inside that same boundary. Feature orchestration calls pure DBAL for facts; DBAL never re-enters the dispatcher
or cache. The catalogue-free codec packs data only. No forwarding read entry or alternate engine is retained.

Use one in-process TTL wrapper around the existing permission getter, with a complete prepared actor/resource
policy as the returned value. The permission feature prepares its full effective mask from one coherent source
package; DBAL owns the normal committed snapshot read. The generic cache owns only RAM reuse and contains no SQL,
database mutation, raw-policy compiler or writer callback. A miss executes the getter as usual and stamps its
successful return; a hit checks that fixed timestamp before returning. Hits never renew expiry. Loader failure
propagates without caching, and is not converted into absence. Periodic cleanup only reclaims stale RAM.
The current evaluator can fulfill a promise with `status: failed`; fulfillment alone is not cacheability. Preserve
the current failure result/error contract and retain only explicitly complete successful packages.

The ordinary prepared-mask getter belongs in the existing evaluator owner and shares the finite resolver with
source evaluation and SQL. Cache the complete boolean/mask result rather than detailed winner/provenance objects.
Existing detailed single/batch evaluation contracts retain accurate full winners and remain fresh; protected
inspection, previews and explanations keep their separate fresh evidence and disclosure qualification. Complete
source validation before preparation does not require retaining raw source evidence in each actor/resource cache
entry. Do not introduce a second permission engine or change detailed API behavior to fit the cheap check path.

Capture and detach all caller inputs synchronously before the first asynchronous boundary, matching current
admission semantics; the experimental wrapper's microtask deferral is not permission to capture mutable requests
later. Use immutable values/inputs and keys covering resource namespace/logical identity, admitted actor/Profile,
account branch, authorization/read context, completeness/disclosure mode and encoding generation. Reuse the same
complete entry across requested masks; never share a mutable global actor or key by requested subset unnecessarily.
Apply the existing UUID equivalence only to UUID identities and preserve exact opaque identities.

All policy, membership, ownership, registration, association, acceptance and upstream Event facts used for a
prepared result must describe one coherent admitted snapshot. Cache a complete old result until expiry; do not
combine old policy with separately refreshed membership. One atomic transition from Group Allow/nonmember to
Deny/member can otherwise manufacture a never-valid Allow. Do not start a second lease on a derived mask made
from already aged cached input. No separate dependency cache, source epochs, commit fence or writer invalidation
is part of the selected design.

The normal getter must finish its own committed snapshot before global insertion. Lower-level manager-bound
reads, ambient writes and inherited old RR snapshots bypass global reuse; uncommitted values must not outlive
rollback. TTL bounds residence since getter return, not the age of a stalled query's database observation. Existing
database admission owns miss capacity. Coalesce equal pending keys before checking capacity. A new distinct key
at bookkeeping saturation fails unavailable without an untracked loader; existing pending keys still join their
one load. Oversized values or failed accounting prevent retention of a successfully loaded value without changing
its service result. Configuration changes require the existing documented process restart.

Initial settings use the existing defaults/CSV/environment/declaration path, with all thresholds configurable:

| Setting | Selected initial default |
|---|---:|
| `permissionPolicyCacheTtlMs` | 1,000 ms |
| `permissionPolicyCacheCleanupIntervalMs` | 5,000 ms |
| `permissionPolicyCacheMaxEntries` | 4,096 |
| `permissionPolicyCacheMaxBytes` | 16,777,216 logical bytes |
| `permissionPolicyCacheMaxPendingLoads` | 4,096 keys |
| Existing `permissionReadConcurrency` | 8 active misses |
| Existing `permissionReadQueueLimit` | 4,096 waiting misses |
| Existing `permissionReadWaitMs` | 2,000 ms maximum queue wait |

The queue wait is a bound, not a performance target or cancellation of running transactions. Actual capacity
remains measured. Byte accounting includes hidden vector state, keys and retained metadata; it is not an exact
process heap bound. The existing shared job owner schedules cache cleanup from the configured interval with normal
shutdown/unref behavior; the generic RAM cache owns no timer or scheduler.
The 500 ms alternative is configurable; it increases expiration/refill pressure without changing hit semantics.

## Current boundaries that bypass ordinary TTL reuse

Cache-eligible: ordinary single-entity boolean admission/information checks from the normal committed getter,
for the exact captured actor and context, with the explicitly accepted short eventual consistency.

Keep fresh on the existing held manager: mutation authorization, before/proposed policy comparisons, Group
maintenance and roster qualification, association changes, creation/Duplicate checks, link issuer/grant/claim/
budget checks, asynchronous persistence authorization, access-change assessment and notice eligibility.
Credential delivery such as authorized link Copy is a current secret operation even when transported by GET.
Draft/local-policy previews, editor projections, local/upstream policy explanations and protected identity/roster
inspection keep their separately qualified fresh
evidence; an ordinary cached boolean mask is not disclosure authority. Authentication/control admission itself
retains its current owner and is not inferred from a cache key.

Batch/collection operations retain one coherent authorized relation before protected matches, representatives,
counts, ordering and pages. Initially bypass point-cache reuse for those operations; do not assemble a page from
independently aged actor/entity results or fetch a page and filter afterwards. Their compiled SQL path must be
measured and equivalent before activation; a fast point cache cannot excuse a slow or leaking collection path.
Parity is for identical complete source facts. The explicitly older ordinary point-cache snapshot may temporarily
differ from a fresh query/batch/preview after a write; one current collection still uses the same authorized
relation for protected matches, counts, ordering and pages.

## Existing concurrency and semantic contracts

Use existing R7 Session/identity/Profile/Event/resource coordination, current-value comparison and source-owned
transactions. After the locks, read the current canonical payload, compare affected field/collection baselines,
merge only authorized submitted deltas, retain untouched cells, compile once and persist atomically. Normal SQL
row tracking remains automatic; do not preserve or introduce individual cell timestamps.
Preserve the approved comparison scopes: policy blocks by responsibility (including conservative conflicts across
capabilities in the same responsibility), memberships/selections as complete sets, submitted link metadata fields,
and link-selected personal settings for claims. Do not silently narrow these to independent per-cell conflicts.
A lock around replacement by an old full browser/transaction snapshot still loses independent changes. Ordinary
Save stays all-or-nothing; existing explicitly bounded link application behavior is separate. No automatic mutation
replay, new permission counter, late identity lock or cache-derived write authorization is introduced.

Preserve four independent responsibilities, source precedence, equal-origin Group Deny, winner-first same-pair
Event qualification, local-over-inherited ties, exact actual ownership, genuine registration-only Participant,
finite optional acceptance and exactly two positive mandatory connection Use inputs. New catalogue entries must
not silently enter saved optional selections. Empty headers, explicit Deny, failed versus absent sources and
protected provenance remain distinct. Full mask reuse is an optimization of these rules, not a second evaluator.

Retain [all P4–P11 obligations](FUTURE_PHASE_CONTRACTS.md), including guarded administration, finite domain rules,
Access drafts, atomic creation/Duplicate, generic links, retained contributions, complete access-change review,
RF01/PN01, lossless conversion and coherent activation. Do not invent prior-read history, notice retention or a
fallback issuer. G1 did not resolve issuer authority at application or authorize P8 implementation. The separate
[18 November decision](AUTHORIZATION.md#operative-amendment-link-issuance-and-provisional-event-creation--2026-11-18)
now resolves that question for issuance only.

## Exact concept editing map and return package

Use section titles as stable anchors; line numbers describe the frozen 749-line original only.

| Original concept location | Required amendment |
|---|---|
| Status/source notation | Identify the adapted current synthesis, actual D1/D2/G1 approval/qualification, frozen original and archive-relative evidence; no conformance claim. |
| Part II section 1 status; section 6.3 and section 11 old optional-initialization status | Qualify archive-only no-execution/readiness language; route current G1 and previously selected finite initializer/conversion scope to repository owners rather than reopening those choices. |
| Part I section 2, around line 64; section 4, around line 94 | Replace obsolete decision-row wording with stored cells without changing authority or conversion values. |
| Part I section 5, around line 125 | Distinguish accepted ordinary return-stamped TTL results from complete current command/secret/assessment evidence. Preserve evaluator meaning. |
| Part I section 6, around line 129 | Replace scalar decision children with canonical cells and compiled fields on the existing policy row; preserve identity, empty row and Inherit semantics. |
| Part I sections 7–9, around lines 141–175, 190 and 220–222 | State fresh inspection/roster/issuer/credential/grant checks; replace personal-Deny row wording; preserve qualifications and unresolved external P8 boundary. |
| Part I section 10, around lines 226–234 | Define inline authority/projection split, no separate payload/header, no cell tracking, row-only automatic TypeORM timestamps, unsigned SQL words/layout, writer-only compilation, immutable/coherent getter, TTL/settings/bypasses, query ordering and migration scope. |
| Part I section 11, around lines 240–244 | Apply existing approved current-value comparison scopes, current locked delta merge and atomic canonical/compiled commit; no timestamps/counters as conflict history. |
| Part I section 13, around lines 281–289 | Preserve fresh consequence evidence for the original access-change review. Use the approved notice scope. No read ledger. |
| Part I section 14, around lines 295–299 | Cover actual consumer/writer adoption and measured cold/warm/query/memory acceptance, preserving phase/module ownership. |
| Part II section 2.1, around line 345; section 11 owner matrix, around line 715 | Replace normalized-cell implementation wording consistently; retain finite/common semantic validity and feature/DBAL/domain ownership. |

The returned [full existing synthesis](SURVEYOR_PERMISSION_CONCEPT.md), this exact map and dated authorization
form the adaptation package. Cross-checks retain independent responsibilities; trinary values; Group Deny;
winner-first same-pair Event/local equivalence; two mandatory floors; ownership/registration distinctions;
AD/G03/PL05 privacy; current writes/conflict/atomic claim accounting; defaults/conversion; contribution/notice
conditions; and all current P3–P11 obligations. Unrelated module/default/standalone Activity/finance/deadline text
remains from the frozen source. Experimental run history is confined to evidence, not inserted in the concept.

No D1/D2/G1 question remains. Root plus an independent nonauthor must reconcile these exact returned documents
against the actual qualified approval before dependent application edits. A newly demonstrated conflict stops
the affected work under the approval policy; unrelated later-phase boundaries remain with their existing owners.

## Evidence sufficient for concept work

These observations motivate the amendment, not a production SLO or physical-space guarantee:

- A matched 5,001-policy/181,401-cell prototype held source rows and compiled bytes constant: normalized string-key
  cells occupied 13.734 MiB, verbose JSON 24.234 MiB, and self-contained string-tuple JSON 12.188 MiB. Tuple JSON was
  also smaller in each sparse, audience and dense comparison. Numeric-pair variants were smaller still but would
  introduce a canonical numeric semantic dependency and are not selected. This supports retaining D1 with compact
  strings; it does not reclassify the earlier unmatched +60.1% result or prove final ORM footprint/performance.

- Prior mixed 1,000-context DB wave: current dormant evaluator p99 10.8 s; compiled uncached bundles 735 ms;
  populated global prepared-mask cache 8.9 ms/zero SQL. Expanded admission was explicit in that comparison.
- Changed 84-cell policy compilation about 0.2 ms; diagnostic per-policy transactions 17–23 ms. Dense whole-resource
  publication about 1 s included rereading/reencoding roughly 6.56 MB canonical JSON, excluding full production admission.
- An Event update with 48 children/144 cached contexts compiled once and rewrote zero child documents; membership
  changes compiled zero policy definitions. Writers need no persisted actor/child fanout.
- New dense CPU comparison: encoded/parsed/decoded/resolved cached values median 5.18/3.22/0.388/0.0025 ms;
  1,000 queued operations p99 5,209/4,326/625/2.78 ms. This is one hot actor/resource with prepared request masks,
  101 distinct masks/108 variants, no DB/HTTP work. Resolving once for 20 checks costs 0.405 ms total.
- The simple TTL wrapper passes 16 deterministic cases; compiler parity covers 2,210 cases/594,360 pair comparisons.
  The wrapper has no production mutable-input capture/adoption proof. Concept and storage scope reviews are distinct.
- Collections: 256-candidate compiled scan 31–40 ms; compiled SQL 434–479 ms. No accepted general few-ms solution.
  Final inline-row DB footprint and integrated cold/HTTP capacity remain unproved.

The original few-ms goal still covers the required mixed simultaneous workload; it is not replaced by the one-hot
warm CPU result. Test 1,000 simultaneous mixed actor/resource/mask requests, repeated checks, thousands of source
records, sparse/dense Groups, cold/warm/TTL churn, actual intended settings, writer overlap, privacy and memory.
Count every refusal/error, measure successful latency including miss/queue/DB work, and report p50/p95/p99/max.
Do not call the module complete because only warm checks meet the goal or because refused requests return quickly.

Optional local reproduction evidence remains under ignored `artifacts/permission-read-comparison-*`,
`permission-read-compiler-*` and `permission-policy-*-cache*` files. This handoff's rules, clause map and observations
are self-contained; concept adaptation does not require those machine-local scripts. The owned test DB/container,
anonymous volume and temporary credentials have been removed. No installed database was inspected or converted.
