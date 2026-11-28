# Database and Migrations

<!--
documentation-metadata
audience: database administrators; operators; site reliability engineers; maintainers
owner: application operators
status: current
last-verified: 2026-11-25
verification-baseline: docs-baseline-2026-09-05-d00
verification-scope: native permission migration wiring and configured database target
source-anchors: src/backend/migrations/1793232000000-AddActivityRecommendationPairing.ts; src/backend/modules/database/entities/activity/ActivityAssignmentRecommendation.ts; src/backend/modules/activity/recommendations/recommendations.ts; src/backend/modules/database/entities/archive/EntityVisibilityPreference.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/modules/database/dataSource.ts; migrationDataSource.ts; scripts/runMigration.ts; scripts/genTypeormIdx.ts; scripts/generate-api.mjs; scripts/generate-locales.mjs; src/backend/controller/lists/packing.ts; src/backend/modules/database/services/lists/PackingService.ts; src/backend/modules/api/contracts.ts; src/backend/modules/database/entities/session/Session.ts; src/backend/migrations; package.json; .github/workflows/ci.yml; src/backend/modules/database/utils/migrations/; src/backend/migrations/1790985600001-EstablishBaseline.ts
next-review: database-schema-or-targeting-change
-->

Surveyor uses TypeORM with the configured MySQL or MariaDB driver for application data and server-side sessions. The application opens the database
before it starts listening for HTTP requests, but it does **not** apply schema migrations automatically.

This guide defines the supported database workflow. For filesystem backups, service control, and recovery rehearsal,
continue with the [operations runbook](OPERATIONS.md). For release sequencing, use [Upgrading Surveyor](UPGRADING.md).

## Repository verification environment

The repository's CI exercises the application with:

- Node.js 24.15.0.
- MariaDB 10.11.
- The `mariadb` TypeORM driver.
- Process timezone `UTC`.

This CI environment does not restrict production to MariaDB or approve removing MySQL support. Select the actual
deployment's driver through `DB_TYPE`; a test against one engine/version does not certify another. The runtime
datasource sets the database connection timezone to UTC and returns SQL `DATE` columns as date strings rather
than converting them to JavaScript timestamps.

## One database target, two loading stages

Runtime and migration code reach the same database through different stages:

1. The running application reads built-in defaults, the selected CSV file, and environment overrides through
   `src/backend/modules/settings.ts`, then creates the runtime datasource.
2. TypeORM's datasource file reads `DB_TYPE`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` directly from
   the process environment.
3. The repository's `npm run typeorm` wrapper first loads the normal Surveyor settings, maps the resulting database
   values into those environment variables, and only then starts the TypeORM CLI.

**Operational rule:** run migrations through the repository's `npm run typeorm…` commands and set the same
`SETTINGS_FILE` used by the service. Do not call the TypeORM CLI or `migrationDataSource.ts` directly for production
operation. The direct datasource has standalone fallback values and bypasses the CSV loading contract.

The migration tools are TypeScript development tools. The production release archive is a runtime bundle; run schema
operations from a source checkout of the **same release tag**, with all dependencies installed.

## Prepare a migration workspace

Keep a restricted source checkout beside, but separate from, the runtime release directories. For each release:

```bash
git fetch --tags
git worktree add /opt/surveyor/migrations/vX.Y.Z vX.Y.Z
cd /opt/surveyor/migrations/vX.Y.Z
npm ci
npm run generate
```

`npm run generate` rebuilds `src/backend/modules/database/__index__.ts`, the entity/migration/subscriber index consumed by the
migration datasource, followed by the generated API contracts, validators and language catalogs. Generation does not
connect to MariaDB or change its schema. `npm run generate:db-index` prepares only the TypeORM index. Run generation
before every schema command in a fresh checkout.

Use the service's protected settings file for every command:

```bash
export SETTINGS_FILE=/etc/surveyor/settings.csv
export NODE_ENV=production
export TZ=UTC
```

Do not store a production password in shell history. The wrapper obtains it from the selected settings source.

## Create the database and account

Create a dedicated database and account before running Surveyor. The exact account-management syntax is the database
administrator's responsibility; the following MariaDB example is intentionally limited to one schema:

```sql
CREATE DATABASE surveyor CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'surveyor'@'application-host' IDENTIFIED BY 'replace-this-password';
GRANT ALL PRIVILEGES ON surveyor.* TO 'surveyor'@'application-host';
FLUSH PRIVILEGES;
```

