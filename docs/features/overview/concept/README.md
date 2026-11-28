# Overview concept
<!--
documentation-metadata
audience: Overview maintainers; application developers
owner: Overview maintainers
status: current
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: current source boundaries and dated Overview ownership approval
source-anchors: docs/ARCHITECTURE.md; docs/DEVELOPMENT.md; docs/decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md; src/backend/controller/overview.ts; src/backend/routes/api/v1/overview.ts; src/backend/modules/overview/visibility.ts; src/backend/modules/database/services/overview/OverviewService.ts; src/backend/modules/database/services/overview/contributions.ts
next-review: overview-membership-placement-or-ownership-change
-->

Overview lets the active Profile find resources it participates in or manages, including its own commitments and
access-management work. Build each view from admitted rows on a bounded page. Keep navigation, counts, content
disclosure and command authority independently reviewable as the feature expands.

## Discovery and placement

- Use each feature's own membership definition. Apply normalized ordinary Read to its Catalogue hosts and assess
  management-only Access separately. Survey retains its own ownership and response membership. Event membership
  alone does not supply membership in its linked resources.
- Resolve personal placement, effective archival and independently readable Event context before representative grouping.
  A child can appear under an Event card only when both qualify for the same collection and region. Maintain the
  distinction between matching resources, displayed cards and selected Event children when counting and paging.
- Use one admitted actor snapshot for bounded reads. Database services return private facts and counts. Permission
  delivery projects only admitted titles, descriptions, parent links and card capabilities. Contribution discovery
  reuses the Event placement query while retaining its own relationship and opening rules. `overview/contributions.ts`
  supplies the saved commitment queries to discovery, permission inspection and consequence review.

The participation and management collections each have main and hidden regions. A `shown` preference places
an admitted resource in the main region, `hidden` places it in the hidden region, and `default` follows effective
archival. A linked Event can contribute archive state and context under its disclosure rules. A private preference
changes placement for one Profile and resource. It supplies neither membership nor access.

Apply text and type filters to the eligible resources before mapping matching children to an Event representative.
A matching Event title does not make its children match. Return at most 24 cards per page. With a selected Event,
return its parent card and one bounded child page. Keep whole-collection totals, region matches, representative
counts and child counts distinct. This lets Overview search unloaded children and page large collections without
loading the whole dashboard. A selection that loses membership, changes parent or is deleted resolves to valid
navigation from current data.

## Navigation and private state

Each region owns its filters, page numbers and Event selection in the URL. Explicit region navigation records
history, debounced search replaces its entry, and back or forward restores the namespaced state. Stage a read before
committing navigation. A failed read retains the current cards and URL. A confirmed denial retires private cards and
their counts. Expansion alone writes no preference. The generated API derives the actor from its admitted Session
and qualifies the selected Event and each returned child on every read.

My commitments opens by default. Group an independently admitted saved commitment under an Event only when the
separate Event context qualifies. Keep the commitment's own data and its Open action separately qualified. Access
results present all actions admitted for each item. The earlier separate Overview Access shortcut was removed.

## Ownership and preference commands

The versioned Overview route handles Session admission, generated contracts and response delivery. The Overview
controller normalizes the page request and selects its result. Permission delivery qualifies and presents the read.
`OverviewService` owns the queries and persistence and reuses the shared lifecycle DBAL and feature membership queries.

A preference belongs to the acting Profile and changes private placement only. The Overview visibility module checks
current membership under the existing lock, handles parent disclosure, writes the preference through `OverviewService`,
and invokes response preparation before commit. Archive and permanent deletion retain their own commands and authority.

## Amendments and evidence

- **2026-10-29.** The original architecture decision assigned personal-visibility admission and response preparation
  to the user controller and the locked membership and write to the archival module. The write had to retain the
  same manager, lock and precommit response, so extraction of the business rule would preserve the private preference
  boundary. [Original approval](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md#retained-architecture-and-convention-boundaries)
- **2026-11-24–28.** The permission cutover introduced normalized Overview discovery and mounted the visibility split.
  Later closeout decisions moved the default to My commitments and removed the separate Access entry point. The
  November 28 approvals established a dedicated database service and page controller, and confirmed the mounted
  preference owners prospectively. The change made Overview queries and request normalization discoverable apart from
  identity persistence and retained the mounted Session admission, locked membership and precommit reply preparation.
  The earlier Event-page commitment shortcut remains deferred. [Permission history](../../permissions/history/HISTORY.md), [ownership amendment](../../../decisions/DEC-007-APPLICATION-ARCHITECTURE-REMEDIATION.md#overview-ownership-amendment-2026-11-28)

See the [architecture guide](../../../ARCHITECTURE.md#entity-archival-and-personal-visibility),
[development guide](../../../DEVELOPMENT.md#paged-profile-overview) and
[permission concept](../../permissions/concept/README.md) for the surrounding contracts. The
[active backlog](../../../backlog/documentation-remediation.yml) records the separate MySQL repeated-write finding.
