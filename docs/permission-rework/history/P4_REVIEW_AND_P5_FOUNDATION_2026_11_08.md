# Critical P4 review and staged P5 work — 8 November 2026
<!--
documentation-metadata
audience: permission maintainers; agents continuing read adoption
owner: permission rework maintainers
status: historical
last-verified: 2026-11-08
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: independent requirements-first P4 audit, conformance repairs and limited staged P5 source adapters; actual execution recorded below
source-anchors: docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md; src/backend/modules/event/linkage.ts; src/backend/modules/permissions/evaluator.ts; src/backend/modules/permissions/reading.ts; src/backend/modules/permissions/information.ts; src/backend/modules/lists/reading.ts; src/backend/modules/activity/reading.ts; tests/integration/permission-association.spec.ts; tests/integration/permission-reading.spec.ts; tests/integration/permission-information.spec.ts
next-review: remaining-P5-adoption-and-prerequisite-implementation
-->

## Independent review and corrections

The maintainer requested independent critical review, repair of findings and planned P5 implementation. A fresh
nonauthor reconstructed the policies, P4 requirements and authority before reading earlier review rationale,
then inspected the complete guarded source, types, source/query DBALs, callers and tests. Root separately traced
and reconciled the findings. The deliberate IH07/CN01 connection exception remains unchanged.

Three privacy defects invalidated the earlier P4 association/selection acceptance:

- A matching association no-op skipped connection authorization; success versus denial could confirm a guessed
  current Event or unlinked state. Source-action no-ops now require current connection Read and Manage.
- A matching optional selection generated no changed pairs and vacuously passed permission checks. Optional
  operations now require AD before set or association-presence diagnostics; changed pairs retain exact D01-M.
- Optional per-pair editors were intentionally allowed without connection Read but received the Event UUID in
  responses and its guessable comparison hash. Optional responses now contain only `changed`; both private token
  fields use the existing configured-secret, field/resource/actor HMAC before the unchanged comparison envelope.

A private operation discriminator keeps optional-only editing independent of connection management and rejects
any accidental relationship change in that path. It is chosen by feature entries, never request data. The actual
regression covers linked/unlinked equal and wrong guesses, empty and nonempty sets, combined no-ops, unchanged
source/selection records, and legitimate optional editors' response/token privacy. Current-value set comparisons,
R7 locking, atomic rollback and the specific-recipient/mandatory connection rules remain.

The manager-bound evaluator accepted a full inspection request without detaching/loading its `localPolicy`.
Current callers only needed authority. Its declaration now explicitly omits that field and captures only authority
scalars; full private inspection remains with the existing detailed API. No new evaluator or token engine follows.

The staged P5 read adapter initially discarded the snapshot's actual stored Root key after logical UUID admission.
It now passes that physical spelling to downstream prepared source readers. A retained-text uppercase witness
compares independently queried storage with callback context and the real Packing source read; no DDL or stored-ID
conversion is performed. The nonauthor reviewed these corrections and their complete regression oracles afresh.

## Staged P5 implementation and limits

`permissions/reading.ts` captures admitted Session identity before waiting, rechecks actual Profile control on one
fresh snapshot, distinguishes missing/denied/unavailable sources, and invokes real source callbacks only after
ordinary Read. Anonymous Everyone Read is supported without restoring Profile/registrant shortcuts. Child ordinary
reading does not require parent ordinary Read; malformed parent evidence still fails closed. The known-attachment
adapter additionally requires Event Read, actual `event.attachments.read`, matching relationship and child Read.
It is not a collection filter or a substitute for SQL authorization before counts/pagination.

The actual Packing/Drivers source adapters load on that same manager and project descriptions and local roster
identities before returning data. INFO01 counts distinct omitted Profiles only within the actual roster; own and
verified Drivers counterpart rows come first. Hidden IDs/names/contacts and private parent identity are absent.
Occupancy and open/empty calculations use complete assignments; Packing Everyone exclusions remain source-owned.
The Activity text adapter does not even load denied shared text; identities, titles, values and counts are absent.
The existing text DBAL gained only an optional manager, retaining its ordinary query/order at existing callers.

The expanded source foundation also implements actual SQL overview eligibility followed by normalized Read before
matching, counts, representative grouping and pagination. Denied descriptions never influence a match or page.
Direct groups/personal headers and participation are eligibility only. Readable children survive private parents;
parent navigation/counts retain actual stored keys and compare UUID values. A separate bounded title-only Event
connection chooser checks both connection Uses before matching/LIMIT; ordinary Read is deliberately independent,
and denied descriptions/calendar facts never influence its ordering or search. P7 still owns full picker UX/cursors.

