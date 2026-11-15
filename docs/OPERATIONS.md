# Production Operations Runbook

<!--
documentation-metadata
audience: operators; site reliability engineers; incident responders; maintainers
owner: application operators
status: current
last-verified: 2026-10-28
verification-baseline: docs-baseline-2026-09-05-d00
verification-scope: approved precise access-log secret redaction, upload fault diagnostics and OIDC controls reconciled with current source; prior proof-retention and deployment guidance retained; no live-provider or deployment certification
source-anchors: src/backend/modules/entityArchival.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/migrations/1789862400000-AddEntityArchival.ts; src/backend/migrations/1789689600000-AddInvoiceRetraction.ts; src/backend/migrations/1789603200000-AddOrganizerInvoices.ts; src/backend/migrations/1789516800000-AddInvoiceShareRounding.ts; src/backend/modules/invoice/settlement/settlementEmail.ts; src/backend/migrations/1789430400000-AddInvoiceSettlementSnapshots.ts; src/backend/migrations/1789344000000-AddInvoicePoolFactors.ts; .github/workflows/release.yml; package.json; src/backend/server.ts; src/backend/app.ts; src/backend/modules/lib/transport/http.ts; src/backend/modules/api/transport.ts; src/backend/modules/api/problem.ts; src/backend/modules/settings.ts; src/backend/modules/database/dataSource.ts; src/backend/modules/invoice/proofs/retention.ts; src/backend/modules/database/services/EventInvoiceService.ts; src/backend/modules/lib/files/fileCommons.ts; src/backend/modules/lib/files/pdf.ts; src/backend/controller/helpController.ts; src/backend/controller/eventPoolController.ts; src/backend/modules/email.ts; src/backend/modules/oidc.ts; src/backend/modules/identity/; docs/UPGRADING.md; src/backend/modules/invoice/operations/invoiceOperations.ts; src/backend/modules/invoice/calculation/calculation.ts; src/frontend/composables/commands/command.ts; src/frontend/composables/commands/feedback.ts; src/frontend/features/finance/
next-review: release-layout-or-operational-procedure-change
-->

This runbook covers one production Surveyor instance deployed from the release archive. Read the
[configuration reference](CONFIGURATION.md) and [database guide](DATABASE.md) before the first installation. Use the
separate [upgrade procedure](UPGRADING.md) for an existing instance.

## Operational model

A Surveyor release archive contains the compiled application in `dist/`, its matching `docs/` and `fonts/`, and the
production dependency manifests. Express serves the application and its compiled frontend assets from this same
release; production requires no Vite development server or separate frontend asset service. Keep server rendering,
fingerprinted client files, generated contracts, language catalogs and reviewed Help together with their matching
production dependencies. The archive does not replace the need for:

- A protected external settings file.
- A prepared MariaDB schema.
- Persistent upload storage.
- A reverse proxy that terminates HTTPS.
- A matching source checkout for TypeORM schema commands.
- Normal host, database, SMTP, identity-provider, and backup monitoring.

Run the Node process with the release root as its working directory. PDF fonts, the packaged in-app help, and relative
upload paths depend on the release layout and working directory.

The runbook assumes one application process for one local upload root. Database-backed sessions allow process restarts,
but local uploaded files and the hourly retention and archival jobs mean that horizontal scaling requires a deliberately
shared filesystem and coordinated job ownership. Do not add replicas without designing and testing those two concerns.

## Recommended filesystem layout

Use immutable versioned release directories and keep state outside them:

```text
/opt/surveyor/releases/vX.Y.Z/       extracted release
/opt/surveyor/current                symlink to active release
/opt/surveyor/migrations/vX.Y.Z/     matching source migration workspace
/etc/surveyor/settings.csv           protected configuration
/etc/surveyor/db-client.cnf          backup-client credentials
/var/lib/surveyor/uploads/           persistent uploaded files
/var/backups/surveyor/               protected backup sets
```

Inside each release directory, create `uploads` as a symlink to the persistent root:

```bash
ln -s /var/lib/surveyor/uploads /opt/surveyor/releases/vX.Y.Z/uploads
```

Keep the configured paths relative and below this symlink:

