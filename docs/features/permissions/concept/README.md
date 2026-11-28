# Shared permission system concept
<!--
documentation-metadata
audience: permission maintainers; security reviewers; feature designers
owner: permission-system maintainers
status: current
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: recovered design, versioned repository provenance and current source-owner reconciliation
source-anchors: docs/PERMISSIONS_REFERENCE.md; docs/features/permissions/history/HISTORY.md; docs/DATABASE.md; src/backend/modules/permissions/; contracts/api/v1/access.yaml; contracts/api/v1/permission-links.yaml
next-review: approved-permission-concept-amendment-or-replacement
-->

The permission rework replaced additive legacy masks with a shared design for entering resources, performing operations,
reading protected information and managing another recipient's authority. An Organizer can manage a connection without
seeing the linked tool's contents. A participant can still read a saved own commitment after losing ordinary entry. These
two cases show why admission, information, business state and delegation need independent rules even when one screen
combines them.

The design keeps one finite permission catalogue and one resolution model for direct checks, prepared reads and
relational selection. Feature owners still determine what an Event registration, assignment, owner, or financial
obligation means. Policy storage, typed API contracts and presentation share stable identities. A new feature adds
finite bindings through the existing owner, without generating policies for every item, field or person.

## Read and extend the design

| Topic | Owner and scope |
|---|---|
| [Resolution and storage](MODEL.md) | Policy pairs, recipients, Event precedence, canonical persistence, compiled reads and freshness. |
| [Workflows and feature boundaries](WORKFLOWS.md) | Access, links, creation, connections, commitments, host exceptions, and conversion. |
| [Design amendments](AMENDMENTS.md) | Adopted, superseded, rejected and deferred choices, including the recovered Event and Activity handoffs. |
| [Current permission reference](../../../PERMISSIONS_REFERENCE.md) | Mounted behavior and source anchors for a release. |
| [Rework history](../history/HISTORY.md) | Work-package closeout, separate native verification outcomes and source preservation. |
| [Database and migrations](../../../DATABASE.md) | Operator contract for the shipped sequence, configured target and recovery. |

The mounted general permission hosts are Packing, Drivers, Activity and Event. Shared policy identity is independent of
which operations each host supports. Survey keeps its native invitation, participation and ownership rules. The selected
Event v054 permission definitions cover existing Event workflows within their approved scope. The separate Event and Finance
redesigns have their own authority. Organizer Finance retains the transitional Event gate, while participant and own-proof
reads preserve their separate requirements. [Release-source adoption][cutover] · [Event and Finance boundary][event-finance]

For a change, identify the exact capability and responsibility, the admitted actor and target, the required business facts,
and the output that may cross the response boundary. Trace direct, compiled and SQL selection through the same result.
Check the read and write under their actual Session, transaction, freshness and locking rules. Update the concept's durable
design and amendment trail when an approved change affects these decisions. [Documentation Policy](../../../policies/DOCUMENTATION_POLICY.md#durable-concepts)

## Recovered evidence

The 27 October handover reconstructed earlier design records. The handover as a whole lacked original authentication.
Individually matched historical members and recorded maintainer replies carry their separate evidence. Missing request
packets still limit claims about the exact wording. Where the approval is recorded and its detailed scope comes from a
reconstruction, the amendments preserve that distinction. The retained concept text and decision transport incorporate
the approved RF01 redaction. The manifest identifies the original archive and the original and retained member digests.
[Handover audit][audit] · [Input manifest][manifest]

The files here carry the usable design and the substantive amendments in the current tree. The matching tracked historical
materials can corroborate their origin and wording. [Recovered concept][recovered] · [Reconciled implementation concept][adaptation] · [Recorded authorizations][authority]

[recovered]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/SURVEYOR_PERMISSION_CONCEPT.md
[audit]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/HANDOVER_AUDIT.md#L55-L181
[adaptation]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/CONCEPT_ADAPTATION_HANDOFF.md
[authority]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md
[manifest]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/concept-input/MANIFEST.json
[cutover]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L683-L723
[event-finance]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L724-L764