Event ordinary facts use complete canonical capacity, verified own registration and separately protected roster
totals; attendance, contacts and dietary families have independent contextual names/outputs. Activity now reuses
the unchanged canonical participant/workload accumulation from its existing controller; complete private settings,
overrides, assignments and registrations precede PV02 projection. Event-only workload requires both plan participant
Read and Event participant identity authority; attendance alone adds nobody. Slot ownership reveals only its slot.
Survey structure is source-read on the same manager, with ballots/answers absent rather than fabricated empty results.
Own invoices/proofs retain actual source ownership/containment and the existing confined file owner. An internal
already-admitted finance-view projector removes all three contact families after same-manager Event source checks;
it supplies no organizer admission or accounting calculation. Target comparisons resolve actual Event/pool keys.

Metadata/description prefill and ordinary page/header adapters use shared current Read, without Profile/registration
bypasses. Authored read schemas and Vue consumers accept omitted protected descriptions, parents, totals, text,
contacts, attendance and roster identities; exact INFO01 notices remain roster-scoped. Fresh review repaired warm
Event date drafts retaining revoked source fields and partial Activity/Event totals appearing complete. Ordinary
admitted refreshes retain genuine drafts. Shared existing PDF and Pug builders now accept protected projections,
omit denied columns/families and hidden-only empty claims, and retain complete occupancy. Legacy callers retain
their established full calculation/rendering path; this is source reuse, not a second authority engine.

**P5 is not complete.** Active HTML/JSON/SSR and file routes still use legacy readers. New source DTOs must be assembled
into actual feature views with the independently guarded P6/P7 action/Access contracts; Survey response ownership,
finance organizer entry and full creation/Duplicate/picker workflows remain with their specific owners. Existing
normalized storage is dormant; P9 retained contributions/assessment and P10 lossless conversion/coherent activation
remain actual dependencies. No fallback, flag, copied grants or waiver was invented. Final delivery review also
corrected the shared overview card's required-description/null substitution: its schema/projector now preserve
undefined omission and admitted null separately. Staged source, real file-transport and SSR composition tests do
not establish live route/view production, mounted interactive hydration or installed-data conformance.

## Verification

Root selected repaired association and new read/information suites on newly owned MariaDB/MySQL containers with
verified schema-only accounts: 18 cases passed on each engine. The admitted continuation passed all 21 expanded
source/discovery integration cases on each engine. Three rendered Vue cases and two actual PDF/Pug cases pass
after two test-fixture repairs: valid emitted edit-token grammar and safe discovery of tables among legitimate
PDF string nodes. Native passing source evidence was reused; no production change followed those fixture failures.

The first focused commands selected no cases because Vitest's name separator differs from its JSON reporter.
Those invocations remain in the ledger; corrected exact-case commands each executed one passing case on attempt
two. No passing sibling was repeated. A third admitted batch passed two real HTTP/file cases on each engine and one
source SSR/bootstrap case. Header bytes reproduce the maintainer's registrant/broad/named inheritance example;
anonymous explicit Read and confinement are exercised. Own proof bytes survive Event Read denial and reject
unrelated registration/recorder/root-owner shortcuts within that retained-own entry. The real Session MemoryStore
seed is a finite fixture, not application-login evidence. Existing transports/source guards are used. SSR exercises
an already-admitted card through the actual projector, source renderer and generated bootstrap codec, with denied
entry, private-field omission, positive/null controls, preserved unknown scope and no self HTTP. It validates
hydration input, not a live normalized overview producer or mounted interactive hydration.

Actual broad execution totals 523,913 ms of the 600,000 ms shared relative allowance; focused invocations have their
separate recorded scope. All declared runs finished naturally. No additional full-workload run was started.

Final test-project typechecking, emitted-sibling inspection, scoped engineering review and whitespace checks pass.
Advisory documentation reporting has no broken links/metadata errors; the changed source fingerprint remains an
unregistered advisory baseline finding. All four newly owned containers and their anonymous volumes were removed
after every writer exited, and their ignored credentials were redacted. Exact native reports, failed observations,
focused ledger and cleanup live in ignored `artifacts/p5-review/`. No whole-suite, built E2E, installed migration
or live normalized HTTP/SSR adoption is claimed.

One sequencing error occurred: the broad batch was launched before root handled a typecheck failure in the new
named infrastructure-error normalizer. The error is static `unknown` object narrowing, not permission behavior.
The declared batch finished naturally, then root corrected it and completed passing test-project typechecking.
Earlier passing P4/P3 results retain their original scopes, not acceptance of the newly found privacy omissions.
