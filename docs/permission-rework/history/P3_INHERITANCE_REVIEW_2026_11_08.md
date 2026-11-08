# P3 inheritance review — 8 November 2026
<!--
documentation-metadata
audience: permission maintainers; agents continuing P3
owner: permission rework maintainers
status: historical
last-verified: 2026-11-08
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: independent and root source review; exact Activity inheritance regression; selective verification recorded below, no live cutover
source-anchors: docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; src/backend/modules/permissions/; src/backend/modules/database/services/PermissionSourceService.ts; src/backend/modules/database/services/PermissionQueryService.ts; tests/integration/permission-query-authorization.spec.ts
next-review: connection-scope-decision-or-later-authorized-adoption
-->

## Requirements and actual behavior

Subsequent maintainer decision, 8 November 2026: R1 is rejected; the IH07/CN01 exception is deliberate and stays.
The maintainer accepts the verified ordinary linked-content distinction and directs planned P4 implementation.
The original unresolved finding below remains the review's history, not a current request to narrow the exception.

The maintainer's exact ordinary Read example agrees with Part I §5/IH05 of the
[concept](../SURVEYOR_PERMISSION_CONCEPT.md#5-event-source-evaluation-without-widening-its-scope).
Resolve the same viewer/capability/responsibility at the Event first, then qualify its winning source.
With accepted Read/Use and no child policies, a registered Profile inherits Event Profile-audience Read;
an equally privileged nonregistrant does not; an unregistered named Read recipient does.
An unrelated named information permission cannot qualify broad Read. Source absence, local Inherit and an
explicit Deny are distinct; a local equivalent explicit decision takes precedence over inheritance.

The added Activity regression tests those outcomes through detailed single/batch evaluation, real SQL selection
and fresh compiled checks, then removes registration and verifies fresh revocation while the named grant survives.
The previous tests used Everyone/Packing or combined named/group cases rather than this exact scenario.
No implementation defect was found in this behavior, so no production permission code was changed.

## Independent challenge and consequences

The nonauthor reviewers reconstructed requirements from the policies, profile, concept and phase contracts before
evaluating implementation rationale. The concept reviewer also inspected the recovered original IH05/IH07 request
and reply; the frozen decision input records their request hash and approval. Earlier IH02's prohibition on a
public Event making its child public is preserved. No evidence permits unregistered broad ordinary Read.

The implementation reviewer inspected the complete evaluator, detailed evaluation, shared resolver, compilation,
source projection, cache and query feature owners, their source/query DBALs, declarations and relevant callers.
Root separately traced registration construction, winner qualification, shared compiled/SQL algebra, cache lifetime,
the new test oracle and active legacy callers. Adverse boundaries examined included named Deny suppressing broad
Allow, equal-origin group Deny, local equivalent overrides, unrelated named pairs, missing/corrupt Event evidence,
anonymous exclusion, two positive mandatory floors and default-limited explanation disclosure. Query predicates
constrain the private relation before description search, counts, grouping and pagination; a caller's OR cannot
escape that relation. Extending the existing resolver was preferable to introducing another interpreter or an
unnecessary production rewrite. No new writer, schema, lock, lifecycle or dependency was introduced.

The concept deliberately retains three qualifications to an absolute participant/personal-row-only rule:

- IH05 allows unregistered selected Event group members and the actual Event owner. Groups enter at group
  specificity and Event ownership at ordinary named specificity; neither creates protected child ownership.
- IH07 permits broad positive Event grants for exactly connection Read/Use and Manage/Use to identified
  nonregistrants; CN01 extends the rule across qualifying supported links. Part II §6 permits actual child title/type,
  Event identity/title/relationship and owner display name, even without child content Read. Titles and owner names
  can be sensitive. No content, description, roster, file, finance or contact access follows. This is an approved
  exception, not accidental general-audience ordinary inheritance. Its conflict with the latest absolute wording
  remains for direct maintainer resolution; no amendment is inferred here.
- Approved ordinary single-resource TTL reuse can temporarily retain registration-derived access until expiry.
  Detailed/batch/SQL/inspection reads are fresh; commands must use fresh evidence. The regression uses fresh inspection
  for immediate revocation and does not claim instantaneous ordinary-cache invalidation.

## Verification and limits

One admitted selective batch executed six unit files, five MariaDB integration files and three MySQL integration
files serially. **203 unit and 84 MariaDB cases passed. MySQL passed 54 cases and failed one fixture assertion.**
The exact new Activity example passed on both engines. The failed trailing-space Group-identity case depended on
PAD SPACE equality, absent from MySQL's actual default NO PAD collation. Its repair establishes the intended common
PAD SPACE column fixture, preserves all rejection assertions and restores/verifies the original physical column
in finally. Independent/root review accepted that cleanup, including restoration after partial DDL failure.
The corrected case passed separately on both engines; the failed broad outcome remains failed, not relabelled.

The broad batch consumed 355,891 ms of the 600,000 ms allowance. Three focused invocations were used for the one
repaired case across engines: the first selected no case because of an anchored-name mismatch (no passing verdict),
the second passed exactly one case on MySQL and the third passed exactly one on MariaDB. No retry was enabled and
no fourth invocation was made. Test typechecking passed after the fixture change. The engineering checker found
zero violations and whitespace checks passed. Advisory documentation reporting found only an unregistered current
source fingerprint, with no broken links or metadata/location errors. No baseline was rewritten to hide it.

Disposable fixtures used MariaDB 10.11.14 and MySQL 8.0.46 in newly owned containers, with verified separate
schema-only accounts; no installed database was inspected or changed. Ignored artifacts under `artifacts/p3-review/`
hold the exact admitted selection, outcomes, ledger and native reports. Controller preparation first refused an
escaped-schema grant spelling, then corrected its comparison; an admission-output format error also stopped before
any test execution. These are setup errors, not failed test verdicts or extra broad runs. The single-case selector
error above is retained as an actual invocation. Passing unchanged cases were reused rather than repeating suites.

No clean complete-workload acceptance is claimed, and the prior four full-run outcomes remain unchanged. P3 stays
dormant: live middleware/controllers still use `permissionEngine.ts`, which activates child-local participant
defaults and does not import Event policy masks. P4–P11 adoption, installed conversion, full P2 migration behavior,
deployment and production query-scale measurements are outside this review. The approved permanent pair allocation,
shared algebra and source-owned facts avoid a second permission vocabulary; five-year installed distributions and
operational scale remain unknown. These observations do not certify later activation.