The account used for schema setup and upgrades must be able to create and alter tables, indexes and constraints,
and to record TypeORM migrations. It must see application object definitions in the selected schema, including the
`TRIGGER` privilege on `activity_assignment_roles` to create and inspect the Activity trigger. The running application needs normal
read/write access to application and session tables. The simplest supported arrangement uses the same schema-owning
account in the protected settings file.
A stricter privilege split is possible, but it must preserve the same target identity and be rehearsed by the operator.

### Storage engine and trigger requirements

The MySQL and MariaDB migration definitions explicitly create InnoDB tables. Foreign keys, transactional writes and
row locks depend on that engine. The first migration checks engine availability and effective server restrictions
on its own connection before changing application tables. It refuses a server that cannot create InnoDB tables.
The check accepts another default engine if the server still honors explicit InnoDB declarations. For an upgrade,
confirm the existing Surveyor tables also use InnoDB. That inventory check concerns tables already on disk.

Fresh setup creates the Activity capacity trigger. On hosted MySQL with binary logging, confirm that the migration
account can create the trigger under the server's logging policy. Baseline adoption checks the timing, event,
table and body of `trg_check_slot_role_limit` before accepting the existing migration history. Investigate a failed
check with writers stopped. Confirm the trigger definer separately, including after any restore.

Restrict MariaDB to the application network, require transport security when the connection crosses an untrusted
network, and include the database in normal monitoring and backup policy.

## Prove the migration target

Before any command that can change a schema, verify all six `DB_*` values in the selected settings source. Do not print
the password. Record at least the following in the change log:

```text
DB_TYPE=mariadb
DB_HOST=<expected host>
DB_PORT=<expected port>
DB_NAME=<expected production database>
DB_USER=<expected account>
SETTINGS_FILE=/etc/surveyor/settings.csv
```

Confirm the selected host and database through the redacted settings review. List pending migrations at the
appropriate step below. On an existing database, first stop writers, since listing can create TypeORM's tracking table.

## Initialize a new empty database

Use this procedure only for a database that has never contained Surveyor data.

1. Prepare the matching migration workspace and export `SETTINGS_FILE`, `NODE_ENV`, and `TZ` as shown above.
2. Verify that the target database is empty and that the application service is stopped.
3. Generate the TypeORM index:

   ```bash
   npm run generate
   ```

4. Create the application tables and required Activity trigger through native migrations:

   ```bash
   npm run typeorm:migrate
   ```

5. Confirm that no migration remains pending:

   ```bash
   npm run typeorm -- migration:show migrationDataSource.ts
   ```

