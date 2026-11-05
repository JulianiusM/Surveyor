# Permission rework implementation plan
<!--
documentation-metadata
audience: permission implementation agents; maintainers
owner: permission rework maintainers
status: current
last-verified: 2026-11-05
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: approved D1/D2/G1 execution with inline row-only tracking; concept-first reconciliation and concise work sequence
source-anchors: docs/permission-rework/PROFILE.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; docs/permission-rework/HANDOVER_AUDIT.md
next-review: foundation-performance-and-semantic-acceptance
-->

## Scope and required entry

Apply both policies and the [permission profile](PROFILE.md). Read the
[concept adaptation handoff](CONCEPT_ADAPTATION_HANDOFF.md) for fixed contracts, settings, source inputs and decisions.
Current work is the P2/P3 performance foundation. P0/P1 contracts and the dormant P2/P3 implementation are the
starting point; current live routes still have their existing owners. Preserve unrelated working-tree changes.

**D1, D2 and G1 are approved; the returned concept is independently/root reconciled.** D1 expressly
removes per-cell tracking and redundant payload/header rows: store finite canonical cells and compiled vectors
inline on existing policy records, with automatic TypeORM row creation/update timestamps only. Preserve essential
identity, FKs, attribution and empty-policy lifetime. G1 clears the ordered P2/P3 foundation, including the ordinary
single-resource prepared-policy cache. TTL/no-invalidation and existing R1/R7 mechanisms remain settled.

**Current state:** the inline P2/P3 foundation, combined source getter, bounded SQL templates and fixed-mask checks
are implemented and have bounded functional verification plus independent/root review. Cold burst and collection
performance and storage-efficiency acceptance remains open; warm hits alone do not complete this plan. Read the
[current results and limits](history/FOUNDATION_2026_11_05_REVIEW.md) before performance work. No later phase is cleared.

## Ordered work

1. **Use the reconciled concept.** The [adapted synthesis](SURVEYOR_PERMISSION_CONCEPT.md) and handoff govern this
   approved work. Retain the Part I/II amendments, current-read bypasses and all unchanged phase obligations.
   A demonstrated new concept conflict stops dependent work; do not reopen settled decisions.
2. **Implement inline policy payloads and compilation.** Extend existing permission feature/DBAL owners and
   declarations. Preserve essential IDs/FKs/attribution/empty lifetime; use row-only TypeORM timestamps. Add matching
   entities and new migrations; retain source evidence until verified conversion. Persist canonical JSON and
   separately selectable compiled words/layout atomically. Compile only changed actual policies. Initial data and
   catalogue upgrades use writer-owned backfill/rebuild; ordinary reads never compile or repair stored sources.
3. **Adopt current writer and getter contracts.** Under existing R7/current-value checks merge submitted deltas into
   current locked payloads, preserve untouched cells and compile once per policy. Membership/domain writers retain
   actual fact ownership without policy/child fanout. Prepare a complete immutable single-resource actor policy
   from the normal committed snapshot. Capture caller inputs before the first await; failed/incomplete fulfilled
   results are uncacheable. Keep manager, batch, collection, preview, command, secret and assessment paths current.
4. **Integrate the simple cache and settings.** Reuse complete prepared masks across requested subsets with the
   handoff's full-context keys, fixed return-stamped expiry, miss coalescing and periodic cleanup. No cache-owned
   SQL, writer invalidation, source epochs or extra revision counters. Preserve normal loader errors/admission and
   transparent bookkeeping bypass. Wire every threshold through settings/declarations/CSV/environment; use the
   selected intended defaults, including the enlarged existing bounded R1 queue, in acceptance benchmarks.
5. **Repair and measure collection authorization.** Consume compiled fields through existing ORM query owners,
   sharing the finite resolver semantics. Apply authorization before protected matches, representatives, counts,
   ordering and pagination. Inspect actual SQL/plans and remove repeated aggregation; do not accept a complete
   application scan or independently aged point-cache results as the general query solution.
6. **Verify the complete foundation.** Test parity, frames/layouts, lossless migration/rollback/refusal, exact and
   retained physical identities, current conflict/lock schedules, input capture, failed-result handling, cache
   coherence/expiry, privacy and real owner adoption. Measure 1,000 simultaneous mixed actor/resource/mask calls,
   repeated checks, thousands of sources, sparse/dense Groups, cold/warm/expiry churn and writer overlap. Count
   every refusal; latency includes queue, miss and DB work. Measure actual DB footprint and retained/peak memory.
   Obtain independent/root semantic review and update current status/guide staging with actual bounded evidence.

## Preserved later phases

The [current P3–P11 contracts](FUTURE_PHASE_CONTRACTS.md) remain required, not archived or completed by this package.

| Phase | Remaining scope |
|---|---|
| P4 | Guarded policy/Group/association operations and complete current conflict/consequence checks |
| P5–P6 | Ordinary admission, discovery/information privacy and finite domain-action adoption |
| P7 | Common Access drafts, atomic creation/defaults and Duplicate |
| P8–P9 | Generic links, retained contributions, access-change review and actual RF01/PN01 notices |
| P10 | Lossless legacy conversion, incompatible-writer stop and coherent activation |
| P11 | Integrated real HTTP/system acceptance, complete caller adoption, legacy retirement and guidance |

G1 does not authorize later route/UI activation, installed conversion/cutover, unrelated domain redesign,
dependency changes or deployment. Later writers must consume the same contracts before their phase is activated.
The existing separate P8 issuer-lifetime interpretation remains at its current owner; this foundation invents no
issuer fallback or new link behavior.

## Completion and supporting references

Retain the original few-ms goal for the required mixed workload. Warm one-key CPU hits alone do not meet it;
cold checks, collection correctness and actual intended admission settings are part of the evidence. Do not mark
performance acceptance while required cases remain slow or refused; fewer rows alone do not establish storage
efficiency. Use current package runners and guarded
disposable databases; passing prototype tests do not certify ORM/HTTP adoption. Documentation remains advisory.

Use [caller inventory](CALLER_INVENTORY.md), [domain operations](DOMAIN_OPERATIONS.md) and
[conversion baseline](CONVERSION_BASELINE.md) for source coverage, and [authorization](AUTHORIZATION.md) for actual
decisions. Detailed past reviews and measurements are indexed separately in [history](history/README.md).
Keep run logs, superseded plans and decision history out of this entry point.
