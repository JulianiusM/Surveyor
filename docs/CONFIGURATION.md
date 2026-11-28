# Configuration Reference

<!--
documentation-metadata
audience: operators; site reliability engineers; maintainers
owner: application operators
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-05-d00
verification-scope: normalized permission consumers, ordinary point cache, Personal email and current migration command boundary inspected in release source
source-anchors: src/backend/modules/archive/lifecycle.ts; src/backend/modules/archive/policy.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/modules/settings.ts; src/backend/server.ts; src/backend/app.ts; src/backend/modules/email.ts; src/backend/modules/identity/authentication/oidcProtocol.ts; src/backend/modules/identity/; src/backend/middleware/identityAdmission.ts; src/backend/routes/api/v1/auth.ts; src/backend/modules/database/services/UserService.ts; contracts/api/v1/auth.yaml; src/backend/controller/activityController.ts; src/backend/modules/activity/allocation/autoAssignment.ts; src/common/lib/civilDate.ts; src/backend/modules/lib/files/fileCommons.ts; src/backend/modules/invoice/proofs/retention.ts; src/backend/modules/database/services/event/EventInvoiceService.ts; .github/workflows/ci.yml
next-review: configuration-or-authentication-boundary-change
-->

This is the canonical operator reference for Surveyor settings. Use it together with the
[operations runbook](OPERATIONS.md), [database guide](DATABASE.md), and [upgrade procedure](UPGRADING.md).

## Production baseline

A production instance should have all of the following before it is started:

- A pre-created settings file selected with `SETTINGS_FILE` and readable only by the service account.
- A stable, high-entropy `SESSION_SECRET` that is not the generated placeholder.
- A dedicated MySQL or MariaDB database and credentials.
- A public `ROOT_URL` using HTTPS and no trailing slash.
- Persistent relative upload paths below `uploads/`.
- Working SMTP credentials if local registration, password reset, guest recovery, or notifications are used.
- At least one full-account sign-in method: local login, OpenID Connect, or both.
- Legal URLs that point to the deployment's actual imprint and privacy information.

Do not start a production service from an unreviewed automatically generated settings file. When a settings file is
missing, the application writes its built-in defaults in normal runtime modes. Those defaults are suitable only as a
template and contain placeholder hosts, credentials, URLs, and a generated session secret.

## How settings are loaded

Surveyor builds one settings object in this order, from lowest to highest precedence:

1. Built-in defaults from `src/backend/modules/settings.ts`.
2. Values in the selected CSV settings file.
3. Plain environment variables, including values loaded from the selected dotenv file.
4. In E2E mode only, matching `E2E_` environment variables override their plain counterparts.

The operating system environment has priority over a dotenv file because dotenv does not replace an already defined
process variable. Empty environment variables do not override a CSV value. Restart the process after any configuration
change.

### Selecting the settings and dotenv files

| Control | Meaning | Production guidance |
|---|---|---|
| `SETTINGS_FILE` | Path to the CSV settings file. The default is `./settings.csv`, resolved from the service working directory. | Set an explicit absolute path such as `/etc/surveyor/settings.csv`. |
| `NODE_ENV` | Runtime mode. `production` enables secure session cookies. `e2e` changes test-only loading behavior. | Set exactly `production`. |
| `.env` | Default dotenv file, resolved from the working directory. | Prefer service-manager environment entries plus the protected CSV file. Do not ship secrets in a release directory. |
| `E2E_DOTENV_FILE` | Selects a different dotenv file before settings are read. | Test-only; do not use for production operation. |
| `TZ` | Process timezone used by Node.js where code does not select one explicitly. | Use `UTC`; the database driver also treats timestamps as UTC. |

`PORT` is not a Surveyor setting. Use `APP_PORT`.

### CSV format

The file has no header. Each non-empty line contains an uppercase key, a comma, and the value:

```csv
APP_NAME,Surveyor
ROOT_URL,https://surveyor.example.org
APP_PORT,3000
```

