# Upgrading and Rolling Back Surveyor

<!--
documentation-metadata
audience: operators; site reliability engineers; database administrators; maintainers
owner: application operators
status: current
last-verified: 2026-11-25
verification-baseline: docs-baseline-2026-09-05-d00
verification-scope: native migration command and paired file and database rollback constraints
source-anchors: src/backend/modules/invoice/operations/invoiceOperations.ts; src/backend/modules/invoice/operations/requests.ts; src/backend/modules/database/entities/event/EventInvoice.ts; src/backend/modules/archive/lifecycle.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/modules/invoice/settlement/settlementEmail.ts; .github/workflows/release.yml; package.json; scripts/runMigration.ts; migrationDataSource.ts; src/backend/server.ts; src/backend/modules/settings.ts; src/backend/modules/invoice/proofs/retention.ts; docs/DATABASE.md; docs/OPERATIONS.md
next-review: release-or-rollback-compatibility-change
-->

Use this procedure for every production version change. It assumes the versioned layout and service controls in the
[production operations runbook](OPERATIONS.md).

Surveyor does not run database migrations at startup and does not define a zero-downtime rolling-upgrade protocol.
Perform upgrades in a maintenance window with one application process stopped while the database and persistent files
are captured and the schema is changed.

Apply the matching release's TypeORM migrations through `npm run typeorm:migrate`. Follow the
[baseline requirements](DATABASE.md#upgrade-an-existing-database) for the supported direct upgrade.
The [permission rework history](features/permissions/history/HISTORY.md#decisions-retained-from-the-rework)
records the conversion decisions and startup migration deferral.

## Release units

A deployable version consists of three matching parts:

1. The release archive containing compiled `dist/`, `docs/`, `fonts/`, and production dependency manifests.
2. A source checkout of the same `vX.Y.Z` tag for TypeORM migration commands.
3. The database schema and persistent upload data after that release's migration procedure has completed.

Use the same version of the runtime bundle, migration workspace, and in-app guides. Keep the previous release until
the new version has passed validation and the rollback window has closed. If you took a pre-upgrade backup for exact
restore, keep it through that window.

The runtime bundle includes matching Express/server-rendering output, fingerprinted client assets, generated API
contracts and language catalogs. Keep these together with the reviewed Help corpora and runtime dependencies.
See the [release-content inventory](OPERATIONS.md#2-extract-and-verify-the-release) before activating the release.
Production runs the existing Node service without a Vite development server or additional frontend asset service.

## Before scheduling the change

Review the release notes and repository diff for:

- New or changed migrations under `src/backend/migrations/`.
- New configuration keys or changed defaults in `src/backend/modules/settings.ts`.
- Changed persistent paths, upload behavior, retention, SMTP, or OIDC requirements.
- The Node.js and MariaDB compatibility baseline.
- Changes that make data written by the new release incompatible with the old release.

Estimate migration and validation time using production-sized copies. If you plan for exact restore, verify the restore
rehearsal and estimate how long the database dump and file archive will take.

Prepare an explicit rollback decision point, responsible operator, and maintenance communication before touching the
production schema.

## Introducing entity archival

The baseline includes the archive timestamps, dated-root automation pauses, and profile
visibility preferences introduced by `1789862400000-AddEntityArchival.ts`. Existing entities started directly
active. The application sweep handles date-based archival.

Automatic archival is enabled by the built-in configuration. **The first startup can archive already-ended events and
standalone activity plans** after the configured delay; every event attachment inherits the event state immediately.
Review the [canonical settings and UTC date rule](CONFIGURATION.md#automatic-entity-archival) before startup. Operators
can explicitly set `AUTO_ARCHIVE_ENABLED=false` during rollout and enable it later with a restart; manual and personal
controls still work while automatic execution is disabled.

Verify discovery in **Archived and hidden**, normal direct-link access, event/child badges, organizer restoration, and
private **Show for me**/**Use default visibility** after deployment. Restoring an event or standalone activity pauses automatic archival
durably, so another sweep or restart will not immediately archive it again. Deliberately resuming automation can make
it eligible at the next run.

Archival preserves business data and file references and runs independently of invoice retention. The active
migration sequence starts with archival already in the baseline. Reversing the sequence on an adopted installation
retains its archival state and profile preferences.

## Stage the new version while the old version runs

### 1. Verify and extract the release

```bash
sha256sum surveyor-vX.Y.Z.tar.gz
# Compare the printed value with the approved release-asset digest before continuing.
install -d -o surveyor -g surveyor -m 0755 /opt/surveyor/releases/vX.Y.Z
sudo -u surveyor tar -xzf surveyor-vX.Y.Z.tar.gz -C /opt/surveyor/releases/vX.Y.Z
cd /opt/surveyor/releases/vX.Y.Z
sudo -u surveyor npm ci --omit=dev
chown -R root:root /opt/surveyor/releases/vX.Y.Z
ln -s /var/lib/surveyor/uploads uploads
```

Confirm the archive includes `dist/`, `docs/user-guide/`, `fonts/`, `package.json`, and `package-lock.json`. Do not replace
`/opt/surveyor/current` yet.

Verify the frontend renderer, client manifest/assets, generated contract validators and language resources listed in
the [operations runbook](OPERATIONS.md#2-extract-and-verify-the-release). Do not assemble a release from selected files
belonging to different builds or run generation inside the installed runtime directory.

The release workflow does not create a sidecar checksum file. Obtain the expected digest from the approved release
record or artifact-verification system, compare it independently, and record the verified value in the change record.

### 2. Prepare the matching migration workspace

```bash
git fetch --tags
git worktree add /opt/surveyor/migrations/vX.Y.Z vX.Y.Z
cd /opt/surveyor/migrations/vX.Y.Z
npm ci
npm run generate
```

Verify that both the runtime package and source checkout report the intended version:

```bash
node -p "require('/opt/surveyor/releases/vX.Y.Z/package.json').version"
node -p "require('/opt/surveyor/migrations/vX.Y.Z/package.json').version"
```

The values must match the release tag.

### 3. Review configuration without changing it

Compare the new [configuration reference](CONFIGURATION.md) with the protected production settings. Add required values
before the window, but do not rotate unrelated secrets during the same change unless planned.

Keep these service variables available for migration commands:

```bash
export SETTINGS_FILE=/etc/surveyor/settings.csv
export NODE_ENV=production
export TZ=UTC
```

From the new migration workspace, review the effective host, database and release version against the protected
settings. Inspect pending migrations during the maintenance window after stopping writers,
because TypeORM can create its tracking table when listing migrations.

## Maintenance-window procedure

### 1. Stop application writes

```bash
systemctl stop surveyor
systemctl is-active surveyor
```

Proceed only when the service is inactive and the reverse proxy is serving the maintenance response or otherwise
preventing user traffic.

### 2. Optional pre-upgrade backup for exact restore

For exact restore, follow the [backup procedure](OPERATIONS.md#backup-procedure) after the service is stopped. The set must contain:

- A dump from the configured database engine, including schema objects and migration history.
- Both persistent upload directories.
- The protected settings file.
- The exact previous release path and version.
- Checksums and a change manifest.

Verify the checksums before relying on this backup for exact restore.

### 3. Apply database migrations once

The registered baseline with its frozen UUID relationships upgrades through the ordinary command without
operator-supplied UUID inputs. A repeat can restore detached baseline keys when the live schema and data
pass reconciliation.

Outside the supported direct baseline upgrade, other admitted UUID graphs with noncanonical storage or spelling
retain the earlier forward-input procedure. Set
`SURVEYOR_UUID_MANIFEST` to a new file path outside the database that the migration process can create. Set
`SURVEYOR_UUID_BACKUP_REFERENCE` to the reference for the verified pre-upgrade backup. The reference records
the operator's attestation. The migration writes schema definitions and reconciliation digests to the manifest
before changing UUID storage. Already canonical UUID storage and values require neither input.

Check the [storage engine and trigger requirements](DATABASE.md#storage-engine-and-trigger-requirements)
before the maintenance window. The UUID migration converts the declared identity and reference columns to
ASCII `varchar(36)` with `ascii_general_ci`. It checks source values and references, then alters tables,
canonicalizes UUID text, restores foreign keys and reconciles stored rows. These operations can rebuild large
tables and indexes. Use a representative data volume to estimate downtime and spare disk, and keep writers
stopped through verification. The structure-only rehearsal establishes compatibility for its test data.

From the new version's source migration workspace:

```bash
cd /opt/surveyor/migrations/vX.Y.Z
export SETTINGS_FILE=/etc/surveyor/settings.csv
export NODE_ENV=production
export TZ=UTC
npm run generate
npm run typeorm -- migration:show migrationDataSource.ts
npm run typeorm:migrate
npm run typeorm -- migration:show migrationDataSource.ts
```

Retain the complete command output and confirm that the final status has no pending migrations. Treat an interrupted
command as failed. Confirm that the migration process has stopped, then inspect the schema and ledger before
continuing. Do not use `schema:sync`, `schema:drop`, `typeorm:reset-db`, or direct TypeORM CLI
commands on an existing production database.

If migration execution fails, do not start either application version until the schema state is understood. Follow
[Migration failure](#migration-failure) below.

### 4. Activate the new release

```bash
ln -sfn /opt/surveyor/releases/vX.Y.Z /opt/surveyor/current
readlink -f /opt/surveyor/current
```

Confirm that `uploads` in the new release points to `/var/lib/surveyor/uploads` and that the service account can read the
release and write both persistent upload directories.

Replace the compiled runtime and frontend artifacts together. The application detects the new build through normal
session refresh: compatible open edits may finish, and eligible dynamic content pages can reload once when clean and
idle. Creation, duplication, user-management, Help and static error/completion pages require deliberate recovery even
when untouched. Draft/pending/unknown and loop guards remain. Missing chunks or incompatible commands preserve mounted
drafts for deliberate recovery. Session/security revalidation and periodic content reads retain their existing
contracts. No retained old-client asset directory is required.
This browser recovery does not remove the maintenance window, schema checks or rollback boundaries above.

### 5. Start and validate

The ordered migration command applies `1793059200000-AddInvoiceProofFiles.ts` before startup. It preserves invoice
paths and backfills durable ownership without touching files. If taking an exact-restore backup, include the proof ledger
and complete proof tree, including quarantine and recovery copies. Reversion removes the ownership ledger, retains invoice
paths and does no filesystem work. The older schema has no staging, retry or quarantine records. Historical orphan
cleanup uses the [offline procedure](OPERATIONS.md#invoice-proof-reconciliation).

The baseline includes the invoice-pool factors, recalculation, settlement snapshots, share
rounding, organizer invoices and retraction support. Existing factors start at `1`; stored shares and Paid markers are preserved. New
payment credits start at zero and incorporate existing paid amounts on the next recalculation. Rollback snapshots are
created by successful calculations; no historical input snapshot is invented for older closed pools.
The rounding setting starts enabled. Existing closed pools are marked for recalculation without changing their saved
payments or shares. A rollback to inputs saved before rounding was configurable still requires recalculation under
the new rule. Preview shows any cent surplus or shortfall from rounding every participant in the same direction.
Ask organizers to preview pools marked **Recalculation required** and reconcile payment markers before applying the
calculation. Recalculation carries recorded settlements forward; notification switches determine whether emails are
sent. Do not trigger calculations or settlement emails as unattended upgrade steps.
After recalculations have stored payment credits, reverting only the settlement migration would discard those credits
while retaining residual share amounts. Use the full pre-upgrade database restore when rolling back to a release
without settlement-credit support.
See [Invoice pool operations](OPERATIONS.md#invoice-pool-factors-rebates-and-recalculation).

The organizer-expense migration adds recorder attribution while allowing costs with no participant registration.
Existing invoice amounts, shares, and payment markers are preserved. Validate **Add invoice / amount** with an
authorized organizer in a controlled pool: the expense is accepted without requiring event registration or proof,
and a closed pool requires recalculation without immediately changing its saved payments.
Optional **Paid by participant (optional)** attribution uses the existing registration relation and requires no
additional schema migration. Validate that an attributed cost appears in the selected participant's invoice history
and follows the pool's invoice-credit setting, while retaining the organizer's separate recorder attribution.

The retraction migration adds RETRACTED to the invoice status enum while preserving existing status values. Validate
that an owner can retract an unreviewed invoice and still see its history, and that confirmed corrections or rejections
of Accepted/Closed costs preserve recorded payments and require recalculation when the pool is closed. Confirmed
participant uploads clear completed fields while retaining an eligible pool and refresh admitted invoice history in
the same document. Uncertain delivery requires explicit saved-history
inspection without automatically submitting the upload again.

```bash
systemctl start surveyor
systemctl status surveyor
journalctl -u surveyor --since '5 minutes ago'
curl --fail --silent --show-error https://surveyor.example.org/healthz
```

Startup performs the database connection, invoice-retention cleanup, and entity archival before opening the HTTP listener.
Review both job outputs before continuing; old invoice records and proofs that meet the retention cutoff may be removed,
while archival independently moves eligible entities into their overview archives without deleting their data or files.

Run the complete [post-start validation checklist](OPERATIONS.md#post-start-validation), including:

- Public page and in-app help from the new release.
- Every enabled sign-in method and sign-out.
- Controlled guest access/recovery.
- Header image and invoice-proof persistence.
- Archived-entity discovery, authoritative restoration, and personal visibility.
- Transactional email delivery.
- Version display, legal links, database monitoring, disk capacity, and backup monitoring.

On pages using the Vue frontend, fetch the emitted scripts/styles and exercise required controls after initialization.
Check Help navigation/search and the selected language as well as successful server rendering. A rendered document or
healthy server alone does not verify initialized controls; use the [full operations checklist](OPERATIONS.md#post-start-validation).
Validate enabled identity-provider and SMTP workflows independently rather than infer them from frontend loading.

Only then remove the maintenance response and reopen normal traffic.

### 6. Observe the new release

During the rollback window, monitor:

- Process exits and restarts.
- HTTP error rates and latency.
- MariaDB errors, locks, connections, and storage growth.
- SMTP and OIDC failures.
- Upload/read errors and filesystem capacity.
- Invoice-retention actions.
- Entity-archival counts and failures.

Keep the previous runtime directory and migration workspace until the change is formally accepted.

## Rollback decision

Roll back when the release cannot pass validation within the maintenance window, causes data-integrity or authorization
risk, or shows a failure that cannot be corrected safely without additional unreviewed production changes.

Do not assume that switching the release symlink alone is safe after migrations or new-version writes. The previous
application may not understand the new schema or data.

To return the schema to its predecessor while retaining representable data from the current database, stop Surveyor,
confirm the target and matching migration workspace, and run the settings-aware native revert command once per step:

```bash
npm run typeorm -- migration:revert migrationDataSource.ts
```

Review each step and confirm its schema and ledger result before continuing. Native reversion uses the current
database and retains what the older schema can represent. Child Participant policy headers survive with their masks
cleared because the older Participant audience also admits the Event owner. Reverting a baseline that created the
database drops the tables it created and their contents. Reverting a
baseline adopted from the matching existing installation leaves its application tables in place. Use the full restore
procedure below to recover the exact pre-upgrade database and files. Account separately for any writes after the backup.

The following constraints apply to the historical invoice migrations already included in the baseline.
`AddOrganizerInvoices1789603200000` refuses reversal before changing the schema if any invoice has a null
registration or retains a recorder Profile or recorder name. This includes participant-attributed invoices.
Inspect recorder attribution in all invoice rows before planning a reversal:

```sql
SELECT id, registration_id, recorded_by_profile_id, recorded_by_name
FROM event_invoices
WHERE recorded_by_profile_id IS NOT NULL OR recorded_by_name IS NOT NULL;
```

Reversal removes the recorder columns. Do not delete financial rows or invent participant
attribution to force a downgrade. Keep a compatible release and schema, use a reviewed correction, or follow the full
backup restoration procedure. Preserve the failed-release state and account for writes since the backup in the
rollback decision; restoring a pre-upgrade backup does not retain expenses entered afterward.

`AddInvoiceRetraction` also refuses reversal while any Retracted invoice exists. Removing the enum value would lose or
misrepresent retained history. Preserve those rows and use a compatible release or the reviewed full restoration path;
do not rewrite statuses or delete invoices to bypass the guard.

## Full rollback procedure

The supported conservative rollback restores the complete pre-upgrade state.

1. Re-enable the maintenance response and stop Surveyor:

   ```bash
   systemctl stop surveyor
   ```

2. Preserve diagnostic logs and the failed database/file state separately if incident analysis requires it.
3. Verify the checksums of the pre-upgrade backup set.
4. Restore the pre-upgrade MariaDB dump into the production database according to
   [Restore procedure](OPERATIONS.md#restore-procedure).
5. Restore the paired pre-upgrade `uploads` archive and configuration.
6. Point `current` back to the recorded previous release:

   ```bash
   ln -sfn /opt/surveyor/releases/vPREVIOUS /opt/surveyor/current
   ```

7. Confirm the previous release's `uploads` symlink and dependency installation.
8. Start the service and run the full post-start validation checklist against the restored state.
9. Reopen traffic only after the old version, database, files, authentication, and email behavior all pass.
10. Record the rollback, evidence, user impact, and disposition of the failed release.

When the new release was staged but no migration ran and no new-version process accepted writes, switching the symlink
back may be sufficient. The operator must prove those conditions; otherwise use the full restore.

## Migration failure

If `npm run typeorm:migrate` exits unsuccessfully:

1. Keep Surveyor stopped.
2. Save command output, MariaDB logs, migration status, and the exact release/source revisions.
3. Do not run the migration repeatedly without understanding whether it partially applied.
4. Do not use schema synchronization or ad-hoc SQL to force the application to start.
5. Determine, from the migration and database transaction state, whether the failed operation rolled back completely.
6. Apply a reviewed correction through the same controlled migration path. If you took a complete pre-upgrade backup,
   you can use it for exact restore.

For interrupted first installation, follow the [fresh setup retry procedure](DATABASE.md#initialize-a-new-empty-database).

The UUID migration can continue from recognized interruption states on the registered baseline. If it refuses
an unexpected schema or relationship, inspect the reported discrepancy. For other admitted UUID graphs that
wrote a manifest, retain it with its verified backup for recovery.

Starting the old release against an uncertain or partially upgraded schema is not a recovery procedure.

## Configuration-only changes

For a configuration change with no release or schema change:

1. Back up the current settings file.
2. Edit the protected file atomically.
3. Validate values using [Configuration Reference](CONFIGURATION.md).
4. Restart Surveyor.
5. Run the relevant health, authentication, email, upload, and legal-link checks.
6. Roll back by restoring the previous settings file and restarting if validation fails.

Changing `SESSION_SECRET` is an intentional sign-out event. Database, SMTP, OIDC, retention, upload-path, and public URL
changes require their corresponding focused validation and should not be bundled casually.

## Upgrade record template

Keep this information with every production change:

```text
Change ID:
Operator:
Maintenance start/end:
Previous Surveyor version:
New Surveyor version:
Release archive SHA-256:
Runtime Node.js version:
MariaDB version:
SETTINGS_FILE path:
Database host/name/user (password omitted):
Pending migrations before:
Pending migrations after:
Backup set and SHA-256 manifest:
Previous release path:
New release path:
Persistent upload root:
Health result:
Local login result:
OIDC result:
Guest recovery result:
Header image result:
Invoice proof result:
Email result:
Retention observations:
Archival and restoration observations:
Rollback deadline:
Outcome:
```

## Cleanup after acceptance

After the rollback window and backup policy permit cleanup:

- Remove obsolete release and migration-workspace directories, retaining at least the approved rollback version.
- Keep `docs/` paired with each retained runtime release.
- Never delete `/var/lib/surveyor/uploads` as part of release cleanup.
- Retain or dispose of pre-upgrade backups according to the approved backup and privacy schedules.
- Remove temporary smoke-test data and revoke any temporary test credentials.