```csv
INVOICE_DIR,uploads/invoices/
HEADER_IMG_DIR,uploads/headerImgs/
```

Do not point `docs/user-guide/` at a writable data volume. In-app help is reviewed application content and must remain
the copy packaged with the matching release.

## First installation from a release archive

The release and CI baseline is Node.js 24.15.0. Use a dedicated unprivileged account, illustrated below as `surveyor`.
Adapt account and package-management commands to the operating system without changing the directory and permission
principles.

### 1. Create service directories

```bash
install -d -o root -g root -m 0755 /opt/surveyor/releases
install -d -o surveyor -g surveyor -m 0750 /opt/surveyor/migrations
install -d -o surveyor -g surveyor -m 0750 /var/lib/surveyor/uploads/invoices
install -d -o surveyor -g surveyor -m 0750 /var/lib/surveyor/uploads/headerImgs
install -d -o root -g surveyor -m 0750 /etc/surveyor
install -d -o root -g surveyor -m 0750 /var/backups/surveyor
```

### 2. Extract and verify the release

Verify the archive checksum against the release record before extraction. Then stage it without replacing the active
symlink:

```bash
install -d -o surveyor -g surveyor -m 0755 /opt/surveyor/releases/vX.Y.Z
sudo -u surveyor tar -xzf surveyor-vX.Y.Z.tar.gz -C /opt/surveyor/releases/vX.Y.Z
cd /opt/surveyor/releases/vX.Y.Z
```

A valid release root contains at least:

```text
dist/
  backend/server.js
  frontend-server/entry-server.mjs
  public/app/.vite/manifest.json
  public/app/assets/
  api-contracts/
  common/localization/generated/
docs/
fonts/
package.json
package-lock.json
.npmrc
```

The `docs/user-guide/` directory and its reviewed language corpora/assets must be present because the application
serves them as in-app help. `dist/api-contracts/` contains the generated contract description, operation manifest and
server validators; the language resources and manifest are packaged under `dist/common/localization/generated/`.
Install the entire release rather than copying individual server files or client chunks from another build.

### 3. Install runtime dependencies

From the staged release root:

```bash
sudo -u surveyor npm ci --omit=dev
chown -R root:root /opt/surveyor/releases/vX.Y.Z
```

After dependency installation, the versioned runtime tree is made read-only to the service account. Do not run a build in the release directory. The archive already contains the compiled output, and its package manifest
is stripped of development dependencies.

The application detects a changed frontend build through normal session refresh. Compatible edits already open in
the browser may finish. Only eligible dynamic content pages, currently Overview, Packing/Drivers/Survey/Activity detail, and Event
detail/admin, can reload automatically when clean and idle. Creation, duplication, user-management, Help and static error/completion pages
retain deliberate recovery, even when untouched. Draft/pending/unknown and loop guards still apply. A missing client
chunk or incompatible command retains mounted drafts for deliberate recovery rather than automatically replaying
writes. Operators do not maintain an old-asset directory. Users with unsaved or uncertain work should review the
displayed recovery choices before reloading. Session/security revalidation and periodic content reads are unchanged.

### 4. Attach persistent files

```bash
ln -s /var/lib/surveyor/uploads /opt/surveyor/releases/vX.Y.Z/uploads
```

Confirm the service account can create and remove a temporary file in both persistent child directories, then remove the
test file.

### 5. Create the protected configuration

Create `/etc/surveyor/settings.csv` from the production example in [Configuration Reference](CONFIGURATION.md). Use mode
`0600`, owned by the service account, and replace every placeholder.

At minimum, review:

- Public URL and listening port.
- Stable session secret.
- Database target and password.
- Local/OIDC sign-in mode and explicit OIDC email-linking/rebinding choices.
- SMTP relay and sender.
- Relative persistent paths and invoice retention.
- Imprint and privacy-policy URLs.

### 6. Initialize the database