The first comma separates the key from the value; later commas remain part of the value. Keys are trimmed, but values
are otherwise used as written. Do not add comments or quote syntax—the loader does not define either. Unknown keys are
ignored with a warning in the process log.

Recommended encoding and permissions:

```bash
install -o surveyor -g surveyor -m 0600 /dev/null /etc/surveyor/settings.csv
```

For Boolean settings, use `true` or `false`. The loader treats `1`, `true`, `yes`, and `on`, case-insensitively, as true;
any other non-empty value becomes false. Number settings are parsed with JavaScript numeric conversion; use plain decimal notation and validate the resulting
value. In particular, `INVOICE_RETENTION_MONTHS` and `AUTO_ARCHIVE_AFTER_DAYS` must be non-negative integers; archival
also requires a representable cutoff. Invalid values fail startup before the HTTP listener opens.

## Example production settings file

Replace every placeholder before use. Keep `INVOICE_DIR` and `HEADER_IMG_DIR` relative to the application working
directory and below `uploads/`; the [operations runbook](OPERATIONS.md#persistent-files) shows a persistent symlink
layout.

```csv
APP_NAME,Surveyor
ROOT_URL,https://surveyor.example.org
APP_PORT,3000
SESSION_SECRET,replace-with-a-long-random-secret

DB_TYPE,mariadb
DB_HOST,127.0.0.1
DB_PORT,3306
DB_NAME,surveyor
DB_USER,surveyor
DB_PASSWORD,replace-with-the-database-password

SMTP_POOL,true
SMTP_HOST,smtp.example.org
SMTP_PORT,465
SMTP_SECURE,true
SMTP_EMAIL,Surveyor <surveyor@example.org>
SMTP_USER,surveyor@example.org
SMTP_PASSWORD,replace-with-the-smtp-password
EMAIL_ACCENT_COLOR,#6d5dfc

LOCAL_LOGIN_ENABLED,true
OIDC_ENABLED,false
OIDC_LINK_BY_EMAIL,false
OIDC_ALLOW_EMAIL_REBINDING,false
OIDC_NAME,Organization sign-in
OIDC_CLIENT_ID,replace-when-oidc-is-enabled
OIDC_CLIENT_SECRET,replace-when-oidc-is-enabled
OIDC_ISSUER_BASE_URL,https://identity.example.org
OIDC_REDIRECT_URL,https://surveyor.example.org/users/oidc/callback

INVOICE_DIR,uploads/invoices/
INVOICE_RETENTION_MONTHS,6
HEADER_IMG_DIR,uploads/headerImgs/

IMPRINT_URL,https://www.example.org/imprint
PRIVACY_POLICY_URL,https://www.example.org/privacy

ACTIVITY_MAX_DURATION_DAYS,366
ACTIVITY_AVAILABILITY_WEIGHT,0.30
ACTIVITY_SWAP_OPTIMIZATION_ITERATIONS,10
ACTIVITY_ARRIVAL_DEPARTURE_PENALTY,0.2
```

## Complete setting inventory

The tables below contain every key accepted by the production settings loader. The defaults are the coherent working
contract used by this documentation; production rules identify defaults that must be replaced.

### Application and sessions

| Setting | Type | Built-in working default | Used for | Production rule |
|---|---|---|---|---|
| `APP_NAME` | String | `Surveyor` | Page and transactional-email branding. | Set the service name users recognize. |
| `ROOT_URL` | Absolute HTTP(S) URL | `http://localhost:3000` | Absolute activation, reset, event, email, logout, and navigation URLs; startup log label. | Set the exact public HTTPS origin without a trailing slash. |
| `APP_PORT` | Integer | `3000` | TCP port used by the Node HTTP listener. | Bind behind the reverse proxy and restrict direct network access. |
| `SESSION_SECRET` | Secret string | Generated `CHANGE__…` placeholder | Signs the session cookie; sessions themselves are stored in the configured database. | Set a stable random secret before first start. Rotation signs users out and should be planned. |

### Database

| Setting | Type | Built-in default | Used for | Production rule |
|---|---|---|---|---|
| `DB_TYPE` | Enum: `mariadb` or `mysql` | `mariadb` | TypeORM database driver. | Select the actual deployment engine. The MariaDB test environment does not remove MySQL production support. |
| `DB_HOST` | Hostname or address | `localhost` | Runtime and wrapped migration database host. | Use the dedicated database endpoint; prefer a private network. |
| `DB_PORT` | Integer | `3306` | Database TCP port. | Match the configured MySQL or MariaDB listener. |
| `DB_NAME` | String | `database` | Database/schema name. | Use a dedicated non-test database. |
| `DB_USER` | String | `user` | Database login. | Use a dedicated account with the privileges described in the [database guide](DATABASE.md). |
| `DB_PASSWORD` | Secret string | `password` | Database password. | Replace and protect it; do not expose it on a command line. |

The application does not run migrations automatically. Always use the repository's wrapped migration commands as
described in [Database and Migrations](DATABASE.md); those commands load this same settings contract before starting
the TypeORM CLI.

### Permission reads and ordinary policy cache

The normalized authorization readers and relational selector share the existing database pool. Admission and
queue limits apply per process. Mounted resource, Overview, Access and command paths use their own held
current evidence and the ordinary point getter has the separately configured cache contract below. Capacity
failure returns retryable unavailability without supplying an authorization decision.

| Setting | Type | Built-in default | Used for | Production rule |
|---|---|---|---|---|
| `PERMISSION_READ_CONCURRENCY` | Positive safe integer | `8` | Maximum executing or pending-acquisition permission snapshots. | Ordinary batches and fresh reads share these slots; other operations retain the shared pool. |
| `PERMISSION_READ_BATCH_SIZE` | Positive safe integer | `128` | Maximum ordinary misses for one captured Profile, account kind and context in a closed snapshot batch. | Groups close before admission; this bounds members, not catalogue fields or policy size. |
| `PERMISSION_READ_QUEUE_LIMIT` | Non-negative safe integer | `4096` | Logical ordinary misses waiting for formation, admission or connection, plus individually queued fresh reads. | Zero uses the existing immediate point loader without formation; saturation refuses before opening another runner. |
| `PERMISSION_READ_WAIT_MS` | Positive integer milliseconds, at most `2147483647` | `2000` | Combined formation, admission and connection-acquisition deadline. | A batch inherits its earliest member's deadline. Running transactions finish normally; late connections are released without executing rejected work. |
| `PERMISSION_POLICY_CACHE_TTL_MS` | Positive safe integer milliseconds | `1000` | Maximum reuse age since a successful ordinary getter returned. | Every hit checks expiry; hits do not extend the deadline. |
| `PERMISSION_POLICY_CACHE_CLEANUP_INTERVAL_MS` | Positive integer milliseconds, at most `2147483647` | `5000` | Periodic removal of expired cache entries. | Cleanup only releases memory; it never refreshes data or calls the database. |
| `PERMISSION_POLICY_CACHE_MAX_ENTRIES` | Positive safe integer | `4096` | Maximum retained prepared policies per process. | Old entries are evicted when a limit is reached. |
| `PERMISSION_POLICY_CACHE_MAX_BYTES` | Positive safe integer | `16777216` | Maximum estimated cache bytes, including values, keys and metadata. | This accounting limit is not an exact process heap bound. Oversized values remain uncached. |
| `PERMISSION_POLICY_CACHE_MAX_PENDING_LOADS` | Positive safe integer | `4096` | Maximum tracked distinct loads for miss coalescing. | New distinct overflow fails unavailable before loading; an already pending key still joins its one load. |
| `PERMISSION_POLICY_CACHE_ENTRY_OVERHEAD_BYTES` | Positive safe integer | `128` | Estimated retained entry bookkeeping beyond key and payload. | Logical accounting estimate, not an exact JavaScript heap measurement. |
| `PERMISSION_POLICY_CACHE_PREPARED_OVERHEAD_BYTES` | Positive safe integer | `256` | Estimated prepared-mask bookkeeping beyond vectors and scalar strings. | Both Allow and explicit Deny vectors contribute to retained bytes. |
| `PERMISSION_STORAGE_BATCH_SIZE` | Positive safe integer | `100` | Bounded permission persistence transfers. | Applies to storage reads and mutations without changing their transaction or lock owners. |
| `PERMISSION_SOURCE_BATCH_SIZE` | Positive safe integer | `100` | Bounded source/query transport chunks. | A chunk boundary does not create another permission authority or transaction. |
| `IDENTITY_LOOKUP_BATCH_SIZE` | Positive safe integer | `100` | Shared Root/Profile identity lookup chunks used by lifecycle and permission coordination. | Changes transport size only, preserving each caller's snapshot, order and lock stages. |
| `PERMISSION_SOURCE_TEMPLATE_CACHE_MAX_ENTRIES` | Positive safe integer | `20` | Maximum retained point-read SQL templates per datasource. | Retains generated syntax only; actual identities and byte bounds are rebound for every database read on its held snapshot. |
| `PERMISSION_CLEANUP_BATCH_SIZE` | Positive safe integer | `200` | Default discovery page for permission cleanup. | Must not exceed `PERMISSION_CLEANUP_MAX_BATCH_SIZE`. |
| `PERMISSION_CLEANUP_MAX_BATCH_SIZE` | Positive safe integer | `1000` | Maximum requested cleanup discovery page. | Preserves complete traversal while bounding each page. |
| `MAINTENANCE_JOB_INTERVAL_MS` | Positive integer milliseconds, at most `2147483647` | `3600000` | Shared cadence for invoice retention, archival and permission orphan cleanup. | Each job retains its existing task and overlap owner; ordinary cache cleanup uses its separate cache interval above. |

Accepted scalar inputs are captured before asynchronous waiting. Overload never creates cached permission authority
or automatically retries a command. These bounds limit retained work; they do not certify a latency or throughput.

Only complete ordinary single-resource prepared masks enter the cache. Distinct ordinary misses for the same
captured recipient/context can share one coherent service-owned snapshot; each result enters the cache only after
that transaction commits. Defaults permit eight closed batches of at most 128 members, with at most 4,096 logical
ordinary members waiting through acquisition. Transport chunks remain on that snapshot. Invalid source evidence
can be isolated there, while infrastructure failure is not retried. A zero queue limit keeps the prior immediate
point getter and its normal same-key/full-mask reuse. No setting resizes the pool or changes database engine options.

The short TTL deliberately permits eventual
consistency across permission changes; writers update actual policy rows without invalidating the process cache.
Detailed explanations, explicit assessment batches, collection authorization, policy previews and current command/secret checks use
fresh evidence. Cache reuse does not admit a Profile or confer control of it. All these settings use the same
CSV/environment precedence and validation as other settings, and changes require a process restart. The cache owns
RAM only; its periodic purge is registered through the existing shared job owner and never creates a cache or loads
sources. Expiry, eviction, oversized values and failed accounting can require a later ordinary reload.

### SMTP and email branding

Personal permission-change emails use the existing SMTP sender and relay.

| Setting | Type | Built-in default | Used for | Production rule |
|---|---|---|---|---|
| `SMTP_POOL` | Boolean | `true` | Enables Nodemailer's SMTP connection pool. | Keep enabled for normal service use unless the SMTP provider requires one connection per message. |
| `SMTP_HOST` | Hostname | `smtp.example.com` | SMTP server. | Replace with the actual relay. |
| `SMTP_PORT` | Integer | `465` | SMTP port. | Match the relay and `SMTP_SECURE` mode. |
| `SMTP_SECURE` | Boolean | `true` | Uses TLS immediately when opening the SMTP connection. | Commonly true on port 465; use the exact provider setting. |
| `SMTP_EMAIL` | Mailbox or formatted sender | `test@example.com` | Message From address. A value already formatted as `Name <address>` is used as written; otherwise `APP_NAME` becomes the display name. | Use a verified sender accepted by the relay and receiving domains. |
| `SMTP_USER` | String | `username` | SMTP authentication name. | Replace with the relay credential. |
| `SMTP_PASSWORD` | Secret string | `password` | SMTP authentication secret. | Replace and protect it. |
| `EMAIL_ACCENT_COLOR` | Six-digit hex color | `#6d5dfc` | Buttons and accents in HTML service emails. | Use `#RRGGBB`; an invalid value falls back to `#6d5dfc`. |

Email delivery is initialized when the first message is sent, not during application startup. A successful health check
therefore does not prove that SMTP works. Complete the mail smoke tests in the [operations runbook](OPERATIONS.md#mail-and-sign-in-smoke-tests).

### Authentication

| Setting | Type | Built-in working default | Used for | Production rule |
|---|---|---|---|---|
| `LOCAL_LOGIN_ENABLED` | Boolean | `true` | Local registration, activation, username/password login, and password reset. | Keep enabled for local accounts or disable it only when OIDC is fully configured. |
| `OIDC_ENABLED` | Boolean | `false` | OpenID Connect sign-in. | Enable only after registering the client and callback with the provider. |
| `OIDC_LINK_BY_EMAIL` | Boolean | `false` | Allows a new provider identity to attach to an existing local account with the same email. | Enable only when the configured provider's email ownership and account-registration rules are trusted for this purpose. |
| `OIDC_ALLOW_EMAIL_REBINDING` | Boolean | `false` | Allows email linking to replace a different stored provider identity. | Has effect only with `OIDC_LINK_BY_EMAIL=true`; enable only when this account-transfer behavior is intended. |
| `OIDC_NAME` | String | `OIDC Provider` | Label shown on the organization sign-in button. | Use the provider or organization name users recognize. |
| `OIDC_CLIENT_ID` | String | `CLIENT_ID` | OIDC client identifier. | Required when `OIDC_ENABLED=true`. |
| `OIDC_CLIENT_SECRET` | Secret string | `CLIENT_SECRET` | OIDC confidential-client secret. | Required when `OIDC_ENABLED=true`; protect and rotate according to provider policy. |
| `OIDC_ISSUER_BASE_URL` | Absolute HTTPS URL | `http://example.com` | Provider discovery URL. | Set the provider's issuer URL exactly; production providers should use HTTPS. |
| `OIDC_REDIRECT_URL` | Absolute HTTPS URL | `http://localhost:3000/users/oidc/callback` | Authorization-code callback sent to the provider. | Use the public `ROOT_URL` plus `/users/oidc/callback` and register the exact same URL with the provider. |

Supported sign-in combinations:

| Local login | OIDC | Result |
|---|---|---|
| Enabled | Disabled | Local accounts only. |
| Enabled | Enabled | Users may choose local or organization sign-in. |
| Disabled | Enabled | Organization sign-in for full accounts. Guest invitation and recovery flows remain part of the application. |
| Disabled | Disabled | No supported full-account sign-in path; do not deploy this combination. |

OIDC uses discovery, authorization code flow, PKCE, state validation, and the `openid email profile` scopes. The provider
must return a stable `sub` claim. Supplying email and profile claims improves account linking and profile creation.
Behind a proxy, preserve the public host and scheme as shown in the [reverse-proxy configuration](OPERATIONS.md#reverse-proxy-and-tls).

Existing issuer/subject matches require byte-exact values, including case and trailing spaces, and continue to sign in
independently of both email settings. Distinct values follow the existing provisioning/email policy; Surveyor does not
merge accounts or rewrite old bindings to reconcile them. A newly provisioned account and its first profile use the
first 50 Unicode code points of the selected provider display name or fallback. Existing account/profile names and
the issuer, subject, email and username rules are unchanged by that display projection. With email linking off,
a new provider identity follows the separate-account provisioning path rather than adopting an existing account
because its email matches. That existing off-mode provisioning path uses a subject-based synthetic email address
even when the provider email is unused; mail is therefore not delivered to the provider address for such new accounts.
With linking enabled, an unclaimed provider email is retained for a new account and a matching local account can be
linked. A conflicting stored provider identity is rejected unless email rebinding is also enabled.

These settings express an operator trust decision. Surveyor does not impose an additional `email_verified` check
when the operator explicitly enables email linking. A provider that permits users to claim someone else's email
can therefore grant access to that person's matching local account. Reassigned email addresses can also transfer
access when rebinding is enabled. Review the provider's enrollment, email-verification and address-reuse policies
before opting in. Both defaults are false, including for an existing settings file that omits the new keys.
See the [operator sign-in checks](OPERATIONS.md#mail-and-sign-in-smoke-tests) before changing either setting.

### Authentication request budgets

These settings use the same CSV/environment precedence as other settings. All values must be positive safe integers;
windows are in minutes and must fit the process timer range. Invalid values fail startup. Restart after changing them.

| Setting | Built-in default | Budget or window |
|---|---|---|
| `AUTH_LOGIN_CLIENT_LIMIT` | `30` | All local-login attempts per client within the login window. |
| `AUTH_LOGIN_FAILURE_CLIENT_LIMIT` | `10` | Failed local credentials per client, shared across usernames, email identifiers and passwords. |
| `AUTH_LOGIN_ACCOUNT_LIMIT` | `10` | Failed local credentials per resolved account within the login window. |
| `AUTH_LOGIN_WINDOW_MINUTES` | `15` | Window for all three login budgets. |
| `AUTH_SIGNUP_CLIENT_LIMIT` | `10` | Local-account signup attempts per client. |
| `AUTH_SIGNUP_WINDOW_MINUTES` | `60` | Local-signup window. |
| `AUTH_GUEST_CREATION_CLIENT_LIMIT` | `20` | Guest-identity creation attempts per client across all five feature entry flows. |
| `AUTH_GUEST_CREATION_WINDOW_MINUTES` | `60` | Guest-creation window. |
| `AUTH_MAIL_CLIENT_LIMIT` | `10` | Identity-mail attempts per client. |
| `AUTH_MAIL_CLIENT_WINDOW_MINUTES` | `15` | Client identity-mail window. |
| `AUTH_MAIL_RECIPIENT_LIMIT` | `3` | Identity-mail attempts per recipient. |
| `AUTH_MAIL_RECIPIENT_WINDOW_MINUTES` | `60` | Recipient identity-mail window. |
| `AUTH_GUEST_LOOKUP_CLIENT_LIMIT` | `30` | Guest-email lookup requests per client. |
| `AUTH_GUEST_LOOKUP_WINDOW_MINUTES` | `15` | Guest-email lookup window. |
| `AUTH_CAPABILITY_CLIENT_LIMIT` | `60` | Password reset checks and submissions, account activation, and guest capability login requests per client across API and document routes. |
| `AUTH_CAPABILITY_WINDOW_MINUTES` | `15` | Identity capability window. |
| `AUTH_OIDC_CLIENT_LIMIT` | `60` | OIDC sign-in initiations and callbacks per client, counted in a separate budget. |
| `AUTH_OIDC_WINDOW_MINUTES` | `15` | OIDC sign-in window. |

Admission occurs before the protected hashing, token replacement, mail preparation or identity writes. The mail budgets
are shared by signup, guest creation with email, inactive-login activation mail, password recovery and guest recovery.
Password and guest recovery enforce the client budget before looking up accounts. Unknown recovery submissions consume
the same mail budgets and retain generic recovery confirmation. Guest-email lookup retains its independent budget.
Password reset checks and submissions each count toward the capability budget. An ordinary OIDC sign-in counts once
for initiation and once for callback, so allow at least two requests per client within its OIDC window.

Username/email aliases resolving to one account share its failure bucket. A valid password does not add a credential
failure, including when activation prevents login; completed login clears the account's earlier failures. Client failure
history is retained until expiry even after successful login, so changing an identifier cannot restore that client's
allowance. Password values are never counter keys. Recipient keys normalize email spelling for budgeting only; this does
not change the identity or mail operation's submitted values.

Exhaustion returns HTTP 429 with a `Retry-After` delay and no account-found or delivery evidence. The application does not
queue or replay the identity operation. Shared-network users can therefore need to wait. Client identity uses the existing
one-hop proxy trust and IPv6 address grouping; keep direct access to the application port restricted as described in
[Reverse proxy and TLS](OPERATIONS.md#reverse-proxy-and-tls).

Counters are expiring, in-process state for the supported single application process. They reset on process restart and
are not shared between replicas. They do not establish a distributed deployment budget or replace proxy controls.

### Asset and download request budgets

| Setting | Built-in default | Used for |
|---|---|---|
| `PUBLIC_ASSET_CLIENT_LIMIT` | `2400` | Requests per client across built `/app` assets, files served from the general public directory, and Help images. |
| `PUBLIC_ASSET_WINDOW_MINUTES` | `1` | Shared window for public asset requests. |
| `PRIVATE_DOWNLOAD_CLIENT_LIMIT` | `600` | Requests per client across document and API header and invoice proof downloads. |
| `PRIVATE_DOWNLOAD_WINDOW_MINUTES` | `1` | Shared window for protected file requests. |

Use positive integers for these settings. Requests over either budget receive HTTP 429 with a `Retry-After` delay.
The two budgets are independent of authentication and administrator search. Clients behind a shared address share
their allowances. The counters are process-local and use the same one-hop proxy trust described in
[Reverse proxy and TLS](OPERATIONS.md#reverse-proxy-and-tls).

### Persistent files and retention

| Setting | Type | Built-in default | Used for | Production rule |
|---|---|---|---|---|
| `INVOICE_DIR` | Relative directory | `uploads/invoices/` | Uploaded invoice proof images and PDFs. | Keep it beneath relative `uploads/`; persist and back it up together with the database. |
| `INVOICE_RETENTION_MONTHS` | Non-negative integer | `6` | Removes invoice records and proof files for events whose end date reached the retention cutoff. | Select the approved retention period. Cleanup runs before the listener starts and hourly afterward. |
| `HEADER_IMG_DIR` | Relative directory | `uploads/headerImgs/` | Uploaded survey, event, activity-plan, packing-list, and drivers-list header images. | Keep it beneath relative `uploads/`; persist and back it up together with the database. |

Uploads are resolved from the process working directory. Header images accept JPEG, PNG, and GIF. Invoice proofs accept
those image formats plus PDF. The per-file limit is 10 MiB. These files are not disposable build artifacts.

### Automatic entity archival

| Setting | Type | Built-in default | Used for | Production rule |
|---|---|---|---|---|
| `AUTO_ARCHIVE_ENABLED` | Boolean | `true` | Automatic archival of events and standalone activity plans. | Set `false` to stop automatic transitions; manual archival, restoration, and personal visibility remain available. |
| `AUTO_ARCHIVE_AFTER_DAYS` | Non-negative integer | `30` | Complete UTC calendar days after the inclusive end date. | Must be finite, safe as an integer, and produce a representable database-date cutoff; validated even when automation is disabled. |

Both settings use the normal CSV/environment precedence and support `E2E_` overrides. Restart after changing them.
The independent archival job runs during startup before the listener opens and hourly afterward; a missed deadline is
handled at the next run. It considers active, unpaused events and standalone activity plans only. Linked plans follow
their event even when their own dates differ; packing lists, drivers lists, and surveys have no independent automatic deadline.

Eligibility begins at UTC midnight immediately after the inclusive end date plus the configured number of complete
calendar days. For an end date of `2026-09-16`, delay `0` first becomes eligible on `2026-09-17 00:00 UTC`, and delay `30`
on `2026-10-17 00:00 UTC`. The registration-deadline timezone does not change this calendar calculation.

Changing the delay or disabling automation does not restore archived entities or clear pauses. Restoring an event or
standalone plan pauses its independent automatic archival durably; **Resume automatic archival** makes it eligible
for future sweeps again and can archive an already-ended root on the next run. Existing historical entities can be
archived on the first startup after migration; see [Upgrading](UPGRADING.md#introducing-entity-archival).

Archival preserves business data, header images, and proofs and does not change their existing deletion or retention
policies. [Invoice retention](OPERATIONS.md#invoice-retention) remains independent, including for archived events.

### Legal links

| Setting | Type | Built-in default | Used for | Production rule |
|---|---|---|---|---|
| `IMPRINT_URL` | Absolute HTTP(S) URL | `http://example.com/imprint` | Footer and transactional-email imprint link. | Replace with the legally applicable page. |
| `PRIVACY_POLICY_URL` | Absolute HTTP(S) URL | `http://example.com/privacy` | Footer and transactional-email privacy link. | Replace with the deployment's privacy notice. |

### Activity planning

| Setting | Type | Built-in default | Current contract | Production rule |
|---|---|---|---|---|
| `ACTIVITY_MAX_DURATION_DAYS` | Positive safe integer | `366` | Maximum inclusive day count for new plans and increases to an existing plan's duration; threshold for bounded calendar/print views and read-only requirements. | Choose a resource budget appropriate to the instance. Invalid values fail startup. Raising the limit permits larger full-plan views and calculations. |
| `ACTIVITY_AVAILABILITY_WEIGHT` | Number | `0.30` | Accepted and retained by the settings loader as an activity-planning compatibility setting. | Keep the default unless a release explicitly documents changed scheduling behavior. |
| `ACTIVITY_SWAP_OPTIMIZATION_ITERATIONS` | Number | `10` | Accepted and retained by the settings loader as an activity-planning compatibility setting. | Keep the default unless a release explicitly documents changed scheduling behavior. |
| `ACTIVITY_ARRIVAL_DEPARTURE_PENALTY` | Number | `0.2` | Accepted and retained by the settings loader as an activity-planning compatibility setting. | Keep the default unless a release explicitly documents changed scheduling behavior. |

Start and end dates both count toward the duration limit. Existing plans above the configured limit keep their data
and may retain or reduce their day count without first meeting the limit; their dates must still include every saved
slot. An increase must fit within the configured maximum. Duplication creates a new plan and therefore uses that same
maximum.

Plans above the limit use selectable calendar and print windows of at most 42 days. Their saved requirement tables
are available in read-only pages of at most 100 rows; whole-plan requirement editing, coverage calculation and automatic
recommendation generation resume once the duration fits the limit. Saved assignments, participation and requirement
values remain intact. Reducing the setting can place existing plans in this bounded mode after restart without
rewriting their dates or deleting their data. This setting uses the normal CSV/environment precedence and E2E override.

## Secret handling and rotation

Store the settings file outside the release directory, limit it to the service account, and include it only in encrypted
operator backups. Do not commit it, place it in `docs/`, or copy it into a support ticket.

- Rotating `SESSION_SECRET` invalidates existing signed cookies. Schedule it as a user sign-out event.
- Rotating database, SMTP, or OIDC credentials requires updating the external service and Surveyor configuration as one
  controlled change, followed by a restart and smoke test.
- A database restore includes the session table. Rotate `SESSION_SECRET` after a restore when restored sessions must not
  become usable again.
- Protect process logs: request logging includes request paths, and some one-time account and invitation flows use
  path-based tokens.

Generate a session secret with a cryptographically secure tool, for example:

```bash
openssl rand -base64 48
```

## Configuration validation checklist

Before making an instance reachable:

1. Confirm `SETTINGS_FILE` points to the intended protected file.
2. Verify the public origin, port, database name, and persistent relative upload paths.
3. Confirm the service account can read the configuration and write the persistent upload root.
4. Run the migration-target checks from [Database and Migrations](DATABASE.md#prove-the-migration-target).
5. Start the service with `NODE_ENV=production` and `TZ=UTC`.
6. Verify `/healthz`, the public page, one upload/download path, email delivery, and every enabled sign-in method.
7. Record the release version and a redacted configuration inventory in the operations log.
