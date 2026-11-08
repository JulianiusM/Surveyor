# Development Policy
<!--
documentation-metadata
audience: maintainers; developers; AI coding agents
owner: project maintainers
status: current
last-verified: 2026-11-07
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: explicit relative broad-phase allowance and three-try focused repair amendment; absolute stops and active-run cancellation superseded with historical evidence retained
source-anchors: AGENTS.md; docs/policies/DOCUMENTATION_POLICY.md; docs/policies/development-check.json; scripts/check-development-policy.mjs; scripts/tests/development-policy-check.test.mjs; docs/DEVELOPMENT.md; docs/ARCHITECTURE.md; docs/TESTING_GUIDE.md; docs/DATABASE.md; src/; tests/; package.json
next-review: explicit-maintainer-policy-amendment
-->

This is the authoritative owner of Surveyor's shared engineering rules. The
[documentation policy](DOCUMENTATION_POLICY.md) owns document classification, audience, decision provenance
and approval. Practical procedures remain in the maintained development, architecture, testing and database guides.
AI instruction files must link to these policies rather than introduce alternative rules.

## Authorization and task boundaries

Read the current request, both policies and the relevant canonical guide before editing. Inspect the exact production
behavior and tests, check the working tree and preserve unrelated user changes. Identify affected persistence,
authorization, files, UI, tests and documentation boundaries, then make the smallest coherent authorized change.

Apply the documentation policy's [optional task-profile context procedure](DOCUMENTATION_POLICY.md#document-roles-and-optional-task-profiles)
before dependent edits and when scope or governing instructions change. Use its shared bootstrap, explicit selection
and continuation/delegation evidence; missing profiles are normal. An applicable profile supplements these rules
within its declared scope. Global policies must apply without assuming a particular feature, work phase or
supporting artifact exists. Put narrower requirements, task history and exceptions only in their corresponding
profile; apply them only when that profile's declared scope matches. Profile selection supplies no approval.

