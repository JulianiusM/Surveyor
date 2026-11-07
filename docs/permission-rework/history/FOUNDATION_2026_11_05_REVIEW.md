# Approved permission foundation: implementation and measured limits
<!--
documentation-metadata
audience: permission rework maintainers; implementation reviewers
owner: permission rework maintainers
status: historical
last-verified: 2026-11-05
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: historical D1/D2/G1 foundation evidence; later repair withdraws fixed-capacity approval attribution and supersedes the physical implementation
source-anchors: docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md; src/backend/modules/permissions/compilation.ts; src/backend/modules/permissions/policies.ts; src/backend/modules/permissions/cache.ts; src/backend/modules/permissions/evaluator.ts; src/backend/modules/database/services/PermissionSourceService.ts; src/backend/modules/database/services/EntityAdminService.ts; src/backend/modules/database/services/PermissionQueryService.ts; docs/permission-rework/history/FOUNDATION_2026_11_05_RESULTS.json
next-review: cold-read-or-collection-performance-change
-->

## Disposition and authority

**Superseded later on 5 November 2026:** the retained original D2 request did not approve a six-word ceiling or
bulk rewrites on catalogue additions. The latest maintainer repair rejects those details; their earlier approval
attribution is withdrawn. Both unpublished development migrations are retired in favor of the direct final schema.
The [current plan](../IMPLEMENTATION_PLAN.md) owns compact tuples, variable vectors and fresh verification. This
historical record preserves the earlier implementation and measurements; it does not accept the replacement.

The approved P2/P3 foundation is implemented. **The required performance and storage acceptance is not achieved.** Warm
prepared checks meet the few-ms aim in the measured workload; distinct cold requests and dense source loads do
not. Passing correctness checks do not close that gap or activate later callers.

The maintainer approved D1 with no cell tracking, normal automatic SQL-row timestamps and no unnecessary headers,
D2 writer compilation, and G1 ordered foundation implementation. The concept was adapted and independently/root
reconciled before runtime edits. The exact authorization remains at [its current owner](../AUTHORIZATION.md).
There is no approval for P4+ route/UI activation, installed conversion/cutover, deployment, new transaction
protocols or dependency changes. The original handover, decision inputs and former plan remain preserved at their
existing concept-input/history owners. This record does not retrospectively approve earlier rejected work.

## Implemented behavior and ownership

- The existing personal, audience and Group policy rows hold finite canonical JSON, a static layout identity and
  six Allow/six Deny words. There is no extra payload row, cell timestamp or persisted actor/resource mask.
  Essential IDs, attribution, FK actions and empty-policy lifetime remain. The three scalar decision-child
  entities are removed from the current registry; the historical migration remains unchanged.
- The permission feature merges sparse edits into the current locked canonical value and compiles the final
  changed policy once. Its existing DBAL persists canonical and derived fields atomically under the existing R7
  and resource coordination. Independent submitted edits retain untouched cells; a valid no-op writes nothing.
- Ordinary evaluation selects compiled fields and actual local/Event facts in one ORM-generated graph statement,
  without selecting canonical JSON, unrelated rosters or secrets. Metadata removes impossible Event branches.
  Bounded templates retain SQL shapes and binding instructions, never caller values, managers or authority.
- Word and collection resolution share the same finite winner/inheritance primitives. Full frame, source identity,
  Profile ambiguity, raw membership and registration witnesses are checked before authority is returned.
  Current text/opaque identities retain their actual meaning; UUID case equivalence is not generalized to text.
- The ordinary complete mask cache checks a monotonic return timestamp on every hit. Its default TTL is 1,000 ms,
  periodic reclamation 5,000 ms, maximum 4,096 entries, 16 MiB estimated weight and 4,096 tracked pending loads.
  All are settings. Misses coalesce; bookkeeping overflow uses the normal getter. There are no writer invalidations,
  epochs, cache SQL calls or refresh writes. Detailed/batch/collection/manager/preview/command/secret/assessment
  paths remain fresh. Cached envelopes and their nested masks are immutable.
- `createPermissionCheck` captures a fixed operation's requested six-word mask once. Calls supply their own
  captured actor/resource/context and use the same getter; no permission object must be threaded through request
  chains. The dynamic-pair API remains available with its input-validation cost. Later caller adoption is outside G1.
- The new reversible migration preflights unsupported data/schema, validates complete conversion before dropping
  scalar sources and preserves parent/business identities and microsecond timestamps. Reverse conversion restores
  cell values with normal new-entry timestamps, as D1 intentionally discarded old cell tracking. Retry prefixes,
  generated-column refusals and populated reverse preservation are tested.

