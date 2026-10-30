# Permission rework and migration profile
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-10-30
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: explicit P0/P1 resumption; handover-grounded static foundation correction and full independent review
source-anchors: docs/policies/DOCUMENTATION_POLICY.md; docs/policies/DEVELOPMENT_POLICY.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/HANDOVER_AUDIT.md; docs/permission-rework/IMPLEMENTATION_PLAN.md
next-review: P0-P1-completion-review-or-scope-change
activation-scope: shared permission rework, permission conversion and migration planning, its inventories, decision preparation, implementation or cutover review
-->

Apply this profile after both general policies. It owns temporary task context and confers no implementation approval.

## Current authorization: resume and complete P0/P1

**Subsequent 2026-10-30 amendment:** the maintainer explicitly directs revising the existing code and fully completing
P0/P1 against the handover, followed by a full independent review. This supersedes the previous stop for P0/P1 only.
Authorized source owners are `src/backend/modules/permissions/`, the two shared permission declaration files in
`src/types/`, and their focused unit tests/factory, with planning/status/inventory updates in this directory.
Complete the finite catalogue, shared semantic/host contracts, pure creation/inheritance initializers, manual task
presets and sparse bulk draft operations. Run focused database-free tests and server/test typechecks, engineering
and whitespace checks and advisory documentation diagnostics. Independently review the complete P0/P1 result
against the actual handover, not merely these task notes or matching tests.

P2+ evaluator/query/runtime adoption, policy storage, schema/migrations, API/UI activation, notice persistence,
dependencies, deployment and installed-data changes remain outside this phase. No database is needed for these
pure contracts. Earlier untracked task work is owned by this correction; preserve unrelated changes and original
source/decision history. The handover and latest shared-capability clarification remain authoritative.

The user's summary-only final-answer direction remains current. Update the saved plan/status and summarize work
and significant findings in conversation. No full-plan repetition or speculative questionnaire is needed.

## Previous stop-and-audit amendment, retained as history

**2026-10-30 amendment:** the maintainer explicitly stopped implementation and directed an exact audit of the supplied
handover, followed by a corrected plan against current code. Only this directory's audit, plan, provenance,
inventory annotations and status documents may change now. Preserve the dormant P1 source/tests without editing,
deleting or activating them. Do not run application tests, builds, migrations or database work as part of this audit.
That stop governed the audit turn; the explicit resumption above now supersedes it within P0/P1.

The maintainer also explicitly directed that the plan be maintained in its file and that the final response give a
summary and only significant changes/decisions. This is the conversation's scoped amendment to the general policy's
whole-plan final-answer repetition requirement for this task. All remaining questions still belong in the final answer.
No global policy has been rewritten. See [authorization and provenance](AUTHORIZATION.md).

Read the [exact handover audit](HANDOVER_AUDIT.md), [current plan](IMPLEMENTATION_PLAN.md),
[decision dispositions](DECISION_SUPPORT.md) and [P1 correction status](P1_STATUS.md).
The attached handover is authoritative for the target. Current code establishes the integration baseline, not a veto
against intentional target changes. Only an actual unresolved contradiction inside the concept warrants a new
concept question. Do not reask settled decisions or create a question from an implementation mismatch.

Shared capabilities have reusable semantic identities; the host interprets their operations. Do not limit their
validity to the current host whitelist or add module-owned capabilities to Events as inheritance proxies.
Honor exact finite conversion maps and their approved exceptions; do not recreate rejected admission shortcuts.
Notices must cover the required noncontributor case. Do not invent prior-read tracking, a first-GET write, numeric
retention or a new delivery/cleanup workflow and attribute it to the handover. RF01/PN01's actual conditions remain.

Use baseline `64f200a8eb5aa89f95f07b41cdfa4d066999257a`. Event, Survey, finance, deadlines and standalone Activity
retain their current implemented owners; unrelated redesigns are excluded and hypothetical contracts are not
prerequisites. Future conversion uses normal TypeORM migrations from this baseline with no data loss. Preserve
business data, files, identities and original policy evidence; refuse an unsupported conversion without destructive
cleanup. Approved changes in effective authority are distinct from destruction of stored information.

## Owned working material and history

This is temporary planning/review material, not a runtime Help root or permanent policy owner. Canonical guides
remain the current application reference. The [P0 status](P0_STATUS.md), [caller inventory](CALLER_INVENTORY.md),
[domain inventory](DOMAIN_OPERATIONS.md) and [conversion baseline](CONVERSION_BASELINE.md) retain source evidence.
Their target interpretations are subject to the audit's corrections; none grants implementation authority.

Exact pre-audit drafts are preserved as text snapshots under this directory's `history/`, identified by
[the snapshot manifest](history/PRE_AUDIT_SNAPSHOTS.json). They preserve mistaken/rejected proposals as history,
not competing current instructions. Do not revive them because an old review said PASS.
Permanent approved results retain their canonical feature/decision/guide owners when later publication is authorized.
The general defect backlog is not an owner for these plans or approval transcripts.

## Delegation, review and continuation

Keep a caller-held JSON receipt with actual authorization, selected profile, owned paths and unresolved decisions.
Use the context tool's `--expect-context` comparison on continuation or scope changes; inspect `reviewRequired`,
read changed sources and reconcile meaning before dependent work. Hashes are freshness evidence, not approval.

Every delegate reads both policies, this profile and relevant exact sources. Pass the current P0/P1 boundary and latest
maintainer directions. Independent nonauthor review covers corrected documents and the exact final answer; root
reviews their evidence and resulting meaning. Delegates may edit only assigned P0/P1 files and may not expand scope.

If an actual internal contradiction is found, prepare each question under the authoritative explanation policy
and present it completely in the final answer. Apply the handover's coherent clusters of 3-5 genuine choices where
needed, without padding, bundling unrelated approvals or reopening settled decisions. No current question means
neither whole-feature acceptance nor approval to resume.

## Checks and retirement

Use existing engineering/whitespace checks and advisory documentation diagnostics for these edits. Historical
application checks retain their historical subjects. They do not certify corrected semantics. Add no documentation
gate, dependency, lifecycle hook, new mandatory checker or installed-database prerequisite.

Future authorized implementation follows the database guide, matching entities and reviewed TypeORM migrations,
shared target guards and disposable-schema verification. Never reset installed data, rewrite applied migrations,
drop legacy policy evidence or restore an old backup over later writes. Profile retirement requires classification
and preservation of unique material and its own applicable authorization. This task does not retire it.

