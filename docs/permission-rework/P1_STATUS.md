# P1 foundation implementation and verification
<!--
documentation-metadata
audience: permission rework maintainers; AI coding agents
owner: permission rework maintainers
status: current
last-verified: 2026-10-30
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: explicitly resumed P0/P1 correction; implemented static foundation and actual focused verification; independent full handover review
source-anchors: docs/permission-rework/PROFILE.md; docs/permission-rework/HANDOVER_AUDIT.md; src/backend/modules/permissions/catalogue.ts; src/backend/modules/permissions/defaults.ts; src/backend/modules/permissions/presets.ts; src/types/PermissionPolicyTypes.d.ts; src/types/PermissionDraftTypes.d.ts; tests/unit/permission-policy-contracts.spec.ts; tests/factories/permissionPolicyFactory.ts
next-review: next-authorized-phase-or-reviewed-source-change
-->

## Current implementation result — 2026-10-30

The maintainer explicitly resumed P0/P1, directed correction of the existing code against the handover and requested
full independent review afterwards. The corrected static foundation is implemented. P0 source coverage and target
interpretation are complete at their stated baseline/evidence boundary. Later operational adoption is not claimed.

| Owner | Result |
|---|---|
| `catalogue.ts` | 46 static definitions: 18 common, 18 Packing/Drivers/Activity specializations and 10 Event definitions. All common policy identities are valid across four adopted roots; specialized keys remain owner-scoped. |
| `PermissionPolicyTypes.d.ts` | Separate semantic definition and nullable host-operation binding, exact local/effective/source contracts, discriminated current recipient, optional accepted pairs distinct from mandatory inputs. |
| `defaults.ts`, `PermissionDraftTypes.d.ts` | Exact known audience starters, explicitly unselected cells and finite new-association D1 recipe with 70 optional pairs plus two mandatory connection Uses. |
| `presets.ts` | Four exact fixed Use-only tasks and sparse one-policy/one-responsibility bulk changes. The prior implementation already met those rules once shared validity was corrected; no duplicate algorithm was introduced. |
| Unit suite and factory | 76 focused cases covering corrected semantic/host distinctions, immutable metadata, contexts, finite default/preset oracles, inheritance partition/copy isolation, type contracts and sparse identity-bound changes. |

The four untraced independent Event keys—deadline editing, registration-policy editing, dietary-policy management
and finance management—are removed from the selectable catalogue. Their existing guarded business operations and
legacy consumers remain unchanged. Static semantic ownership is represented by the catalogue's explicit owner/
host bindings; source-owned guarded operations remain in their existing modules for later P6 adoption.

A shared right can be valid without a currently adopted host operation. For example, Event Manage own items is
policy-valid and can be inherited by matching identity, while Event gains no invented item CRUD. Module-owned
Activity text/roles/order and own-slot/own-offer coordination never become Event proxies. An absent host binding
is not denial of shared validity or proof that source evaluation has occurred.

## Exact initialization and context boundaries

D1's enabled participant/coordinator direction is implemented by an explicit snapshot of the current 18 common
identities with all four responsibilities selected independently. The two required connection Uses are separated
from the 70 optional pairs, never stored/deselected as optional acceptance. This pure initializer selects sources:
it grants no permission, creates no coordinator role and never imports specialized capabilities or future keys.
Actual winning Event inputs, live recipient qualification, precedence and positive-floor evaluation remain P3.
The fixture applies only to new actual Packing/Drivers/Activity associations; D2 conversion is separate.

Local creation covers every settled current operation starter. Universal common validity does not manufacture a
starter for semantic-only Packing/Drivers export or Activity common self-contribution. Their Use pairs are explicitly
unresolved/omitted while the finite list/plan management inputs remain Inherit. Activity retains its single AR01
operation. Event retains its three known header/connection Use inputs, with other values explicitly partial.
No unknown input is silently relabeled Inherit or borrowed from another resource; existing policies are not reset.

Event attendance/contact/dietary source inspection has no Event-page Read prerequisite. Broad Event information
permissions are not gates on guaranteed own registration facts. General description and Activity shared text retain
their separate permission/context contract. Business prerequisites remain separate from underlying Use in D01-M
and initial-link admission. P1 describes these boundaries; it implements no evaluator or retained-own endpoint.

Fixed manual presets remain whole declared Use sets and refuse partial editable scope; direct bulk transformations
target one local policy and one chosen responsibility, report excluded cells and preserve unrelated values.
Sparse Inherit retains the draft/header identity. No draft/editability list supplies server authority.

## Actual executed checks for the corrected implementation

- `npm run test:quick -- tests/unit/permission-policy-contracts.spec.ts`: 76/76 passed in the database-free project.
  Its normal generation prehook completed: 237 API operations and current locale/entity indexes. Generation did
  not initialize or mutate a database; ignored outputs are not committed.
- `npm run typecheck:tests`: passed after normal generation, including declaration/type assertions. Vitest
  transpilation was not substituted for typechecking.