## Measurements

These are direct production-module calls on Windows Node v24.13.0 and an owned loopback MariaDB 10.11.14 container,
not HTTP or deployment acceptance. The shared pool has ten connections; R1 uses eight active reads, a 4,096 queue
and a 2,000 ms wait. The fixture has 1,000 resources across five hosts, 64 Profiles, masks of 1/4/84 pairs,
4,000 sparse policy rows, one additional root with 1,000 Groups, and 4,000 direct memberships. The main valid run
derives expected masks from independently constructed fixture facts through the production word resolver;
validation runs after the timed API wave. This checks source loading against those facts, not an independent
semantic engine. Separate detailed/word parity coverage includes 1,008 Event combinations and randomized local
cases, alongside direct expected-value assertions. Every refusal is counted.

| Workload | Complete / requested | Refused | Successful p50 / p99 | SQL statements |
|---|---:|---:|---:|---:|
| Serial cold | 100 / 100 | 0 | 7.67 / 106.69 ms | 400 |
| Distinct cold mixed burst | 520 / 1,000 | 480 | 1,093 / 2,079 ms | 2,080 |
| Repeat mixed burst with normal TTL | 784 / 1,000 | 216 | 617 / 2,053 ms | 2,248 |
| Warm fixed checker, 64 keys | 1,000 / 1,000 | 0 | 3.01 / 4.49 ms | 0 |
| Warm dynamic pair API, 64 keys | 1,000 / 1,000 | 0 | 18.73 / 37.60 ms | 0 |
| Three static selections per request, one prepared get | 1,000 / 1,000 | 0 | 7.69 / 10.04 ms | 0 |
| Expired 64-key burst, coalesced | 1,000 / 1,000 | 0 | 191.81 / 304.71 ms | 256 |
| One cold resource with 1,000 Groups | 1 / 1 | 0 | 49.24 ms, one sample | 4 |
| Warm dense resource | 1,000 / 1,000 | 0 | 3.70 / 6.71 ms | 0 |

The distinct cold wave settled in 2.157 s; that is not the time to answer all 1,000 successfully. The repeat wave
had 222 hits and 298 expirations. A separate three-dynamic-check wave reached p99 207.94 ms with 24 expirations
and 96 SQL statements; it is a mixed expiry workload, not a warm CPU measurement. These results do not form a
matched comparison with the older 23/1,000 or 19 s observations, whose fixture/implementation differs.

The 64 already-populated warm entries had 43,790 estimated cache bytes. The fixed-checker wave added about
0.077 MiB retained heap, including its 1,000 harness outcomes; this is not a cache-size measurement. One dense
effective mask retained 685 estimated bytes: it does not retain 1,000 source objects. The cold
mixed wave sampled 61.93 MiB additional heap and retained 4.59 MiB after quiescence/GC, including driver/runtime
warmup. Logical cache weights are estimates, not V8 heap limits; process lifetime RSS includes TypeScript loading
and fixture construction. No exact cache-only V8 heap measurement is claimed. Rare locked sparse writes had median
21.53 ms across 12 samples. During writer overlap,
all 1,000 hot reads completed with zero SQL; ordinary TTL staleness was observed as allowed, while a current read
and the post-expiry read observed committed Deny.

## Actual SQL, alternatives and remaining gap

Sparse plans use the resource indexes, complete personal tuple, Group-membership primary key and native root PK;
no unbounded namespace scan explains their time. Earlier actual sparse statements spent roughly 2.47–3.34 ms in
optimization and 0.31–0.82 ms in execution. Retained physical identity compatibility contributes complex predicates;
this is not evidence that JavaScript parsing of UUID strings is the dominant cost. Blind UUID normalization would
lose supported opaque/retained identity distinctions and belongs to the separately governed conversion boundary.

Metadata pruning removed a duplicate Event-root transport branch: 20 alternating executions measured median
6.95 to 4.48 ms with equivalent non-root rows and physical-root sets. The final mixed benchmark above includes it.
An actual scope-first join hint was rejected: equivalent plans/rowsets yielded no consistent material benefit.

Driver-prepared versions of the same emitted statements saved about 2–3.5 ms at their medians in 20 alternating
plain/prepared reads; the dense case remained about 19.43 ms. This diagnostic bypass is not production adoption
or evidence that the full cold burst meets the target. The production template optimization caches construction,
not driver-prepared authority or results.