6. Start Surveyor and complete the health, authentication, upload, and email checks in the
   [operations runbook](OPERATIONS.md#post-start-validation).

The initial migration creates the baseline schema using frozen definitions and `utf8mb4` table defaults.
The same native migration list then applies the changes after the baseline. Add future schema changes as new migrations.

If fresh setup stops, confirm that its process has exited and keep writers stopped. Retry `npm run typeorm:migrate`
against the same new database. The baseline migration checks that existing tables are empty and match the first
steps of the shipped setup, then creates the missing tables and trigger. If the trigger already exists, the migration
verifies it with the complete table sequence before TypeORM records completion. Recovery checks objects in the selected
schema and incoming foreign keys visible in the database catalog. Investigate any reported mismatch before proceeding.

## Upgrade an existing database

For an existing production database:

1. Stage the matching source migration workspace and release bundle.
2. Prove the migration target.
3. Stop the application. If you need an exact restore point, take one consistent database-and-files backup set.
4. Inspect pending migrations:

   ```bash
   npm run typeorm -- migration:show migrationDataSource.ts
   ```

5. Apply migrations using the [upgrade procedure](UPGRADING.md#3-apply-database-migrations-once).
   The registered baseline uses the ordinary command without operator-supplied UUID inputs:

   ```bash
   npm run typeorm:migrate
   ```

6. Inspect migration status again and retain the command output with the change record.
7. Start only the matching new application release after all approved upgrade steps succeed.

The complete maintenance-window and rollback sequence is in [Upgrading Surveyor](UPGRADING.md).

The supported direct upgrade starts with the complete native migration history for the baseline. The initial migration
recognises those recorded identities and leaves the baseline schema and data in place. TypeORM retains the existing
records and applies the same later migrations used by fresh setup. Keep application writers stopped throughout
migration. Follow the UUID upgrade prerequisites in the [upgrade procedure](UPGRADING.md#3-apply-database-migrations-once).

## Command safety

| Command | Appropriate use | Production rule |
|---|---|---|
| `npm run generate` | Rebuild the generated TypeORM index in a source checkout. | Safe and required before schema commands. |
| `npm run typeorm -- migration:show migrationDataSource.ts` | List applied and pending migrations. The command can create its tracking table. | Run before and after every upgrade. |
| `npm run typeorm:migrate` | Create an empty schema or apply the admitted pending migration sequence. | Keep application writers stopped. |
| `npm run typeorm -- migration:revert migrationDataSource.ts` | Undo the latest recorded migration in the active sequence. | Stop writers and review what the predecessor schema can retain before running. |
| `npm run typeorm:sync` | Compare the generated entity schema on a disposable fixture. | Never use on an installed database. |
| `npm run typeorm:drop` | Drop tables and views from the selected database. | Destructive; never use on production. |
| `npm run typeorm:reset-db` | Generate, drop, and migrate a disposable database. | Test and development only. |

Native reversion works from the current database. It preserves what the predecessor schema can represent and can
discard data with no predecessor representation. Reverting a baseline adopted from existing native history leaves its
application tables in place. Reverting a baseline that created its own tables removes those tables and their contents.
If that removal finished before the revert recorded it, reissue the same native revert with writers stopped. TypeORM
removes the sole fresh baseline entry after the migration verifies that no application objects remain.
For exact recovery of the pre-upgrade state, restore the database and persistent-file backup as one set and restart the
matching previous release.

## Historical owner migrations

`1785163809347-AddItemOwners.ts` and `1785610467095-AddProfiles.ts` remain available in the release tag for
historical reference. The active sequence starts with the baseline that already includes their results.

The item-owner migration checks all four User/Guest references on Packing items and Activity slots before its first
schema write. Its shared helper matches each referenced identifier's physical type, length, numeric signedness,
character set and collation without copying primary-key, uniqueness, generation or default attributes into the new
nullable reference. Compatible populated values remain intact. An incompatible existing column can be aligned only
when every value is NULL. Orphan values, conflicting constraints and unsupported storage, engines or dependencies stop
the migration before changes.

The Profile migration checks ownership on Drivers lists, Packing lists, Events, Activity plans and Surveys, together
with its declared relations and temporary columns, before changing schema or rows. Proven native UUID, text and binary
Profile ownership remains unchanged. Numeric ownership requires a real User reference and an unambiguous mapping to
one Profile. A verified User with no Profile may receive one only when the existing identifier storage supports the
migration's UUID creation; binary Profile storage requires an existing mapping. Backfills retain saved tracking
timestamps. The migration refuses missing Users or Guests, ambiguous mappings, conflicting temporary values and orphan
references before mutation. It also refuses triggers that could fire during its INSERT or UPDATE work and unsupported
text or timestamp conversions.

Item-owner reversal refuses populated owner columns or dependencies that cannot be retired safely. Profile reversal
refuses populated affected tables. Do not clear values, delete rows or remove constraints to bypass these guards.
MariaDB can retain earlier DDL after a failed attempt; inspect that state and retry only when the complete preflight
admits it. Keep the service stopped when migration cannot complete, retain the failure evidence, and use the existing
[paired full rollback](UPGRADING.md#full-rollback-procedure) when safe continuation or reversal cannot be established.

## Free-text storage

Descriptions on activities, roles, packing items, driver entries, and survey combinations use `TEXT`, matching
the existing entity descriptions and activity text fields. Validation limits belong to each operation: metadata
description editors and activity text fields allow 16,000 characters, while Packing creation, Quick Add and general
item updates retain separate existing bounds. Inspect the actual controls and authored API operation rather than
infer a universal character limit from the database's byte-limited `TEXT` type.
Allergy details and dietary comments use nullable `VARCHAR(4000)` columns and accept
4,000 characters. Invoice notes and review explanations retain their existing 4,000-character validation.
Titles, names, locations, identifiers, and file metadata retain their existing column sizes.
The HTTP JSON and URL-encoded form parsers accept requests up to 1 MB so Unicode encoding and collections
of longer items can reach field validation.

The baseline includes the text storage from
`1789776000000-IncreaseFreeTextLimits.ts`. The released migration preserves existing text and null values.
Its historical reversal checks the affected columns before narrowing them to the old 255-character limit.

## Entity archival state

The baseline includes the matching entity schema introduced by
`1789862400000-AddEntityArchival.ts`.

| Storage | Purpose |
|---|---|
| Nullable `archived_at` on `events`, `activity_plans`, `packing_lists`, `drivers_lists`, and `surveys` | Direct authoritative archival, inherited from `BaseEntity`. |
| `auto_archive_paused`, initially false, on `events` and `activity_plans` | Persistent manual pause for dated roots; linked plans still inherit their event's state. |
| `entity_visibility_preferences` | One `HIDDEN` or `SHOWN` override per `(profile_id, entity_type, entity_id)`; absence means default. |
| Dated-root eligibility indexes and preference target/profile indexes | Automatic candidate selection, preference lookup, and uniqueness. |

The released archival migration left existing rows directly active and unpaused, with no preference rows. The
application job owns date eligibility. The baseline includes the resulting archive columns and preference table.
The preference Profile FK uses the same storage as `profiles.id`. The services enforce polymorphic target validity.

Inherited archival is computed from the current event relation, never copied to children. Metadata projections use a
consistent `REPEATABLE READ` snapshot. Manual lifecycle changes and personal visibility writes lock the parent event
before a linked root. Preference writes recheck overview membership while holding those locks. Permanent deletion
uses the existing feature service's direct repository delete and database cascades. Its ordinary database write locks
serialize with the preference transaction; deletion does not call the archival service.

The polymorphic target reference has no cascading FK. A preference may remain stored after its entity is deleted,
but it cannot create an overview entry or authorize access: discovery starts from existing entities, and new preference
writes require an existing target and current membership. Normal creation and duplication allocate fresh UUIDs.
Detaching account or guest control keeps the Profile and its stored preferences. After membership loss, the
overview can reset a retained preference once membership is restored.

Automatic updates repeat the current date, direct-state, pause, and standalone predicates after selecting candidates.
Restore clears direct archival and pauses an independent automatic schedule atomically. Linked activities acquire no
independent pause. Neither operation saves a stale full entity,
changes business records, or deletes files.

The historical archival migration refused to remove its schema while an archived root, a manual pause or a personal
preference remained. Archival is part of the baseline schema now. Reversing the baseline adoption leaves the
installed archival columns, preferences and data intact.

## Activity recommendation pairing

Apply `1793232000000-AddActivityRecommendationPairing.ts` through the normal settings-aware upgrade workflow before
starting the matching application release. It adds `pairing_known`, initially false, and nullable `swap_group` to
`activity_assignment_recommendations`. The migration preserves every recommendation and assignment. Existing moves
remain unresolved, even when their source and destination slots are reciprocal; an organizer must explicitly choose
a swap partner or an independent move before applying an unresolved reassignment.

Newly reviewed independent moves have known intent with no group. An explicit swap has one shared group for its two
legs. Reversion retains the recommendation and assignment rows and removes the two pairing fields, including any
reviewed intent stored there.

## Sessions are database data

Surveyor stores sessions in the configured database through `connect-typeorm`. Session cookies and stored sessions have a one-day
lifetime. This has several operational consequences:

- Database loss signs everyone out and can interrupt active forms.
- A database backup contains session rows as well as business data.
- Restoring session rows while keeping the same `SESSION_SECRET` can make restored sessions valid again until they
  expire; rotate the secret when that is not acceptable.
- The session table must be included in schema migration, monitoring, and storage-capacity planning.

## Frontend contracts and persistence

Generated API contracts, validators and language catalogs are application build inputs. They do not replace entity
definitions, reviewed database migrations or the settings-aware database commands above.

Packing edit comparisons use the current relevant values inside existing locked transactions, without an edit-history
table or Packing revision column. A value changed away and back can match an earlier comparison. Financial calculation
revisions and saved settlement history retain their own persistence contracts.

Normalized policies keep explicit decisions and their compiled values in the same policy rows. Access review and Save
compare current saved authority. A staged edit or its browser presentation supplies no authority on its own. See the
[permission reference](PERMISSIONS_REFERENCE.md) for the separation of ordinary reads, protected information and permission changes.

Controllers coordinate request admission, feature operations and responses. Feature modules own shared business
checks and errors against locked evidence inside service-managed transactions. Services own queries, locks,
transactions and persistence. Diagnose conflicting writes through the actual application
operations and database logs; do not bypass the checks or change transaction isolation as an operational workaround.

## Invoice proof ownership

Apply `1793059200000-AddInvoiceProofFiles.ts` through the settings-aware migration workflow before starting the matching
release. It creates `invoice_proof_files` and backfills every exact nonempty stored proof-path spelling, including
case-distinct legacy references. The ledger deliberately has no cascading invoice foreign key: cleanup evidence must
survive Event, registration and invoice deletion. The migration does no filesystem work and preserves financial rows.

New uploads acquire durable ownership before storage opens their file, then attach within the invoice transaction.
Active request/process ownership protects slow uploads. After a crash, the next single-process startup can recover
abandoned work. Cleanup verifies live references and durable state before claiming deletion; a failed unlink remains
retryable. An unavailable configured proof root defers cleanup and retains ownership evidence. File deletion follows committed
record removal, so a database rollback retains a valid invoice's proof.

Reversion removes the proof ownership ledger and retains the invoice proof paths and files. The older schema cannot
store the ledger's staging, retry and quarantine state. Backups must include the ledger and the entire proof tree,
including `.proof-quarantine`, until recovery and final purge are complete.

Historical files with no surviving reference use the explicit [offline reconciliation workflow](OPERATIONS.md#invoice-proof-reconciliation).
Ordinary startup never scans and blindly purges untracked directory contents.

## Database backup

For a consistent application backup, stop the application so a proof upload and its database record cannot change while
the two parts are copied. The [operations runbook](OPERATIONS.md#backup-procedure) gives the complete paired procedure.
A representative database dump is:

```bash
mariadb-dump \
  --defaults-extra-file=/etc/surveyor/db-client.cnf \
  --single-transaction \
  --quick \
  --routines \
  --triggers \
  --events \
  --hex-blob \
  --default-character-set=utf8mb4 \
  surveyor > surveyor.sql
```

Keep credentials in the referenced client file with mode `0600`, not in process arguments. Record the release version,
dump checksum, database server version, and persistent-file archive checksum in the same backup manifest.

## Restore validation

Restore backups regularly into an isolated database and storage root. A successful SQL import alone is insufficient.
The rehearsal must verify:

1. The database import completes without warnings that indicate omitted schema objects.
2. The matching Surveyor release starts and `/healthz` returns `ok`.
3. A full account can sign in using the enabled authentication method.
4. Existing events, profiles, and permissions can be opened.
5. At least one stored header image and one authorized invoice proof can be read.
6. A new disposable upload creates both a database reference and a file in the restored storage root.
7. SMTP is redirected to a controlled sink or otherwise prevented from sending real messages during the rehearsal.
8. The restored instance is never exposed under the production OIDC callback or public hostname.

Invoice retention runs before the HTTP listener starts. A restored database containing invoices older than the configured
retention period is therefore cleaned according to the active policy during startup. Choose the rehearsal configuration
and backup age deliberately, and verify that the observed removals match the approved retention policy.

The separate archival startup sweep can move eligible historical entities into overview archives after a database
restore. Existing saved pauses and personal preferences are part of the database backup. Review the
[archival configuration](CONFIGURATION.md#automatic-entity-archival) before the restored application starts.

## Database troubleshooting

### Startup exits before listening

The server initializes the settings store, database datasource, invoice-retention cleanup, and entity archival before opening its HTTP
port. Check the service log for connection, authentication, schema, retention, or archival errors. Confirm the selected settings
file and database target before retrying.

### Migrations appear to target the wrong database

Stop immediately. Confirm that the command was run through `npm run typeorm…`, from the matching source checkout, with
`SETTINGS_FILE` exported. Do not rely on direct datasource fallback values.

### A migration fails

Leave the application stopped and preserve the exact output and database logs. Follow the
[migration failure procedure](UPGRADING.md#migration-failure) to identify the recorded and committed state, then
retry when the migration supports the observed state or apply a reviewed correction through the same command.

### The service is healthy but database actions fail

`/healthz` is a basic HTTP endpoint, not a continuous database query. Review application and MariaDB logs, connection
limits, storage space, locks, and network reachability. Treat repeated database errors as an incident even if the health
endpoint still returns `ok`.
