# Permission rework history

<!--
documentation-metadata
audience: maintainers reviewing permission decisions and verification history
owner: permission rework maintainers
status: historical
last-verified: 2026-11-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: retirement provenance, retained design boundaries and historical verdicts
source-anchors: docs/PERMISSIONS_REFERENCE.md; docs/DATABASE.md; docs/UPGRADING.md; docs/TESTING_GUIDE.md; docs/backlog/documentation-remediation.yml; src/backend/modules/permissions/; src/backend/migrations/
next-review: material-historical-correction
-->

On 28 November 2026 the maintainer declared the permission rework finished and requested retirement of finished
working material. The [permission reference](../../../PERMISSIONS_REFERENCE.md) describes the release source.
[Database setup](../../../DATABASE.md) and [upgrade and rollback](../../../UPGRADING.md) own the operator contract.
Open defects and separate Event and Finance design work remain in the [active backlog](../../../backlog/documentation-remediation.yml).
The closeout records the end of the work package. Release publication, installed execution, and any later repair
retain their own authority and evidence.

The [permission concept](../concept/README.md) organizes the preserved design and amendments for future work.

## Decisions retained from the rework

These are summaries of scoped decisions. The dated replies and superseding amendments are in the immutable
[authorization record][authorization]. Decision identifiers refer to their original conversations.

- **Evaluation and storage.** October 30 and November 5–8 approvals established one catalogue and one shared
  evaluator for direct, batch and database admission. Canonical decisions use stable symbolic pairs, with compiled
  results for reads and updates on real writes. Keep snapshot, identity, resolution order, Event inheritance
  and the mandatory connection floor intact. Later exact UUID corrections replaced only the specified physical
  representation and comparison rules. Provider identities and token values retain exact text.
- **Ordinary access and guarded changes.** November 18–26 amendments qualified guarded Access, policy and Group
  changes, associations, creation, Duplicate, links and contributions. Access requires ordinary Read.
  Protected information retains its own read authority. Shared Delete uses ordinary Read plus Delete, including
  applicable Everyone grants, with independently qualified targets for Event removal. Link confirmation uses
  the original receiving Session, preserves explicit Personal decisions and consumes a use atomically when
  adding an Allow. A committed actual Personal cell change can trigger existing mail delivery. General-only
  changes perform no recipient discovery. Rejected generic notice and prior-read tracking proposals remain rejected.
- **Host scope.** CT1 adopted the shared release-source authority for Activity, Drivers, Event and Packing.
  Survey retains its separate rules. Event adopts the selected v054 catalogue and Registration starter, while the
  Casual starter awaits its own workflow. Organizer Finance retains its temporary Event Read and Configure Event
  gate. The Finance redesign, Event redesign and six rejected provisional Event allocations are outside that
  adoption. The active backlog retains unresolved caller, conversion and performance findings at their owners.
- **Conversion and deployment.** The November 24–27 amendments adopted the ordinary TypeORM migration sequence
  and deferred startup migration. C1 requires the complete recorded post-Guest baseline for the direct installed
  upgrade. Use the original identities and ledger, preserve representable business state, and refuse unresolved
  source states. Public and broad Guest legacy grants map to Profile. Everyone starts at Inherit. Bounded O1
  missing-object and R12 verified live-item dispositions do not authorize promotions to root or unrelated
  deletion. Later native reversal approval permits best-effort preservation of what each predecessor represents.
  Exact backup restoration and installed operations are separate.
- **Closeout presentation.** November 27–28 decisions removed the separate Overview Access shortcut, grouped
  independently admitted commitments by Event, opened Overview to My commitments and showed all actions in
  Access results. The Event commitment shortcut remains deferred. B1 allowed only a simple common desktop
  heading fix, B3 allowed shorter German Finance wording, and B2 and B4 were rejected. The earlier
  closed-by-default My commitments decision was superseded. V9 for the final Chromium closeout was declined.

## Verification evidence and limits

The [original consolidated history][history] contains the command scopes, source seals, adverse results,
disposable fixture outcomes and approval limits. The newest result for one scope does not replace a verdict
recorded on another candidate.

| Scope | Retained result |
|---|---|
| Foundation and conformance, October 30–November 17 | Handover correction, P0–P5 and UUID investigations retained rejected alternatives and superseding authority. The 14 November interrupted repair left review gaps. Subsequent focused results apply to the recorded source and do not revive withdrawn whole-repository acceptance. [Original sections][foundation] |
| Permission query and UUID migration performance | The active backlog preserves the cold and warm query results, remaining latency objective, and the larger MariaDB preflight cost. The measurements used bounded fixtures and do not establish general live-request performance or installed downtime. [Original assessment][performance] |
| Cutover and native migration, November 23–27 | The R11 batch passed the isolated MariaDB workload and 74 selected prepared MySQL cases on its sealed candidate. Focused native tests covered populated upgrade and reversal, UUID recovery and refusal, fresh setup interruption and reversion. A local MariaDB 10.4 `tmp` migration is a named local observation only. Earlier failed or interrupted batches retain their original verdict. [R11 evidence][r11] |
| Frontend follow-up, November 27–28 | A later full batch passed 2,184 database-free tests, 1,193 MariaDB integration cases, 167 built-app browser cases, the source-browser suite and 74 MySQL compatibility cases. The Chromium client suite passed 73 of 74 and the batch failed. The revised exact My commitments case passed separately at V8. The maintainer declined another full batch, so the last full application verdict remains failed. [V7 and V8 evidence][v8] |