Prepare the matching tagged source checkout and initialize the empty database using
[Database and Migrations](DATABASE.md#initialize-a-new-empty-database). Do not start the application before that step
succeeds.

### 7. Activate the release

```bash
ln -sfn /opt/surveyor/releases/vX.Y.Z /opt/surveyor/current
```

Install the service and reverse-proxy configuration below, start the service, and complete
[post-start validation](#post-start-validation) before opening user traffic.

## Service management with systemd

A representative unit is:

```ini
[Unit]
Description=Surveyor collaboration service
After=network-online.target mariadb.service
Wants=network-online.target

[Service]
Type=simple
User=surveyor
Group=surveyor
WorkingDirectory=/opt/surveyor/current
Environment=NODE_ENV=production
Environment=TZ=UTC
Environment=SETTINGS_FILE=/etc/surveyor/settings.csv
ExecStart=/usr/bin/node dist/backend/server.js
Restart=on-failure
RestartSec=5s
TimeoutStopSec=30s
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/surveyor

[Install]
WantedBy=multi-user.target
```

The exact Node path and database unit name vary by host. The unit must retain:

- `WorkingDirectory=/opt/surveyor/current`.
- `NODE_ENV=production`, so cookies are HTTPS-only.
- The explicit settings-file path.
- Write access only to persistent application state.

After writing or changing the unit:

```bash
systemctl daemon-reload
systemctl enable --now surveyor
systemctl status surveyor
```

Normal controls:

```bash
systemctl start surveyor
systemctl stop surveyor
systemctl restart surveyor
journalctl -u surveyor --since today
```

Startup order is settings, database connection, initial invoice-retention cleanup, initial entity archival, application loading, and finally the
HTTP listener. A failure in any pre-listen step exits the process with a non-zero status.

## Reverse proxy and TLS

Surveyor creates an HTTP listener on `APP_PORT`; terminate TLS at a trusted reverse proxy. The application trusts exactly
one proxy hop and uses forwarded host and scheme information during OIDC callback validation. Restrict direct access to
`APP_PORT` so clients cannot bypass or forge that trusted hop.

Representative NGINX configuration:

```nginx
server {
    listen 80;
    server_name surveyor.example.org;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name surveyor.example.org;

    ssl_certificate     /etc/letsencrypt/live/surveyor.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/surveyor.example.org/privkey.pem;

    client_max_body_size 11m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Use the real certificate locations and public host. Set `ROOT_URL` to the same public HTTPS origin, with no trailing
slash. Register this exact OIDC callback when OIDC is enabled:

```text
https://surveyor.example.org/users/oidc/callback
```

The application accepts uploads up to 10 MiB, so the proxy request-size limit must be at least that large. Preserve POST
request bodies and do not cache authenticated HTML, API responses, header images, or invoice proofs.

## Health, monitoring, and logs

### Health endpoint

```bash
curl --fail --silent --show-error https://surveyor.example.org/healthz
```

A healthy response is HTTP 200 with body:

```text
ok
```

The listener opens only after the initial database connection, retention cleanup, and archival initialization succeed, so a newly started healthy
process has completed those startup stages. The endpoint is nevertheless a basic HTTP health check; it does not send a
test email or continuously query MariaDB. Monitor dependencies separately and alert on application error logs as well as
health failures.

Suggested probes:

- Every minute: HTTPS `/healthz`, expected status 200 and body `ok`.
- Every few minutes: public home page status and certificate validity.
- Continuously: process restart count, CPU, memory, filesystem capacity, MariaDB availability and connections.
- Daily: recent successful backup, SMTP queue/errors, identity-provider errors, and retention/archival messages.

### Logging

Surveyor writes startup, request, retention, archival, email, and error output to standard output/error. Under systemd, collect it
from the journal or forward it to the normal centralized logging system.

The application request logger retains the existing method, URL, status, response length and timing. It replaces only
known secret values with `[REDACTED]` in their original positions: guest-login, activation and password-reset path tokens;
provider-callback code/state/token query values; password-reset query tokens; and Event registration-link tokens. The same
projection inspects nested `next` and `returnTo` destinations. Route names, ordinary identifiers, harmless query values,
field order, separators and encoding outside a secret remain diagnostic evidence, including on rejected or unmatched
requests. Logging does not alter the actual request or remove whole queries.

This protection covers the application access logger. Reverse proxies, collectors and earlier logs can still contain
original URLs; verify their handling separately with synthetic links. Restrict log access and exports, and apply the
approved retention/incident policy to existing material. The application does not rewrite or erase historical logs.
Do not paste secret-bearing request URLs into tickets or public channels.

Useful commands:

```bash
journalctl -u surveyor -f
journalctl -u surveyor -p warning --since '1 hour ago'
journalctl -u surveyor --since '2026-09-05 12:00:00' --until '2026-09-05 13:00:00'
```

## Entity archival operations

The archival job is independent of invoice retention. It validates configuration at startup, performs an initial sweep
when enabled, and retries on an hourly timer. A local overlap guard prevents simultaneous sweeps in the same process;
conditional writes make duplicate sweeps harmless. Successful changes log their count under `[entity-archival]`.
Periodic failures log `[entity-archival] Archival failed` and are retried on the next run; an initial failure prevents
the HTTP listener from opening.

Use the [canonical archival settings](CONFIGURATION.md#automatic-entity-archival) to change the delay or disable
automatic transitions, then restart. Disabling automation leaves existing archives, pauses, and personal choices
unchanged. Owners and authorized organizers can restore entities through the application; restoration pauses events
and standalone activities until **Resume automatic archival** is selected. A linked child cannot override its archived event.

An entity missing from the main overview may be under **Archived and hidden**. Check the active profile and that
section before treating it as lost data. **Show for me** changes only the profile's placement. Direct links and existing
authorized workflows remain available while archived.

Archival neither removes files nor extends their retention. Header images, proofs, registrations, assignments, invoice
shares, and payments are preserved by archival itself; invoice retention and deliberate deletion still act independently.
Restore cannot recover anything already removed by those separate operations. Include archival fields and personal
preferences in the normal database backup; no new archive directory or file-moving procedure exists.

## Persistent files

Surveyor stores two classes of user-uploaded files outside the database:

| Data | Default relative path | Accepted content | Limit | Required treatment |
|---|---|---|---:|---|
| Entity header images | `uploads/headerImgs/` | JPEG, PNG, GIF | 10 MiB per file | Persistent; back up with the database. |
| Invoice proof files | `uploads/invoices/` | JPEG, PNG, GIF, PDF | 10 MiB per file | Sensitive persistent data; back up with the database and apply retention policy. |

The database stores paths that refer to these files. Restoring only the database produces missing images and proofs;
restoring only files leaves orphaned content. Always treat the database dump and both directories as one backup set.

The application creates missing upload directories lazily, but production operators should create them with restrictive
permissions before startup. Keep them below relative `uploads/` in the working directory. Do not place them inside
`dist/`, `docs/`, or another release-owned directory.

### Invoice retention

On every startup, before the HTTP listener opens, Surveyor permanently removes invoice records and proof files whose
event end date is on or before the configured month-based cutoff. It repeats the cleanup hourly. After deletion, affected
invoice-pool totals are recalculated.

Set `INVOICE_RETENTION_MONTHS` to the approved non-negative integer and account for this behavior during restores. A value
of `0` makes events ending on or before the current date immediately eligible. Protect and monitor the invoice directory;
failed file deletion is best-effort, while the associated database record is still subject to retention processing.

Backup copies of invoice proofs are separate retained copies. Apply the same privacy and deletion policy to backup
retention and disposal.

For the participant- and organizer-visible invoice lifecycle, proof-access boundary, and settlement workflow, see
[Invoice Pools and Payments](user-guide/en/INVOICE_POOLS.md#privacy-proof-access-storage-and-retention).

### Invoice pool factors, rebates, and recalculation

The invoice-pool updates include migrations for assignment factors, recalculation state, rollback snapshots, notification
defaults, and carried settlement credits.
The rounding migration adds **Round base shares up**, enabled by default, and marks existing closed pools for explicit
recalculation while preserving stored shares and payments. Every participant base rounds in the selected direction;
the preview exposes the intentional cent surplus or shortfall and reconciles invoice reimbursements separately from
pool costs. A net settlement total can therefore be much smaller than the full invoice total.
Apply them through the matching release's settings-aware migration wrapper before starting the new application, following
[Database and Migrations](DATABASE.md#upgrade-an-existing-database). Existing assignment factors default to `1`.
Migration does not replace stored shares or send settlement notifications. Existing Paid flags are retained and existing
payment credits start at zero; the next recalculation recognizes paid amounts from those saved flags.

The organizer-expense feature also requires `1789603200000-AddOrganizerInvoices.ts` before the new release starts.
It adds the recorder profile and name snapshot to invoice records. Organizer expenses can omit proof and enter
accepted shared costs immediately. They may optionally identify an eligible participant who paid; that participant's
invoice history and the pool's invoice-credit setting apply. Without participant attribution, the expense creates no
personal invoice credit. Recorder attribution remains separate and does not itself grant personal invoice credit.
An authorized organizer does not need to attend the event to record one. Adding an expense after
closure preserves existing shares/payments and requires explicit recalculation. Deleting the recorder profile clears
its audit relation but retains the recorded name. Back up these financial records and any optional proofs together.

Apply `1789689600000-AddInvoiceRetraction.ts` before enabling the revised invoice lifecycle. It adds the retained
Retracted status without rewriting existing invoice or settlement records. Organizers can confirm corrections or
rejections of Accepted and Closed participant invoices and organizer expenses. Those saved cost changes require
recalculation for a closed pool; existing payments remain available as settlement credits. Participants can retract
only their own unreviewed invoice, retaining its details and proof. Retraction advances the pool revision without
changing its existing recalculation requirement because the unreviewed cost was never counted.

Organizers can save calculation changes after pool closure and continue recording payments against the saved shares.
**Recalculation required** identifies changed inputs. A calculation preview shows the proposed balances without writing
anything. Applying it carries previously recorded payments/payouts as signed credits and creates only the remaining
payment or refund. Repeated recalculations do not count the same settlement twice. Operators should not modify stale
flags, payment credits, or snapshots directly in SQL.

**Roll back pool changes** restores pool-local inputs from the last successful calculation while retaining the saved
settlement. It does not reverse invoice reviews, remove organizer expenses, undo attendance changes, or restore deleted
event participants. Those external
changes can leave a pool needing recalculation after rollback. Legacy pools establish their first rollback snapshot on
the next successful calculation. This application action is separate from deployment/database backup restoration.
The organizer-expense migration refuses reversal while invoices without a registration exist; do not delete or reassign
them to bypass that guard. Follow the [deployment rollback procedure](UPGRADING.md#rollback-decision) for an older release.
The retraction migration similarly refuses reversal while Retracted invoices exist. Do not convert them to another
status merely to make older code start. Pool-local rollback also preserves invoice corrections, rejections, and retractions.

Automatic close/recalculation emails are configurable per pool and per action. Organizers can use **Send settlement
emails** later, even with automatic emails disabled. Messages describe current saved payment status and outstanding
differences; no money moves. Payment-status notification behavior is separate from the calculation-email switch.

Automatic invoice retention updates cost totals while preserving historical settlement shares. It does not itself mark
a closed pool for recalculation. Recalculating later uses only retained invoice records, so coordinate retention and
settlement review with organizers before costs needed for a revised calculation expire.
Proof cleanup uses the durable ownership ledger after record removal commits; unlink failure remains retry work rather
than reversing a completed command. Storage-root failures retain ownership evidence for later inspection/retry.
Signed rebates may produce credits owed to participants. Surveyor records those amounts but never transfers money.

Invoice upload success confirms persistence and does not wait for confirmation email delivery. If a user reports an
uncertain upload outcome, have them check **Your invoice history** before retrying. Investigate repeated slow uploads
through proxy request limits, storage latency, application errors, and database connectivity. Review SMTP logs separately
when a persisted invoice has no receipt email.
Expected file-type or malformed multipart rejections remain client errors; an oversized upload receives HTTP 413.
Storage/allocation faults receive a generic server error, with an `[api]` diagnostic containing the request correlation
identifier and `UploadStorageError` category. Match that identifier when investigating infrastructure. Raw filesystem
paths, uploaded contents and arbitrary parser details are not included in that bounded diagnostic. A server error does
not prove that every upload-related effect failed; inspect saved state before deliberately retrying.
After confirmed success, the participant form clears the completed invoice details and proof while retaining an
eligible pool. Required invoice-history reads refresh in the same document. An uncertain outcome retains the draft
and requires saved-history inspection and acknowledgement before another submission.

Acceptance, rejection, and closure also finish their database change before starting email delivery. A slow or failed
SMTP connection does not delay their success response or reverse the saved review. Delivery runs in the application
process without a persisted outbox; inspect the saved invoice or payment state before retrying any financial action.
Do not repeat a review to retry an email. Settlement notices can be requested separately with **Send settlement emails**.

Pool controls retain their pending state through server confirmation and required follow-up reads. Keep the page open
and do not repeat an action while it is pending. Transient result notices disappear after ten seconds; unresolved
outcomes and stale-calculation conditions remain visible.
Settlement actions open a confirmation dialog for the saved payment or refund amount. The ledger keeps its last
confirmed status while the command is pending. Shared page/dialog feedback survives changes to filtered rows;
investigate the saved status and inspect uncertain results before attempting another settlement action.
For slow pool loads, inspect database connectivity, query duration, and resource usage separately from SMTP. Pool relation
reads use a consistent database snapshot; do not change transaction isolation or bypass revision checks as a workaround.

Authorized organizers can choose **Export shares PDF with example** or **Export shares PDF without example**
to download all saved shares as portrait A4 pages. The export includes
current recorded payments and indicates pending recalculation; screen filters do not limit its contents. Treat exported
copies as sensitive financial data with an appropriate storage and deletion policy.

## Invoice proof reconciliation

Use the matching source checkout with development dependencies and the service's `SETTINGS_FILE`. Stop the application,
take a verified paired database/files backup, and verify the effective database and canonical `INVOICE_DIR` before
continuing. This is an offline maintenance operation; `--offline` is the operator's explicit acknowledgement that the
application is stopped. It is not a detector for another running process or a multiple-replica coordination mechanism.

Create a new, protected inventory without overwriting earlier evidence:

```bash
npm run proof:reconcile -- --offline --expected-database surveyor --mode inventory --recovery-days 30 --output /protected/proof-manifest.json
```

Replace the example database and output with the verified target. Review the candidate manifest before selecting it.
Live invoice and ledger references protect files; symlinks, nonregular or ambiguous entries require inspection. The
manifest binds the database, canonical root, byte identities and recovery window. It can contain private stored paths
and belongs with restricted maintenance evidence, never in the repository or public Help.

Quarantine only the reviewed manifest, then keep it for recovery:

```bash
npm run proof:reconcile -- --offline --expected-database surveyor --mode quarantine --manifest /protected/proof-manifest.json
```

The command rechecks references and byte identity, records durable intent and transfers bytes without overwriting a
destination. Recovery copies live under `.proof-quarantine` within the proof root and require hard-link support on that
filesystem. An unsupported or failed transfer retains its source/recovery evidence for inspection and retry.
Repeat the same command to resume interrupted work. No neighboring file is selected by a manifest entry.

Use `--mode restore` with that same manifest to recover quarantined bytes without overwriting a newer file. A restored
orphan remains explicitly preserved from automatic cleanup. Use `--mode purge` only after the recorded recovery window
has elapsed and the exact manifest's final removal is authorized. Purge is explicit; it is not an automatic startup
directory purge. Both actions reuse the lifecycle owner's locks, confinement and retry handling. Keep the application
stopped until the maintenance action finishes, then validate normal proof reads before resuming service.

## Mail and sign-in smoke tests

SMTP is not verified during startup. Test it after first deployment, credential rotation, restore, or upgrade by using a
controlled account and checking both application logs and actual delivery. Exercise at least:

- Local registration and **Activate account**, when local login is enabled.
- **Reset password**, when local login is enabled.
- Guest recovery for a controlled guest email address.
- One event or invoice notification used by the deployment.

Confirm sender alignment, links using the public `ROOT_URL`, and the imprint/privacy footer. Check that the To header
shows the recipient's stored name beside the email address and that both HTML and plain text begin the message with a
named greeting. Guest recovery can include several stored guest names when they share an address.

For each enabled sign-in mode:

- Local: register or use a controlled activated account, sign in, sign out, and sign in again.
- OIDC: start organization sign-in, complete the callback at `/users/oidc/callback`, open **Your overview**, sign out, and
  confirm the provider return path.
- Mixed: confirm both choices remain visible and usable.

### Operator-controlled OIDC email linking

Review the [two email-linking settings](CONFIGURATION.md#authentication) whenever a provider is introduced or its
email policy changes. Both default to false, including after an upgrade when the keys are absent. Existing exact
provider-identity matches continue working; retaining the former automatic email fallback requires an explicit
`OIDC_LINK_BY_EMAIL=true` choice and a service restart.

The operator is responsible for deciding whether the provider proves email ownership and prevents unsafe enrollment
or address reuse. An explicit email-linking choice is respected without an additional `email_verified` veto.
Replacing an existing provider binding requires the separate `OIDC_ALLOW_EMAIL_REBINDING=true` choice as well;
enabling it permits the same matching email to transfer that account to a different provider identity.

Use controlled accounts to check the selected policy before admitting users:

- With email linking off, confirm an established provider identity still signs in and an unknown identity does not
  adopt a local account merely because its email matches. New accounts retain the existing synthetic-contact-email
  provisioning behavior in this mode, so do not expect their mail at the provider address.
- With linking on and rebinding off, confirm first linking works and a conflicting stored provider binding is rejected.
- If rebinding is deliberately enabled, confirm the intended replacement and subsequent exact-identity login.

Never perform production smoke tests with real participant addresses unless the notification is expected and approved.

## Post-start validation

Complete all checks before ending a maintenance window:

1. `systemctl status surveyor` shows one stable running process without a restart loop.
2. Logs show database initialization, no startup failure, and no unexpected retention or archival error.
3. HTTPS `/healthz` returns `200` and `ok`.
4. The public home page loads over HTTPS with the expected service name and legal links.
5. The in-app help opens and corresponds to the deployed release.
6. Every enabled full-account sign-in path succeeds.
7. A controlled guest invitation/recovery path succeeds.
8. A controlled header image can be uploaded and read again.
9. A controlled invoice proof can be uploaded and read by an authorized profile.
10. A test service email is delivered with working public links.
11. The active release version shown by the application matches the change record.
12. Database, upload filesystem, certificate, and backup monitors are green.

For a page that uses the Vue frontend, also check its emitted scripts/styles and one actual interaction after browser
initialization. Confirm that the expected controls become usable, no startup notice or asset-load error remains, and
Help links/search work in each enabled interface language. Server-rendered HTML alone does not prove that browser
initialization or commands work. These checks supplement the enabled sign-in/provider and delivery checks above.

Remove disposable test data according to normal application and retention procedures.

## Backup procedure

Take a consistent backup before every upgrade and on the normal schedule. Stopping the service is the supported way to
keep database records and uploaded files synchronized during the snapshot.

### 1. Prepare credentials and destination

Create a MariaDB client file readable only by root or the backup account:

```ini
[client]
host=127.0.0.1
port=3306
user=surveyor-backup
password=replace-with-backup-password
```

```bash
chmod 0600 /etc/surveyor/db-client.cnf
install -d -o root -g surveyor -m 0750 /var/backups/surveyor/2026-09-05T120000Z
```

### 2. Stop writes

```bash
systemctl stop surveyor
```

Confirm the process has exited before copying data.

### 3. Dump MariaDB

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
  surveyor > /var/backups/surveyor/2026-09-05T120000Z/surveyor.sql
```

### 4. Archive persistent files and configuration

```bash
tar -C /var/lib/surveyor -czf /var/backups/surveyor/2026-09-05T120000Z/uploads.tar.gz uploads
install -m 0600 /etc/surveyor/settings.csv /var/backups/surveyor/2026-09-05T120000Z/settings.csv
readlink -f /opt/surveyor/current > /var/backups/surveyor/2026-09-05T120000Z/release-path.txt
```

Encrypt the backup according to organizational policy. The settings copy contains secrets.

### 5. Create and verify a manifest

```bash
cd /var/backups/surveyor/2026-09-05T120000Z
sha256sum surveyor.sql uploads.tar.gz settings.csv release-path.txt > SHA256SUMS
sha256sum --check SHA256SUMS
```

Record the Surveyor version, MariaDB version, host, timestamp, retention setting, and operator in the backup/change
record.

### 6. Resume and validate

```bash
systemctl start surveyor
curl --fail --silent --show-error https://surveyor.example.org/healthz
```

Review startup and retention logs before declaring the backup window complete.

## Restore procedure

Rehearse this procedure regularly in an isolated environment. Never use the production public hostname, OIDC callback,
or live outbound SMTP while validating a backup.

1. Select one complete backup set and verify `SHA256SUMS`.
2. Provision an empty MariaDB database and persistent upload root.
3. Install the exact Surveyor release recorded in `release-path.txt` or the backup manifest.
4. Stop the isolated Surveyor service.
5. Import the database:

   ```bash
   mariadb --defaults-extra-file=/etc/surveyor/db-client.cnf surveyor < surveyor.sql
   ```

6. Restore the upload archive with ownership preserved for the service account:

   ```bash
   tar -xzf uploads.tar.gz -C /var/lib/surveyor
   chown -R surveyor:surveyor /var/lib/surveyor/uploads
   ```

7. Restore or reconstruct a protected settings file for the isolated host. Use a non-production `ROOT_URL`, controlled
   SMTP sink, and identity-provider client registered for that environment.
8. Decide whether restored sessions may remain valid. To force sign-out, set a new `SESSION_SECRET` before startup.
9. Start the service. Remember that invoice retention runs before the listener opens and may remove data that has passed
   the configured retention cutoff. The independent archival sweep may also move eligible historical entities into
   **Archived and hidden**; confirm the configured policy and saved pauses.
10. Perform every restore-validation check in the [database guide](DATABASE.md#restore-validation), including one stored
    header image and one authorized invoice proof.
11. Destroy or securely retain the rehearsal environment according to the data-handling policy.

For production disaster recovery, keep the service inaccessible until the complete database-and-files set and matching
release pass validation.

## Common incidents

### Service repeatedly exits

Inspect the earliest error in the journal. Verify configuration-file readability, database connectivity and schema,
`INVOICE_RETENTION_MONTHS`, the archival settings, release working directory, and Node version. Startup never reaches the listener when database
initialization, initial retention cleanup, or archival initialization fails.

### Reverse proxy returns 502

Confirm the service is running and listening on `APP_PORT`, then query `http://127.0.0.1:APP_PORT/healthz` from the host.
Check local firewall policy, proxy upstream port, and restart loops.

### Sign-in redirects loop or secure cookies are missing

Confirm `NODE_ENV=production`, public HTTPS `ROOT_URL`, exactly one trusted proxy hop, and forwarded host/scheme headers.
For OIDC, verify the provider's exact callback URL and issuer/client settings.

### Email-dependent actions appear to succeed but no mail arrives

Review `Error sending email` log entries, SMTP authentication, TLS mode/port, relay policy, sender verification, and spam
or bounce logs. Invoice notification failures can also appear with the `[invoice-pool]` prefix. SMTP failure is logged
and does not make `/healthz` fail. A successful invoice action confirms its saved state, not delivery to the mailbox.

### Header images or invoice proofs are missing

Verify the `uploads` symlink, service-account permissions, mounted persistent volume, and matching database/file backup
set. Do not create replacement database paths manually. Invoice proofs may also have been removed by the configured
retention policy.

### Health is green but user actions fail

Treat `/healthz` as basic HTTP liveness. Check MariaDB, disk capacity, application errors, SMTP, OIDC, and the reverse
proxy independently.

### A frontend page cannot finish loading after a release change

Check that the server renderer, current manifest, client scripts/styles, generated contracts and language resources all
come from the same release. Review browser asset failures and proxy responses as well as application logs. Preserve
unsaved input and review any uncertain command against current saved data before refreshing; do not resend a creation
or upload merely because its response was lost. Reinstall the coherent release when files are missing or mismatched.

## Decommissioning

Before retiring an instance:

1. Disable new traffic and stop the service.
2. Take and verify the final backup if retention policy requires one.
3. Revoke OIDC, SMTP, and database credentials.
4. Remove DNS, proxy, and certificate configuration.
5. Apply approved retention and secure-erasure procedures to the database, invoice proofs, header images, settings,
   logs, and backups.
6. Record the final disposition and deletion dates.
