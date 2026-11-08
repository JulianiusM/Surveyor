# Test workload repairs and measured cost — 8 November 2026
<!--
documentation-metadata
audience: maintainers reviewing test coverage and cost
owner: permission rework maintainers
status: historical
last-verified: 2026-11-08
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: four actual full outcomes; final individual and 49-case invoice pass; concise coverage and cost findings; no final clean whole-suite claim
source-anchors: docs/permission-rework/AUTHORIZATION.md; scripts/run-tests.mjs; scripts/inventory-tests.mjs; tests/suites.json; tests/integration/invoice-workflows.spec.ts; .github/workflows/ci.yml
next-review: test-selection-or-measured-cost-change
-->

All observed failures have reviewed fixture repairs and passing individual/related checks. The final three invoice
cases passed individually and with all **49 invoice cases** after the last patch. **There is no clean full-suite
run on the final sources.** All four authorized full runs are used; their failed outcomes remain unchanged.

| Full run | Primary verdicts | Measured local stage sum |
|---|---|---|
| 1 | 3,344 passed; 3 failed | 20m32.763s |
| 2 | 3,343 passed; 1 failed; 3 without verdict | 18m55.532s, incomplete |
| 3 | 3,346 passed; 1 failed | 19m50.069s |
| 4 | 3,344 passed; 3 invoice timeouts | 20m42.247s |

Run 4 includes a fresh build/typecheck (3m35.054s), MySQL compatibility (16/16 repeated primary witnesses,
1m18.050s), and the complete primary controller (15m49.143s), including setup, reporting and cleanup. All 3,347
primary cases have native verdicts; every advisory stage ran. No final cases were skipped, retried or missing.
The later 49-case check took 43.040s including its owned setup/cleanup; it does not relabel run 4 as passed.
The twenty-minute target is not established. Hosted CI timing, installs, services, transfers and analysis remain
unmeasured; summed local stages exclude ordinary review gaps and are not hosted wall time.

The adopted repairs preserve ordinary case budgets and meaningful assertions:

- Activity waits for actual recommendation-entry readiness; a real App regression proves explicit navigation Retry without replaying DELETE.
- Event browser cases await committed restore/resume responses before independent persisted reads.
- Generator fixtures reuse real immutable watcher output in private copies, retaining actual checks, standalone compilation and containment oracles.
- Owner migration shares its populated cohort while retaining complete down/reapply snapshots and failure restoration.
- Invoice fixtures create their intended credit mode directly. The last patch removes five empty setup transactions and five duplicate pool reads; all signed vectors, four recalculations, four settlements, rollback, notice and persisted-money assertions remain.

The complete inventory covers **186 files, 2,587 registrations, 3,347 expanded cases and 19,243 framework assertion
sites**. Sites are authored expressions rather than invocation counts. Separate type contracts and guards are not
added to that total. The full source list and appraisals stay in ignored working artifacts under
`artifacts/full-suite-repair-2026-11-08/current-test-inventory.json` and `current-test-appraisals.json`.
Reproduce source enumeration without application imports or test execution:

```sh
node scripts/inventory-tests.mjs --output artifacts/test-inventory.json
```

Historical mapping is optional through `--historical-review <path>`; enumeration alone is not a semantic appraisal.
From the original 3,391 cases, **46 investigated cuts** plus two added regressions leave **44 fewer cases**:
24 integration rows, 17 unit/client/browser rows, four Node registrations and one duplicate cold source compiler.
Actual charset/physical-type bases, distinct races, permission-bit/host winners, navigation geometry, Git/index
checks and source HTTP/CSS/font/private-path observations remain. Retained tests stay in routine CI.

The largest run-4 cases were release checkout/branch protection (**179s**), staged Git/index policy checks
(**159s**) and generator determinism (**95s**). They include fixture/child work; nested and parallel timings overlap
and must not be added to wall time. Individual Git, SQL and imported-module costs were not instrumented.

At the maintainer's direction, 32 redundant history dumps and snapshots (82.67 MiB) were removed. This is the one
concise workload record. Live decisions and future prerequisites remain at [authorization](../AUTHORIZATION.md),
the [plan](../IMPLEMENTATION_PLAN.md) and [phase contracts](../FUTURE_PHASE_CONTRACTS.md).