## Original records

The original tracked files remain available in the [permission-rework snapshot][snapshot] at Git commit
`3c708552dcc7065bc8719fc3936697b2aa81ad79`. Run
`git show 3c708552dcc7065bc8719fc3936697b2aa81ad79:docs/permission-rework/<path>` in a checkout with that commit.
The archived plan states what was pending at its revision. Consult current guides and backlog dispositions before
acting on those entries.

| Original material | Location in the snapshot |
|---|---|
| Dated actual authority, original input identities and supersession | `AUTHORIZATION.md`, especially [original directions and input identities][input-identities] |
| Activation, plans and phase status | `PROFILE.md`, `IMPLEMENTATION_PLAN.md`, `P0_STATUS.md`, `P1_STATUS.md`, `P2_STATUS.md` |
| Recovered design, scoped interpretation and future boundaries | `SURVEYOR_PERMISSION_CONCEPT.md`, `HANDOVER_AUDIT.md`, `CONCEPT_ADAPTATION_HANDOFF.md`, `DECISION_SUPPORT.md`, `FUTURE_PHASE_CONTRACTS.md` |
| Source mapping, covered callers and native business edges | `CONVERSION_BASELINE.md`, `CALLER_INVENTORY.md`, `DOMAIN_OPERATIONS.md` |
| Original receipt and local copies with the approved RF01 redaction | `concept-input/MANIFEST.json`, `concept-input/DECISIONS_2026_10_27.json`, `concept-input/SURVEYOR_PERMISSION_CONCEPT_2026_10_27.txt`, `.gitattributes` |
| Unabridged consolidated evidence and earlier source locations | `history/HISTORY.md`, especially [consolidation provenance][provenance] |

The 27 October handover archive was recorded with SHA-256
`7a2a8aa524d4e163d88473564b7f0b01ccb56f1d84d32530ce2c0e4cc580a5a4`. Its redacted local copies and their
hashes are recorded separately in the [manifest][manifest]. The Event v054 input was recorded with SHA-256
`867cc1bf3acb596712fc1c44dceecea2dfbe8a4422d9be21bcf7b2e80fc1a600`. The earlier 26 historical source
records remain at commit `b96741a09a4845d49c283b63a138ccf66ac8818c` under their original paths.

Earlier backlog entries refer to evidence that had already moved out of the active plan before closeout.
The October 30 [F1–F5 critical-review findings][original-f1-f5] document why acceptance was withdrawn.
The [correction checks][original-correction-checks] record the later 152 database cases, 127 unit contracts and
exact-provider results. The [November 5 plan snapshot][original-november-5] records the 309-case and 73-case
reruns and the bounded historical subsets. It explicitly leaves the complete 114-case historical suite unverified
on that candidate.

[snapshot]: https://github.com/JulianiusM/Surveyor/tree/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework
[authorization]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md
[input-identities]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/AUTHORIZATION.md#L1546-L1584
[history]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/history/HISTORY.md
[foundation]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/history/HISTORY.md#L1929-L3508
[performance]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/history/HISTORY.md#L3509-L3753
[r11]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/history/HISTORY.md#L132-L208
[v8]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/history/HISTORY.md#L21-L55
[provenance]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/history/HISTORY.md#L1900-L1928
[manifest]: https://github.com/JulianiusM/Surveyor/blob/3c708552dcc7065bc8719fc3936697b2aa81ad79/docs/permission-rework/concept-input/MANIFEST.json
[original-f1-f5]: https://github.com/JulianiusM/Surveyor/blob/c4ef26fa3537eae4c23c7145a4efa57f20076743/docs/permission-rework/IMPLEMENTATION_PLAN.md#L601-L732
[original-correction-checks]: https://github.com/JulianiusM/Surveyor/blob/c4ef26fa3537eae4c23c7145a4efa57f20076743/docs/permission-rework/IMPLEMENTATION_PLAN.md#L522-L564
[original-november-5]: https://github.com/JulianiusM/Surveyor/blob/bc0008eb366aaded15e831bca2a7762e0452ccd2/docs/permission-rework/history/IMPLEMENTATION_PLAN_2026_11_05.txt#L681-L772
