# Documentation Policy

<!--
documentation-metadata
audience: maintainers; documentation contributors; AI agents
owner: documentation maintainers
status: current
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-ci-repair
verification-scope: durable concept ownership, self-contained design evidence, and accessible source provenance
source-anchors: docs/policies/DEVELOPMENT_POLICY.md; scripts/check-documentation.mjs; scripts/tests/documentation-check.test.mjs; repository-tree; src/backend/controller/helpController.ts; src/frontend/features/help/; src/common/locales/; .github/workflows/release.yml; docs/decisions/DEC-004-HELP-MARKDOWN-TRUST-MODEL.md; docs/policies/documentation-check.json; docs/backlog/documentation-remediation.yml; scripts/check-help-documentation.mjs; docs/features/help/HELP_VISUALS.md; tests/unit/help-documentation.spec.ts; tests/unit/help-localization.spec.ts
next-review: documentation-pipeline-or-help-trust-boundary-change
-->

This policy defines where Surveyor documentation lives, how the intended current working implementation is
established without erasing deliberate feature differences, how transient implementation defects are isolated, how
documents record their verification state, and how optional review reports support maintenance without gating application delivery.

## Documentation is never a delivery gate

Documentation must not block CI, builds, merges, releases, or deployment. This includes completeness, wording,
metadata, links, images, baseline fingerprints, semantic documentation tests, and operator-documentation rehearsals.
Do not require a documentation status check, make an application job depend on a documentation job, or add a
documentation prerequisite to an install, build, test, release, or Git hook. Do not make documentation completion a
condition for approving or delivering an otherwise acceptable application change.

Documentation standards remain useful maintainer guidance. Record discrepancies and follow-up work; do not suppress
findings or call an unexecuted check successful. Historical references to a documentation "gate" now mean
advisory review evidence only; they do not override this policy.

Application correctness is separate: authentication, authorization, database safety and runtime security tests
continue to protect executable behavior. Tests of runtime boundaries use appropriate stable fixtures; advisory
documentation reporting does not relax or replace application security controls.

## Policy authority and changes

The maintainer's explicit decisions govern policy. This includes documentation structure, source locations,
audiences, architecture, technology choices, security boundaries, design documents and change acceptance criteria.
Executable code establishes what currently happens; it does not authorize changing an approved policy or design.
If instructions, policy, design or implementation conflict, inspect the evidence and ask the maintainer directly
before dependent implementation. Continue independent authorized work while the decision is pending.

This includes a new request that contradicts an existing canonical name, approved design or policy. A newer phrase
alone does not resolve the conflict: identify both sources and ask explicitly which decision governs. Proceed only
when the maintainer explicitly identifies and resolves that conflict; do not treat a suspected typo as a policy change.

Every policy or design decision change requires explicit approval in the conversation. Do not silently rewrite a
decision, infer approval from a cleanup request, or bury implementation plans or approval requests in documentation.
After approval, retain the original choice and record one concise dated amendment with its scope and provenance.
Editorial corrections and authorized relocation do not reopen unchanged technical decisions.

