# Surveyor shared permission system — consolidated recovered concept
<!--
documentation-metadata
audience: permission maintainers; implementation agents; concept reviewers
owner: permission rework maintainers
status: current
last-verified: 2026-11-06
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: approved C-series sparse-pair byte storage and UUID boundaries reconciled; no runtime or full MySQL acceptance inferred
source-anchors: docs/permission-rework/concept-input/SURVEYOR_PERMISSION_CONCEPT_2026_10_27.txt; docs/permission-rework/concept-input/DECISIONS_2026_10_27.json; docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md; docs/permission-rework/AUTHORIZATION.md; docs/permission-rework/PROFILE.md; docs/permission-rework/FUTURE_PHASE_CONTRACTS.md
next-review: approved-foundation-implementation-or-new-maintainer-direction
-->

27 October 2026 · Europe/Berlin · documentary recovery of the available evidence

## Status and authority

**Approved amendment, 6 November 2026 (C1–C12, C9b/C10b):** the maintainer explicitly approves the fourteen
individually explained repairs in the preceding final answer, under the
[exact authorization](AUTHORIZATION.md#operative-amendment-c-series-repair-approval--2026-11-06). Sparse acceptance
and link capability/responsibility keys use variable binary UTF-8 bytes while retaining their exact logical strings
and existing 96/24 Unicode-character limits. The existing storage codec owns strict byte packing/unpacking and ORM
mappings; raw projections use that same codec. No trimming, case folding, replacement-character decoding, role
count ceiling or competing representation is introduced. Schema byte bounds are the existing limits multiplied by
the maximum four UTF-8 bytes per Unicode code point; this does not change the logical identifier vocabulary.

This storage choice is independent of canonical policy tuples and writer-produced variable compiled vectors.
Catalogue additions/retirement do not recompile or rewrite unchanged policies, and reads never compile/store.
MySQL is mandatory. Do not introduce database-specific workarounds, version/engine settings control or forced row
format/page-size prerequisites. Preserve the established transaction/FK storage contract. Recreate the unpublished
permission migration after model reconciliation, with semantic JSON guards accepting the database's correct actual
representation without engine/version branching. C2 selects actual UUID values at the specified common boundaries,
not a new numeric representation or stored-ID rewrite. The remaining approved workflow/SQL changes retain their
separate scopes; concept reconciliation does not establish source conformance or performance acceptance.

**Maintainer correction, 5 November 2026:** no fixed catalogue capacity, bulk rewrite of existing policies for
catalogue additions, or four-responsibility ceiling is accepted. The original D2 approval concerned persisted
bitmaps, not six SQL words or the subsequent full-catalogue encoding restriction. Those adaptation details are
superseded by the [latest repair amendment](AUTHORIZATION.md#operative-amendment-reject-fixed-limits-and-repair-all-reviewed-findings--2026-11-05)
through the compact, extensible replacement specified below. The four existing responsibilities retain their defined meanings;
this correction does not invent the meaning or delegation relationship of an additional responsibility. Canonical
storage and derived compilation remain independent choices. The retained D1 JSON choice is satisfied by compact
self-contained tuples; no normalization reversal is required. The original fixed-width adaptation remains
historical evidence and does not authorize its rejected limits. This returned model requires independent/root
reconciliation before dependent source edits and makes no implementation-conformance claim.

This is the current repository adaptation of the existing consolidated handover concept. It combines the detailed shared core with the finite module, default, migration and integration contracts. The [concept-input manifest](concept-input/MANIFEST.json) identifies the original archive members and the local copies with the maintainer-directed RF01 redaction. This document adapts that synthesis and uses the same permission model.

The user supplied an explicitly unauthenticated reconstruction. Every supplied file and the exact supplied ZIP are retained unchanged. Particular historical members have independent prior hash matches; internal consistency does not authenticate the whole attachment. Explicit current user directions govern their stated scopes. An approval-only reply preserves approval of its original request without making a missing request's reconstructed summary verbatim authority.

**Approved amendment, 5 November 2026:** the maintainer approved D1 with no individual cell tracking and only normal automatic TypeORM creation/update timestamps on the SQL policy entry, approved D2 writer-produced compiled vectors, and approved G1 for the ordered P2/P3 foundation after concept reconciliation. Canonical JSON and compiled words/layout reside directly on the existing personal, fixed-audience and Group policy rows; there is no additional one-to-one payload/header row. Essential identities, relationships, attribution and empty-policy lifetimes remain. This deliberately supersedes the original scalar decision-cell representation and the intervening proposal to preserve cell timestamps in a separate payload. The exact scope and conversational provenance are recorded in [authorization](AUTHORIZATION.md) and the [reconciled handoff](CONCEPT_ADAPTATION_HANDOFF.md). Earlier C01-B's normalized/database-query choice remains preserved in the immutable decision input; its rejection does not govern the newly approved narrow representation exception. Other approvals, rejections, conditions and external-owner boundaries remain distinct. G1 authorizes foundation implementation after reconciliation, not installed conversion/cutover, P4+ route/UI activation, deployment or a claim of runtime conformance. Complete original recovery is not claimed where bytes or transcripts are unavailable.

The original 27 October recovery's semantic audit repaired omissions and preserved its pre-audit bytes, source mappings and reviews under the archive's `readiness/`. Those paths and its original open-work statuses are historical archive evidence, not present local prerequisites or current blanket restrictions. Later repository directions select the finite new-association initializer recorded in [P1 status](P1_STATUS.md), distinct from this amendment's D1 storage label; existing-resource conversion follows its actual source maps. Use [authorization](AUTHORIZATION.md), the [handover audit](HANDOVER_AUDIT.md), [P1 status](P1_STATUS.md) and [current phase contracts](FUTURE_PHASE_CONTRACTS.md) for current scope/defaults. Unaddressed Event creation values remain with their owner, the replacement RF01 scope follows the latest authorization, and unavailable original packets still limit historical verification. None establishes whole-feature completion.

## Reading and source notation

Read Part I for the common contract, then Part II for the finite applications, defaults, conversions and external owners. Numbered sections restart within each Part. A citation to `M §…` refers to the preserved historical model, not to this document's section numbers. Part II's H/D/B/N prefixes distinguish historical evidence, direct user direction, supplied reconstructed scope and new source inspection.

Source aliases have been normalized: **CSTATE** is historical decision state, **REG** is the original register, and **CODE** is the preserved application source. **M** always means the historical model. These aliases and unqualified recovery paths below refer to the unchanged audited archive; its original `SOURCE_GUIDE.md` identifies their preservation classes. The [handoff input map](CONCEPT_ADAPTATION_HANDOFF.md#required-inputs-and-source-identity) identifies portable frozen inputs and archive hashes. Original authored candidates, earlier versions, findings, reviews and `evidence/CONSOLIDATION_RECORD.json` remain archival evidence. Later explicit repository decisions apply only at their recorded scope.

## Part I — Shared core contract

27 October 2026 · Europe/Berlin · documentary reconstruction

This text recovers the core contract from the historical material actually present in the supplied reconstruction and reconciles the later explicit directions visible in this conversation. It is intended for the single current concept. It is newly assembled prose, not the byte-identical lost r51 concept. The supplied archive as a whole remains an unverified reconstruction. Its historically anchored members and internally consistent manifest have distinct evidential meanings.

### Source keys and interpretation

- **M:** `history/authentic_r38/Surveyor_Permission_Model_Handoff_2026_10_20/CURRENT_MODEL.md`. Its file identity can be compared with the previously recorded 425,794-byte historical model; that match authenticates this specific recovered member against the earlier record, not every claim in the surrounding reconstruction.
- **CSTATE:** the same historical root's `CURRENT_DECISIONS.json`, especially `previousExactRequestDispositions` and `relatedDecisionEffects`. Its historical statuses and exact reply transcriptions remain attributable to that checkpoint.
- **REG:** the same root's `baseline/Surveyor_Permission_Rework_Handoff_2026_10_20/decisions/FULL_DECISION_REGISTER.json`. The original 81 records retain their original statuses and histories even where later decisions resolve particular subparts.
- **L:** the same root's `history/09_previous/NEXT_CLUSTER_DESIGN.md`. Its PL05/PL06 proposals remain historically Pending; later dispositions in CSTATE and M govern. In particular, its old intended-recipient proposal is superseded by PL06's explicit rejection.
- **V:** the visible maintainer messages and actually available public/documentary agent/tool records in this conversation. These supply later directed amendments; an approval identifier alone does not recreate the exact missing request text.

Source keys refer to preserved members of the supplied archive's `Surveyor_Permission_Design/` tree. The final handover's source-routing index must identify their extracted or archived locations. Citations below refer to substantive sections, not a claim that the supplied base is independently authoritative merely because it labels a subtree `authentic_r38`.

### 1. One shared system and its owners

Surveyor uses one finite catalogue, one logical policy model and one effective-permission contract across applicable resources. It distinguishes entering a resource, performing an action, reading an identified information output and managing another person's authority. Business records do not generate new permissions. Adding an item, role assignment, named person, dietary choice or shared-text field does not add a catalogue key. [M §§2.1–2.3]

Common capabilities have a shared semantic owner. A module declares specialized capabilities and the common capabilities it actually supports. The definition supplies identity, meaning, applicability, label/help and the authorized information projection. Static composition is deliberate; a runtime plugin system, record-generated policy language and a capability for every field are outside this contract. Similar labels or old bit positions do not establish semantic identity. [M §§2.1, 2.15–2.16]

The permission feature owns catalogue validation, policy evaluation, permission selection, bounded policy mutations, effective explanations and shared Access controls. Source modules own registrations, assignments, item ownership, capacity, chronology, eligibility, deadlines, financial calculation and their supported operations. A permission grants authority to attempt the supported operation; it does not manufacture the business relationship or remove its validation. [M §§4, 7]

The later approved universal-owner clarification keeps common policy identity/validity separate from current host-operation bindings. Shared identities remain reusable across application roots; specialized definitions retain their actual scope. A host with no corresponding operation does not gain a fabricated business action. Use the application-wide root/identity owner rather than a permission-local host enum or a schema change merely to recognize another root. [Repository permission profile, 2026-10-30]

SC03 is Approved; its available **B-qualified reconstructed scope** keeps the shared finite evaluator and database-query authorization logic within Surveyor's shared permission feature and introduces no external authorization engine for this rework. This does not ban ordinary supporting libraries, claim benchmark or safety superiority, authorize implementation, or turn the broader original P04/P18 composite records into wholly Approved. [D: V SC03; B: B-P SC03]

The approved own-item action alternative uses actual saved ownership and the containing resource's finite capability. It is not an independently editable item ACL. The later PC01 direction expressly excludes a generic per-item personal/audience policy and precedence layer. Historical text treating generic item ancestry as an unanswered feature must not reopen that rejected premise. FD04's ordinary-only Packing flag exception remains part of the module contract. [M §§2.17, 2.32; V PC01, FD04]

Actual resource ownership retains the protected owner authority already approved. Event ownership, group membership, permission-link receipt, a personal-policy header and participation are different facts. None silently turns a person into the protected owner of another resource. [M §§2.15, 3.1]

### 2. Four independent responsibilities

The current catalogue defines the following four independent responsibility meanings. This is one policy surface, not separate engines or a hierarchy that automatically fills lower powers. Responsibility definitions and their management relationships are catalogue metadata; each capability declares its supported pairs and permanent pair identities. The engine, storage and cache have no four-responsibility ceiling or fixed capability-by-role cross-product. Later definitions can add responsibilities without automatically granting them, enrolling them in saved selections, or changing the existing four meanings. The table retains the original current contract; extensibility follows the maintainer's 5 November correction. [M §2.4; CSTATE D02-A, D02-B, D01-M; repository repair direction, 2026-11-05]

| Value being configured | Meaning of effective Allow | Management responsibility needed to change that value |
|---|---|---|
| **Use** | Perform the supported action or receive its defined information, subject to required reads and module rules. | Share for the same capability. |
| **Share** | Change another recipient's ordinary Use for the capability. | Appoint for the same capability. |
| **Appoint** | Change another recipient's Share for the capability. | Pass for the same capability. |
| **Pass** | Change another recipient's Appoint and, when explicitly selected, pass on Pass itself. | Pass for the same capability. |

Every nonowner policy mutation also needs the actor's **current effective Use of the underlying capability**. This includes Allow, Deny, Inherit and removal; it includes ordinary and management settings. It applies to personal, audience and group policies. A person who has lost Use cannot use a surviving management appointment to restrict or clean up that same permission for others. Another currently authorized actor or the protected owner must perform that change. This limitation was explicitly disclosed and approved. [M §2.4; CSTATE D01-M]

Current inherited Use can satisfy the underlying Use requirement. Proposed grants in the same draft cannot satisfy it. A draft cannot authorize its own mutation, expand the actor's scope or conceal an unauthorized removal by first deleting the relevant stored cell. Ordinary submitted policy edits all qualify or the complete normal Save remains unsaved. [M §§2.4, 3.4]

For D01-M, current effective Use is the underlying capability's permission result in the authorized policy-administration context. A separate missing business Read can still make the corresponding business operation unavailable. It does not add unrelated business-content Read as a prerequisite to editing an otherwise authorized policy setting. AT02 expressly preserves D01-M policy administration, bounded initial-access link application and approved retained own-read contexts; none opens an otherwise prohibited business page or grants a missing Read. [H: CSTATE AT02 `preservedContexts`; M §2.7]

D02-B was approved at the assistant's expressly delegated discretion and adopted at that exact scope. An authorized holder can deliberately pass Pass within the same or narrower current authority. Ordinary appointments omit it; omission does not erase an existing setting. D02-B introduces no extra responsibility merely to pass Pass, delegation-depth counter, issuer-chain dependency or automatic revocation cascade; that bounded choice does not prohibit later explicitly defined catalogue responsibilities. Accepted independent personal settings survive the former issuer's later loss of authority. Live inherited sources continue to follow their own live relationships. The original D02 parent record must retain its historical directed-revision status. [REG D02; CSTATE D02-B; M §2.4; repository repair direction, 2026-11-05]

### 3. Trinary local values and effective results

Each policy/capability/responsibility setting is **Allow**, **Deny** or **Inherit**. Inherit is the absence of an explicit local decision. It neither supplies Allow nor stores a Deny. If no applicable source resolves to Allow, the terminal result is unavailable; that terminal outcome is not an explicit Deny imported from another source. [REG D04; M §§2.6, 3.1–3.2]

An authorized editor must distinguish the selected policy's explicit setting from the effective result for the actual person. Removing one Allow can leave another applicable Allow. Removing a Deny can increase access. Uneditable values remain their real values and are not relabeled Inherit. A stored action Allow can remain while its separate required Read is absent; the operation is then unavailable without deleting the action setting or automatically granting the missing Read. [M §§2.2, 2.7, 2.25]

The applicable local audiences are Everyone, people using a Profile, the applicable Guest or Full-account branch, genuine participation where the module supports it, explicitly selected local groups and the named Profile policy. Everyone includes identified visitors as well as anonymous visitors. Profile includes eligible guests and full accounts. Guest and Full-account are separate branches; changing control of the same Profile can change branch membership without replacing its UUID or personal policy. Actual participation is a live relationship, not a synonym for ownership, assignment or possession of a link. [REG D03–D04; M §§2.6, 2.15]

D04 gives priority to the actual more-specific applicable decision. Selected groups refine the participation position and named people refine the group position; overlapping groups at the same origin retain the approved equal-level Deny rule. A group need not be a subset of participants. Group containment, number of members, arbitrary numeric ranks and greatest graph depth do not replace the actual approved relationships. Explicit Event/entity equivalence is handled separately below. [REG D04; M §§2.5, 2.15]

A named Profile Deny can restrict that Profile's identified session. If Everyone has ordinary Read, that policy cannot identify the same human visiting anonymously and selectively exclude them. The Access explanation must state this consequence. An identified denied request does not silently retry as anonymous or create a synthetic Profile to obtain a different result. [M §§2.6, 7]

### 4. Ordinary Read, actual-grant conversion and information

Ordinary entry requires the actual visitor's effective resource Read. Source behavior that admitted active Profiles or Event-related people without checking effective View was expressly treated as a bug; MC01's proposed blanket compatibility grant was rejected. A personal header, prior visit, unrelated management power or Event membership supplies no independent ordinary-entry bypass. Protect legitimate actual source grants through their approved mappings instead. [M §2.6]

The approved legacy audience conversion is precise:

| Historical input | Target recipient meaning |
|---|---|
| Old Public positive selections | Profile; these were not an established choice to publish anonymously. |
| Old broad Guest selections | Profile, including eligible guest and full-account recipients. |
| Public and broad Guest both present | Combine their positive mapped selections in the single Profile policy without overwriting one source with the other. |
| Old Authenticated selections | Full account. |
| Newly introduced Everyone policy on an existing resource | No explicit decision cells: every setting initially Inherit. |

Creation defaults do not populate a migrated Everyone policy or manufacture ordinary Read. OI02's separately approved existing-description/shared-text information initialization is also distinct from ordinary entry. The target reads actual saved legacy grants at their original resource and person/audience source; it does not infer a production grant distribution or snapshot the people who happen to qualify today. [M §§2.6, 2.18]

Read for a resource is distinct from Read for protected information. C03-C defines readable containing-resource general descriptions for the covered Packing, Drivers and Activity roots; C03-D/D1 defines current titles and contents of Activity shared-text fields as one plan-wide information output. An assigned item's or assigned role's description has its separate retained own-record basis. One field named `description` does not make these outputs interchangeable. The module/default chapter supplies the approved creation and existing-resource values, including later Event-specific decisions at their own scope. [M §§2.3, 5.2]

A recipient first needs a permitted context: ordinary admission, authorized administrative inspection of that particular target, or the approved surviving-own-contribution view. An information Allow alone does not enumerate resources, open a prohibited page or authorize mutation. Within a surviving-contribution context, root general descriptions and Activity shared text still require their separate effective information permissions. Own-record status cannot bypass a restriction on those additional outputs. [M §§2.3, 5.1]

For a feature being edited, required resource/feature Read and the corresponding action permission both apply. Missing shared-text Read omits titles, contents, protected counts, values, create/edit/delete controls, prefill, placeholders and hints. Direct operations must enforce the same boundary. A combined title/text form checks each actual change and preserves untouched values; omitting a field cannot clear it. Root creation does not require reading a nonexistent root. Policy administration and deliberate initial-access permission-link application retain their separate administrative/token contexts. [M §2.7]

The same information protection applies before delivery through pages, APIs, contribution components, overview browser data, description search, form prefill, duplicate-source data and exports. Description predicates must apply before description matching influences counts, representative grouping or pagination. Export/duplication authority does not substitute for the information's Read. Static catalogue labels may be exposed within authorized Access without disclosing that denied business records exist. [M §§2.2–2.3, 7]

### 5. Event-source evaluation without widening its scope

Event inheritance uses the current real association, same viewer, same supported capability identity and same independent responsibility. Optional acceptance is a finite normalized selection; newly introduced capabilities are not automatically added. Removing an optional selection removes that source without adding Deny, deleting local settings or retracting a continuing personal grant. Destination changes need current underlying Use plus matching management for every affected optional pair. Proposed association/authority cannot authorize itself. [M §2.15, IH04]

Resolve the source Event first. Only the winning explicit result or applicable source-owner authority enters the child; losing source rules are not revived. Qualification is per capability/responsibility, so a named Write grant cannot qualify a different broadly granted Read. [M §2.15, IH05]

| Winning source at the Event | Eligible ordinary inherited recipient | Destination position |
|---|---|---|
| Everyone, Profile, Guest, Full account or Event Participant | Identified Profile actually registered at that Event. | Participant. |
| Selected Event group | Actual applicable group member, registered or unregistered. | Equivalent to local selected-group position. |
| Named Event policy | That Profile, registered or unregistered. | Equivalent to local named position. |
| Actual Event owner | That Profile, registered or unregistered. | Ordinary named position; never protected child ownership. |
| No effective explicit decision/applicable owner authority | No ordinary inherited input for that pair. | None. |
| Anonymous viewer | No Event inheritance. | Independent local sources only. |

At different positions, more-specific applicable authority wins. At expressly equivalent Event/entity positions, the local explicit result wins in either direction under the amended IH06. Thus local named Allow can defeat inherited named Deny, and local named Deny can defeat inherited named Allow. A local Inherit does not override. Equal conflicts among groups within the same origin still use Deny. An inherited named result remains more specific than local group policy. [M §2.15, IH06]

The two positive mandatory connection Use inputs are the narrow IH07 exception to local denial. Their applicability and finite disclosure/operation scope belong in the module/integration chapter. They do not extend ordinary child Read or protect all inherited Event powers. CN01 confirms their general applicability to supported entity types, including Survey adoption, and PC03 rejects treating connection coordination as access to linked content. [M §2.15; V CN01, PC03]

Source evaluation must be complete. A failed source lookup is not source absence and cannot be discarded to announce a possibly incorrect Allow. The common contract requires a complete current evaluation or a controlled failure. Effective-source explanations retain accurate results while disclosing only source details the viewer may receive. [M §2.15]

The 5 November ordinary-read amendment permits reuse of one complete coherent prepared actor/resource result for the configured TTL measured from the normal getter's successful return. Only complete positive and complete negative permission results may remain temporarily stale, including a complete evaluation with no effective Allow. Failed, incomplete or unavailable source evidence is never cached as a permission result. Section 10 defines this bounded RAM reuse and its deliberate residence-time semantics. Commands, credentials, protected inspection, explanations, assessments and batch/query selection retain their fresh evidence boundaries and do not derive current authority from an ordinary cached mask.

### 6. One personal policy and stable identities

Retain the logical personal-policy identity for one resource and Profile, and the audience-policy identity for one resource and fixed audience. Under approved D1, their decisions are canonical finite capability/responsibility/Allow-or-Deny cells directly on their existing SQL policy row, together with D2's derived compiled words/layout. Selecting Inherit removes only that cell from the canonical value. It does not delete the policy row, other responsibilities or other sources. An empty existing policy remains an empty policy on that same row. No separate payload/header wrapper, independent link-grant overlay or competing personal-override ledger is introduced. The original normalized child-row choice is preserved in the frozen source; section 10 defines its approved replacement. [M §3.1; D1/D2, 2026-11-05]

An empty personal header remains until explicitly removed. In the historical source, header presence affects overview membership even when no positive permission exists. Empty-header retention is a distinct data/lifetime rule; later overview changes must be governed by their own approval, not implemented by silently deleting headers. Presence supplies no Use or management permission. [M §§2.4, 3.1; later discovery scope recorded separately]

PA01 governs operator Add/Remove of the personal entry itself. It requires the actual resource owner, or current Use plus the matching management responsibility for at least one applicable capability there. Every explicit decision being added, changed or removed additionally follows D01-M. Whole-entry removal is all-or-nothing; a partly authorized manager can still edit qualifying individual settings. Removing the entry does not remove the Profile, memberships, ownership or business records. It may increase access by removing a Deny, so actual effective consequences require review. [M §2.4; CSTATE PA01]

Selecting an existing Profile opens its existing policy and preserves untouched values. It is not authorization to replace that policy through an upsert or create a duplicate. Full-account lookup and already-authorized guest contexts retain their source boundaries. A local Access list does not create a global guest directory or establish identity by matching typed names/email. [M §§2.4–2.5, 2.25]

Validated control transfer preserves the same Profile UUID and therefore its existing personal policies, direct group memberships and source relationships. It does not merge different Profiles. Preview uses the receiver's current authority; the receiver gets the transferred Profile's own-record basis only after the validated transfer. [M §§2.5, 5.1, 6.3]

### 7. Broad manager inspection with bounded mutation

AD01 rejected the narrow proposal to show only settings a manager could edit. The current inspection qualification is the protected actual resource owner, or a viewer who has effective Allow on at least one Share, Appoint or Pass responsibility for an applicable capability at the selected resource. Underlying Use is not required merely to inspect. A stale appointment, a header or a proposed draft grant does not qualify. This is derived from existing responsibilities; no stored manager role or extra Read-policy permission is introduced. [M §2.25; CSTATE AD01; V AD01]

Every qualified manager can inspect all applicable fixed-audience, local-group and personal-policy values across all four responsibilities, including Deny, unrelated and uneditable values, together with accurate effective results. Source attribution remains separately protected. A local manager cannot enumerate upstream private policies or group-member relationships merely to explain a result. The display must neither invent Inherit nor hide the accurate result as a workaround for protected attribution. [M §2.25]

AD02 includes every existing local personal-policy header: guest, empty, Deny-only and unrelated-only entries. The list gives a minimal name and stable selection identity, including Profiles absent from the viewer's business roster. It does not disclose contacts, attendance, assignments, credentials, group membership or link-origin history. It lists existing headers rather than every effective recipient, and does not create headers from audience/group membership. Add/Remove and per-setting mutations retain their independent checks. [M §2.25; CSTATE AD02; V AD02]

AD03 authorizes each local group's actual current **count of distinct direct Profile members**, including guest/full-account members whose identities the viewer cannot otherwise see. The total is neither a visible-subset count nor the number of personal headers or current effective beneficiaries. A real zero has its ordinary meaning. No candidate-filtered count, arbitrary membership probe, per-person membership flag or hidden roster in browser/API data follows. [M §2.25; CSTATE AD03; V AD03]

Broad policy inspection grants no business Read, action, mutation or permission-link token. Those separate contexts keep their own checks. Being an appointed manager is intentionally simple to understand: that appointment gives the other local policy values visibility, while authority to change them remains granular. [M §§2.4, 2.25]

AD inspection, editor/local-policy previews and local/upstream source explanations use fresh, separately qualified evidence. An ordinary cached boolean result does not disclose policy values, protected identities or attribution, and cannot qualify these surfaces merely because an earlier appointment remains inside its TTL.

#### Common Access presentation

Entity settings → Access remains the common administration home. The shared editor presents one resource and one selected local fixed audience, named group or Profile policy at a time. It shows the selected explicit Inherit/Allow/Deny values separately from the actual effective results and the source details that the viewer may receive. The same applicable controls are reused in creation and later editing. Broad AD manager inspection, D01-M mutation, G03 membership protection and PL05 link-token checks retain their separate meanings. [H: M §§2.2, 2.25]

The approved local degrees of detail expose one complete configuration: everyday choices, options relevant to the chosen behavior, and complete authorized rules. Expanding, collapsing or changing presentation preserves all entered and saved values; it neither changes authority nor reapplies a preset. Concise permitted summaries continue to explain the active settings when detailed controls are closed, and uncommon valid combinations remain reachable in the same area. These are degrees of presentation, not permanent Basic/Advanced modes, different policy models or additional roles. [H: R2 exact request; E recorded Approved status; M §1.1]

### 8. Resource-owned groups and protected membership

Each named group has one resource home, stable identity, direct Profile members and ordinary capability/responsibility decisions. Independent resources have separate groups. Direct memberships can overlap and include eligible guests or external helpers. No group contains another group. Membership activates a live source; it creates no copied personal grants, Event registration, assignment or financial responsibility. Creating an empty group grants nothing. Permission links are personal-Allow links, not group-join links. [M §2.5; CSTATE G01–G02]

G03 applies the same maintenance authority to group creation, renaming, changing members and deletion. The protected owner qualifies. A nonowner needs a positive current Use-plus-management basis for at least one applicable home-resource capability and must additionally hold current underlying Use plus matching management for **every explicit decision carried by the group**. Deny, administrative and currently masked decisions all count. An empty group still requires the positive basis. [M §2.5; CSTATE G03]

When maintenance and policy edits are combined, check both existing and proposed carried decisions against current authority. Removing an inconvenient stored cell in the draft cannot qualify its own membership edit. All submitted changes save together. An individual policy-only edit remains subject to its own D01-M scope; it does not require authority over unrelated group settings. A manager may therefore edit one authorized group decision while being unable to rename that group. [M §2.5]

Direct roster identities and membership relationships require the protected owner or complete current G03 qualification. The broader AD manager can still see all group-policy values and its direct-member total. An already-known person's name is not authority to disclose that person's membership. Review attribution can reveal the relationship even when its cause label is omitted, so projection must protect it where required. A disclosure-limitation warning must not be presented as no affected contributions or an empty group. [M §2.25]

Group maintenance and roster qualification bypass ordinary TTL reuse. The Group's stable row retains its home, name, identity, direct relations and normal row metadata; its canonical policy and compiled words live on that row. No per-cell tracking or extra policy-payload row follows from the storage amendment.

The design does not promise to prevent every logical inference from permitted values, actual counts, prior knowledge or a viewer's actions. It does not restore the rejected policy-visibility restriction in pursuit of that impossible promise. Deleting a group removes that source and its direct relations, while independent personal and other sources remain. A rename without access effects does not create an access-change review requirement. Resource lifecycle and inheritance consequences remain with their separate owners. [M §§2.5, 2.25]

### 9. Permission links: transferable offer, fixed grant definition

Generic permission links are **transferable**. They contain no intended-Profile binding, recipient selector or transferable/restricted mode. PL06's exact visible historical reply is: “Profile restriction is not a valid use-case here. If the organizer already knows the profile, they can just set their permissions directly!” The known person is handled through the normal personal-policy editor. At application, the recipient explicitly confirms the actual receiving Profile and can switch Profile; eligible guests remain supported. A typed name/email does not verify identity, and a private guest sign-in link remains a credential. [CSTATE PL06; M §§1.1, 3.5, 3.7]

The link's resource and selected applicable capability/responsibility pairs are fixed after creation. A selection means a proposed future Allow in the recipient's one personal policy. Changing that grant definition requires discontinuing the old link and creating a new one. It does not redirect a distributed token, update earlier recipients, establish a definition-version chain or add a second grant source. [M §§3.1, 3.5]

Current underlying Use and the matching management responsibility bound the selected grants when the offer is created. The original historical design also rechecked the issuing Profile at application. The [18 November decision](AUTHORIZATION.md#operative-amendment-link-issuance-and-provisional-event-creation--2026-11-18) supersedes that later check. Issuer authority or control changes do not change the offer or enter application admission. Copy and metadata edits keep the original attribution. An invalid or unavailable offer cannot apply simply because the recipient would make no changes. [M §§2.4, 3.5, 3.7; L §2; CSTATE PL05]

The claim flow deliberately permits an initial-access recipient who does not already have the offered Use. Applying the management-list full-grant disclosure requirement to that recipient would defeat the sharing purpose. Possession supplies no unrelated resource information or ordinary page entry before an actual grant. Receiving-Profile confirmation, current offer validity and protected personal Deny remain. [M §3.7]

#### Current preview and personal settings

Each application evaluates current personal settings, including the independent responsibility dimension:

| Selected current personal value | Result after a valid confirmed application |
|---|---|
| Inherit | Eligible to become a new personal Allow. |
| Allow | Retain it; no duplicate grant source or additional personal change. |
| Deny | Preserve it, explain the skipped capability/responsibility and direct the recipient to a coordinator. |
| Setting not selected by the link | Preserve it exactly. |

After confirmation, the eligible remainder may apply despite protected-Deny conflicts. That is the specifically approved link behavior; it is not permission for silent partial ordinary policy saves. An inherited Deny is distinct from an actual local personal Deny cell: a permitted link can write a local named Allow that wins over an equivalent inherited named Deny, but cannot overwrite the stored local personal Deny. [M §§2.4, 2.15, 3.4]

PL01 permits a fresh explicitly confirmed application by the same Profile while the link remains valid and has finite uses available or Unlimited. Returning an earlier personal Allow to Inherit can make a new application useful again. A personal Deny blocks that restoration. After uncertainty or materially changed consequences, refresh current state and obtain fresh confirmation before another mutation; an old confirmation cannot silently restore a later-removed setting. [M §3.5; CSTATE PL01]

#### Exact use accounting and absence of claim history

New generic permission links start with a remaining-use budget of **one**. The creator can deliberately choose more finite uses or Unlimited. A valid application consumes exactly one finite use if its transaction commits at least one new personal Inherit-to-Allow change, regardless of the number of changed settings. [M §§3.4–3.6; CSTATE PL02, PL04]

| Committed result | Finite uses consumed |
|---|---:|
| Several selected settings newly become personal Allow | 1 |
| Personal Deny is skipped and the confirmed remainder creates one or more Allows | 1 |
| All selected settings already personal Allow or all blocked by personal Deny | 0 |
| Audience/group already gives effective Allow, but the personal value was Inherit and is now written Allow | 1 |
| Validation/persistence fails and nothing commits | 0 |

Unlimited bypasses the numeric availability/decrement condition while all other checks remain. A no-change outcome does not make an expired, revoked or finite-zero link usable. Count successful write applications, not distinct people, current holders or changed rows. [M §§3.4–3.5]

PL03-R expressly excludes a ledger of who used which link how often. Do not store cumulative usage, a per-Profile claim receipt, an originating-link relation on accepted personal decisions or a continuing issuer dependency as part of this target. Keep the current nonnegative remaining number, or the Unlimited representation. Later ordinary recipient-policy edits never automatically refund a use. [M §§3.1, 3.4–3.6; CSTATE PL03-R]

#### Expiry, remaining-budget edits and discontinuation

CQ01 selects **initially no claim expiry** for new generic permission links. Authorized optional expiry selection and later expiry editing remain; existing link settings are not reset. This selects no Event admission, reservation, deadline-bypass or other Event-owned default. The initial one-use budget and the other link rules are separate. [V CQ01 and its preserved prior decision summary]

An authorized manager may increase or decrease the current finite remaining budget, switch to Unlimited, explicitly choose a current finite budget when leaving Unlimited, and edit expiry. An expiry-only edit preserves the current remaining uses. No transition reconstructs a past total or restores an earlier remembered allowance. Raising zero or extending an elapsed expiry can make an otherwise valid link usable again; these edits do not clear deliberate revocation, change issuer identity or alter the fixed selection. [M §3.6; CSTATE PL04]

Closing, revoking or expiring the offer stops future applications. Personal Allows already accepted remain normal continuing settings until an authorized policy change; they do not clock-expire with the link or disappear when its issuer loses authority. A replacement link does not update earlier recipients automatically. [M §§1.1, 3.5–3.6]

#### Link management and deliberate limited aggregate

PL05 requires the protected resource owner or a coordinator currently qualified to grant **every selected capability/responsibility** to inspect, copy or manage a link. This same check covers remaining-use changes, expiry edits and discontinuation, including restrictive edits. Creation identity is not a permanent bypass. A partial manager cannot retrieve the broader stored link and use it to elevate their own authority. [M §3.7; CSTATE PL05]

The authorized Access → Permission links surface returns only manageable rows. Each visible row supports Copy after creation and on later visits. Copy does not consume a use, change validity or transfer the issuer. The token-returning operation must recheck current authority independently of a previously displayed button. [M §3.7]

The expressly approved insufficient-access aggregate acknowledges other links in that resource without returning their rows, identifiers, tokens, selections, issuers, expiry, budget or other per-link metadata. Filtering happens before visible sorting/pagination; the aggregate is separate and reveals only the total. It is not a general permission to expose hidden counts. AD's broad policy inspection does not widen this special link/token boundary. [M §§2.25, 3.7]

Issuance authority, current offer/recipient/budget checks and qualified token delivery use fresh evidence and bypass the ordinary prepared-policy cache. The application detaches Profiles from login control while retaining the Profile row. The offer has no later issuer lookup or issuer-based invalidation. Current qualification for Copy and metadata management applies to the person performing that operation.

### 10. Canonical policy storage, compiled reads and one query contract

**Required-field clarification, 6 November 2026:** the maintainer's explicit instruction applies to canonical
JSON, layout and both compiled vectors on each real policy row, and to the personal policy's Profile subject:
these storage fields are NOT NULL. Empty cells and empty vectors represent a valid empty policy. Atomic writers
create no intermediate unprepared row. The earlier nullable implementation is not a separate approved optional
lifetime. This correction preserves optional attribution and shared legacy bases. Nullable raw DTOs and defensive
unavailable results remain required for missing joins, bounded projections and invalid evidence; they do not imply
nullable storage columns. The original R2 base-reuse history remains recorded.

**6 November 2026 reconciliation:** the latest direct [maintainer correction](AUTHORIZATION.md#operative-amendment-authority-audit-and-explicit-operating-constraints--2026-11-06)
requires additions and removals without rewriting unchanged policies. One permanent allocation ledger retains
retired identities and the historical bit extent; active fields are a separate eligibility view. Known retired
canonical cells and matching derived bits remain preserved on actual writes, while effective masks and saved
inheritance interpretation ignore those fields. Missing settings inherit with final default Deny; corrupt or
unavailable source evidence still fails. Reads never compile or persist. Future physical-format migrations need
their own decision, rather than inferred bulk-rebuild authority. The earlier physical text-key choice was still
pending in this reconciliation; the subsequent C1 amendment above now selects its exact binary UTF-8 replacement.
This earlier correction supplied no optional SQL or live-domain authority; the later C approvals govern individually.

The logical structure retains the existing personal and fixed-audience SQL policy rows with unique resource/subject identities, and each resource-owned Group row with its stable identity, home and name. Approved D1 replaces only their scalar decision-child representation: each actual row directly stores canonical JSON with version 1 and a deterministic cells list of self-contained string tuples [capability identity, responsibility identity, explicit Allow/Deny]. Pairs are unique and ordered by their permanent pair identity; Inherit is absence. This removes repeated property names, not semantic identities. Internal object-cell DTOs are decoded views of that one authority, not another persisted canonical store. A catalogue-free storage codec owns mechanical tuple/byte packing; the permission feature still owns complete finite validation and compilation. Existing numeric or UUID IDs, subject uniqueness, FKs/actions, creator attribution, direct relationships and empty-policy lifetimes remain. No additional payload/header row, duplicated identity pool or Cartesian Profile/resource documents are created. Direct membership, acceptance and link selections stay relational. C1 replaces the earlier varchar(96)/varchar(24) physical key choice with varbinary(384)/varbinary(96), preserving exact UTF-8 strings, actual tuple keys/FKs/tracking and open responsibility declarations without role enums. The 96/24 limits remain logical identifier lengths, not capability/responsibility counts. No forced row format or page-size setting is required. The earlier DYNAMIC-table choice is superseded by C1's no-engine-control condition; the original representation remains recorded in the preceding amendment history. [M §§2.15, 3.1; D1/repair direction, 2026-11-05; C1, 2026-11-06]

Canonical cells contain only the capability identity, independent responsibility and explicit value. The maintainer expressly rejects individual cell tracking. Keep only the SQL policy entry's existing automatic TypeORM creation/update timestamps: a policy edit updates that row's normal update timestamp. There are no cell creation/update timestamps, per-cell audit records, extra header tracking or substitute revision fields. The earlier proposal to carry legacy cell timestamps in JSON is superseded deliberately; conversion must not recreate that metadata in a hidden payload or ledger. Essential policy-row attribution and existing business/relationship metadata are not removed. Ordinary row timestamps describe row writes, not a permission revision or conflict history. [D1 qualification, 2026-11-05]

Approved D2 places disjoint Allow and Deny projections and an encoding identifier directly on the same policy row. The repair uses two separately selectable variable-length binary columns, with unsigned 32-bit logical words encoded little-endian and trailing zero bytes omitted. Empty buffers represent empty decisions; null evidence is unavailable. Missing suffix bytes or words mean zero/Inherit. Permanent pair IDs are explicit catalogue metadata, never capability-object order, a current role count, or an automatically regenerated cross-product. Assigned meanings are never renumbered or reused; supported-pair lookup governs validation, compilation, drafts and SQL. The stored format identifier changes only for an actual encoding change, not for catalogue additions, new roots or operation bindings. Thus adding pairs needs neither schema fields nor a bulk rewrite of unchanged policies; old short vectors retain their meanings. Runtime catalogue identity remains independently in RAM cache keys. Unsupported formats, overlong frames, overlapping values and unsupported set bits are explicit source unavailability, never Inherit or ordinary Deny. Genuine encoding changes retain writer-owned validated rebuild requirements. Newly introduced pairs never enter saved optional selections automatically. [D2 and explicit repair direction, 2026-11-05]

The permission feature validates the complete changed policy and compiles each distinct affected policy once after its authorized changes are known. Existing DBAL services persist canonical JSON and its derived words/layout atomically on the owning command manager. The canonical value is authoritative; compiled fields are a projection, not an independently editable or competing authority. Do not leave scalar decisions and JSON as two permanent canonical stores. Membership, registration, ownership, association and acceptance changes update their actual records without recompiling unrelated definitions or eagerly writing child/Profile effective documents. An Event policy edit compiles that policy once; a single policy edit does not rebuild a resource's complete corpus. Maintenance, import and migration writers follow the same contract.

Readers validate the complete compiled frame, word ranges, disjoint values, supported bits and layout, then decode/use it. Missing, incomplete or incompatible compiled evidence causes controlled unavailability; it is never discarded as Inherit or converted to Allow/ordinary Deny. Readers do no raw-policy compilation, persistent repair, permission DML or writer scheduling. A valid frame alone does not prove arbitrary same-layout canonical/projection agreement; complete writer adoption and adverse consistency tests are required. Canonical-only maintenance must quiesce compiled reads until a writer-owned validated rebuild completes. Do not invent a digest/revision mirror as a substitute for reading authoritative evidence. Public arbitrary-facts entry points retain complete input validation; private immutable compiled handles do not make caller-owned mutable data trusted.

The existing normal getter prepares the full actor/resource permission result from one coherent committed source package, covering all relevant local/Event policies, memberships, ownership, real registration, association and acceptance. It resolves the shared semantics without allocating a result/provenance object for every pair merely to answer boolean checks. Source definitions are compiled by writers; resolving the actor's effective mask is a distinct read operation. Requested subsets reuse that prepared mask and do not require recompiling policies. No persisted effective-mask document is created for every Profile/entity combination.

The ordinary prepared-mask getter stays in the existing evaluator owner and reuses the same finite source/resolution algebra as detailed evaluation and SQL. It caches the complete boolean/mask result, not a fanout of winning-source objects or protected inspection data. Existing detailed single/batch evaluation contracts retain accurate full winners and remain fresh; policy previews and separately qualified protected explanations do not reuse the ordinary mask as provenance. Completeness of the getter's evidence does not require retaining its entire raw source package in each cached entry. There is no second permission engine.

Every operational read enters that evaluator's single dispatcher and the generic cache boundary. Eligible ordinary checks reuse complete prepared masks; detailed, manager-bound, batch and collection modes select immediate fresh loading inside the same boundary. The feature composes service-managed reads and resolution. DBAL supplies facts and never calls back into the feature dispatcher or cache, preventing a dependency cycle. Mechanical codecs do not make permission decisions.

One in-process TTL wrapper caches only complete successful prepared results. The ordinary single-resource admission/information path deliberately accepts short eventual consistency. A miss calls the normal getter and records its successful-return timestamp; each hit tests that fixed age and never renews the lease. A complete old Allow or Deny consequence can remain until expiry. A failed/incomplete fulfilled result is not a cacheable success, and loader errors retain the existing failure contract. Periodic cleanup only reclaims stale RAM. This is return-time residence, not a guarantee that a stalled query's underlying snapshot is younger than the TTL.

Capture and detach caller inputs synchronously before the first asynchronous boundary. Construct the cache key and loader input from the same captured admitted identity and resource. Keys include the actual resource namespace/logical identity, actor/Profile, account branch, authorization/read context, completeness/disclosure mode and layout generation. Preserve existing UUID equivalence only for UUID identities and exact opaque identities. Cache values and source inputs are immutable; do not attach one mutable global actor or unnecessarily key full results by requested masks. Deferring a loader to a microtask does not authorize reading a subsequently mutated request under an earlier key.

Every cached prepared result represents one coherent source snapshot. Do not combine an old policy with separately refreshed membership: an atomic transition from Allow/nonmember to Deny/member can otherwise manufacture an Allow that never existed. Do not start a new derived-mask TTL from already aged source data. There is no independent source/dependency cache, epoch, commit fence or writer invalidation in this design. Writers update affected database records and existing concurrency owners; they do not notify or traverse cached actors/children.

The normal getter finishes its own committed snapshot before global insertion. Manager-bound reads, ambient writes and inherited old repeatable-read snapshots bypass global reuse; uncommitted values must not survive rollback. Existing database admission owns miss capacity. Equal pending keys coalesce before checking capacity; a new distinct key at pending saturation fails unavailable without starting untracked work. Oversized values or failed accounting prevent retention of a successful load without changing its service result. The generic cache owns RAM only and no scheduler; the existing shared job owner schedules its pure purge using settings. The wrapper owns no SQL, database writes, permission compilation or new database-admission policy. [Direct maintainer correction, 2026-11-06]

All thresholds use the existing settings/declaration/CSV/environment path and remain configurable. Initial defaults are:

| Setting | Initial default |
|---|---:|
| `permissionPolicyCacheTtlMs` | 1,000 ms |
| `permissionPolicyCacheCleanupIntervalMs` | 5,000 ms |
| `permissionPolicyCacheMaxEntries` | 4,096 |
| `permissionPolicyCacheMaxBytes` | 16,777,216 logical bytes |
| `permissionPolicyCacheMaxPendingLoads` | 4,096 pending keys |
| Existing `permissionReadConcurrency` | 8 active misses |
| Existing `permissionReadQueueLimit` | 4,096 waiting misses |
| Existing `permissionReadWaitMs` | 2,000 ms queue wait |

Logical accounting includes hidden compiled-vector state, keys and retained metadata; it is not an exact process-heap limit. Cleanup uses one process timer with ordinary shutdown/unref behavior. Queue wait is a capacity bound, not a successful-check latency target or cancellation of running transactions. The 500 ms alternative remains configurable.

Current mutation authorization, before/proposed comparisons, Group maintenance/roster qualification, association changes, creation/Duplicate checks, link issuer/grant/claim/budget/credential checks, asynchronous persistence, consequence assessment and notice eligibility use fresh evidence on the existing manager and bypass ordinary TTL reuse. Draft/editor projections, local/upstream explanations and protected identity/roster inspection retain separately qualified fresh evidence; a cached boolean is not disclosure authority. Authentication and control admission retain their current owners. Batch and collection operations initially bypass point-cache reuse and retain one coherent authorized relation; do not assemble them from independently aged actor/entity entries.

This approved narrow JSON/compiled representation supersedes the original C01-B scalar-normalization constraint for actual policy decisions only. Identity/relationship selection remains relational and queryable. It introduces no generic resource registry, runtime condition language, duplicated membership store, issuer chain or persistent actor-result matrix. Conditional grants and dependent C05 remain excluded. Physical field names, indexes and ORM construction are implementation work under the existing policies. G1 authorizes matching new migrations and owned disposable verification after concept reconciliation; it authorizes no installed conversion, rewrite of applied migrations, deployment or later-phase cutover. Preserve unsupported authoritative values and refuse unrepresentable conversion before destructive work; the row-only tracking exception is the precise deliberate metadata change. [D1/D2/G1, 2026-11-05]

The permission owner defines effective selection; existing database services execute that common relational contract. Single-resource checks, batched checks, discovery, Access previews and explanations agree. Effective Allow must be selected before recipient-facing matches, counts, sorting and pagination. Fetching an arbitrary page and then hiding denied rows yields incorrect pagination and counts. [M §§3.2, 7]

Agreement means identical permission semantics for the same complete facts. After a write, an ordinary point-cache result may temporarily differ from a fresh batch/query/preview because its explicitly permitted snapshot is older. That accepted freshness difference does not authorize a second resolver or inconsistent selection inside one current collection operation. Counts, protected matching, ordering and pages use that operation's same fresh authorized relation.

Queries constrain the actual resource scope and requested capability/responsibility pairs, join real applicable sources and live membership/ownership facts, resolve approved inheritance, compare actual specificity and retain winning provenance. Use and matching management remain separate predicates for mutation. Broad AD inspection has its own current manager qualification, with G03 separately gating roster identities. An absent or incomplete source is handled accurately rather than silently converted into Inherit. [M §§2.15, 3.2]

Complete internal domain calculation is distinct from recipient-visible result selection. Activity requirements, workload, recommendations, capacity and finance calculations consume their source owner's complete relevant data, then project permitted results. Computing canonical totals from a viewer-filtered roster is not an acceptable substitute. Presentation totals must state their actual authorized population; hidden input cannot leak through diagnostics or browser data. [M §§2.13, 4, 7]

### 11. Coherent writes and conflict handling

The common permission operation owns authorization and intended policy changes. Database services supply locks, uniqueness, persistence and transactions. Normal submitted resource/settings/policy values save together under R8; unauthorized ordinary edits leave the submission wholly unsaved. Selecting Inherit affects only the selected explicit decision and unsubmitted values remain. [M §3.4]

Authority and relevant current state must be rechecked at commit. A stale preview must not overwrite a coordinator's intervening Deny or restore a decremented link budget. Policy writes and any finite link decrement commit together; a rollback commits neither. Group maintenance examines its necessary current/proposed decisions in the same initiating change. [M §§2.5, 3.4–3.6]

SC01 directs rejecting conflicting edits while expressly leaving the frontend/implementation/comparison mechanism outside this permission design. Preserve that outcome and existing current-state/renewed-confirmation obligations without selecting a new version algorithm, retry protocol, frontend flow or database schema. A conceptual reconstruction is not evidence that those runtime properties have been implemented or tested. [V SC01; M §3.4]

The later approved R1 mechanism reuses existing server current-value comparison under current locks and the existing Access draft/recovery owners. Compare policy blocks by responsibility, including the accepted conservative conflict across capabilities in that responsibility; compare memberships/selections as whole sets, submitted link metadata fields and only link-selected personal settings at claim. Changing and restoring a value is not rejected merely for its history. After existing R7 Session/identity/Profile/Event/resource coordination, read the current canonical value, compare the affected baseline, merge only authorized submitted deltas, preserve untouched cells, compile the changed policy once and persist canonical/compiled fields atomically. Replacing a current value with an old complete browser/transaction snapshot still loses independent edits despite holding a lock. No cell timestamps, permission counter, late identity lock, second conflict engine, automatic mutation replay or cache-derived write authority is introduced. G1 does not claim future guarded command/browser adoption complete.

### 12. Contribution composition and surviving information

The approved shared contribution feature composes actual live source-owned records. It supports personal and Event-filtered self views, separately authorized coordinator inspection, access-change review and Profile-transfer review. An Event filter narrows results and grants no authority. Discovery is based on actual source relationships, not assumed completeness of ordinary overview-card membership. [M §4]

Current control of the responsible Profile plus the module-verified source relationship supplies the approved surviving-own-contribution reading basis even when ordinary resource entry is unavailable. It writes no Allow, changes no Deny and opens no prohibited ordinary page. It is read-only; an action still needs normal current required reads, permission and domain guards. The actual viewer and summarized subject remain distinct. A coordinator cannot borrow the subject's own-record basis, and a transfer receiver does not obtain it before transfer. [M §§5.1, 5.5]

Every permitted contribution supplies its kind, the current containing-resource title and actual resource-owner display/referral, and identifies its exact source internally. The title remains an identifier; an ordinary Open resource action appears only when ordinary entry is authorized, and the referral does not supply private contact fields. [M §§5.2, 6.1; C03-B]

The retained output is concrete:

| Source relationship | Approved current own information |
|---|---|
| Packing assignment | Item title, full item description and actual own assignment. No invented personal quantity or completion state. |
| Owned Drivers offer | Offer title/full description, saved capacity and that offer's current passenger display names, including an offer with no passengers. |
| Passenger assignment | Offer title/full description, current driver's display name and own assignment; not other passengers' roster. |
| Activity assignment | Slot title/full description, saved day and optional times, and titles/full descriptions of the roles actually assigned to the subject; an assignment without roles remains an assignment. |
| Own Event registration | Event title, saved dates/location needed to attend, own arrival/departure and saved personal dietary information. Event general-description output additionally requires the actual viewer's separate effective Event-description Read under GC02's B-qualified reconstructed scope. |
| Own invoices | Source-owned pool context, invoice reference/date, original/corrected amounts and descriptions, status/rejection information, existing recorder attribution and guarded own-proof route. |
| Personal financial participation or saved obligation | Actual pool context, membership/factor/exemption/adjustments, signed saved responsibility and settlement state, applicable payer/beneficiary components and source-owned warnings/notes. |
| Containing list/plan general description, Event general description and Activity shared text | Only when the corresponding separate effective information permission permits that additional output; Event-description scope is B-qualified as explained below. |

GC02's Approved later Event-description decision is recorded with **B-qualified scope** because its original request packet is unavailable. That scope applies the separate Read of the entire Event general description to every output, including cards, API responses, export and the independently permitted surviving-own-registration component. Retained registration does not bypass a later description restriction. The information Allow does not itself enumerate Events or restore ordinary Event-page entry, and this separate description gate does not remove the other previously approved own-registration fields. The older unconditional description wording remains historical evidence, not a second current rule. [D: V GC02; B: B-P GC02; H: M §5.2 for the remaining own fields]

The own-dietary output includes all saved choices and additional text, including allergy information and comments. A later setting that hides an editing control does not erase or hide already-saved own information. Event-owned validation, deadline and edit-authority rules continue to govern changes; this reading basis does not restore a denied edit action. [H: M §5.3]

Full descriptions are readable as their approved fields, including logistics/contact information the author actually placed there; expansion is acceptable, permanent truncation is not. Private account contacts, credentials and unrelated records are not fetched because an allowed description mentions a person. [M §§5.1–5.4]

Browser-local Packing marks, needed-by-everyone grouping, Activity requirements and recommendations do not automatically become saved personal assignments. The base's generic reference to personal marks must not invent a source-owned commitment. Actual owned Drivers offers must be discovered even when no passenger exists. [M §5.2]

Financial responsibility follows actual registration → Profile and the finance-owned payer/beneficiary relationships. Recorder attribution is a distinct audit relationship; entering an unassigned expense does not itself create a continuing personal right to it. Include surviving records across applicable closed/organizer-only pools, covered beneficiaries without payer rows and correcting saved shares. Reuse Invoice calculations, saved evidence and presentation; do not recalculate in the summary or treat current pending settings as historical evidence. Proof delivery reuses the source owner's guarded route and file boundary, not a stored raw path or unguarded URL. [M §5.4]

This is current-source reading, not new retention. Removed assignments disappear; actual source cascades apply; separately retained financial shares may survive invoices/proofs. Permission work does not settle pending Event/finance deletion-retention choices by creating a historical contribution database. It initiates no payment and authorizes no otherwise-denied mutation. [M §5.5]

### 13. Mandatory access-change review, privacy and nonveto behavior

A human initiating operation that can change access uses the common review interface. Changes to Everyone, Profile, Guest, Full account or Participant present the changed settings and possible effects without evaluating affected people. A direct Personal change assesses the selected Profile's actual before and after rights and surviving contributions, including rights preserved by another source. Other access-changing operations retain their existing assessment scope. An assertion of no affected contributions requires assessment of the scope it describes. [M §§6.2–6.3; 19 November audience-review amendment in AUTHORIZATION]

The review identifies the intended change and actual actor/subjects; assesses affected contributions; projects permitted instructions, consequences, supported actions and owner/lock guidance; executes any chosen contribution action through its original guarded module operation and separate confirmation; refreshes; presents confirmable warnings; and rechecks current authority/material consequences before committing the otherwise valid initiating action. [M §6.2]

Remaining or locked contributions do not veto the initiating operation. A warning acknowledgement grants neither permission nor a deadline exception. A manager does not gain authority over every affected child by viewing the review. Separately confirmed contribution actions commit immediately; abandoning the later settings or transfer interaction does not roll them back. R8 still governs values submitted together in a normal save, not an application-wide transaction spanning unrelated already-confirmed actions. [M §6.2]

Assessment must be complete within its required scope, and the recipient-facing projection is limited to the actual viewer's authority. Do not expose hidden resource identities, per-hidden-record placeholders, hidden contribution counts or owner referrals through a pretransfer/manager review. Use the approved general disclosure-limitation warning where appropriate. Limited views must represent their actual coverage. INFO01's participant aggregate, AD03's group total and PL05's link aggregate have their own expressly approved contexts. [M §§2.25, 6.3]

Current before/proposed assessments and material-consequence checks bypass ordinary TTL reuse. The shared cache retains the independent retained-own, guarded remedy and nonveto behavior.

The [Personal change amendment](AUTHORIZATION.md#operative-amendment-event-preparation-and-personal-change-notifications--2026-11-19) replaces the earlier in-app notice design. A committed change to actual named Personal permission cells uses existing email delivery to the affected Profile's current controller. The message identifies the acting Profile and change time. General-audience, Group and association effects select no mail recipients. No notice job, store, receipt or visit history is part of this design.

When ordinary Read is denied, the existing common entry may show inline guidance for the current controlled Profile's exact saved commitment and the owning Profile's display name. The guidance does not open content or disclose contact details. Loss of entry, lack of a reachable address and delivery failure preserve the saved commitment and the organizer's existing authorized controls. RF02 remains rejected. [D: 19 November Personal change amendment; RF02]

### 14. Shared adoption and remaining boundaries

Routes/middleware handle request/session context and useful early checks. The existing module controller normalizes its request and orchestrates its feature. The module-owned guarded operation authoritatively checks current permissions, target containment, ownership, deadlines and business rules. Contribution readers return permitted current facts and supported action availability without mutating. Shared composition calls readers and source operation contracts; its browser actions enter the source module's normal HTTP route. Database services retain persistence/transaction responsibility and no competing policy interpretation. [M §4]

Reusing a low-level assignment mapping function is not enough when existing routes carry material authorization checks; the target must reuse a genuinely guarded operation. Controllers are not wholesale moved into the contribution feature, and finance is not moved into an Event/summary controller. U04/U05 host placement and Event, Survey, deadline and standalone Activity feature choices retain their owners. [M §§4.1, 7]

For the existing Event, v054 adoption binds organizer entry, roster and ordinary cards to their separate read and action guards. The Event registration link keeps its identity and checks the issuer when created. The receiver's current checks remain independent. Event deletion cannot confer protected Delete over a linked child. Organizer Finance temporarily uses Configure Event for its reads and writes with ordinary Read. Profile attribution and saved participant relationships are separate prerequisites of the commands that need them. The approved legacy Event grants convert only at their original sources under E1–E3. Remaining Event and Finance conversion choices and the separate Finance permission model belong to their current owners. [D: 19 November shared Access, temporary Finance and command prerequisites amendments]

The one shared contract must reach permission editors, links, all read paths, query selection, protected information projection, source actions, contribution discovery, profile transfer and access-change review. This specification supplies design obligations and recovered acceptance considerations, not application conformance or measured performance. The original P04/P18/composite statuses are not wholesale approved because narrower choices were settled. No new policy question is created solely by incomplete source tracing. Any genuinely new conceptual change must be presented directly under the recorded approval policy and 3–5-genuine-decision cluster rule; recovery itself grants no new product or implementation consent.

Writer adoption includes all existing legacy/current policy operations, creation/default/Duplicate paths, imports, maintenance and migrations at their actual owners. Helpers using a caller-supplied manager do not own the outer commit. Existing feature/DBAL boundaries remain: the feature validates/compiles/decides and DBAL supplies reads, locks, transactions and atomic persistence. [All current P3–P11 contracts](FUTURE_PHASE_CONTRACTS.md) remain operative; later phases and original module rules below are not retired by this representation change. Foundation acceptance requires real direct/batch/query parity, privacy, conflicting/concurrent writes, immutable input capture, TTL/rollback/error behavior, preservation-complete new-migration checks and measured cold/warm/mixed load/memory through the actual intended settings. The few-ms objective includes the required mixed simultaneous workload; no warm-only microbenchmark proves it. Report unrun boundaries and refusals explicitly.

## Part II — Modules, defaults, conversion and integration

**Document status:** this module/default material originates in the documentary reconstruction of 27 October 2026. Its original no-execution boundary belongs to that archive recovery, not to the current approved foundation task. The later D1/D2/G1 approval permits ordered P2/P3 foundation work, matching new migrations and owned disposable verification after concept reconciliation. Installed conversion/cutover, P4+ route/UI activation, unrelated domain work, deployment and external messaging remain outside that approval. This concept records intended behavior, not an executed implementation or test result.

The supplied reconstructed r51 package is an **unauthenticated base**. Its original files remain preserved separately. This document distinguishes recoverable historical text, current visible user directions and later packet summaries whose original bytes have not survived. It does not authenticate the entire attachment by calling one nested directory “authentic”.

### 1. Evidence and interpretation rules

The following aliases identify exact preserved files rather than new sources of authority:

| Alias | Exact package-relative source |
|---|---|
| H | `history/authentic_r38/Surveyor_Permission_Model_Handoff_2026_10_20/` |
| M | `H/CURRENT_MODEL.md` |
| REG | `H/baseline/Surveyor_Permission_Rework_Handoff_2026_10_20/decisions/FULL_DECISION_REGISTER.json` |
| ST-P | `H/APPROVAL_REQUESTS_AS_PRESENTED.md` |
| ST-D | `H/NEXT_CLUSTER_DESIGN.md` |
| ST-S | `H/reviews/NEXT_FULL_FEATURE_FINDINGS.md` |
| CODE | `H/baseline/Surveyor_Permission_Rework_Handoff_2026_10_20/source/Surveyor-ts-migration/` |
| B-M | Supplied reconstructed `CAPABILITY_AND_DEFAULTS_MATRIX.md` |
| B-P | Supplied reconstructed `POST_R38_REQUESTS_RECONCILED.md` |
| B-I | Supplied reconstructed `INTEGRATION_AND_ACCEPTANCE.md` |
| B-ST | Supplied reconstructed `external/STANDALONE_ACTIVITY_FEATURE_HANDOVER.md` |

**E** identifies the preserved earlier Event Functional Design v0.12 Markdown and JSON at `H/baseline/Surveyor_Permission_Rework_Handoff_2026_10_20/events/`. Its `concept_decision_record` preserves R1–R9 statuses, amendments and provenance; the original R request files are under that baseline's `history/requests/`. Read the auxiliary trace in `readiness/authority/AUXILIARY_AUTHORITY_TRACE.md` for V/R, early C/D and transferred deadline authority outside the main disposition counts. These Event-owned records supply integration constraints, not a new shared permission feature scope.

**D** means the visible user reply directly establishes the stated direction. **H** means the statement is supported by inspected historical text; the independently recorded identities of M, REG and ST-P/ST-D/ST-S match the recovered bytes. **B** means the stated scope is recoverable only as the supplied reconstructed base's interpretation of a post-r38 request. **N** means a new documentary source inspection. A bare visible “approved” authenticates that decision status; it cannot, by itself, recreate an unavailable question's exact wording. A B-qualified scope therefore remains an interpretation without erasing its actual Approved status.

These five file identities were checked during this recovery:

| File | Bytes | SHA-256 |
|---|---:|---|
| M | 425,794 | `c26e0c9f8387922e7fffd33d1675b5ff9cffe45365a16a86b2ecee5b345f6432` |
| REG | 414,919 | `ac11861d3dcde29836cf69e7df64ade6dcc502220e0ea5cfd6bf939a970c0eff` |
| ST-P | 11,211 | `0ab53102cba455252ffffbb538c9fe3c8bd0b56f54ae5383cc46dc0d3be14c7b` |
| ST-D | 22,850 | `2af114a4438d86d0dbe49c9552b6f4fed82ac58637f9cae0d8b71b0253576e15` |
| ST-S | 16,041 | `ba952239f084cab5eb8b315626fe01c16c073e4934f051b473c981bc376b374d` |

Historical text describing Pending ST requests remains immutable history. The later visible ST01–ST04 approvals and transfer to a separate Activity feature govern current status. The same rule applies to earlier now-resolved default questions. No historical record is rewritten to pretend that a later reply was already present.

### 2. Finite capability boundaries

#### 2.1 Shared actions and actual supported applications

Common definitions belong to the shared catalogue. Module-specific definitions use that same catalogue, canonical finite policy cells, shared compiled/effective resolution, Access editor and link selection. Common policy validity is separate from whether the current host binds a business operation; specialized definitions retain their actual scope. An Event registration is not automatically a generic editable item, and a Survey record acquires no new operation by analogy. These are the directed EC01 classification rules and later universal-owner clarification, with EC02/EC03 finite scope retained. [H: M §2.16; repository profile, 2026-10-30; D1/D2, 2026-11-05]

| Definition | Bounded meaning |
|---|---|
| Ordinary Read | Open the actual resource as the current viewer; information and action checks remain separate. |
| Read general description | Read the applicable root description inside an independently permitted ordinary, coordinator or surviving-own-contribution context; information permission alone grants no ordinary entry. |
| Read participants | Read actual local participant relationships at the particular resource; not a global directory. |
| Contribute for oneself | Packing take/release own assignment; Drivers join/leave an existing offer as passenger. Activity has its own finite Manage own assignments capability. |
| Add items | Existing complete valid module entry creation within its containing collection. It is not top-level resource creation or Event registration. |
| Edit item titles / descriptions | Edit the supported entry's corresponding field, independently of the root title or description. |
| Remove items | Remove the whole supported entry with that operation's actual dependent-record effects; not resource deletion. |
| Manage own items | Containing-root capability plus actual saved ownership, enabling only the finite operation set in §3. |
| Manage other people's assignments | Existing supported coordination at the actual resource. Activity's complete existing recommendation workflow is included. |
| Edit resource title / general description | Existing separate root actions; no new inline control is implied. |
| Edit header image | Existing upload, replace and removal operations. |
| Manage archival | Existing archive, restore and supported independent automatic-schedule pause/resume; personal hide and permanent deletion remain different. |
| Duplicate | Existing supported root duplication, with source/destination checks and ordinary destination initialization. |
| Data export | Only actual adopted exports, currently the Activity schedule and Event participant export; no invented Packing/Drivers export. |
| Read / Manage Event connections | Two independent common connection capabilities, with the exact required inheritance and operation contract in §6. |

Common Manage other people's assignments preserves the actual existing operations. On Packing and Drivers it permits the supported removal of another person's saved assignment or passenger place; it does not introduce adding, transferring or impersonating another person. Their ordinary self-assignment flows act on the active Profile. Activity additionally retains assigned-role replacement among current slot assignees within configured roles/quotas and its complete AC03 recommendation workflow. Plan-role creation and offered-slot-role configuration stay separately governed. Ordinary coordination grants no missing participant identity or other protected information. The Drivers/Activity own-offer/own-slot alternatives and Packing's deliberately absent individual-removal owner shortcut remain as specified in §3. [H: M §2.29; P02/AC03/RD03]

**Current target:** permissions are on the containing root plus genuine item-ownership alternatives. The later PC01 expressly rejects a generic per-item permission layer. References in earlier M §2.16 to item policy rows are historical conversion proposals; they are not current permission-store architecture. No per-slot matrix, item-level policy hierarchy or generic item-parent evaluator may be inferred. [D: PC01; H: M §§2.16–2.18]

#### 2.2 Separate module definitions

| Module | Finite definitions |
|---|---|
| Packing | Arrange items; change item capacity; set needed-by-everyone. |
| Drivers | Arrange offers; change offer capacity; manage assignments for own offers. |
| Activity | Arrange slots; change slot capacity; edit slot start/end times; configure offered existing slot roles; create plan roles; manage shared-text fields; edit existing shared-text contents; read shared-text fields; manage own assignments; manage assignments for own slots; manage participation requirements; change whole-plan dates. |
| Event | Attendance, contacts and dietary information are three distinct Event outputs with complete finite fields and consumers in §7.2. Later GC01 location and paired-date edit scopes are retained as B-qualified reconstruction. Other Event actions remain with their recorded owner and approved catalogue. |

Ordering and capacities are separate definitions for the three modules; they are not one globally shared capacity or ordering permission. Offered-slot roles, plan-role creation and assigning a person to a role are distinct. Activity whole-plan dates do not alias Event dates or individual slot times. [H: M §§2.11–2.16, 2.23, 2.31–2.32]

#### 2.3 Information permissions inside independently permitted contexts

The host first establishes an authorized context: ordinary page entry, permitted coordinator inspection, or the approved surviving-own-contribution component. It then evaluates the same Read general description / Read shared-text fields permission for that actual viewer. A person who lost ordinary page Read may still receive those outputs inside a retained own-contribution component when the information permission allows them. An information Allow alone does not enumerate resources, create page entry or permit a mutation. [H: M §2.3]

A denied description or Activity shared-text permission omits that output even from a retained own-contribution component; the old commitment does not bypass a later information restriction. Independently retained own item/role descriptions, counterpart identities and the exact own dietary/financial/referral outputs retain their separate contracts. A coordinator or pretransfer receiver uses their own current authority, not the subject's own-record entitlement. [H: M §2.3]

GC02 applies this separation to the whole Event general description under the **B-qualified later reconstruction** of its Approved scope, including retained own-registration output. Part I §12 states the precise output boundary and the missing-original-packet limitation. Other approved own-registration logistics and personal information keep their existing contracts. [D: GC02 status; B-P: GC02]

The same information result governs page/API output, contribution components, overview card text/browser attributes, exported content, duplication, settings prefill and editing hints. In overview search, the description-match branch must be authorized before matching/counting/pagination; hiding the displayed text after a search hit is insufficient. Ordinary authoring still requires relevant resource/feature Read under AT02. These contextual rules avoid inventing a global source-page entry prerequisite for every approved retained output. [H: M §2.3]

### 3. Genuine ownership alternatives and finite item actions

#### 3.1 Two independent routes to the same supported operation

An actor may use an ordinary containing-resource action, or a separately effective containing-root own-item capability combined with the actual saved item-to-Profile ownership relationship. Required resource/feature Read, target containment and module constraints still apply. An ordinary-action Deny does not erase an independently allowed own-item route; denial of the own-item route does not erase an independently allowed ordinary route. Neither route grants another action. [H: M §2.17]

Root ownership, item ownership, being assigned, Event registration and the existence of a personal permission header are distinct facts. Initial Packing items and Activity slots can lack a stored owner. They remain ownerless unless the source-owned operation actually establishes ownership. Do not backfill an owner from the root creator, a current assignee or a policy row. [H: M §§2.12, 2.17–2.18]

| Operation | Packing own-item route | Drivers own-offer route | Activity own-slot route |
|---|---|---|---|
| Edit stored title | Yes | Yes; this is the offer's stored title, not the driver's Profile name | Yes |
| Edit description | Yes | Yes | Yes |
| Change module capacity | Yes | Yes | Yes |
| Remove whole entry | Yes | Yes | Yes |
| Set or clear needed-by-everyone | **No, including the creator** | Not applicable | Not applicable |
| Change slot start/end times | Not applicable | Not applicable | Yes |
| Configure offered existing plan roles | Not applicable | Not applicable | Yes |
| Reorder collection | No | No | No |
| Create plan roles | Not applicable | Not applicable | No |
| Act on another person's assignment | No common own-item authority; see the separate module actions below | Separate capability | Separate capability |

The separate **Drivers manage assignments for own offers** allows removing an existing passenger from the actor's own offer. It does not add or transfer other passengers. The separate **Activity manage assignments for own slots** allows removing a current assignee and changing roles among existing same-slot assignees, within already configured roles and module constraints. It does not add new assignees, create plan roles or configure offered roles. [H: M §§2.17, 2.19]

The former Packing item-owner shortcut for removing another individual's assignment is deliberately absent from the finite own-item set. Ordinary independently held coordination may still allow that operation. Whole owned-item deletion can remove its dependent assignments without requiring individual-assignment management as an extra prerequisite. This is the disclosed difference between removing one person's commitment and deleting an entire owned entry. [H: M §§2.17, 2.30]

Owning all current entries does not grant collection ordering. Manage own items is not a synthesized ordinary Use result for unrelated sharing decisions; D01-M must still evaluate the capability being changed. No individual owner grants, ownership snapshots or current-member lists replace the live relationship. [H: M §§2.17–2.18, 2.31]

#### 3.2 Add, later edit and whole removal

Add authorizes the module's existing ordinary valid initial entry payload: Packing title/description/capacity; Drivers stored offer title/description/capacity and real acting Profile; Activity day/title/description/times/capacity and already-existing plan roles. Creating a new plan role remains separate. Requiring every later-field-edit capability to Add would introduce an unapproved restriction. FD04 is the explicit flag exception. [H: M §2.16]

Whole-entry removal keeps actual dependencies: Packing assignments, Drivers passengers and Activity slot assignments/assignment roles/offered roles and recommendation records that use the deleted slot as source or target. It does not delete unrelated entries or all plan role definitions. No extra participant-Read prerequisite is created solely because the operation removes dependent assignments: an otherwise readable and authorized whole entry may be removed without authority to see every dependent assignee. This does not disclose hidden participant information. Existing confirmations remain module-owned. Shared C03 review governs access-changing operations; no generic new confirmation/review system for every content deletion is inferred. [H: M §2.30]

#### 3.3 FD04: needed-by-everyone has no creator shortcut

The user explicitly required genuine specific ordinary authority for this list-wide action even when the actor created the item. The operation includes **setting and clearing** the flag and selecting an initial true value. Actual protected ownership of the containing root remains sufficient authority; the direction does not invent “manual grant only” or “permission manager only” restrictions. [D: FD04; H: M §2.32]

Supported new-root setup and Duplicate create a genuinely owned destination, so ordinary new-root ownership can authorize valid initial true values. There is no need to Read a nonexistent root or hold the source resource's flag-edit capability merely to copy readable content into a valid newly owned root. Packing Quick Add has no flag input and keeps its false default. No new flag control, silent stripping or compensating creator grant is selected. [H: M §§2.16, 2.32]

The flag does not prevent other independently allowed edits or whole deletion. Its existing content behavior remains: “Everyone” display replaces names for flagged rows; normal Take is hidden for unassigned viewers while existing assignees retain Remove; flagged rows group first; specified Packing participant/open/empty counters omit these items. Setting the flag does not itself create/remove assignments, change capacity, reorder saved positions or alter packed markers. Existing source assignment validation does not make the flag alone an assignment prohibition. The flag's label is not the permission-system Everyone audience. [H: M §2.32; N: `CODE/src/controller/packingController.ts`, `fetchForView`, `quickAddItem`, `updateRequired`, `assignItem`]

### 4. Complete recovered creation-default matrix

#### 4.1 How to interpret a starter

All values below are **initial policy inputs**, not an immutable effective result or runtime fallback. An authorized creator may change them in the ordinary common draft. Initial display, contextual creation, duplication and validation recovery use the same applicable initializer; explicit submitted choices survive retry. Resource and authorized permission choices save together under R8. Existing resources are not reset when defaults change. [H: M §§2.21–2.34]

Profile includes identified guest and full-account Profiles. Everyone includes anonymous visitors only where the relevant capability exists and its own entry requirements allow use. “All audiences Inherit” means no initial explicit Allow or Deny for that action/responsibility. Owner protection and applicable independent or inherited sources are still evaluated normally. [H: M §§2.6, 2.21]

| ID | Exact recovered resource/action scope | Initial ordinary Use input | Evidence |
|---|---|---|---|
| ND01 | New Packing, Drivers, Activity ordinary Read | Profile Allow; no initial Everyone ordinary Read Allow | H §2.21 |
| ND02 | New Packing Read participants | Profile Allow | H §2.21 |
| PV06 | New Drivers Read participants, including providers/passengers on other offers | Profile Allow | H §2.20 |
| ND03 | New Activity Read participants | All audiences Inherit | H §2.21 |
| C03-C | New Packing, Drivers, Activity Read general description | Everyone Allow; information alone grants no ordinary page entry | H §§2.3, 2.18; not a new-Event default |
| C03-D1 | New Activity Read shared-text fields | Profile Allow; information alone grants no ordinary page entry | H §§2.3, 2.18 |
| ND04 | New Activity Manage own assignments | Profile Allow | H §2.21 |
| ND05 | New Activity edit existing shared-text contents | Profile Allow | H §2.21 |
| ND06 | New Packing Contribute for oneself | Profile Allow | H §2.22 |
| ND07 | New Drivers Contribute for oneself | Profile Allow | H §2.22 |
| ND08 | New Packing and Activity Add items | All audiences Inherit | H §2.22 |
| ND09 | New Drivers Add offers | Profile Allow | H §2.22 |
| OI03 | New Packing, Drivers, Activity Manage own items | Profile Allow, evaluated with real saved ownership | H §§2.17–2.18 |
| OM02 | New Drivers manage assignments for own offers | Profile Allow, finite removal-only scope | H §2.19 |
| OM03 | New Activity manage assignments for own slots | Profile Allow, finite current-assignee scope | H §2.19 |
| ND10 | **Every applicable resource creation**: Edit header image, including Event and applicable contextual/Duplicate paths; Survey when/as adopted | All audiences Inherit | D general direction; H §2.24 |
| ND11 | New Activity whole-plan start/end date maintenance | All audiences Inherit | D/H §2.24 |
| ND12 | New Packing, Drivers, Activity Manage archival | All audiences Inherit | D/H §2.24 |
| DP02 | New Packing, Drivers, Activity Duplicate | All audiences Inherit | D/H §2.26 |
| DP03 | New Activity existing schedule export | All audiences Inherit | D/H §2.26 |
| SD01 | New Activity Manage shared-text fields | All audiences Inherit | D/H §2.28 |
| SD02 | New Activity Create plan roles | All audiences Inherit | D/H §2.28 |
| SD03 | New Activity Configure offered slot roles | All audiences Inherit | D/H §2.28 |
| RD01 | New Packing, Drivers, Activity root title editing | All audiences Inherit | D/H §2.29 |
| RD02 | New Packing, Drivers, Activity general-description editing | All audiences Inherit | D/H §2.29 |
| RD03 | New Packing, Drivers, Activity common management of others' assignments | All audiences Inherit | D/H §2.29 |
| ED01 | New Packing, Drivers, Activity item-title editing | All audiences Inherit | D/H §2.30 |
| ED02 | New Packing, Drivers, Activity item-description editing | All audiences Inherit | D/H §2.30 |
| ED03 | New Packing, Drivers, Activity whole-item removal | All audiences Inherit | D/H §2.30 |
| OD01 | New Packing collection ordering | All audiences Inherit | D/H §2.31 |
| OD02 | New Drivers collection ordering | All audiences Inherit | D/H §2.31 |
| OD03 | New Activity collection ordering | All audiences Inherit | D/H §2.31 |
| FD01 | New Packing item capacity | All audiences Inherit | D/H §2.32 |
| FD02 | New Drivers offer capacity | All audiences Inherit | D/H §2.32 |
| FD03 | New Activity slot capacity | All audiences Inherit | D/H §2.32 |
| FD05 | New Activity slot start/end times | All audiences Inherit | D/H §2.32 |
| FG01 | New Packing needed-by-everyone on/off | All audiences Inherit; FD04 authority exclusion still applies | D/H §2.33 |
| PN02 | New Activity Manage participation requirements | All audiences Inherit | D Approved; exact starter scope B-M/B-P |
| CN01 | Every applicable new entity: Read Event connections and Manage Event connections, independently | Both all audiences Inherit; mandatory linked-Event positive inputs remain | D amended scope; B local starter formulation |

**Management starters:** MG01, MG02 and MG03 independently choose all-audience Inherit/no initial Allow for **Share**, **Appoint** and **Pass**, respectively, across every currently approved applicable finite capability on every supported new Packing/Drivers/Activity root. This does not choose unaddressed Event or future unapproved-capability values. It grants no ordinary Use and does not narrow broad AD manager inspection. [D/H: M §2.33]

**Existing Events are not a creation default:** GC02's supplied later summary records one-time Profile Allow/no Everyone Allow for existing Event description Read. Its visible approval is preserved, with exact scope B-qualified. The future new-Event description starter remains unselected by that record. C03-C must not be used to fill it by analogy. [D status/B-M, B-P]

**Provisional new Event starter:** The [18 November decision](AUTHORIZATION.md#operative-amendment-link-issuance-and-provisional-event-creation--2026-11-18) maps the actual current Event creation defaults into the existing prepared capabilities for both ordinary creation and the destination of Duplicate. The Event rework retains ownership of the final catalogue and starters. Existing Event conversion and the already settled header and connection cells retain their separate rules.

### 5. Existing-resource conversion and its limits

#### 5.1 General preservation rule

OI02 preserves the specified continuing legitimate behavior, including future members of the same qualifying audience and later genuinely owned entries. It does not just enumerate today's people. Each bounded conversion uses an actual stored/consumed legacy source at its original resource and mapped person/audience policy. Owner masks, empty headers, browser controls, a presently exposed payload, item membership or a current-member snapshot do not create migration grants. [H: M §§2.6, 2.10, 2.16–2.18]

Legacy broad Public and Guest positive inputs map to Profile; legacy Authenticated maps to Full account. The new Everyone policy remains empty/Inherit during these migrations. Terminal denial is not a stored Everyone Deny. Actual Participant identity remains its approved live relationship. MC01 rejected manufacturing a blanket Profile Read grant from standalone/session or Event-registration entry bypasses. C03-C/D1 new-resource defaults do not override this migration rule. [H: M §§2.6, 2.18]

The [O1 amendment](AUTHORIZATION.md#operative-amendment-verified-legacy-orphan-cleanup--2026-11-19) permits the
system migration to remove an original permission row when direct canonical UUID lookup proves its supported
typed object is absent while writers are stopped. Its scope covers Event, Packing, Drivers and Activity roots,
Packing and Drivers items, and Activity slots. An existing item with a broken parent link remains outside the
cleanup. Absent objects produce no normalized policy, and other original rows retain their preservation rules.

#### 5.2 Recoverable finite root/source maps

Every target in this table is a separate Use Allow at the original supported root/personal/mapped-audience source. This table does not authorize executing a migration. [H source sections are listed immediately after the table.]

| Actual legacy input | Recovered target |
|---|---|
| Packing/Drivers root `ACCESS_VIEW` | Ordinary Read and separate self-contribution; PV03 also supplies separate local participant Read. |
| Activity root `ACCESS_VIEW` | Ordinary Read, AR01 Manage own assignments, and AT01 existing shared-text content editing through its adopted mapping. |
| Event/Activity actual `ACCESS_PARTICIPANTS` | Common local Read participants; Event also supplies each INFO02 attendance, INFO03 contacts and INFO04 dietary Use. Historical supported Activity slot sources are subject to the PC01 conflict below. |
| Activity root `MANAGE_REQUIREMENTS` | Separate shared-text field management and retained participation-requirements management. |
| Activity root `MANAGE_ASSIGNMENTS` | Existing common others-assignment/recommendation scope, Create plan roles and the EC03 offered-slot-role configuration mapping. This is not every unrelated legacy use of the same bit. |
| Actual Packing/Drivers root `MANAGE_ASSIGNMENTS` | Existing common management of other people's assignments, limited to the supported saved-assignment/passenger-removal operations at that same resource and original personal/mapped-audience source. No new assignment/transfer action or item policy is introduced. |
| Packing root `ITEM_EDIT` | Entry titles, descriptions, Packing capacity, Packing ordering and needed-by-everyone. |
| Drivers root `ITEM_EDIT` | Entry titles, descriptions, Drivers capacity and Drivers ordering. |
| Activity root `ITEM_EDIT` | Entry titles, descriptions, Activity capacity, Activity ordering, slot times and Configure slot roles. |
| Supported Packing/Drivers/Activity root `ITEM_EDIT_DESC` | Entry descriptions only. |
| Activity root `ITEM_EDIT_META` | Slot times only. |
| Supported Packing/Drivers/Activity root `ITEM_ADD` | Common Add items at the containing root. |
| Supported root `ITEM_DELETE` | Common Remove items at the containing root. |
| Supported root `EDIT_TITLE` / `EDIT_DESC` | Equivalent root title / root general-description edit respectively, not child-field authority. |
| Actual root `EDIT_META`, Event/Packing/Drivers/Activity | Edit header image and Manage archival; additionally Activity Change whole-plan dates. Remaining legacy consumers are not silently discarded. |
| Supported root `DATA_DUPLICATE` | Existing Duplicate action, with separate Read and destination creation checks. |
| Actual Activity/Event root `DATA_EXPORT` consumers | Existing schedule/participant export, with independent output/information checks. No new list export. |
| Actual legacy permission-management source | AM01 independent Share/Appoint/Pass Allows for the approved finite applicable target mapping at that same source; no Use, Read or future wildcard. |

Sources: M §§2.6–2.13, 2.16, 2.23, 2.26–2.27, 2.29; the historical finite caller inventory at `H/history/33_previous/reviews/NEXT_FULL_FEATURE_FINDINGS.md` §§4/6 records the actual Packing/Drivers coordination consumers. OI02's targeted existing-root Profile Allows separately preserve Manage own items, the applicable Drivers/Activity own-item assignment actions and the specified formerly always-available description/shared-text information outputs. These initializers use live ownership and audiences; they do not grant ordinary Read or general maintenance/coordination of every item. AM01 management conversion is independent. OM01 was withdrawn as redundant; it is not an additional approval. [H: M §§2.18–2.19]

The finite EC03 changes deliberately make narrow title/capacity settings usable without a second broad metadata prerequisite. Offered-slot-role configuration includes removal as well as addition; the actual Activity assignment-management source receives that configuration right without the old extra metadata gate. These are disclosed compatibility differences, not assertions that old code already behaves that way. [H: M §2.16]

#### 5.3 Superseded item policy mappings must not be hidden

M §2.16 historically described same-item mappings from item `EDIT_TITLE`, `EDIT_DESC`, `EDIT_CAPACITY`; Packing item `EDIT_META` to title/description/capacity/flag; Drivers item `EDIT_META` to stored title/description/capacity; Activity item `EDIT_META` to times/offered roles; Activity item `MANAGE_ASSIGNMENTS` to offered roles and bounded coordination; supported item `ITEM_DELETE` to removal. It explicitly said item sources were not promoted to roots and installed item policy rows had not been inspected. [H: M §2.16]

**Current correction:** PC01 rejects a generic item policy layer and permits actual item ownership with the containing resource's finite capabilities. R12 supersedes M7's retention of original permission rows for proven existing items. The native migration retires those rows without promoting rights to a root or changing actual items, assignments or ownership. Installed row distributions remain unknown. [D: PC01; 25 November R12]

#### 5.4 Later conversion summaries

The base records GC01 converting actual Event Edit Meta to separate Event location and paired-date editing, GC02 initializing existing Event description Read, and CN02 giving bounded genuine connection-operation sources connection Read at their actual saved source. Their user statuses are Approved; their exact post-r38 proposal semantics survive only as B-P/B-M summaries. They are not new unconditional mapping authority. PC03 explicitly denies converting Participant registration or connection coordination into ordinary child content access. [D statuses and PC03 direction; B scope]

FD04 expressly removes the item-creator flag shortcut without compensating grants. AR01 deliberately changes formerly restrictive Activity self-assignment eligibility. ST02 narrows standalone recommendation targets within the transferred Activity feature. These are explicit exceptions to a simplistic “all old observable behavior survives” interpretation of OI02. [D/H]

Original P18 remains a broader unresolved composite; these finite choices do not convert it into wholly Approved. Original P04 likewise retains its historical Revision requested status with approved subparts applied. Their exact original records remain in REG. [H: REG P04/P18]

### 6. Events: connection authority, ordinary content and cards

#### 6.1 Exactly two mandatory positive connection inputs

Every applicable actual link accepts the identified Profile's positive Event **Use** result for each of Read Event connections and Manage Event connections. Each is independent. Manage also requires connection Read. Neither implies the other, ordinary child Read, a sharing responsibility or Event registration. Anonymous visitors do not receive Event inheritance. A deliberately broad grant of the specific connection capability can qualify an identified Profile. [H: M §2.15; D: CN01]

A positive required connection input is a mandatory floor while the relationship exists. A child owner cannot suppress it with a local named Deny or a deselection. The local decision remains stored and may become effective when the required source ends. Source Deny/absence provides no mandatory positive right; it does not erase an independent local child grant through this positive-only path. No owner transfer or permanent personal grant is created. [H: M §2.15]

The mandatory floor is general to applicable connected entities; the user specifically rejected restricting it to three list/plan kinds and explicitly included potential Surveys. This is a general integration rule, not authorization to implement Survey adoption or every hypothetical entity connection. [D: CN01]

#### 6.2 What connection inspection discloses

Connection Read permits the actual entity title/type, current Event title/identity/relationship and actual entity owner's display name. The title itself may be sensitive, and linking confirmation must disclose that consequence. The design does not substitute a sanitized second title. This panel is not a reduced ordinary child page. Description, contents, participants, contributions, files, financial details and contacts remain independently governed. A title opens ordinary content only when ordinary child Read allows it. [H: M §2.15]

PC03 rejects conflating Event connections with access to lists/entities. Its rationale governs every caller: coordinators see and manage attachments using the connection rights; the actual audiences determine entity access. Participant registration alone must not become connection Read or child content Read as a compensating migration. [D: PC03]

#### 6.3 Connection-operation matrix

Every “Read” in this table means **Read Event connections**, not ordinary entity-content Read. [H: M §2.15]

| Operation | Required current authority |
|---|---|
| Attach an unlinked entity | Independent child connection Read + Manage, and destination Event connection Read + Manage. |
| Replace Event A with B | Independent child connection Read + Manage excluding Event-derived authority, and both connection rights at B. |
| Unlink through child | Current child connection Read + Manage; the mandatory Event source may supply them. |
| Unlink through current Event | Both current Event connection rights, with the actual matching relationship rechecked. |
| Change optional accepted pairs | Current child Use plus matching management for every changed pair; proposed inheritance cannot authorize itself. |

Actual child ownership and legitimate independent local sources can supply child consent. A previously accepted local personal grant remains independent; it is not clawed back based on issuer history. The authorized linking action establishes its disclosed mandatory minimum without requiring Share for every resulting recipient. Either authorized side may unlink without a second-side veto or individual per-recipient management checks. It does not delete, archive or transfer the child. A combined submission containing an unauthorized optional edit remains wholly unsaved under R8. [H: M §2.15]

Optional inheritance accepts only exact capability/responsibility pairs actually supported on both sides. Each Use/Share/Appoint/Pass is independent. The current association owns its selection; ending/replacing it must not allow a former selection to silently revive on A→B→A. The mandatory positive two-Use floor applies to every actual supported linked entity, including existing qualifying links, as required by CN01. The October 30 initializer selected 70 optional pairs from the then-current common catalogue. The current permission preparation selects ten optional Use pairs when creating a Packing list, Drivers list or Activity with an Event, including deliberate copies. Two mandatory connection Uses remain separate. Attaching an existing tool does not apply this starter. This initializer selects sources and never creates grants or enrolls future keys. [P1 status](P1_STATUS.md) owns the applicable creation and Duplicate scope. Existing-association conversion follows its separately approved source preservation. Missing legacy relationship evidence cannot suspend required rights for a relationship already known to qualify. The evaluator core specifies local/source precedence and recipient eligibility. [H: M §2.15; repository initializer direction, 2026-10-30; Event permission preparation amendment, 2026-11-19]

#### 6.4 Ordinary Event attachment cards

The current target requires **Event ordinary Read AND child ordinary Read AND the Event card-display capability equivalent to existing ACCESS_ITEMS**. Actual Event registration may make a Participant policy applicable, but is not a blanket card prerequisite. A nonregistrant with the correct independent permissions qualifies; an inapplicable Participant audience cannot supply those permissions. [D: PN03]

This is distinct from the mandatory coordinator connection inventory. That inventory can identify and manage an unreadable attachment under its own exact contract. It does not need to acquire ordinary content access to do its job. Conversely, ordinary card access does not grant connection management. [D: PC03/PN03; H: M §2.15]

New source inspection confirms that the baseline uses a controller registration/Manage Assignments prefilter in `eventController.fetchForView` and a separate `ACCESS_ITEMS` condition inside the registered page branch in `event-view.pug`. The target predicates must replace such legacy assumptions during a future authorized implementation. Inspection is not evidence that this work has already happened. [N: `CODE/src/controller/eventController.ts:232–281`; `CODE/src/views/event/event-view.pug:230–262`]

### 7. Activity self-assignment, information and structural actions

#### 7.1 AR01 replaces the parallel registration permission gate

Activity Manage own assignments groups taking and leaving one's own slot/role commitments. Actual root-plan View grants supply its separate Use at the same converted source. The adopted target does **not** keep a parallel Event-registration/external-assignee permission gate for a person otherwise authorized through applicable sources. It also does not retain a hidden unconditional Leave entitlement after losing the required permission. Current ordinary Read, identity, actual slot containment, capacity, offered roles and independently applicable module/deadline rules remain. [H: M §2.8]

Registration still determines actual Event participation and its audience. This correction does not pretend a nonregistrant is an Event participant. Item View/action bits, item-owner masks, headers or seeing a page are not AR01 migration sources. [H: M §§2.6, 2.8, 2.14]

The supplied baseline still returns early for unassign and rejects nonregistered taking when `allowExternalAssignees` is false. That is old source behavior, not the approved target. Its page-level `canSelfAssign` calculation also follows the old external/registration rule. Reusing those checks unchanged would reintroduce the very restriction AR01 replaced. [N: `CODE/src/controller/activityController.ts:336–402,1730–1792`]

#### 7.2 Participant and information composition

Common participant Read covers local committed assignees and their actual supported roles/relationships. Event registrants who do not participate locally need authority for identities at the Event before being shown as candidates. Local participant reading does not reveal Event membership, attendance, contacts or dietary information. Pending recommendations and requirement overrides are not committed assignments. [H: M §§2.12–2.14]

Actual Drivers offer owners can see their passengers and actual Activity slot owners their slot participants without whole-list/plan participant Read. This does not reveal peers solely through coassignment, other slots or a person's whole-plan workload. Preserve existing retained counterpart/own-contribution scopes without inventing retained access to an owned-but-unassigned Activity slot after ordinary access is lost. [H: M §2.12]

The required participant omission notice reports **“+x participants you don't have the permission to view”** inside an otherwise authorized participant context. Apply permitted own/owner/counterpart rows first. Count distinct Profiles for that exact roster/slot/offer, not assignment rows or display-name collisions. Do not send hidden IDs, names or searchable attributes with the count; searching hidden names through the count is not permitted. Occupancy, capacity and source calculations remain complete. This exception is not a general hidden-resource count disclosure. [H: M §2.12]

Event attendance, contacts and dietary outputs each include necessary contextual names independently of general Event roster Read. Embedded permitted Event facts in Activity need their actual source information permission, not an additional Event page-entry prerequisite. Attendance enriches only independently visible rows; it does not create an Event-only person in an Activity output. [H: M §§2.12, 2.20]

The three separately approved Event information outputs retain their complete finite field contracts:

| Permission | Permitted existing output | Retained boundary |
|---|---|---|
| INFO02 — Read Event attendance | Saved arrival/departure, existing date totals and the contextual names needed to interpret them. | This Event output requires no additional general participant-directory permission. It grants no date editing. Inside Activity, PV04/PV05 still require actual Event attendance authority and independently visible rows, without an extra Event-page entry prerequisite. |
| INFO03 — Read Event contacts | Available account/guest email and identifying names, including the existing Event and Invoice email displays, selectors and search. | No new contact fields, credentials, editing or authority to send mail follows. Invoice financial actions and authorized notification delivery remain independently owned and guarded. Resolving a delivery address internally does not itself disclose that email to the actor. |
| INFO04 — Read Event dietary information | Complete saved dietary choices, allergy/comments, existing food totals and summary lists, with contextual identifying names. | This is one coherent information output, without per-choice policies. It grants no new food feature, dietary editing or finance authority. The approved own-dietary reading context remains. |

Denied specialized fields and their derived output are omitted before delivery, rather than replaced with zero or misleading dates. Ordinary Event entry, mutations and exports retain their independent checks. Event, account/guest and Invoice owners supply the actual facts and complete internal calculations; controllers, APIs, components, selectors/search and exports receive only the output permitted in their real context. A viewer-filtered roster does not become the canonical calculation input. [H: M §§2.12–2.13; exact INFO02–INFO04/PV04/PV05 dispositions]

PV02 permits the specified participant workload results—required, assigned and remaining workload/progress and source labels—within the approved participant scope. It does not make the raw full requirements/override calculation context public. Canonical workload, availability, allocation, totals and warnings use complete source-owned inputs before permitted human projection. A filtered subset total must be described as such and cannot replace canonical input. [H: M §§2.13, 2.20]

#### 7.3 Text and role action separation

Shared-text field management creates with initial text, renames or deletes a field. Editing existing contents is separate. Ordinary plan Read and Read shared-text fields precede all corresponding authoring features; unreadable field counts, names, contents and prefill must not leak merely because an edit capability is held. Combined changes validate every actual changed component and preserve omitted values. [H: M §§2.7, 2.11]

Create plan roles supplies an explicit reachable creation/ensure action that reuses matching names under current source rules. It does not require slot-edit authority. Ensuring the reserved ordinary default role internally during an otherwise authorized assignment adds no hidden Create role prerequisite. Configuring offered roles selects from existing plan roles and does not automatically rewrite assignments. Creating roles, offered-role selection and current-person role assignment retain separate checks. [H: M §§2.11, 2.16]

#### 7.4 Common recommendation authority and linked population

AC03 rejected a separate preparation permission. Loading, reconciliation, generation, review, existing saves and Apply all remain under common Manage other people's assignments, with ordinary plan Read and information needed for the actual operation. Loading may change/reconcile records or begin generation, so it is not just a passive page. Requirements authority is separate; a manager in either workflow gains no action in the other. Current authorization must hold at the guarded operation and asynchronous persistence boundary; an input fingerprint alone is not authorization. [H: M §2.11]

AR03's linked-plan recommendation population is actual Event registrants plus current committed local assignees. Owner status, policy/group/link membership, old overrides and pending drafts do not enroll candidates. Apply the same source population to picker/generation/validation/persistence, retaining permitted information projection. A coordinator's recipient need not independently possess self-assignment Use when the coordinator acts under their own actual authority. Standalone scope is the separate ST feature below. [H: M §2.14]

### 8. Transferred standalone Activity feature: preserve all ST01–ST04 detail

All four ST decisions are Approved in the visible reply, and the user directed their feature work into a separate handover because it was outside the permission rework. The exact ST-P packet and ST-D/ST-S support survive with matching identities. The following scope is therefore recoverable in more detail than the reconstructed base summary. This section preserves the boundary; it does not bring implementation back into the shared permission feature. [D: ST01–ST04 and transfer; H: ST-P/ST-D/ST-S]

#### 8.1 ST01 — existing recommendation workspace without an Event

The existing Rules & auto-assign workspace becomes available on existing/new standalone plans under AC03 and required Read/information. Current page/includes have Event-only host checks while APIs and generation already have standalone paths. The active browser host is `activity-recommendations-schedule.ts`, called by the current Activity entrypoint; the older table-panel module is not the active host. [H: ST-D §3; ST-S §1]

FREE mode, incomplete saved requirements, capacity, named-role/overlap protections and contextual errors still constrain generation or Apply. Availability does not guarantee a result. The active Save changes posts the full review to the existing Apply workflow. Backend save-only support is source evidence, not approval for a new visible save-only button. Broad AD policy inspection is not business-content Read or recommendation/requirements Use. [H: ST-D §3]

#### 8.2 ST02 — one actual committed-assignee population

Standalone recommendation candidates are guest/full-account Profiles with at least one current saved assignment in this actual plan. Owner status, a policy grant, group membership, accepted link, empty header, saved override or suggestion does not create membership. The same population drives picker/participant projection, automatic generation, stale warnings, all active review validation/save, generated persistence and locked Apply. Existing/new standalone plans both follow the change. It is an explicit narrowing of broader old standalone behavior and an OI02 exception; linked AR03 is unchanged. [H: ST-D §4]

An empty standalone plan has no candidates. Existing independently authorized assignment operations establish the first real commitment; this decision adds no global Profile search, enrollment roster, invitation mechanism or coordinator assignment UI. Candidate membership is not permission to see or mutate unreadable data. The recipient needs no separate self-action permission for a valid coordinator action. [H: ST-D §4]

Use the operation's committed pre-change snapshot: a valid UNASSIGN can remove the last assignment and a valid REASSIGN can move the sole assignment without becoming ineligible halfway through the same operation. Later operations see the resulting population. This retains the source operation's locking context; no new concurrency algorithm is selected. [H: ST-D §4]

Every resulting pending/approved active row must have an eligible target. An unchanged stale row still prevents saving/applying the complete review until rejected/removed; validation is not limited to the one edited row. Existing UI cleanup permits rejecting pending suggestions, reverting approved rows before rejection and removing manual rows. Existing reconciliation drops rejected manual rows (including reciprocal manual swaps), preserves generated rejection memory and restores omitted APPLIED/generated-REJECTED history. Loading may mark fulfilled work APPLIED or remove/reject obsolete moves. Generation retains its existing replacement rules. Eligibility loss is not a new blanket purge, and retained history never enrolls its Profile. [H: ST-D §4; ST-S §2]

#### 8.3 ST03 — exactly five nonpersonal workload inputs

| Included existing input | Meaning/boundary |
|---|---|
| `assignmentMode` | Choose Free or Required. Free supplies no minimum. |
| `generalRequiredShifts` | Baseline used to prepare the saved stay-duration table. |
| `roundingMode` | Rounding for preparing that table, not a second runtime rounding of the resolved target. |
| `stayRequirements` | Exact saved nonnegative whole-number counts for durations; Required needs one valid row for every duration 1 through plan length. |
| `roleRequirements` | Exact counts for existing plan roles; no role creation or offered-slot-role editing. |

The existing requirements action, validation, calculations and guarded save remain Activity-owned. Missing arrival/departure dates use the full plan window; standalone assignees ordinarily use the full-duration row. Required-mode precedence remains personal override, then applicable role count, then saved stay-duration count. Zero is valid. The source creation default remains Free; approval did not set new plans to Required or select a permission starter. PN02 later addresses the starter as a separate approval with B-qualified packet scope. [H: ST-D §5; ST-S §3]

The form excludes `bindingDeadline`, `allowExternalAssignees`, `allowOverfillAfterFull`, `allowArrivalDayEvening` and `allowDepartureDayMorning`. Deadline authority stays transferred; unaddressed eligibility/timing mappings remain separate. Existing excluded values are preserved, not reset by hidden controls, fallback payloads or omitted arrays. Unauthorized attempted changes reject the whole Save; do not silently save a permitted subset. Authorized changes save together under R8. Saving requirements does not itself rewrite committed assignments or repair conflicts. Personal overrides require ST04 independently. [H: ST-D §5]

#### 8.4 ST04 — personal overrides from actual standalone assignments

Standalone personal override targets are current committed local assignees, with existing whole-person or role-specific scope, actual saved-row ownership, duplicate-target checks, valid plan roles and nonnegative integer counts including zero. Current locked facts determine eligibility, not stale picker choices. Linked personal overrides retain their narrower Event-registration rule; they do **not** acquire AR03's local-assignee extension merely because recommendations use it. [H: ST-D §6]

| Record/target state | Preserved handling |
|---|---|
| Current assignee, information/action editable | New/changed row allowed; omission of an editable saved row retains its existing removal meaning. |
| Current but hidden/noneditable row | Omission from a partial form must not silently delete it. |
| Former target, unchanged or omitted saved row | Preserve the row through unrelated saves. |
| Former target, attempted new/changed row | Reject; historical configuration is not current eligibility. |
| Real assignment later returns | Applicable retained override can affect requirements again. |
| Override without any assignment | Does not enroll a participant or recommendation candidate. |

No new removal route for former targets, history-based enrollment or automatic override purge follows. ST02 and ST04 reuse assignment facts but are independent approvals; ST04 does not require a recommendation UI. [H: ST-D §6]

### 9. Root settings, portable actions and domain effects

RS01 makes image upload/replace/remove separate from other legacy metadata. RS02 makes Activity paired whole-plan dates separate from slot times, keeps valid date ranges and rejects any range excluding saved slots, without moving/deleting slots. Existing invalidation of generated pending recommendation context follows valid date changes; it does not rewrite assignments. RS03 preserves archive/restore and supported independent scheduling controls. A child cannot undo inherited Event archival; restoring an independently scheduled root also pauses its automatic archive schedule. No Packing/Drivers or linked-Activity scheduler is invented. Archival does not itself delete business records/files or revoke ordinary Read/actions. [D/H: M §2.23; N: Activity and entityAdmin property/archive functions]

Capacity reduction does not silently remove assignees. Activity slot times/capacity/order can affect later calculations or input freshness without an extra recommendation-management prerequisite or automatic recalculation. Activity ordering retains source chronology/day/time priority and saved-position semantics; no new full validation contract is inferred from a permissive legacy route. [H: M §§2.31–2.32]

For Packing/Drivers self-contribution, available-capacity checks apply when taking an assignment or joining an offer; the approved action also includes releasing one's existing assignment or leaving one's passenger place. Required Read, the self-action and other applicable module guards remain independent. Drivers provider ownership itself consumes no passenger place; an explicit passenger assignment is a distinct record. No new self-passenger restriction, passenger transfer or ride model is selected. [H: M §§2.22, 2.32; ND06/ND07/FD02]

Duplicate remains an actual supported Event/Packing/Drivers/Activity action. It requires applicable source Read/information and Duplicate Use, normal full-account creation and real destination ownership/association checks. The old typed Duplicate GET itself lacks an explicit full-account guard even though the control/completion flow uses one; do not misstate that as source proof of complete enforcement. [H: M §2.26; N: `CODE/src/middleware/guestFlowFactory.ts`]

DP01 selects normal applicable destination audience defaults rather than source audience prefill, including Event's normal applicable defaults without deciding its unset values. Source Allows **and Denies** are not copied as audience initialization. A copied resource may be more broadly readable than its source; that consequence was disclosed. No extra private-clone mode or mandatory new acknowledgment follows. Initial content, owner facts, optional inheritance and association copying remain their own precise module contracts. [D/H: M §2.26]

The B-qualified PC02 reconstruction additionally records no copying of source personal policies, group policies/memberships or generic links. Preserve its Approved status and avoid presenting its unavailable exact request as recovered verbatim. No item-policy layer is created on duplicated entries. [D status; B-M/B-P]

Activity schedule export and Event participant PDF retain actual output checks. Export permission does not authorize hidden participants, unreadable descriptions/shared text, Event attendance/contacts/food or raw calculation inputs. Invoice exports remain separately owned; no generic finance export is inferred. Permission-filtered human output must not become canonical internal calculation input. [H: M §§2.12–2.13, 2.26]

### 10. Manual task presets and direct bulk changes

The user approved SC02, GC03, BP01–BP05 and BU01–BU03. Their original later approval-packet bytes are not available here; the following exact contents are **B-qualified reconstructed scope** from B-P/B-M. This preserves the working interpretation without manufacturing original text or weakening their approval statuses.

The reconstructed manual presets are four finite Use-only Allow sets. They apply only declared currently supported capabilities and leave unrelated values and Share/Appoint/Pass unchanged. They are not roles, policy history or creation initializers.

| ID / label | Declared Packing/Drivers/Activity content | Explicit limit |
|---|---|---|
| BP01 Basic reading | Ordinary Read + Read general description; Activity also Read shared-text fields | No automatic participant directory or Event card-display grant. |
| BP02 Self-contribution | BP01 + Packing/Drivers self-contribution or Activity Manage own assignments | No Add or management of others. |
| BP03 Own-item authoring | BP01 + Add items + Manage own items | No other-person coordination, collection ordering or Packing flag. |
| BP04 Assignment coordination | BP01 + local Read participants + common Manage others' assignments | No cross-Event information, role creation or requirements action. |
| BP05 retirement | Remove Full Edit, Full Item, Full Manage, Full Data, Full Access, Admin, Default Entity from manual preset choices | Saved grants and separately specified creation initializers are not reset. |

A fixed preset does not silently shrink its declared contents to whatever a partial manager can edit. Ordinary per-cell current authority and whole-Save validation still control the attempted operation. [B-P/B-M]

BU01 separately labels direct Use Allow/Deny/Inherit. BU02 provides those choices for deliberately selected **one** of Share/Appoint/Pass. BU03 targets one selected local audience/personal/group policy and exactly its currently editable cells for that chosen responsibility, showing editable and excluded scope. Collapsed sections do not define the set. Locked values remain inspectable under AD. The submitted Save must revalidate all changes and reject unauthorized/conflicting changes as directed; SC01 puts the precise frontend/implementation conflict algorithm outside this conceptual scope. [D: SC01; D statuses/B-P/B-M: BU scopes]

#### Earlier Event preset and guided-draft integration

The earlier Event-wide preset interaction remains with the Event owner. R3 approves editable built-in starting configurations; it does not choose unapproved Event catalogue/default values or automatically configure existing linked resources. R4's directed guidance and all-settings routes share the same draft, preserve unfinished and unusual valid values during reversible navigation, and require a final overview with explicit confirmation before guided completion. These are Event-host integration obligations; they do not add a second permission draft. [H: E R3/R4 recorded decisions and resulting design]

After customization, the directed R5 behavior offers Reset or Compare. Comparison shows New/Use new on the left and Current/Retain on the right, with Retain initially selected for each difference. The corrected R6 operates on the current normal settings draft, including unsaved edits; either route returns an unsaved editable draft and does not require a separate saved baseline, submit changes or create a preset-specific Save. Cancellation preserves the current draft. Normal settings owns validation, consequence review and submission. [H: E R5/R6 recorded decision objects and resulting design]

R9 preserves the Event's current title, description, location and header-image content during reset in both new and existing drafts, including unsaved descriptive edits. Event timing and behavior stay within the defined reset scope. R8 continues to require all settings submitted together to save together, while separately confirmed source actions keep their own outcomes. These Event integration obligations do not define new preset values, alter ND10's general header-maintenance permission initializer, replace DP01's audience initializer, broaden the finite BP/BU permission actions or create a generic reset policy for every entity type. [H: E R8/R9; M §1.1; D/H: ND10, DP01]

### 11. Owner boundaries and unresolved evidence

| Owner/workstream | What remains there |
|---|---|
| Shared permission feature | Finite definitions, canonical policy validation and writer compilation, one effective resolver and compiled query parity, coherent prepared ordinary TTL results, fresh command/disclosure/assessment paths, Access/link/group contract and shared consequence interface. |
| Existing module features/guarded operations | Field/business validation, target containment, constraints, source-owned guarded operations, calculations/errors and permitted presentation. |
| Existing controllers | Request/admission/transport normalization and orchestration of those feature operations and responses; no competing business implementation. |
| DBAL | Source snapshots, separately addressable compiled-word queries, transaction/lock mechanics and atomic canonical/compiled persistence on existing policy rows; no permission business compiler, cache policy or second permission interpretation. |
| Event | Registration/admission, timing, actual relationship/lifecycle operations and Event creation choices. Approved connection checks are consumed at those boundaries. |
| Finance | Separate participant, organizer and proof contexts. Configure Event serves the temporary organizer reads and writes with ordinary Read. Recording an expense and retroactive review need the acting Profile. Permanent Finance permissions and legacy authority conversion remain open. |
| Survey rework | Survey-specific permission/ownership adoption and migration. General applicable ND10/connection rules must be honored when adopted without inventing Survey implementation here. |
| Shared deadline feature | Deadline semantics, late-write authority and separately retained policy questions. Old deadline switches are not automatically permission rework decisions. |
| Separate Activity feature | ST01–ST04 availability, candidate population, forms and overrides; consume the shared permission results. |
| Contribution/source owners | Complete canonical consequence facts and existing authorized remedies; shared permission review receives/project them without blind mutation authority. |
| RF01 | Committed Personal policy email and ordinary-denial guidance use the existing mail and common entry owners. |

P04 and P18 remain broader historical composites with approved refinements; a finite catalogue, own-engine direction or several maps do not authenticate completion of their original whole questions. C05 remains excluded by its rejected prerequisite; conditional-grant language remains rejected. RF02 is rejected as out of scope. No old tracked-intervention workflow is revived. [H: REG; D: RF02; core recovery preserves exact composite ledger]

The supplied base describes RF03 as group-aware ordinary overview discovery with an Access-only route for a qualified manager lacking business Read. Its status is Approved; its exact packet scope is B-qualified. Within that interpretation, group membership provides discovery eligibility rather than access. Ordinary cards still need ordinary Read; a qualified manager without business Read receives only the bounded Access route. Parent grouping must neither expose a private parent nor hide an independently readable child. Existing overview grouping/layout/preferences and independently retained contribution scope are not replaced by a new permission-owned dashboard. Full source-level caller coverage remains unproven. [D: RF03 status; B-P/B-I: RF03; H: M §8]

Remaining work includes actual installed-source/data evidence for unresolved migration situations; complete information projection for APIs/exports/files/notifications; every async persistence boundary; actual existing-association conversion; and separately owned Event/Survey/deadline matters. The later finite new-association initializer is selected at its [P1 scope](P1_STATUS.md), and existing-resource conversion retains its approved finite source maps. These are not revived as unanswered choices by the older archive text. CN01's mandatory positive two-Use floor is already required on every actual qualifying link, including an existing one; missing optional conversion evidence cannot postpone it. Missing caller evidence is not itself a new product decision. R1/V2 Event-capacity authority, V1 module-boundary authority, unresolved Event lifecycle choices and transferred DL01/DL02 deadline statuses remain at their recorded owners, as traced in the archive's auxiliary authority index. D1/D2/G1 resolve only their approved foundation scope.

### 12. Documentary acceptance scenarios

These are consequences to check against design documents, **not executed application tests**:

1. An item owner with Manage own items can change an allowed owned field but cannot reorder the collection, even if they own every current item.
2. The Packing item creator cannot set or clear needed-by-everyone without genuine ordinary flag authority; actual protected root ownership still qualifies.
3. An otherwise-authorized nonregistrant can take/leave an Activity slot under AR01. A stale external-assignee or registration gate cannot defeat that target model.
4. A coordinator can inspect/manage an unreadable connected entity through the exact connection panel and mandatory floor without acquiring content Read.
5. A nonregistered person sees an ordinary attachment card only when Event Read, child Read and Event card-display permission all independently allow it through applicable sources.
6. Fresh header maintenance starts Inherit wherever applicable, including Event; this rule is not restricted to the three list/plan modules.
7. A Duplicate uses destination defaults and does not silently carry source audience Denies or Allows; normal destination/source checks still apply.
8. Activity field/role/assignment/requirements actions stay independent. A requirements-only manager cannot open a recommendation workspace solely because they can change workloads.
9. A standalone stale active recommendation target must be resolved before full Save/Apply, even if the edited row is different; history does not create eligibility.
10. A filtered standalone override form preserves hidden/noneditable and former-target rows; omission deletes only an editable current-target row under its existing semantics.
11. Participant redaction preserves complete canonical capacity/workload calculations and sends only the authorized distinct-person omission count.
12. Under [R12](AUTHORIZATION.md#operative-amendment-r12-verified-live-item-permission-disposition--2026-11-25),
    verified live item permission rows are retired during conversion. Actual items, ownership and assignments
    survive. Item policies remain excluded and no installed row distribution is inferred.

For the exact new read coverage, missing original caller-review identity and fresh bounded mapping, see `CALLER_CONTRACT_RECOVERY.md`, `MODULE_RECOVERY_FINDINGS.md` and `READING_COVERAGE.json`.