A separate one-shot repeatable-read/autocommit prototype removed START/COMMIT, retaining the actual graph,
parser, resolver, input capture and R1 admission. Five real isolation/error controls passed, including a held dirty
writer under READ UNCOMMITTED. Matched cold bursts completed 548/1,000 for production, 703/1,000 for the prototype,
and 464/1,000 for repeated production; serial medians were 7.24 versus 5.77 ms. Round trips contribute, but the
prototype still refused 297 requests near two seconds, with material control variability. Production adoption is
rejected for this package: safe failed-drain/reconnect/pool reuse and other configurations are unproven, and a raw
transaction-control exception would require a new decision. No such exception is inferred or requested.

Collection construction now has at most six words and consolidated validity aggregation, with authorization before
protected selection/count/order/page. A bounded real query diagnostic over 16 selected roots and 1,000 Groups
completed one-pair and 84-pair counts in 166.74 and 186.14 ms. These two executions are not a distribution or large
collection acceptance; collection performance remains open. Dense source loading still scales with selected Group
rows. Finite bit operations and small retained masks have improved, while cold graph planning/materialization,
transaction cost and admission queueing remain substantial. Short TTL reuse cannot eliminate disjoint misses.

## Physical storage comparison

The final matched comparison uses the actual production down/up migration on the same 5,001 policies and
181,401 finite cells. Every parent and historical decision table was physically rebuilt for its measured layout,
then analyzed. Exact table definitions and per-stage row hashes were preserved, including historical child rows;
all final parent/business hashes match the original fixture and all reported free-data values are zero.

| Fully compacted layout | Permission rows, including common tables | Data plus indexes |
|---|---:|---:|
| Inline canonical JSON and compiled words | 9,601 | 26,918,912 bytes (25.67 MiB) |
| Historical scalar decision tables | 191,002 | 16,809,984 bytes (16.03 MiB) |

**Inline storage is 60.1% larger on this fixture.** Fewer rows do not establish a space saving. Canonical JSON alone
contains about 14.12 MB of repeated finite cell descriptions. The comparator is the actual historical schema,
including its cell timestamp columns, not a newly designed normalized layout with D1's tracking removed.
These are MariaDB-reported data/index allocations for one distribution, not filesystem measurements or a universal
ratio. No installed distribution was inspected.

The first raw comparison and parent-only rebuild gave misleading apparent savings: historical child allocation
also needed compaction. All attempts remain preserved and labelled. Schema round trips left higher reported
allocation, and a physical rebuild removed it; no page inspection or DDL algorithm trace proves a specific retained
payload mechanism. Diagnostic rebuilding is not added to the production migration or recommended as an installed
maintenance operation by this record. D1/D2 remain the explicitly approved representation; the adverse result
leaves storage efficiency open rather than silently replacing that choice.

## Verification and review limits

- Final five-file permission unit run: **239/239 passed**.
- Current compiled source, projection, prepared getter/checker and query database suites: **77/77 passed**.
- Retained physical-identity subset: **22/22 passed, 98 skipped**; no full 120-case legacy suite claim. Long broader
  fixture runs were stopped after positive progress; cancellation and initial fixture failures remain in their logs.
- Inline forward/reverse/refusal/retry migration suite: **13/13 passed**. Prior storage/historical-migration run:
  **99/99 passed**. Current tracking/concurrent sparse-edit/coherent-snapshot subset: **3/3 passed**; it overlaps
  storage coverage and is not an additional unique-suite total.
- Server and full test types passed. Whole authored engineering check passed; whitespace check passed. Advisory
  documentation reports no broken links, missing paths/scripts, metadata or stale-term defects, with one existing
  unregistered source-fingerprint finding. No baseline was changed to hide it.

Independent nonauthor review reconstructed the approved requirements and inspected the complete substantive
source, current callers, entity/migration metadata, raw identities, cache boundaries, adverse cases and actual
measurements. Its findings prompted complete-envelope freezing, strict existence checking, duplicate-request
projection repair, Group identity deduplication and populated reverse/retry corrections. Fresh review of those
corrections found no remaining defect in the bounded functional foundation. Root separately reconciled source,
authority, evidence and limitations. Neither review accepts the unmet cold/collection performance requirement,
unrun HTTP/cutover coverage, installed data or future caller adoption.

Machine results and evidence identities are retained in the [adjacent results record](FOUNDATION_2026_11_05_RESULTS.json). Full local runner scripts,
logs, raw plans, corrected fixture attempts and rejected experiments remain under `artifacts/permission-foundation-*`.
Those preliminary attempts are not substituted for the explicitly identified final valid evidence.

The exact owned disposable container, its solely owned anonymous volume and the named temporary credential file
were removed after all database windows closed; cleanup verification is retained with the machine results.