**Critical-review and retrospective-authority amendment (2026-10-30):** apply the Development Policy's
[substantive independent review](DEVELOPMENT_POLICY.md#substantive-independent-review-2026-10-30) and
[retention/retrospective decision rule](DEVELOPMENT_POLICY.md#authorization-and-task-boundaries) to actual source
and decisions. A document author's rationale, review label or passing report cannot establish authority for an
already implemented deviation. A later decision does not erase the earlier violation or revive affected review
acceptance. Keep scoped evidence and decision history at their classified owners; this routing adds no competing
review procedure, documentation delivery gate or guarantee of future compliance.

Before each individual approval question, apply the complete
[required change explanation](DEVELOPMENT_POLICY.md#required-change-explanation-2026-10-13).
That section owns the per-decision format, meaningful-content requirements and semantic delegation review.
Its 2026-10-14 amendment requires sufficient decision context, explicit scope and approach, and distinct identifiers
for requests presented together. Correct labels or brevity alone do not make a request understandable; this policy
does not maintain another template.

The maintainer's 2026-10-26 clarification requires all questions and complete outstanding requests in the final
answer. Follow the Development Policy's [question presentation rule](DEVELOPMENT_POLICY.md#questions-belong-in-the-final-answer-2026-10-26)
for their placement and review; an earlier question elsewhere or a pending-decision reference is not sufficient.

The maintainer's 2026-10-28 correction also requires direct prose presentation of the complete implementation plan.
Follow the Development Policy's [implementation-plan presentation rule](DEVELOPMENT_POLICY.md#implementation-plans-belong-in-the-final-answer-2026-10-28);
repository records and links support that presentation rather than replace it.

The maintainer's 2026-10-15 enforcement correction includes clarification or option questions that decide a conflict
or changed boundary. Apply that section's full explanation, direct question and independent/root review before
presenting such a request. A rejected or withdrawn question supplies no approval. Agent-authored decision text,
backlog dispositions and passing checks record their evidence only; they cannot independently establish the
maintainer's authorization for the implementation that produced them. Preserve original decisions and distinguish
their conversational provenance from later interpretation instead of making a disputed implementation authoritative.

All AI agents must read this policy and the [development policy](DEVELOPMENT_POLICY.md) at task start and apply them
to every touched boundary. The delegating agent passes the actual authorized scope and unresolved conflicts to each
subagent and reviews its result; delegation never grants permission to override a policy. AI instruction files route
to these policies rather than maintaining competing rules. New findings are reported truthfully, without invented
approval or silent updates to the design.

## Canonical locations

| Material | Canonical location | Notes |
|---|---|---|
| In-app end-user help | [`docs/user-guide/`](../user-guide/) | This is the only supported user-help source directory. `helpController.ts` reads it directly, and releases copy it with `docs/`. |
| Defined operational/development guides and index | [`docs/`](../) | Only the explicit root allowlist below. This directory is not a general destination for documents. |
| Policies | [`docs/policies/`](./) | Authoritative documentation/development rules and their advisory configuration. |
| Architecture decision records | [`docs/decisions/`](../decisions/) | Original choices, rationale and approved dated amendments. |
| Feature/layer design and references | [`docs/features/`](../features/) | Durable specialist material for its intended maintainer audience. |
| Feature and subsystem concepts | `docs/features/<owner>/concept/README.md` and its supporting files | The durable design entry point, with original sources and amendments. |
| Optional task profiles and their working material | `docs/<directory>/PROFILE.md` and its owning directory | An approved profile describes its activation scope and owns temporary rules, evidence and any guide replacement staging for that task. Presence is optional. |
| AI-agent summaries | [`AGENTS.md`](../../AGENTS.md) and [`.github/copilot/`](../../.github/copilot/) | These are summaries, not an independent source of behavioral truth. |
| Machine-readable backlog and defect register | [`documentation-remediation.yml`](../backlog/documentation-remediation.yml) | Backlog items only: findings/defects, their acceptance criteria, status and concise resolution evidence. |
| Advisory report configuration | [`documentation-check.json`](documentation-check.json) | Baselines, metadata rules, and explicitly deferred stale-term debt. |

Do not introduce an alias directory for end-user help. Code, links, release packaging, and contributor instructions must
all use `docs/user-guide/`.

Reviewed Help corpora and their assets share this canonical tree; there is no second Help root. A corpus is the
application-selected collection of articles and adjacent assets used together. Catalogs define its approved language
directory. Request input selects only a supported language, never an arbitrary filesystem root.

The exact permitted filename inventory is defined once in
[`documentClassification.rootAllowlist`](documentation-check.json), alongside this policy. It contains only the nine
defined operational/development guides and index; changing it also requires explicit policy approval. The index routes
readers rather than accumulating implementation history or feature plans. Reports consume this policy inventory and
do not authorize adding a document or changing a classification.

Classify existing material before moving it. Backlog records belong under `docs/backlog/`; formal decisions go only
under `docs/decisions/`; permanent feature/layer designs go under `docs/features/`. Do not create aliases, duplicate
copies or extra root documents. Review anything outside these classifications and request approval with the exact
file list and reasons before removing it. Reports must never delete or rewrite material automatically.

**Backlog classification amendment (2026-10-28):** the maintainer explicitly restricts the backlog to backlog items.
The former inclusion of durable decisions and implementation packages does not authorize storing decisions, plans,
approval transcripts, policy text or run histories there. Decisions belong in `docs/decisions/`, rules in
`docs/policies/`, and feature references in `docs/features/`. Present implementation plans directly in the final
answer under the Development Policy; repository files cannot substitute for that presentation. Keep only an item's
current evidence, acceptance criteria and concise resolution with that item. Unique durable material must be
classified into its canonical owner before removing misplaced copies.

Describe the applicable current implementation and actual authorized target without assuming a migration state.
Any task-specific baseline, completed phase or preservation exception belongs in the corresponding profile and is
applied only within its declared scope.

## Durable concepts

**Maintainer amendment (2026-11-28).** Preserve the concept for every feature and subsystem. Establish or update
its concept when designing, redesigning, expanding, replacing or retiring it. Reuse the existing durable owner
for shared concepts and link to it from consumers. Choose the scope by responsibility, including shared
infrastructure and architectural layers, so maintainers can find the design without knowing the project name
or the branch where it began.

Use `docs/features/<owner>/concept/README.md` as the stable entry point, with topic files in that directory
when they make the design easier to use. Describe the problem, objectives, scope, responsibilities, invariants,
main workflows, and important choices at the depth needed to extend the design. Link to the production guides
and formal decisions that govern it. For an existing feature with incomplete records, identify the verified
design, the implemented behavior and gaps in evidence. Use Git history and recorded handovers to recover
earlier sources before constructing a new account from the code.

Write the concept so a maintainer can understand and apply its design from a checkout of the current branch.
Consolidate the substantive original choices, reasons, constraints and subsequent amendments in readable prose
or tables. Use topic files when they improve navigation. For each material amendment, explain what changed,
why, what it applies to and which decision now governs. Mark superseded, withdrawn, rejected and deferred
choices with their actual scope. Keep enough detail to reconstruct the design after a working profile or plan retires.

Use original sources as supplementary provenance. Cite in-tree documents or exact Git revisions, paths and
sections that are available from the current branch's ancestry or an upstream repository. Material recovered
from unpublished branches, spikes or working copies must be described in the maintained concept without
references that require those local materials. Identify any gaps in the recovered record and the basis for the
conclusions. A commit index alone cannot supply design evidence. Record retirement or replacement at the stable
entry point and link the successor when available.

The concept provides durable design evidence. Formal approvals stay at their decision owners, schedules and
open work stay with plans and the backlog, and execution evidence stays with consolidated history.

Use the applicable concept during the Development Policy's pre-edit and independent reviews. Keep concept
review within the existing advisory documentation boundary.

## Implementation plans and historical evidence

**Explicit plan/history amendment (2026-11-07):** the maintainer requires an implementation plan to contain only
planned steps/phases and concise current status, with at most short implementation detail needed for the next
action. This supersedes the former practice of keeping review narratives, completed proof and run histories in
the active plan. Preserve those records as separate files in the task's existing, classified history directory;
retain source provenance, original decisions and failed or withdrawn acceptance. Relocation grants no new authority.

An active `IMPLEMENTATION_PLAN.md` uses `Current status` and `Planned phases`, with individually numbered phase or
step subsections. Record each phase's current state, intended action, actual dependencies and applicable constraints
briefly; link to the existing live requirement/authorization owners instead of copying their specifications. Keep
all remaining activities, including deferred or conditional phases. A completed phase needs only its present status,
not its proof transcript. This format does not authorize implementing or activating a pending phase.

Put chronological narratives, review-question answers, run receipts, detailed result tables, measurements and
superseded implementation descriptions in history. The active plan may link to the history lookup but must not
reproduce its contents. Before replacing a mixed plan, inventory every old section and preserve its source identity
and new owner; independently review that no planned activity, prerequisite or authority evidence was lost. Do not
create a new history location without the applicable classification/authorization.

The advisory documentation checker reports active-plan structure, oversized sections and recognizable historical
payloads using the policy-owned limits in `documentation-check.json`. Historical plan files are exempt only when
they are actually inside a history directory and declare historical status. Passing syntax does not establish
that prose describes the right work or that history was preserved; semantic and root review remain required.
These diagnostics add no delivery gate, lifecycle hook or application-test prerequisite.

**Consolidated-history correction (2026-11-08):** the maintainer explicitly rejects profiles, plans and similar
working documents as ledgers of completed work, and requires historical evidence only in consolidated form in
the task's existing classified history owner. This supersedes the earlier separate-file practice above.
Profiles contain current activation rules and task boundaries; plans contain intended actions and concise present
status. Status/reference documents describe the current contract or condition, rather than accumulating earlier
reviews, test transcripts, measurements or implementation narratives. Route useful historical findings to one
consolidated `HISTORY.md` in the existing history directory; do not produce a new file for each pass or run.
Consolidate overlapping records, preserving material original decisions, provenance, failures and withdrawn
acceptance with their actual scope. Raw incidental reports remain ignored artifacts. A historical record does
not grant implementation approval, and consolidation must not erase a live requirement or prerequisite.

## Document roles and optional task profiles

The maintainer's approved 2026-10-14 clarification distinguishes three roles:

- **Active governance:** policies, their review configuration, AI instructions, approved designs/decision records
  and Help-authoring rules remain active. They may change within an explicitly authorized governance task; a
  production-guide freeze does not apply to them. Approved technical choices still require their decision history.
- **Production guides:** operational, development and ordinary feature/reference guides describe the applicable
  production reference. A task profile may identify frozen guides and own staged amendments or replacements.
  Its declared format, baseline, reconciliation and publication procedure govern that task only.
- **Runtime Help:** reviewed articles and assets under `docs/user-guide/` are application content. New approved
  language corpora belong directly in that canonical runtime tree, not in guide replacement staging. Existing
  content still follows its approved behavioral and security boundaries.

At task start, obtain current policy and optional profile context through the shared repository bootstrap in
`scripts/check-documentation.mjs`. It discovers `PROFILE.md` files directly inside immediate child directories of
`docs/`, supplies their declared scope and contents, and identifies governing-file versions. The executable help
owns its CLI forms. A report does not prove that a host delivered instructions to an agent or that the agent followed
them; verify the actual entry point rather than claim automatic loading from a configured command alone.

Select applicable current profiles using task purpose and affected responsibilities, including shared dependencies;
do not rely on keywords or folder names alone. A matching profile adds approved task-specific rules to both general
policies; it cannot override them or grant implementation approval. Record the selection reason, actual authorized
scope, owned files and unresolved decisions in the task context. Surface incompatible matched requirements directly;
directory order, a newer date or a stricter-sounding rule does not decide authority.

Missing profiles are normal. Do not require a particular directory, profile, staging area or temporary document to
exist, create one during discovery, or report its absence as an application/documentation failure. Permanent policies
and AI routing reference this generic discovery procedure rather than a particular temporary profile. Approved
profile creation and classification still follow the location and decision rules above.

Pass the selected context and governing-file identities to delegates and resumed work. Refresh it after context
restoration, scope changes or governing-file changes. Unexpected disappearance, retirement or modification of a
previously selected profile invalidates that task's earlier context evidence; investigate before dependent edits.
Authorized retirement clears that expectation. This task-scoped check does not create a permanent required-profile
registry or turn initial absence into an error. If bootstrap tooling is unavailable, report that limit and perform
the same discovery, source reading and context review directly; required rules still apply.

Global policies must be usable without assuming a particular task, feature, work phase, handover or design document
exists. A rule with a narrower activation condition belongs in its corresponding profile. Determine that condition
from the actual request and available evidence, not an assumed artifact. Do not expand a profile's authority merely
because it is discovered or linked.

Each applied profile owns its scoped instructions, decision history, guide-reference preservation, staging and
retirement rules. Keep those rules in that profile's directory; do not copy them into global policies or production
guides. Read its referenced working material only after activation. Pass the applicable profile, current authorization
and unresolved conflicts to delegated agents. Its staging area never replaces a canonical published-content or policy/AI owner.

Approved changes outside a profile's implementation scope can still affect its documentation inputs. Identify the
affected staged guidance and its existing maintainer without importing unrelated temporary implementation rules into
that authorized task. Reconciliation and semantic review belong to the profile's existing owners. Structural findings,
content identities and emitted context establish their recorded scope only; they do not establish approval or meaning.

Release documentation publication uses the same optional-profile discovery to omit temporary working/staging
directories. A profile marker cannot reclassify a canonical policy, decision, feature, backlog or runtime Help owner
as temporary material. Preserve canonical content and assets; publication/discovery findings remain visible and
advisory under the delivery policy above.

## User-facing content boundary

For every change, identify affected end-user, maintainer, operator and AI guidance; update it appropriately or record
a follow-up. Match the content to its actual audience and verify observable labels/actions against the relevant
implementation. Preserve deliberate feature differences. Put feature-specific presentation, trust, localization
or asset rules in the corresponding profile and apply them only when that feature is affected.

## Runtime-content trust boundary

When documentation is rendered by an application, identify its actual source, trust boundary and rendering path
before changing that content or its source. Do not assume that a file format, repository location or existing
validation makes arbitrary content safe. Preserve the applicable approved boundary; a new content source or trust
model requires explicit review and suitable runtime controls before activation. Feature-specific source,
sanitization, URI and fallback contracts belong in their corresponding profiles.

## Evidence and documentation contract

Use evidence in this order:

1. **Feature-specific executable behavior and tests:** routes, controllers, services, entities, views, browser code, package scripts, and workflows for the feature being documented.
2. **Explicit maintainer or product decisions:** records that distinguish intended behavior, deliberate exceptions, and transient defects when code alone does not establish intent.
3. **Generated references:** tables or inventories produced directly from implementation sources.
4. **Canonical maintained documentation:** user guides, operator runbooks, architecture, development, and testing guides.
5. **AI instruction summaries:** `AGENTS.md`, Copilot instructions, and similar files.

Executable behavior is the primary evidence for what the application does. Intent still matters when deciding whether
a difference is a stable feature boundary or a defect. Shared middleware, a common entity registry, or repeated peer
behavior does not by itself prove that every feature must consume the same capability. Verify the feature-specific
view, controller, routes, persistence, tests, and an explicit maintainer decision before classifying an omission.

Deliberate feature differences are part of the current working implementation and must be documented. Transient
defects are tracked separately and product documentation assumes they have been corrected. A lower-ranked source must
link to the higher-ranked source rather than duplicate volatile details.

## Documentation change boundary

A documentation task is documentation-only by default. It may inspect application source,
tests, examples, and workflows as evidence, but it must not alter runtime behavior to make the documentation easier to
write.

When implementation evidence contains a transient defect, the active task must:

1. verify the intended working contract from feature-specific behavior, tests, and, when needed, an explicit maintainer or product decision;
2. record the defect once in the `implementation_defects` register in `docs/backlog/documentation-remediation.yml`;
3. keep defect details in maintenance records only, such as the backlog and decision records;
4. write end-user, operator, maintainer, and AI documentation for the corrected working contract without copying the transient defect, warning, or workaround into those documents; and
5. leave application remediation for a separately authorized change set.

Before creating a defect, check whether the difference is intentional. A confirmed exception must be documented as
stable behavior and must not remain in the defect register. If neither intent nor a coherent working contract can be
established, keep the behavior decision open and do not make the affected product documentation authoritative.

Any source change accompanying documentation work must be explicitly authorized at its actual scope before
editing. A documentation package alone does not authorize application source, runtime tests, environment examples,
configuration defaults, package files, builds or workflows. Apply any genuinely relevant scoped exception only
through its corresponding profile; do not assume that an exception exists.

## Required document metadata

Every maintained Markdown document except `LICENSE.md` starts immediately after its title with an invisible
`documentation-metadata` comment. The structural checker requires these fields:

```markdown
<!--
documentation-metadata
audience: intended readers
owner: role responsible for updates
status: current | migration-pending | historical
last-verified: YYYY-MM-DD
verification-baseline: registered baseline identifier
verification-scope: structural | behavioral | structural-and-process
source-anchors: path; path; repository-tree
next-review: work-package or behavior-decision identifier, or none
-->
```

The fields mean:

- **audience:** who should be able to act on the document.
- **owner:** a role, not a person, that is responsible for keeping it current.
- **status:** whether the content is current authoritative guidance, pending its recorded documentation work, or
  intentionally historical. A profile's activation requires `current`, independently of its other document states.
- **last-verified:** the date on which the stated verification scope was completed.
- **verification-baseline:** an identifier registered in `documentation-check.json`; each baseline is tied to a source fingerprint.
- **verification-scope:** what was actually checked. `structural` never implies that behavioral instructions are correct.
- **source-anchors:** existing repository paths used for verification. Separate multiple anchors with semicolons.
- **next-review:** the work package or behavior decision that owns the next review, or `none`.

Free-standing “Last updated” dates and document version numbers are not verification evidence and must not be used.

## Source fingerprints and baselines

`npm run docs:fingerprint` creates a deterministic SHA-256 fingerprint over implementation, test, build, and workflow
files. Documentation, generated build output, explicitly listed local settings, uploads, logs, and IDE metadata are
excluded. File selection is defined in the checker configuration, not by the presence of developer-generated files.
Package files, application source, documentation-checker source, tests, and workflows remain fingerprinted.

The current fingerprint format converts CRLF to LF only in valid UTF-8 text without NUL bytes. Binary inputs remain
byte-sensitive. This makes Windows and Linux text checkouts comparable without hiding changes to code or binary assets.
The normalization mode is recorded with the baseline; older raw-byte baselines remain historical evidence and are not
silently overwritten.

A baseline entry in `documentation-check.json` records:

- its identifier and date;
- the source fingerprint;
- audit/archive provenance when available; and
- the verification scope.

A document references the baseline identifier rather than copying a hash. A mismatch is a review hint that the
implementation has changed since that snapshot, not proof that documentation is wrong and not a reason to stop delivery.
Retain historical baselines and review affected source anchors when useful. Do not require a new baseline on each commit,
automatically rebaseline CI, or replace a hash merely to obtain a clean report.

## Optional documentation reports

Run these on demand; none is a prerequisite for application tests or delivery:

```bash
npm run docs:check
npm run docs:check:strict
npm run docs:check:help
```

The compatibility name **strict** requests reporting of all configured stale concepts, including any deferred items.
It does not enable enforcement. All three commands exit zero even when findings exist or a diagnostic subprocess cannot
run. They execute through `scripts/report-documentation.mjs`, which preserves child exit statuses, logs, and findings in
`artifacts/documentation/`. An advisory exit is not a claim that the documentation is correct. Inspect the JSON and
readable summaries: `clean`, `findings`, `failed`, and `tool-error` distinguish the outcomes.

The reports cover baselines, links, referenced commands and paths, metadata, source anchors, stale concepts, the fixed
help source, image authoring, and packaging. A failed structural diagnostic does not prevent the independent help report
from running. A syntax error, missing dependency, missing configuration, unavailable runner, or inability to write a
report is surfaced without becoming an application failure.

Exact generated/local-path exceptions retain their reasons and authored-reference counts regardless of whether the
optional file is present. Real missing paths and altered counts are still reported. Never commit generated files,
credentials, or private environment files just to remove a documentation finding.

Additional optional reports are:

```bash
npm run docs:test:tooling
npm run docs:test:content
npm run docs:test:browser
```

Tooling tests need only Node.js. Content tests need the installed development dependencies. Browser checks reuse the
built application and guarded disposable E2E database; see the [Testing Guide](../TESTING_GUIDE.md) before running them.
Tests that read actual guides live in `tests/documentation/`, outside the default application test discovery paths.
No documentation report or documentation-tool regression suite is run by the required CI workflow.

The release workflow still attempts to copy the documentation, but copying and byte-comparison diagnostics are in a
separate advisory step with `continue-on-error`. Missing documentation or a packaging mismatch is visible in the log and
does not suppress archive creation. Build and other application failures remain failures.

## Per-package workflow

Backlog severity describes the effect of an item: **critical** means a likely core-task, access/security or safe-operation
failure; **high** means a material common-task, contributor-workflow or production-responsibility problem; **medium**
means avoidable confusion, incomplete feature use or maintenance friction with a usable workaround; **low** means
limited-impact clarity, structure, metadata or polish. These definitions classify backlog items and are policy, not
backlog items themselves. They are relocated here under the 2026-10-28 classification amendment.

1. Select the explicitly authorized documentation scope or the next backlog item; obtain any required decision in the conversation.
2. Reproduce only its findings against the current source anchors.
3. Establish the feature-specific working contract from implementation evidence and any explicit maintainer decision, or keep the decision open.
4. Classify each difference as intentional behavior, a transient defect, or unresolved; do not infer uniformity from peer features alone.
5. Record transient defects in the central backlog without copying them into product documentation.
6. Change the smallest coherent documentation set; edit application source only within separate explicit authorization.
7. Use optional structural and semantic reports as review evidence; log anything not run.
8. Update document metadata and concise current dispositions in the machine-readable backlog.
9. Record completed work and remaining review items truthfully, without making the package a delivery prerequisite.

Newly discovered problems are recorded in the backlog with a package assignment. They do not expand the active package
unless they block truthful completion of that package.

Keep backlog items and their concise resolution evidence in the backlog, approved decisions in decision records,
and rules in policies. Superseded runs, repeated failures, file inventories and completed implementation sequences
are transient evidence in ignored artifacts, not maintained backlog content. Transfer unique behavioral contracts
to their canonical owners before removing misplaced material. Editorial cleanup does not authorize changed behavior
or changing an approved technical decision.