- `tsc --project tsconfig.server.json --noEmit`: passed.
- P0 authored operation reconciliation: 237 unique IDs, none missing from the caller inventory and no duplicates.
  Five domain contracts account for 190 operations, with two Packing guest operations yielding the 192 scope.
- `npm run check:development`: 432 source files, zero findings; 12 DBAL inventory files, five readability files/
  fourteen nontrivial operations, 155 non-Service runtime ORM boundary files and no separately staged source delta.
  The bounded syntax check does not replace the semantic source review.
- `git diff --check` passed. A separate complete scan covered all 17 untracked task-owned source/test/Markdown
  files: no trailing whitespace, merge markers or missing final newlines. All eleven historical snapshots matched
  their original byte lengths and SHA-256 manifests.
- Advisory documentation: 65 Markdown files, zero broken links/metadata errors/missing npm scripts. Two existing
  advisory categories remain: unregistered current source fingerprint
  `164e5835f0a817e418e0ad0c90701cc127762fdf32744a57da7ce4e0b7815c49` and Architecture's absent subscribers-directory
  reference at line 324. No configuration/baseline was weakened to hide them; documentation stays nonblocking.
- Current authorization/profile scope changes were read and reconciled in the caller-held context receipt. Its
  final source identities are refreshed after final status edits; matching hashes grant no implementation scope.

## Independent semantic review

During implementation, core_review and module_review cross-reviewed each other's nonowned source/contracts.
integration_review remained read-only and reread the full actual concept Parts I/II plus exact decisive evidence,
then independently reviewed all three production modules, both declaration files, the complete unit suite and
factory. Those reviews found no remaining substantive mismatch; the acceptedPairs comment was clarified to
explicitly distinguish optional selection from the mandatory floor.

A separate nonauthor `handover_verification` reviewer was started after the code was implemented and the focused
suite passed. That reviewer read the full actual current concept Parts I/II, source routing, exact historical replies,
all P0 inventories and all seven source/test artifacts. It independently reconciled 237 unique API IDs with no
missing caller rows and all 192 domain IDs with no missing domain rows; it inspected the real 21-bit declaration,
storage entities and source-state preservation/refusal classes. It found no substantive conformance defect.

The reviewer also read the final updated plan/status/audit/dispositions. It confirmed the implemented-versus-later
phase boundary, specialized semantic ownership, exact defaults/unselected coverage and historical provenance.
Its documentary freshness finding about D1 still being called future work in the domain inventory was corrected.
The fresh reviewer closed the full source/document review with no unresolved substantive P0/P1 finding. Root
reconciled its findings against the exact reviewed hashes and actual executed results. integration_review separately
reviewed the final documents and identified one remaining provenance sentence, which root corrected to record
the audit stop followed by explicit P0/P1 resumption. The exact concise final answer was independently reviewed by both reviewers and
root; it accurately reports completion, checks and the later runtime/migration boundary. No new question remains.
No earlier PASS or matching unit expectation is substituted for this full review.

Independent reviewed source identities (SHA-256):

| Artifact | Reviewed SHA-256 |
|---|---|
| catalogue.ts | 76cc69306b818b1739ad22f81f3a1afe3de98af806bfcf030fdabb9a34c61181 |
| defaults.ts | a1c7ac26e08c88a7c3ab44d8c5b405b3754746d7a2d8d2b12051c4332854bbff |
| presets.ts | 146a9116eb2d26fa78efefd5dcb6b2ee7d80f0ab8b4319491f5a660e1faacc3d |
| PermissionPolicyTypes.d.ts | 71d191b2af6fd3b276789b89d60b334e8b458298d605f5f663335b4b39b00d52 |
| PermissionDraftTypes.d.ts | b87dc8bdd06da48f1ea2d28cde5987957ceea351f3ff15534f5640d287db28f9 |
| permission-policy-contracts.spec.ts | e9874f295d322a1c3e0349820bf46e2d2064a51b72bee076282fd4ab558b20c3 |
| permissionPolicyFactory.ts | d887e72eb18a24f6f5a429eea406964f70e05d57ffabfa6f89bca37d34490f35 |

## Historical correction and scope

The prior 50-key prototype and 62-test semantic acceptance were superseded by the handover audit. Preserve their
execution history without reviving their conformance claim. The audit's exact post-audit plan/status survive in
[the completion snapshot manifest](history/P1_COMPLETION_SNAPSHOTS.json); the earlier nine task drafts remain in
[the pre-audit manifest](history/PRE_AUDIT_SNAPSHOTS.json). The [audit](HANDOVER_AUDIT.md) retains exact passages,
mistaken proposals and current corrections without rewriting the supplied handover.

The active mask engine, runtime routes/projections, database entities/migrations, API/UI, dependencies, identity/
Session owner and installed data are unchanged. No notice/interest tracking or Event module proxy exists. A build,
database integration/E2E and migration execution are not run for this pure foundation; their verification belongs
to later authorized adoption. P0/P1 completion is not whole-feature delivery or permission to activate P2+.
