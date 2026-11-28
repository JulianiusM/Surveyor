# Permission resolution and storage
<!--
documentation-metadata
audience: permission maintainers; security reviewers; database maintainers
owner: permission-system maintainers
status: current
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: recovered shared model and storage decisions, with current catalogue, evaluator and persistence owners
source-anchors: src/backend/modules/permissions/catalogue/; src/backend/modules/permissions/evaluation/; src/backend/modules/permissions/reading/; src/backend/modules/database/services/permissions/; docs/PERMISSIONS_REFERENCE.md; docs/features/permissions/history/HISTORY.md
next-review: permission-resolution-storage-or-freshness-amendment
-->

## Finite policy and business facts

The catalogue declares capability identities, applicable resource kinds and supported pairs. A capability describes a finite
operation or information output. Its displayed wording, a business record and a host's enabled operation do not determine its
stored identity. Reuse common definitions for equivalent authority. Keep distinct outputs separate when they disclose different
information or require different checks. A host binds actual operations to applicable pairs and adds its own prerequisites.
[Catalogue](../../../../src/backend/modules/permissions/catalogue/catalogue.ts) · [Original shared model][core]

| Cell responsibility | What Allow means | Responsibility that can change this cell |
|---|---|---|
| Use | Exercise the admitted action or receive the admitted information. | Share |
| Share | Change another subject's Use. | Appoint |
| Appoint | Change another subject's Share. | Pass |
| Pass | Change another subject's Appoint or Pass where selected. | Pass |

The responsibilities are independent and the table records the four defined today. Their management relationships are
catalogue metadata. A nonowner changing any explicit value must hold current Use for the underlying capability and the required
manager responsibility for that cell. Existing inherited authority may qualify. A proposed draft cannot authorize itself.
The actual resource owner has protected authority for applicable pairs. Holding any relationship to the resource, its Event,
or another group member leaves protected owner identity unchanged.

Each cell is Inherit, Allow or Deny. Canonical storage represents Inherit as absence. A complete result with unresolved
authority denies. Missing, inconsistent or unqualified evidence makes the result unavailable. This distinction matters for page
entry, browser recovery, pagination and write refusal. [Original responsibility and resolution rules][core] · [Authority and storage corrections](AMENDMENTS.md)

## One precedence algebra

Resolution evaluates the exact resource and recipient from Everyone through Profile, the actual Guest or full-account branch,
Participant, direct Group and Personal. Each finite decision occupies its defined position. A more specific explicit value wins,
and Deny wins tied conflicts within the same origin and position. Participation comes from live feature-owned facts. Everyone
can qualify a viewer without a controlled Profile. All other subject sources require the actual applicable identity.

For a linked child, first evaluate the Event for the same viewer and supported pair. Only the Event winner enters the child.
Broad winners require the viewer's actual Event registration and enter at Participant. Eligible Group and Personal winners
enter at their corresponding positions. Event-owner authority enters at Personal. At an equivalent position the local explicit
value wins because it is applied after the Event input. Optional acceptance belongs to that association and to the exact pair.
An anonymous viewer receives no Event inheritance. Replacing the association ends its selections. Changes to the catalogue
do not automatically accept new pairs. [Resolution implementation](../../../../src/backend/modules/permissions/evaluation/resolution.ts) · [Event inheritance design][inheritance]

A linked resource accepts two mandatory positive Event Use inputs when applicable, Read Event connections and Manage Event
connections. They are a floor even in the presence of local Deny. Manage operations also require connection Read. An
identified nonregistrant can receive these exact rights from an applicable positive Event grant. The floor gives limited
connection context and does not admit ordinary child content. Each source can stop contributing without changing the saved
local cells. [Retained connection exception][connection]

## Persistence and evaluation

Personal policies are keyed by root and Profile. Fixed-audience policies are keyed by root and audience. Groups retain their
resource home, stable identity, direct members and their own policy. An empty policy remains a real entry until an authorized
whole-entry operation removes it. Exact references and actual owner control determine authority. UUID comparison uses
the shared value semantics, while symbolic capability/responsibility keys and opaque tokens retain exact text.