Treat explicit maintainer decisions and approved designs as constraints. Code is evidence of current behavior, not
permission to rewrite the policy to match an implementation defect. Resolve conflicting instructions directly with
the maintainer before dependent implementation. Potentially unintended consequences require advance approval;
prepare concrete reviewable work within the authorized scope and ask in the final answer under the
[question presentation rule](#questions-belong-in-the-final-answer-2026-10-26), never inside a document.
Do not infer approval from elapsed time, delegation, an existing defect or an editorial cleanup request.

Before dependent edits, compare the request with applicable canonical paths, policies and other available governing
references. If they disagree, state both sources directly and obtain explicit resolution even when the newer wording
appears deliberate.
Only a decision that explicitly identifies and resolves the conflict authorizes the override. Apply this rule equally
to documentation names, technology choices, architecture, coding patterns and existing behavior.

Preserve existing behavior unless a change is explicitly authorized or directly required by accepted implementation
instructions. Shared callers use the existing backend business owners. Record bounded approved exceptions without
broadening them into an unrelated redesign.

**Retention and retrospective decisions (2026-10-30):** the maintainer explicitly requires individual decisions for
deviations outside actual authorization or applicable governing requirements, including choices already implemented.
Keeping such a choice is a decision requiring the same smallest-scope explanation and explicit approval as a
planned departure. Audit or reassessment authority does not approve either retention or replacement. Distinguish
what was actually approved from an author's interpretation, and present each outstanding decision under the
required change explanation and final-answer rules below. A later approval governs its stated future scope; it
does not validate the earlier unauthorized action, erase the violation, approve neighboring choices or reinstate
a review that missed it. Preserve the original evidence and record the dated decision with its actual provenance.

**Authorized enforcement correction (2026-10-15; amended below on 2026-10-28):** compare each touched responsibility with its accepted
requirements and explicit amendments. Before editing, explain the intended owner,
callers, reads, writes and lifecycle effects in the conversation. Reusing the same files, library, database table or
schema does not prove that responsibility or behavior is unchanged. A new writable request-state mirror, save
interceptor, lock or persistence from common admission requires review of those effects against the actual approval
before dependent implementation. Existing scoped operations, middleware expiry/touch and feedback retain their
approved behavior; this rule does not authorize their removal or a general backend redesign.

**Current-source review:** inspect the currently implemented owners, callers and tests relevant to the request.
Use actual authorization and applicable requirements to decide which behavior must be preserved. Consult historical
evidence only where it is relevant to that scope; do not impose an assumed migration state or an unselected earlier
baseline. Working-tree diffs support review but do not establish approval.

### Scope of separately authorized work

General defects, large changes and backend behavior changes outside the accepted task scope belong in the existing
backlog for a separate effort. A related frontend adjustment does not authorize an unrelated backend behavior change.
Reuse and transport adaptation preserve existing business behavior rather than introduce a second implementation.

Record each general defect once with its evidence, scope and disposition. A backlog entry does not authorize its
implementation. A separate effort requires explicit authorization under the required change explanation below.
Previously valid approvals retain their recorded scope; this rule grants no permission for further changes.

The maintainer's 2026-10-14 scope clarification permits a presentation or transport adaptation to reuse an existing
business operation with its recorded behavior without making repair of its existing defects a prerequisite. A new
consumer does not by itself make that business operation new. Record inherited defects and their disposition;
explicitly excluded remedies remain deferred rather than pending approvals for the adaptation. Operation-finality
requirements govern newly introduced or deliberately changed business behavior and must not become authority for an
unapproved legacy repair. New adapter code still enforces its own authentication, authorization, privacy, decoding
and delivery boundaries; it must not add avoidable postcommit rejection, automatic replay or stronger guarantees
than the shared operation provides. This clarification does not weaken security or authorize new behavior.

### Questions belong in the final answer (2026-10-26)

The maintainer explicitly requires every question to appear in the agent's final answer. This covers factual
clarifications, preferences, options, confirmations and approval requests. Asking through commentary, progress
updates, question tools, logs or documentation is a policy violation. Internal drafts for required preflight and
review are allowed, but they do not present a question to the maintainer or establish an answer.

The final answer must contain every outstanding question in full. Approval requests retain the complete required
change explanation below; a reference to an earlier question or a statement that approval is pending is insufficient.
If a question was presented elsewhere, re-present it completely in the final answer. Neither its earlier placement
nor silence supplies approval. Complete independent authorized work, and stop dependent work when an answer is
required; end the turn with the actual question in the final answer.

The root agent reviews actual question placement and completeness before sending the final answer. Delegates relay
unresolved questions to the root rather than presenting them to the maintainer elsewhere. The development checker's
review criteria and approval preflight remind agents of this requirement; they cannot inspect conversation channels
or certify that the final answer was delivered correctly. This dated clarification narrows the earlier requirement
to ask in the conversation; it preserves individual approval, independent review and the prohibition on inferred consent.

### Implementation plans belong in the final answer (2026-10-28)

The maintainer's explicit 2026-10-28 correction clarifies the existing prohibition on hiding implementation plans
in documentation. When an implementation plan is requested or needed for a decision, present the complete plan
directly in the final answer as readable prose. The maintainer must be able to understand and assess the proposed
work without opening a file, following a link or reconstructing it from identifiers.

Explain each independently decidable change: the current problem and intended result, its scope and existing
owner, the approach, execution order and actual dependencies, material consequences and prior constraints, and
the planned verification. Group related work for readability while keeping distinct changes and decisions clear.
Distinguish remaining defects from verification or retirement of superseded findings, and required work from
conditional proposals. Do not replace these explanations with a list of backlog IDs or a brief roadmap.

Documentation, backlog entries and generated artifacts may support the plan when appropriate, but they do not
deliver it. A file link, attachment, YAML/JSON record, code block, table, checklist, progress update or short summary
is not a substitute for the complete prose plan in the final answer. This remains true when the task also requests
saving material in the repository. Do not leave any proposed work or unresolved decision explained only in a file.

The plan itself grants no implementation approval. Preserve existing valid approvals within their actual scope;
apply the required change explanation separately to every actual approval request, and present every question
under the final-answer question rule above. This clarification adds no blanket approval or requirement to seek
permission again for authorized work.

**Plan/history routing amendment (2026-11-07):** apply the Documentation Policy's
[active-plan and history boundary](DOCUMENTATION_POLICY.md#implementation-plans-and-historical-evidence).
The saved plan contains planned steps/phases and concise current status; preserve retrospective evidence separately
at its classified history owner. This changes the document's responsibility, not implementation authority or the
applicable final-answer presentation requirement.

An independent nonauthor and the root agent review the actual proposed final-answer wording for completeness,
clarity, scope, decision boundaries and question placement. Reviewing a saved plan or checking its identifiers is
insufficient. The root agent checks the final answer that will actually be sent. Automated checks and metadata
cannot certify conversational delivery.

### Required change explanation (2026-10-13)

The maintainer's 2026-10-13 correction withdraws the quotation and mandatory read-back amendment in favor of concise,
meaningful explanations. The 2026-10-14 correction strengthens that original four-field format after requests supplied
too little context to support an informed decision: add explicit scope and approach, and identifiable simultaneous
requests. Earlier valid approvals retain their scope; brevity alone never establishes explanation quality.

Every individual approval request must be short, simple and understandable on its own to a maintainer who has not
followed the investigation. Supply enough current behavior, intended outcome and relevant context to decide without
opening source files or reconstructing earlier messages. Use these labels in this order, normally with a brief
sentence or two for each; keep necessary context rather than compress the explanation into ambiguous shorthand:

- **Reason:** who encounters the problem, what currently happens and why the change is needed.
- **What is to be changed:** the concrete behavior, rule or responsibility in scope, from its current state to the
  proposed result. Identify the affected user action or workflow and its boundaries, rather than naming only an
  unused helper, file or abstract capability.
- **How it is to be changed:** the intended approach and resulting ownership. Explain which existing owner and
  callers adopt the change, what remains shared and how the target behavior is reached, without code or a technical
  implementation transcript. Describe the target, not an unexplained instruction such as "remove the branch."
- **Implications:** the resulting user-visible effects, compatibility consequences, material risks or tradeoffs.
  Explain the consequences separately from the scope and approach; state when no current user-facing change is expected.
- **Prior decisions and requirements:** which earlier choice or requirement the change preserves, affects or
  conflicts with. State when no conflict was found.
- **History:** the relevant original choice, approved amendments and how the issue was discovered. Distinguish
  observed evidence from inference; keep unknown rationale or authorization explicitly unknown.

The maintainer's 2026-10-15 enforcement correction explicitly applies this complete explanation and direct-question
requirement to a clarification, preference or option question that resolves a policy/design conflict or authorizes
changed behavior. Calling it a clarification does not waive the approval rules. A factual question that grants no
such decision remains an ordinary clarification. Inspect the exact proposed request with both required reviewers
before sending it; a previous review of the broader plan does not review a later question automatically.
Preflight the exact proposed text with `node scripts/check-development-policy.mjs --approval-request <temporary-file>`
before presentation. This read-only mode checks field/order/question/link/identifier syntax only; its temporary input
is not a documentation destination or approval record. Present the full request in the final answer under the
[question presentation rule](#questions-belong-in-the-final-answer-2026-10-26). Passing it
does not replace either semantic reviewer, grant approval or create an application/documentation delivery gate.

Explain the change clearly in concise prose. Exact quotations, replacement text, code, diffs and implementation
transcripts are forbidden in approval requests. Name affected material only where needed to define the decision's
scope; avoid unexplained file inventories. A source link may identify an owner, but must not replace the explanation.
Use familiar words and only the context needed to decide; define necessary technical terms. When several layers
change, briefly name their shared owner and callers so the actual reuse and responsibility remain understandable.
Use a concrete trigger or before/after example when the behavior would otherwise remain abstract. Explain why the
proposed choice is appropriate and mention a material alternative when it affects the decision. Do not add a long
inventory or speculative alternatives merely to fill the format.

One request covers the smallest independently decidable change. If one part could be approved and another rejected,
make separate requests, each with its own complete explanation, specific decision and governing approval-rule link. Do not
bundle decisions, share their explanations or substitute "see above" for a field. After the explanation, ask a direct
question naming the decision and link the rule requiring approval. Never hide the request or implementation plan in
documentation, infer consent from silence or request permission again for work already explicitly authorized.

When one answer presents multiple approval requests, give each a short, distinct identifier, such as **R1** and
**R2**, and repeat that identifier in its direct question. Identifiers must be unique within that answer; global
uniqueness is unnecessary. Track replies against both the identifier and its actual decision, including the answer
which introduced it. A later identifier reuse or an ambiguous reply must not transfer approval to another change.

Before presenting each request, obtain an independent nonauthor review and root review against the inspected source.
Reject and rewrite requests that are lengthy, quote proposed edits, depend on jargon or fail to explain what changes
to what, why, the consequences, affected decisions and relevant history. Correct labels and a declaration of compliance
are insufficient. Both reviewers must assess whether an uninvolved maintainer can understand the current problem,
concrete proposal, approach and consequences well enough to choose, as well as actual shared adoption, identifiers
and approval provenance. A short request with insufficient context fails this review. No prescribed read-back or
verbatim reproduction is required.

Withdraw and reissue a rejected unresolved request. Its unclear wording or an inferred answer supplies no approval.
Existing valid approvals remain effective. Pass current authorization, unresolved decisions and these concise
requirements to every delegated agent; require its acknowledgement. Track each answer against that individual
decision. Delegation or successful checks cannot grant approval or certify the quality of an explanation.
Tests establish their exercised behavior, not design authorization. An agent-authored amendment, backlog closure or
review claim cannot supply missing conversational approval or retroactively authorize its own implementation.

### Approved convention decisions (2026-10-29)

For runtime persistence, use native TypeORM repository methods first and structured query builders otherwise.
Where TypeORM has no equivalent API, short SQL expressions with supplied values bound as parameters and composition
of ORM-generated queries are permitted. Handwritten complete queries and direct raw execution are prohibited outside
migrations. Preserve the operation's existing identities, query boundaries and connection-held locks.

For migration schema writes, use explicit QueryRunner SQL and applicable shared guards. Preserve the migration
identity and intended statement order, physical attributes, data, tracking, foreign keys, triggers, retry guards and
rollback refusals. Verify affected up/down paths on guarded disposable fixtures. Do not replay applied migrations,
alter their records or rewrite installed archives.

Authored TypeScript, JavaScript and Vue script blocks use four-space code indentation and module import paths
enclosed in single quotes. Preserve parsed behavior, literal values, prose, generated files, template/JSON syntax,
meaningful wrapping and names; add no formatter dependency, hook or delivery prerequisite without authorization.

These are general engineering conventions. They supply no task-specific implementation approval or exception.
Use optional profile discovery for any actually applicable scoped decisions; a past task's authority does not
become a rule or authorization for another task.

## Implementation principles

### Shared ownership, universal contracts and conflict reuse (2026-10-30)

Reuse existing shared types, runtime definitions, entity bases and implementations at their actual owners. Do not
create a competing local definition of an application-wide concept. Where a subsystem is required to be extensible,
keep its general contract separate from deliberate finite adapters, recipes or supported operations. Adding a
consumer must not require editing duplicate identity lists or schema constraints without a real domain reason.

Before changing shared infrastructure, inspect its actual owners, callers and deliberate exceptions. Explain the
reused owner and the scope of any remaining finite set. Matching labels, forwarding wrappers and relocated copies
do not establish shared adoption. For persistence work, keep historical migration definitions independent of live
implementation owners while preserving the intended upgrade and bootstrap contracts.

Where conflict handling is required, reuse the application's applicable comparison and recovery owners. Define
the compared state, authorization order, failure, atomicity and deliberate resubmission behavior. Distinguish
current-value comparisons from historical revisions. Locks and passing persistence tests do not alone establish
conflict rejection, and a general implementation request does not authorize a new protocol or persistence coupling.

Apply the approval procedure to any changed responsibility or consequence outside actual authorization. Review
the concrete reuse, extension path and required-but-unimplemented behavior. A plan, phase label or passing check
does not establish authority or completion. Task-specific requirements and decision history belong in the
corresponding optional profile, never in these global rules.

### Existing engineering principles

- Human readability, DRY, separation of concerns, a single source of truth and information hiding are acceptance
  criteria. Follow neighboring patterns; reuse an existing controller, service or middleware whose responsibility
  fits. Do not add forwarding modules or duplicate business rules for another frontend.
- Controllers coordinate request admission, feature operations and responses. Feature modules own shared business
  implementation, including business checks and errors. Services are pure DBAL: queries, locks, transactions and
  persistence. Services must not throw `APIError`, `ExpectedError`, `ApiProblem` or request/UI-specific errors.
  Invoke the feature operation inside a service-managed transaction when its decision depends on locked data;
  keep the check under the lock and outside the DBAL owner. The maintainer explicitly clarified this ownership on
  2026-10-28, superseding the earlier controller-owned-business wording. Adopt shared implementations at all matching
  live callers; moving duplicate implementations or adding forwarding facades does not satisfy this boundary.
- Enforce authentication, authorization, validation and ownership on the server. UI visibility is not a security
  boundary. Page admission, method grants and private projections remain distinct; reusable controls never grant
  authority. Captured actors, CSRF/context checks and lock-time authorization protect versioned commands.
- Keep rendered controls, feature-owned drafts and submitted values consistent. For every reused or restored
  component ask whether its current use-case requires the value to remain. Preserve intentional unsaved input;
  clear values which the admitted route, actor or completed operation has released. Browser caching, autofill and
  DOM reuse must not leave an old value visible while requests silently omit or overwrite it. Review text, select,
  checkbox and file controls with their actual ownership and lifecycle, rather than applying a blanket reset.
- Treat a committed operation as final within the [authorized operation scope](#scope-of-separately-authorized-work).
  For new or deliberately changed business behavior, complete fallible admission, business checks, dependent
  persistence and result preparation before its commit. A later mutable-context check or session write must not reject
  an already committed creation and leave unintended records. Required identity/session changes share that operation's
  transaction; delivery failure remains distinct from business rejection. Network uncertainty is not rollback
  evidence and must never cause automatic replay or speculative deletion.
- Put shared type-only contracts in `.d.ts` files under `src/types/`; executable code belongs in `.ts`, and private
  implementation details stay in their owning module. Preserve strict TypeScript and neighboring interface/type style.
- Prefer descriptive named helpers and straightforward control flow over excessive or nested anonymous functions.
  Short readable callbacks are appropriate. Preserve existing formatting and purposeful empty lines between steps;
  avoid unrelated formatting changes.
- Comment nontrivial behavior generously: explain intent, data flow, constraints, concurrency and authorization.
  Every complex method requires method-level JSDoc describing its contract **and internal code comments explaining
  its meaningful steps**. JSDoc does not satisfy the internal-comment requirement. Keep comments accurate and current;
  explain input selection, checks, transformations, persistence, side effects and recovery without restating obvious
  syntax. Templates/components explain their inputs, rendered data, conditions, shared/personal state and
  DOM lifecycle hooks in the established comment style. Do not substitute comments for clear code.
- Pass optional feature/page state through explicit component inputs and the owning renderer's data contract. `res.locals` remains the
  established common request-infrastructure channel. Keep labels, field names, routes, parsing and user Help aligned.
- Keep archival, personal visibility, permanent deletion and file retention separate. Archive/restore must not delete
  records or files. Permanent deletion remains the simple operation in its existing feature service.
- Do not hand-edit or commit generated or ignored outputs; regenerate using repository scripts when needed. Never
  commit credentials, local environment files, uploads, reports or other ignored runtime state.

### Declaration placement clarification (2026-11-05)

The maintainer's explicit no-exception requirement covers declaration-only aliases, interfaces and structural,
mapped, callable, constructor, tuple and finite-vocabulary contracts throughout authored application, test and tooling code,
including pre-existing code. Place them
in appropriate `.d.ts` owners under `src/types/`. Preserve private semantic ownership and feature, server, browser
and test boundaries; moving a declaration does not make it a shared API. Executable classes, enums, constants and
functions remain with their runtime owners. Contract references, primitive annotations and generic parameters
remain at their use sites. This clarification extends the earlier shared-contract wording above; the user's
explicit direction supplies its authority, not the checker or the completed relocation.
Selecting keys or narrowing an existing named contract remains a reference composition. An inline finite choice
definition is a contract; placing it inside a generic wrapper does not change its actual ownership.

## Test selection and evidence

Use the cheapest stable layer that protects observable behavior; add another layer only when the risk crosses its
boundary. Do not require every feature to have unit, frontend, integration and E2E coverage.

| Layer | Required boundary |
|---|---|
| `tests/unit/` | Isolated production logic without database, HTTP application, external service or real browser. |
| `tests/frontend/` | Client helpers/DOM behavior under Vitest, or isolated real-browser client behavior under the client Playwright runner. |
| `tests/integration/` | Real TypeORM persistence, relationships, transactions or selected controller orchestration on the guarded disposable schema; genuine integration of production server components may be database-free when persistence is outside the tested boundary. |
| `tests/e2e/` | A critical built workflow requiring routes, middleware, sessions, rendering and persistence together. |

The maintainer's explicit 2026-10-13 decision reaffirms that **every E2E test exercises the built application against
a fully prepared database through its integrated backend**: this is a system test with the production application
setup. An incidentally running server/database does not turn a substituted document or fully intercepted client
fixture into E2E coverage. Isolated built-browser checks belong only to the client-test layer. Source-development
server workflows remain integration evidence and must not be labeled built-application E2E. Preserve the original
full-workflow boundary rather than broadening it to accommodate an incorrectly classified test.

Integration tests combine actual production components at the boundary they claim to exercise. When persistence
is outside that boundary, use the appropriate database-free runner without initializing a schema the test never
accesses. A mocked HTTP response alone does not establish integration of the server components it replaces.
Database-backed integration retains real ORM metadata and its guarded schema; unit/client limits and the
built-application E2E requirement remain unchanged. Exact fixture approvals and their history belong in the
corresponding scoped profile.

Test production behavior, not test-only helpers or private implementation details. Persistence tests use real ORM
metadata and the disposable database rather than repository/core-service mocks. A narrow replacement at a true
external side-effect boundary is acceptable when the production workflow remains intact.

Read the testing guide before destructive database-backed suites. Use exact package scripts and inspect their
implementation rather than assuming they build assets, provide credentials or prepare a database. Run focused checks
first, then broaden only as justified. Report changes, executed checks, findings and unavailable prerequisites;
never claim an unrun check passed. Documentation reports remain optional and advisory under their policy.

<a id="batched-verification-and-a-shared-hard-deadline-2026-11-06"></a>
### Broad verification, relative allowances and focused repair (2026-11-07)

**Superseding maintainer amendment (2026-11-07):** the maintainer explicitly rejects fixed absolute UTC
deadlines, interruption of active runs for agent time allowances, and charging ordinary work or one-test repair
cycles to broad verification. This replaces the earlier timing rules quoted below, including their first-check
start, interactive cutoff, final stop/cancellation instructions and extension procedure. Preserve old reports and
violations as history; this approval governs the new policy prospectively and does not retrospectively accept them.

**Verification means broad suite execution.** A full application suite, a multi-case feature/package selection,
or a declared batch of such suites enters this phase. Calling a multi-case run "focused" does not exclude it.
Ordinary investigation, implementation, review, diagnostics, typechecks and genuine one-test fixing cycles are
outside the broad verification allowance. They still follow authorization, engineering and truthful-reporting rules.

Use one root-held run identity and a relative allowance for the authorized broad phase. The default is ten minutes
of actual broad execution, shared by root and delegates. Start it only when the first actual broad command starts,
not when the request arrives, a plan is written/admitted, or preparation begins. Record actual start evidence and
elapsed broad execution; exclude ordinary work and gaps between completed runs. Preserve consumed execution across
agents, source edits, batches, handoffs and context restoration. Parallel broad execution shares its actual elapsed
wall time rather than manufacturing independent allowances. A specifically approved new continuation may authorize
a prospective relative phase; record that actual approval and retain the previous completed run as history.

**The allowance controls starting another broad loop; it never kills an active run.** Once admitted, the entire
declared batch and its planned child phases may complete even when their duration exceeds the allowance or an
estimate. Continue result collection and resource cleanup. Do not install an absolute stop or an outer agent timer
that cancels a running test process, truncates its report, or prevents its already planned independent child phases.
A prepared plan has no running clock and must not be rejected because it is old. Observed timestamps are evidence,
not future deadlines. Any relative duration starts only at the actual start of the phase it describes.

Before broad execution:

1. Inspect selected commands and real fixture/database preparation, cold imports/builds, child phases, reporting
   and cleanup. Use source and comparable existing reports to record realistic estimates, uncertainty and margin;
   do not run a large suite merely to discover its duration. Estimates describe workload, not cancellation limits.
2. Batch related changes, use cheap checks and focused repairs first, and freeze implementation for the admitted
   broad batch. Record exact commands, dependencies, permitted concurrency, owned resources and cleanup estimates.
   Avoid a broad run after each small fix. Reuse passing evidence for unchanged behavior.
3. Admit the plan before starting its first broad command. The actual controller must check admission success,
   capture the real broad start and enforce the declared command scope and ownership. Tool yield/response intervals
   do not terminate execution. Do not append new commands to an active plan or relabel repeated suites as one batch.
4. On completion, record actual outcomes and elapsed broad execution. If the relative allowance is consumed,
   stop launching new broad batches and present any needed broad-loop extension in the final answer under the
   existing approval rules. Identify remaining commands, their purpose and added relative allowance; do not propose
   fixed UTC stops. This does not prevent ordinary authorized work, focused repair, reporting or necessary cleanup.

**Focused repair has its own per-test limit.** A focused attempt selects one exact framework test case and runs it
to investigate or verify its correction. At most three actual focused repair invocations are allowed per test for
the task. Root and delegates retain one actual attempt ledger across edits, engine/fixture selections, handoffs and
continuations; record the relevant test/fixture identity precisely. Broad baseline observations are evidence but
do not consume focused tries. Do not enable automatic retries or reset counts after a source edit. After the third
focused invocation, stop new attempts for that test and report the remaining issue or request the required specific
authorization. Already running work still finishes. A passing unaffected case needs no routine repeat.

Existing framework case/hook budgets are separate behavioral limits. Never widen them, skip or weaken assertions,
or optimize application behavior merely to fit an agent allowance. A genuine framework failure retains its real
verdict. An interrupted controller or missing report means no verdict; inspect existing output and owned writers
before dependent work. Never delete resources under unconfirmed live writers. Actual user cancellation and genuine
process/resource failures retain their own explicit handling; an agent allowance or estimate alone is no reason
to interrupt a running command.

The development checker's broad admission uses schema 3 with relative allowance/consumption, actual phase state,
workload estimates and exact commands. Earlier absolute-deadline schemas are historical and cannot admit new work.
Its separate focused-test mode checks a declared single-test attempt against the three-try limit without starting
a broad clock. These read-only checks cannot authenticate approval, source identity, elapsed execution, selected-case
scope or historical attempts, and launch/cancel no process. Root and delegates own actual controller adoption,
attempt accounting, process ownership, result collection and cleanup.

<details>
<summary>Superseded timing decisions: historical text, no longer operative</summary>

> ### Batched verification and a shared hard deadline (2026-11-06)
>
> **Maintainer correction (2026-11-07):** the earlier ten-minute limit included all test execution and caused a
> 30-second controller timeout to end a useful verification attempt without a verdict. That interpretation is
> superseded. The purpose is to stop repeated investigation/fix/full-suite loops, while allowing necessary,
> investigated long-running verification to complete. This rule applies to every agent and resumed task.
>
> Use one shared run identity and two explicit bounds. The default **interactive allowance is ten minutes** for
> verification planning, investigation, edits, review and repeated focused work after entering verification.
> Start it no later than the first task-owned executable check, including diagnostics, typechecks and build checks.
> Root and delegates share the same consumed allowance; another agent, parallel branch, phase name, turn, batch,
> handoff or compaction cannot reset it. Divide oversized implementation into reviewable packages before this phase.
>
> A separately planned **final execution window** may be longer than ten minutes when the actual workload needs it.
> A naturally long test suite is not, by itself, a reason to request another approval or interrupt it. Before starting:
>
> 1. Investigate the selected commands and their real work: fixture/database preparation, cold startup, child-process
>    count, reporting and cleanup. Use existing comparable reports and source evidence; do not run another large
>    suite merely to discover its duration. Record estimates, uncertainty and a reasonable margin.
> 2. Batch related implementation/fixes and use the cheapest relevant checks first. Select affected integration
>    boundaries only when the risk requires them. Freeze implementation before the one final in-depth/broad batch.
> 3. Record the exact final commands, dependencies, allowed concurrency, duration evidence, per-command estimates
>    and margins, absolute execution stop and cleanup allowance. The controller must cover the complete planned
>    workload, including setup and result collection. A small arbitrary outer timeout must not truncate it.
>    Tool response/yield intervals are not execution deadlines.
> 4. Admit that final batch while interactive allowance remains. Once it starts, every agent waits or monitors its
>    declared progress; no implementation, review, hidden follow-on checks or parallel work may be excluded as
>    passive waiting. Charge any such work to the shared interactive allowance. Preserve the original start and
>    actual passive-execution interval rather than inventing a fresh clock afterward.
>
> Use one justified final batch at the end, not a large-suite run after every small fix. “One batch” means its
> recorded commands and child phases; it cannot conceal retries, new suites or repeated full runs. Reuse passing
> evidence for unchanged behavior and invalidate only affected evidence with its actual source/scope stated.
> Never disable, skip, weaken or relabel tests, or alter application/test-case budgets to satisfy an agent deadline.
> Verification time limits grant no permission-performance optimization authority.
>
> A controller timeout, unavailable report or interrupted process means **no verdict**, not an assertion failure.
> Investigate the existing output and controller/setup boundary before deciding whether a test failed or what
> needs repair. Do not retry automatically. Already-planned independent commands may continue within their original
> execution window after ownership/cleanup is proved; stop dependent commands when their prerequisites failed.
> Do not discard an entire useful batch merely because one orchestration step timed out. No command may overlap
> unconfirmed writers, and none may start after its admitted execution deadline.
>
> Before the final freeze, collect related failures and use only the remaining shared interactive allowance for
> one bounded focused repair/check batch. After an actual final-run failure, use existing reports and reserved time
> for source-only triage, then report the result; do not automatically reopen implementation or launch another test
> cycle. Any necessary follow-up repairs/checks need a bounded plan and approval when the recorded allowance or
> scope is exhausted. Passive final execution creates no fresh interactive allowance and never authorizes another
> automatic broad run. Preserve its actual interval and the previous consumed time in the closeout.
>
> The development checker's `--verification-plan` admission validates the declared shared clock, workload estimates
> and execution bounds. A long final window requires investigation evidence and frozen implementation; an expired
> planning window cannot authorize a new final batch. Existing closed plans stay closed. A tool report cannot
> authenticate approval/history, prove an estimate correct, supervise unrelated commands or replace actual process
> ownership. Root and every delegate remain responsible for real admission, progress, cancellation and cleanup.
>
> At the admitted execution stop, launch nothing further. Cancel owned overdue work safely, report interruption
> truthfully, and allow at most **two minutes solely for cancellation and cleanup**. Preserve resources if writer
> termination is unproved; report their ownership instead of deleting beneath live writers or waiting indefinitely.
> Report promptly after the legitimate long run finishes; the expired planning clock must not prevent reporting
> its result or performing its bounded cleanup.
>
> An extension is needed for additional investigation, repairs, retries or a changed/repeated final batch beyond
> these recorded allowances, not merely to wait for the first properly planned long run. Explicit maintainer
> approval must identify this run, the remaining commands/purpose, added allowance and absolute stop/cleanup bound.
> Present the complete request in the final answer under the existing question/change-explanation rules. Preserve
> old clocks, reports and actual approval provenance; the extension grants no standing exception to another run.

</details>
## Database and migration safety

A persistent schema change requires the matching entity change and a reviewed migration for existing installations.
Use settings-aware wrappers and the database guide; verify the effective target before every schema-changing command.
Never synchronize, drop or reset production, staging, shared development data or a database not explicitly disposable.
Database-backed tests use dedicated schemas and credentials with no privileges outside those schemas.

## Agent enforcement

Every agent, including subagents, applies this policy and the documentation policy at task start and throughout the
change. The delegating agent supplies current authorizations, file ownership, protected boundaries and unresolved
decisions. Each agent reports violations or conflicts immediately and completes unaffected authorized work while
required approval remains pending. The final review checks actual production adoption, behavior preservation,
policy compliance and truthful evidence; a passing helper test or a comment alone does not establish acceptance.

Use the following task procedure; a repeated statement that policies were followed is not evidence:

1. Obtain current task context through the documentation policy's shared bootstrap and read both policies and affected
   applicable canonical references and other available governing inputs before editing. Refresh selected profile
   identities on continuation or scope changes.
   Inspect the working tree and identify the exact task-owned files, existing user
   changes, active profile scope, existing behavior and approval boundaries. Trace current implemented owners and
   explicit approved requirements; identify any proposed change in reads, writes, authority or lifecycle before editing.
2. Resolve conflicts directly before dependent edits. Pass the resolved decision, file ownership, applied profile,
   remaining conflicts and required approval-request format to every subagent; require its policy acknowledgement
   and review its actual changes. Keep general defects outside the authorized scope and follow the
   [separate-work boundary](#scope-of-separately-authorized-work) before expanding the task. The root agent and an
   independent nonauthor review each approval request under the required change explanation before presentation.
   Check its plain-language journey, concrete before/after change, existing owners and actual shared adoption against
   the source, including conflict-resolving clarification questions. Reject and rewrite unclear, lengthy or quotation-based requests before asking. No missing substantive
   explanation can be supplied by a documentation file.
3. Review every touched nontrivial operation for a purposeful contract, separate in-code explanations of its steps,
   logical spacing and readable control flow. Comment presence alone does not satisfy this review. Preserve existing
   module ownership and neighboring style; do not apply a blanket formatter or refactor unrelated functions.
4. Run `npm run check:development` for measurable engineering rules and `git diff --check` for whitespace. The checker
   inspects worktree changes and separately changed index blobs against HEAD, so restored worktree content cannot
   conceal a staged violation. In a dirty shared workspace use repeated `--file src/...` arguments
   for the complete task-owned readability scope and disclose that list; declaration, DBAL dependency and
   session-ownership checks still cover the full authored inventory. Never exclude a task-owned file just to make
   the result clean.
5. Inspect the advisory documentation/classification report and resolve task-created location violations. Preserve
   its nonblocking delivery policy. Run the appropriate production checks, then obtain an independent review of
   approval provenance, semantic boundaries, readability and behavior preservation where the task changes those risks.
   Apply the [substantive independent-review procedure](#substantive-independent-review-2026-10-30) below;
   a general PASS or an author's account of their own review does not satisfy it.
6. Report actual findings, evidence, scope and limitations. Review the actual final answer for all outstanding
   questions and complete approval explanations under the question presentation rule. Resolve violations in owned
   changes or seek a direct decision there; do not declare an incomplete review or a skipped check successful.

Ordinary enforcement, source review, diagnostics and focused repair follow the amended phase boundaries above.
Broad-suite repetition remains bounded; no expired broad allowance prevents required review or truthful closeout.

### Substantive independent review (2026-10-30)

For substantive design, persistence, authorization or shared-owner changes, use the following observable review
procedure. A reviewer must not have authored the implementation or proposed decision being independently reviewed.
A proposal author cannot independently review their own approval request; editing a policy or review record does
not certify the underlying design. Root review remains a separate responsibility and cannot supply a missing
nonauthor review merely by repeating its conclusion.

1. **Reconstruct requirements and authority first.** The nonauthor reads the request, applicable policies, current
   production owners and other available governing inputs relevant to the scope. Record the expected contract and
   unresolved authority before evaluating the author's rationale or proposed dispositions. Disclose prior exposure to that
   rationale; it cannot replace independent reconstruction. Trace amendments and their actual scope instead of
   treating assistant-authored plans, historical PASS reports, hashes or tests as approval.
2. **Account for the complete substantive delta.** Record material findings at an existing authorized task owner
   when present, or in the task conversation otherwise, following the Documentation Policy. Do not require or create
   a task document merely to perform this review. Each material proposed or already implemented choice records
   its requirement/source anchors, actual approval or explicit unknown, current and proposed owners/behavior,
   evidence, alternatives, risk and disposition. Inspect complete changed/new source, including untracked files
   and separately staged changes, plus affected production owners and callers; author-selected snippets and tests
   are insufficient. For persistence, trace IDs, attribution, tracking, keys/uniqueness, physical types/nullability,
   foreign-key actions, lifetimes and transaction/lock order. Compare actual migration SQL and ORM/database
   metadata using authorized evidence, not TypeScript navigation annotations or schema synchronization alone.
   Do not imply an installed database was inspected when only source or disposable fixtures were available.
3. **Try to disprove the implementation.** Trace actual shared adoption, information boundaries and lifecycle
   behavior. Exercise relevant adverse cases and challenge a plausible alternative, such as extending the existing
   owner instead of introducing a new one. For a universal subsystem, examine an actual case outside its current
   consumer set; initial-host tests cannot establish universality. Record source-supported findings, accepted
   limits and reasons for finding no defect in an examined boundary. No arbitrary case quota, label or overall
   PASS substitutes for those observations. Existing test-selection and database-safety rules still apply.
4. **Assess maintenance consequences.** For a substantial design, compare its expected extension, upgrades and
   operation over its expected maintenance period: ownership/DRY, identity and migration compatibility, query/index
   behavior, concurrency, deletion/retention and recovery as relevant. Separate observed evidence from assumptions and
   unknown installed distributions. Retain sound existing choices and identify required correction versus optional
   improvement; future-risk language supplies no approval for a preferred redesign.
5. **Reconcile before acceptance.** The nonauthor reports concrete findings with source evidence, what was not
   reviewed, unrun checks and the boundaries where work must stop. Root checks the actual source and each material
   finding against the recorded requirements and review evidence. Resolve it through an authorized fix or an explicit
   individual decision before declaring the affected work complete; a tracker disposition cannot grant authority. Preserve valid exclusions
   and deferrals at their actual scope, and continue independent authorized work while a decision is pending.
6. **Invalidate missed acceptance.** A newly discovered material omission or unauthorized deviation invalidates
   the affected earlier review acceptance. After correction or the actual decision, obtain a fresh nonauthor
   review of that responsibility and its callers using current evidence. Renaming a report, changing metadata or
   carrying forward the old PASS is insufficient. An agent who authors the correction cannot serve as its
   independent nonauthor reviewer.

Review records state their actual subject and limits; they do not promise future agent obedience. Existing
engineering checks, typechecks, tests and context receipts support this procedure but cannot prove its semantic
work occurred or establish approval. This amendment creates no new automated checker, documentation delivery gate,
CI prerequisite or operator rehearsal, and grants no authority to mutate a database for review. The Documentation
Policy continues to own evidence locations and its nonblocking reporting rules.

[`development-check.json`](development-check.json) owns the machine-readable boundary inventory and human-review
criteria; [`check-development-policy.mjs`](../../scripts/check-development-policy.mjs) evaluates it. The checker fails
on non-declaration contracts, request-owned DBAL dependencies, unexplained nontrivial touched operations and nested
complex anonymous operations. Its control-flow coverage is a review heuristic, not a new numeric style limit.
It parses actual TypeScript (including getters/setters) and Vue script blocks without executing application code.
The complete authored worktree declaration/DBAL/session inventory remains global; separately changed staged sources are
also checked. It does not certify unchanged legacy index content or infer that a syntax-clean method has meaningful
JSDoc and internal explanations. Those remain required by the canonical development guide and human review.
Synthetic CLI regressions run
through `npm run test:development-policy`.

Automated syntax checks cannot establish comment quality, DRY, business semantics or actual maintainer approval.
Those require the explicit review above. The standalone engineering command has no lifecycle hook or CI/deployment
integration; adding a delivery gate, especially one involving documentation, requires resolution of the existing
nonblocking policy first. No claim that future agents cannot bypass instructions is supported by this tooling.

Configured syntax checks recognize only their declared patterns and scopes. An existing allowlisted owner records
an established boundary; it grants no approval for new callers or effects. Aliases and indirect mutation still
require semantic review. Review a false match against its actual runtime responsibility rather than inventing an
exception merely to hide the finding.