The original normalized child-cell plan gave way to inline canonical JSON tuples on each policy row and a separate,
writer-produced compiled representation on that same row. Persist the complete canonical payload, encoding identifier and
variable Allow and Deny projections atomically. An empty policy is valid; unavailable or corrupt evidence fails. A policy
write retains its normal row timestamps, without recording a second revision or separate cell timestamps. Group membership,
association acceptance and fixed permission-link pairs remain relational. Keep the required Profile subject, actual FKs and
optional historical attribution in their original lifetimes. [Representation choices][representation] · [Required-field and UTF-8 keys][required]

The catalogue's permanent pair IDs preserve retired allocations and old compiled meanings. Readers ignore retired pairs
when computing active results. The variable vectors give an absent suffix its zero meaning. Adding, retiring or binding a
pair does not renumber existing IDs, silently accept a new pair in a saved selection, or rebuild unchanged policies. The
encoding identifier changes only with physical encoding. Accepting a new physical format requires a separate design decision.
Acceptance and link keys preserve exact variable binary UTF-8 with their approved logical identifier limits. A symbol's
spelling supplies no permission by itself. [Catalogue and representation correction][representation] · [Storage owner](../../../../src/backend/modules/database/services/permissions/PermissionStorageService.ts)

Detailed evaluation, prepared masks and relational query expressions consume the same ordering rules. Relational selection
applies eligibility and information permissions before search, grouping and pagination, then rechecks selected results on
the authoritative read. Writers validate and compile each affected policy once under its command manager. Readers resolve
prepared evidence and do not compile or repair persisted state. SQL services select facts, and the feature owns authorization
and approved projection. [Runtime and query design][storage] · [Permission read and query owners](../../../../src/backend/modules/permissions/reading/)

## Freshness, admission and writes

An ordinary eligible complete single-resource result may live in the bounded RAM cache for its configured TTL measured from
successful return. The hit uses the same captured resource, exact actor/account kind and context, and keeps the original age.
Cache keys and the loader use the same detached inputs. One cached result represents a coherent committed snapshot. Capacity
refusal and invalid or incomplete facts never become cached Deny. Equal pending keys can coalesce within bounded admission.
The cleanup job reclaims RAM. Writers leave cache entries to their bounded expiry. [Explicit cache and admission choices][cache]

Ordinary cache-miss admission defaults to eight closed batches of up to 128 compatible misses each and a queue
of 4,096 logically counted waiting misses. A compatible batch shares the captured Profile, account kind and context.
The default maximum wait is two seconds, with the earliest member's deadline governing the batch. Validate and
prepare each key independently. Invalid evidence for one key leaves other keys eligible, and infrastructure failures
propagate without an automatic retry. Cache a complete successful result after its snapshot commits.

Command admission, protected inspections, detail explanations, assessments, credential checks, and batch/collection reads use
fresh evidence in their assigned scopes. A current-value comparison under existing locks protects only the agreed scope,
including responsibility blocks, complete membership/selection sets, submitted link metadata or link-selected Personal cells.
Changes merge only authorized deltas, preserve untouched values and stage dependent records atomically. Normal conflicting
or unauthorized edits refuse the submission and return through existing draft reconciliation. Retrying an uncertain browser
write requires a fresh authorized read. [Comparison and identity coordination][coordination] · [Workflow design](WORKFLOWS.md)

For operations that need Profile-reference locks, discover the complete admitted reference set before locking and
enter a fresh transaction. Use the applicable Session stage, numeric User ID order, UUID Guest ID order, then
current Profile revalidation and the existing Event and resource locks on one manager. Refuse unplanned owner
movement and attempts to add this coordination after the manager already holds the resource lock. Creator evidence
without an actual Profile foreign key stays outside these reference locks. [Identity and lock order][coordination]

[core]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L61-L147
[inheritance]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L148-L182
[connection]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1374-L1399
[representation]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1486-L1510
[required]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1419-L1442
[storage]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md#L276-L346
[cache]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1467-L1485
[coordination]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1511-L1545
