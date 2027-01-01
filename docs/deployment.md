# Deployment

## Phone-first storefront checkout

Pulsa and Paket Data category pages open a dismissible phone drawer; the
"Masukkan nomor tujuan" button reopens it. POST /api/orders/validate-phone
normalizes Indonesian mobile numbers and returns a best-effort prefix operator.
Unknown prefixes require an explicit provider choice. Recognized operators with
no active prepaid products cannot continue; aliases and storefront groups are
resolved against the active catalog. Multiple matching groups require a choice.
Validation errors can be retried; editing or closing cancels stale requests.

The destination is handed to matching provider checkout through tab-local
sessionStorage, never a URL parameter, and expires after 30 minutes. If storage
is blocked, the drawer reports it rather than silently losing the number.
Direct provider checkout still accepts manual entry. Product selection does not
submit a purchase. Data packages retain shared promo, discount and vendor badges;
duration/quota groups are inferred from product names/descriptions, with unknown
values in Lainnya. No database override or migration is required.


## Admin blog editor

Select text before choosing Inter, Lora, or Merriweather, or a size from 14–40px.
These Google Fonts are self-hosted by `next/font`; builds need access to Google's
font service. Alignment applies to paragraphs; Hapus format clears selected text
formatting, links, heading style, and alignment. Editor, preview, and public
articles share typography. Pasted HTML uses strict font, size, alignment, link,
and local-image allowlists; arbitrary CSS and remote images are removed.

Draft autosave waits 1.2 seconds after edits, serializes saves, and preserves edits
made during a request. Published/scheduled articles require explicit saving.
Save manually to upload a selected cover; failed saves retain uploaded cover
references for retry. Inline uploads retain insertion position and pause editing.
Categories/tags are sent as arrays; stored JSON is decoded when reopening posts.
The word count excludes markup and separates paragraphs. Navigation warns about
unsaved changes; this is not offline draft storage, so resolve save errors before
closing the editor.

In development, the layout unregisters this app's service worker and clears only
`payku-static-*` caches so stale development bundles cannot cause hydration
mismatches. Reload an already controlled tab after cleanup. Production keeps
the existing PWA registration; cookies and authentication storage are untouched.

## Supported database modes

- Local Windows development uses SQLite (`DATABASE_PROVIDER=sqlite`) and
  stores the database and uploaded files under `.data`.
- The Docker Compose stack defaults to PostgreSQL (`DATABASE_PROVIDER=postgres`)
  and Redis. PostgreSQL is the authoritative database; Redis is only used for
  short-lived rate limits and worker coordination.
- The running app is single-instance. Do not scale the web app or reconciler
  horizontally until their file storage, scheduling, and deployment behavior
  have been designed and tested for that setup.

The admin overview migration adds a `createdAt` index to `transactions` and
`balance_ledger`. Schedule `npm run db:migrate` during low traffic on large
installations: creating these indexes can temporarily block writes. To compare
read and insert times before and after this migration, run
`node scripts/benchmark-admin-overview.mjs` locally with dev dependencies.
It uses only synthetic data in memory (SQLite and PGlite), checks the three
periods for equivalent results, and reports median times over seven samples.
These timings exclude network, authentication and durable commit costs.

The database mode is selected at process startup. A mode file, when configured,
overrides `DATABASE_PROVIDER`; changing either setting does not copy data,
create a backup, or safely switch a running deployment. The admin Sistem tab can
save a new mode, but it only takes effect after a restart and it never moves
data. **Do not switch the database of a live deployment without a complete
backup, restore, and cutover procedure rehearsed in staging.** Keep payments
disabled until that procedure has passed.

## Admin > Pengaturan > Integrasi Frontend

The separate frontend integration panel manages the backend's public
`BETTER_AUTH_URL`, the browser origins allowed by Better Auth, and a dedicated
frontend API secret. The URL and origin list are stored with the system
configuration; changes to the backend URL rebuild the in-process auth instance
immediately. A non-empty `BETTER_AUTH_URL` or `BETTER_AUTH_TRUSTED_ORIGINS`
environment value overrides and locks its dashboard field. The trusted-origin
environment value is comma-separated; the dashboard accepts one origin per line.

| Dashboard value | Environment override |
| --- | --- |
| Backend auth URL | `BETTER_AUTH_URL` |
| Trusted frontend origins | `BETTER_AUTH_TRUSTED_ORIGINS` |

The frontend API secret is a separate credential from `BETTER_AUTH_SECRET`. It
is encrypted in the integration settings store and the dashboard reveals a newly
generated value only in the generation response. Rotation immediately invalidates
the prior value. Keep it in the server-side secret store for PPOB-Frontend and
send it only as `x-frontend-api-secret` from that app's server-side proxy. Never
put it in browser code or a `NEXT_PUBLIC_*` variable. The backend API origin is
public configuration, not a secret.

External browser API requests are rejected unless the secret is configured and
the request supplies the valid header (`503` when no secret is configured,
`401` when the header is missing or invalid). The exact GET endpoints
`/api/auth/callback/google` and `/api/auth/error` are exempt: Google's browser
redirect cannot attach the frontend proxy secret, and Better Auth uses the error
endpoint to report OAuth failures. Better Auth still validates OAuth callback
state; the error endpoint exception does not bypass that validation. Other auth
and application API routes remain subject to the secret guard. Requests without external browser origin signals, including
provider webhooks, continue through their existing route-specific
authentication. This secret does not replace user sessions or webhook
signatures. PPOB-Frontend adds the header in its own server-side proxy
(`src/proxy.ts`), so browser code never sees it.

### Google OAuth through a frontend proxy

Only relevant when a separate external frontend is deployed. This deployment
serves its storefront and API from one origin, so skip this section and register
just the backend callback URI.

Add the backend callback URI shown in the backend's Login dan pemulihan akun
settings and the equivalent URI for any trusted frontend origin that proxies
OAuth requests (for example `https://shop.example.com/api/auth/callback/google`)
to the Google OAuth client's authorized redirect URIs. The frontend proxy routes
both OAuth initiation and callback through the frontend's public origin,
preserving the state cookie on that browser origin. Keep the backend callback URI
registered for sign-in started directly on the backend domain.

### One deployment, several hostnames

`PPOB_SITE_ADDRESS` accepts a comma-separated list, so `angkasapay.store,
www.angkasapay.store` serves both names from one Caddy site block. Caddy only
terminates TLS for each name; the app still decides what is internal. Every host
that serves the app must also appear in the trusted origin list, otherwise the
second hostname is read as an *external* frontend and its `signOut` answers
`401 INVALID_FRONTEND_API_SECRET` while the primary host works.

```
BETTER_AUTH_URL=https://angkasapay.store
BETTER_AUTH_TRUSTED_ORIGINS=https://angkasapay.store,https://www.angkasapay.store
```

`BETTER_AUTH_TRUSTED_ORIGINS` is an environment override, so it locks the
dashboard field — keep every hostname there once it is used.

### Logout fails with `INVALID_ORIGIN` or `INVALID_FRONTEND_API_SECRET`

`authClient.signOut()` is a `POST` that carries the session cookie, so Better
Auth runs its origin check and compares the request `Origin` header against
`trustedOrigins`. Signing in can still work without this entry, because a
request with no cookie skips the check — which is why only logout fails.

A missing origin entry shows up two different ways depending on the request:

- `INVALID_ORIGIN` from Better Auth when the origin is not trusted.
- `401 INVALID_FRONTEND_API_SECRET` from the external-frontend API guard when
  the origin is not recognized as belonging to this deployment. That happens
  with a second hostname of the *same* app (for example `www.` beside the apex)
  until it is listed as trusted.

Register every hostname the app is served from:

1. **Dashboard** — Admin > Pengaturan > Integrasi Frontend, add each origin one
   per line under Trusted frontend origins, then save. The auth instance picks
   it up without a restart.
2. **Environment** — or set `BETTER_AUTH_TRUSTED_ORIGINS` on the backend host,
   comma-separated, for example
   `BETTER_AUTH_TRUSTED_ORIGINS=https://angkasapay.store,https://www.angkasapay.store`.
   A non-empty environment value overrides and locks the dashboard field, so
   keep every origin there once it is used.

Origins are bare `scheme://host[:port]` values with no path, no trailing slash,
and no wildcard. `http://localhost:3001` is the usual local PPOB-Frontend value
when a separate external frontend is deployed. A mismatch between `http`/`https`
or a missing `www` counts as a different origin and is rejected the same way. If
the origin is correct and logout still fails, check the backend log for
`Invalid origin: <value>`; it prints the value it compared against the current
trusted list.

## Admin > Pengaturan > Sistem

The dashboard stores its choices in `.data/system-config.json` (override the
path with `SYSTEM_CONFIG_FILE`). It is a file rather than a database row on
purpose: the database connection settings must be readable before a connection
exists. Secrets inside it (database password, Redis password, S3 keys, Neon API
key) are encrypted with `BETTER_AUTH_SECRET`, so rotating that secret requires
re-entering them.

Environment variables always win over the dashboard, exactly like the
integration settings panel:

| Dashboard card | Environment override |
| --- | --- |
| Database provider | `DATABASE_PROVIDER` |
| Database URL | `DATABASE_URL` / `DATABASE_URL_FILE` |
| Migration URL | `DATABASE_URL_DIRECT` / `DATABASE_URL_DIRECT_FILE` |
| Startup migrations | `DATABASE_MIGRATE_ON_STARTUP` |
| Redis | `REDIS_URL`, `REDIS_PASSWORD_FILE` |
| Storage | none (dashboard only) |
| Storefront | none (dashboard only) |

- **Database** changes apply after a restart. Nothing is migrated between
  SQLite and PostgreSQL; take a backup and run a cutover before switching a
  deployment with data.
- **Redis** is optional. When disabled or unreachable, rate limiting falls back
  to the `order_lookup_rate_limits` table instead of allowing every request.
- **Storage** switches between the local filesystem and an S3-compatible bucket
  (AWS S3, Cloudflare R2, MinIO, Supabase). It takes effect on the next upload,
  without a restart. Existing files are not copied, so keep the old backend
  readable until the files have been moved. Local paths must stay inside the
  project directory; absolute paths and `..` are rejected.
- **Storefront** turns the built-in store on or off. When it is off,
  `src/proxy.ts` redirects every public page to `/admin/login`. `/admin*`,
  `/api/*`, `/_next/*`, and static assets stay reachable, so an external
  frontend that consumes the API is unaffected. The change applies on the next
  request; no restart is needed. Because the built-in store has no other login
  screen, `/admin/login` is the only way back in — make sure an admin account
  exists before switching it off.

### Store profile and contacts

`store_settings` holds three separate image slots plus the operational contacts.
The storefront receives public branding and contacts in its initial HTML payload;
the header and home footer do not refetch them on mount. Admin edits refresh the
shared client state, and public API consumers can still use `/api/store-settings`.

| Field | Used for |
| --- | --- |
| `logoFile` | Header brand mark |
| `iconFile` | PWA manifest and `apple-touch-icon` |
| `faviconFile` | Browser tab icon |
| `ogImageFile` | Open Graph / Twitter card image (1200×630 recommended) |
| `socialLinks` | JSON array of `{ type, label, value }` shown in the home footer |
| `supportPhone` | Legacy help number, still used by payment and receipt screens |
| `seoTitle` / `seoDescription` | Search result title and description |
| `ogTitle` / `ogDescription` | Link preview copy; empty falls back to the SEO copy |
| `seoNoIndex` | `true` hides the store from crawlers and empties `robots.txt` |
| `googleSiteVerification` / `bingSiteVerification` | Webmaster meta tokens |
| `indexNowKey` | Serves `/<key>.txt` and drives the IndexNow submission |

Icons fall back down the chain `faviconFile → iconFile → logoFile → bundled
default`, so uploading one file still improves every surface. The home footer
renders only normalized links: WhatsApp becomes `wa.me`, email becomes
`mailto:`, and social URLs must point at the real service domain, which prevents
the footer from becoming an open redirect. When `socialLinks` is empty,
`supportPhone` is promoted to a single WhatsApp entry so existing stores keep a
working contact link.

### Neon

Two independent options, either can be used alone:

1. **Preset** (no API key): forces `sslmode=require`, keeps startup migrations
   off, and stores the pooled URL for runtime plus the direct URL for
   migrations. Migrations then run through `npm run db:migrate` as a deploy step.
2. **Neon API** (`NEON_API_KEY`): the dashboard can call
   `GET /projects/{id}/connection_uri` to fill both URLs. The role password is
   never sent to the browser; the server writes the URIs directly. With an
   organization ID it also shows 30-day consumption from
   `consumption_history/v2/projects`, falling back to the legacy
   `consumption_history/projects` endpoint. A `403` is shown as "metrics are not
   available for this plan" rather than an error.


## Managed PostgreSQL (Neon)

PostgreSQL can run on a managed provider such as Neon instead of the Compose
`postgres` service. The application supports this without code changes, but
three settings matter:

1. **Use the pooled URL for the app and the direct URL for migrations.** Neon
   exposes a PgBouncer endpoint (hostname contains `-pooler`) and a direct
   endpoint. The app detects the `-pooler` hostname and disables prepared
   statements automatically, because PgBouncer in transaction mode rejects
   them. Set `DATABASE_URL` (or `DATABASE_URL_FILE`) to the pooled URL, and run
   migrations with the direct URL by overriding `DATABASE_URL` for that one
   command.
2. **Keep TLS on.** Append `?sslmode=require` to the connection string. Neon
   refuses unencrypted connections.
3. **Do not migrate during startup on a managed database.** Set
   `DATABASE_MIGRATE_ON_STARTUP=false` and run `npm run db:migrate` as an
   explicit deploy step. Startup migrations race with `__drizzle_migrations`
   when more than one instance starts at once, and Neon's scale-to-zero can
   make the first connection exceed the app's startup window. The default is
   `true`, which preserves the existing self-hosted behavior.

Neon's free tier suspends an idle database after a few minutes. The first query
after a suspend pays a cold-start penalty; the app's `connect_timeout` of 10
seconds covers it. Connection limits are low on the free tier, so keep
`postgres` pool `max` at 10 or lower (the app already uses 10).

Neon is a good fit for **ephemeral per-PR branches and load testing**. It is not
a substitute for a staging environment that matches production: if production
runs the Compose `postgres` service, keep staging self-hosted too, because
network hops, cold starts, pooling, and connection ceilings differ. If
production moves to Neon, staging must move with it.

Redis is still required by the Compose stack for rate limits and worker
coordination. A managed Neon deployment needs its own Redis (or
`REDIS_URL`) if you rely on those features.

## Docker Compose setup

1. Use a supported Linux VPS (Docker Engine with the Compose v2 plugin) with a
   stable public egress IP, persistent disk, and an x86-64/amd64 CPU. Install
   security updates and configure the host firewall to allow SSH only from
   trusted addresses where practical, plus public HTTPS. Do not expose ports
   3000, 5432, or 6379 directly.
2. Point a domain's DNS record at the VPS. Put a TLS reverse proxy such as
   Caddy or Nginx in front of the app; the Compose app port is bound to
   `127.0.0.1:3000`. If a provider requires IP allowlisting, register the VPS's
   stable outbound IP (not just the DNS address).
3. Push the repository to GitHub and wait for CI to pass on `main`. The
   `publish-image` job then builds the Docker image on GitHub Actions and
   publishes `latest` and `sha-<full-commit>` tags to GHCR. On the first
   publication, GHCR may create the package as private: change its package
   visibility to **Public** in GitHub package settings before expecting an
   unauthenticated VPS pull to work. Ensure repository Actions policy permits
   `GITHUB_TOKEN` to publish packages. A public image exposes the packaged app
   contents; `.dockerignore` excludes local secret and backup folders, but
   never put credentials or private keys in tracked files or build arguments.
4. On the VPS, create a deployment directory containing `docker-compose.yml`,
   `.env`, and the secret files. The VPS does not need the application source
   tree or a GitHub token to pull a public image. Copy `.env.example` to `.env`,
   set `APP_IMAGE` to `ghcr.io/<owner>/<repository>:sha-<full-commit>`, set a
   unique `BETTER_AUTH_SECRET`, set `BETTER_AUTH_URL` to the public HTTPS URL,
   and set a random `PAYMENT_RECONCILER_SECRET` of at least 32 bytes. Keep
   `.env` out of source control.
5. Create the secret files referenced by
   `DATABASE_URL_SECRET_FILE`, `POSTGRES_PASSWORD_SECRET_FILE`, and
   `REDIS_PASSWORD_SECRET_FILE`. The PostgreSQL password in the database URL
   must match `postgres_password`. Use URL-safe password characters or
   percent-encode reserved characters in the URL. Restrict access to the
   deployment directory and secret files.
6. Configure only the provider credentials needed for the planned H2H
   connectivity test. Keep credentials in the VPS `.env` or secret files, not
   GitHub Actions, the Dockerfile, or image labels. First use the Admin
   Digiflazz settings to sync the price list; this calls the provider and
   updates the staging catalog without submitting an order. The authenticated
   `POST /api/admin/digiflazz/test` route can exercise the transaction API with
   its `testing: true` flag; use only provider-approved test SKU/customer data
   and confirm the provider-side testing behavior before calling it. Keep
   `ENABLE_REAL_TRANSACTIONS` unset/false unless a separately approved,
   controlled live-transaction test is intended.
7. Pull and start the pinned image with `docker compose pull` followed by
   `docker compose up -d --no-build`. Inspect `docker compose ps` and
   `docker compose logs --tail=100 app payment-reconciler`. PostgreSQL
   migrations run as part of application startup. Never use `docker compose
   down -v` for a routine update.
8. Set `BOOTSTRAP_ADMIN_ENABLED=true` only for first-time setup, provide the
   bootstrap admin values, and turn it off immediately after the account is
   created.

## Fresh VPS install, start to finish

This is the exact sequence used to provision a new host. Every step is
idempotent except the admin bootstrap, which must be switched off afterwards.

### 1. Pre-flight (no changes)

```sh
uname -m                 # must be x86_64
free -h; df -h /
ss -lntp                 # confirm 22/80/443 are free
docker --version 2>/dev/null || echo "docker not installed"
```

### 2. Docker Engine and Compose v2

Install from Docker's official repository, not a `curl | sh` script, so package
updates stay auditable:

```sh
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg \
  | sudo tee /etc/apt/keyrings/docker.asc >/dev/null
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"    # re-login for this to take effect
```

Use `ubuntu` instead of `debian` in the repository URL on Ubuntu.

### 3. Firewall

```sh
sudo ufw default deny incoming
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp        # HTTP/3
sudo ufw enable
```

Ports 3000, 5432, and 6379 must stay closed: Postgres and Redis live on the
internal `ppob-private` network, and the app is bound to host loopback.

### 4. Deployment directory and secrets

```sh
sudo mkdir -p /opt/ppob/secrets
sudo chown "$USER":"$USER" /opt/ppob
chmod 750 /opt/ppob
chmod 700 /opt/ppob/secrets
cd /opt/ppob
```

Copy `docker-compose.yml`, `Caddyfile`, and `.env.example` from the repository,
then generate every secret on the server. Never reuse a value from a local
`.env.local`: a shared `BETTER_AUTH_SECRET` makes local sessions invalid and
leaves locally stored integration credentials undecryptable on the server.

```sh
umask 077
openssl rand -hex 32 > secrets/postgres_password
openssl rand -hex 32 > secrets/redis_password
# The URL must carry the same password as postgres_password, percent-encoded.
printf 'postgres://ppob:%s@postgres:5432/ppob\n' "$(cat secrets/postgres_password)" > secrets/database_url
# 600 is not enough: the app container runs as its own non-root user, so a
# root- or host-user-owned file is unreadable and startup fails with EACCES.
# The 700 directory still keeps the values private.
chmod 644 secrets/*
```

Generate `BETTER_AUTH_SECRET` and `PAYMENT_RECONCILER_SECRET` into `.env`:

```sh
openssl rand -base64 48 | tr -d '\n'; echo
```

`.env` must contain at least:

```ini
APP_IMAGE=ghcr.io/agksprjkt/angkasa-ppob:sha-<full-commit>
BETTER_AUTH_URL=https://<domain>
BETTER_AUTH_SECRET=<new random value>
PAYMENT_RECONCILER_SECRET=<new random value, at least 32 bytes>
PPOB_SITE_ADDRESS=<domain>
PPOB_ACME_EMAIL=<your email>
```

`PPOB_SITE_ADDRESS` accepts a comma-separated list, so `example.com, www.example.com`
serves both names from one Caddy site block. Use `http://<ip>` before DNS is
ready: Caddy then serves plain HTTP and requests no certificate.

### 5. Start

```sh
docker compose pull
docker compose --profile tls up -d --no-build
docker compose ps
docker compose logs --tail=100 app payment-reconciler
```

The `tls` profile starts Caddy, which obtains a certificate automatically. DNS
must already resolve to this host and ports 80/443 must be reachable, otherwise
the certificate request fails and Caddy retries with backoff.

The app and Caddy health checks use `/api/health`, which returns `200` even when
the built-in storefront is disabled. Do not change the Caddy health check back
to `/`: the storefront switch redirects public pages to `/admin/login`, and a
reverse-proxy health check that does not follow redirects would mark the app
unhealthy and return `503` for all requests.

### 6. Bootstrap the admin

```sh
# add to .env temporarily
BOOTSTRAP_ADMIN_ENABLED=true
BOOTSTRAP_ADMIN_PHONE=+6281234567890
BOOTSTRAP_ADMIN_NAME=Store Administrator
BOOTSTRAP_ADMIN_PASSWORD=<unique strong password>

docker compose up -d app     # re-creates app with the new env
docker compose logs app | grep -i bootstrap

# then remove the four lines and restart, keeping the flag off
docker compose up -d app
```

### 7. Verify

```sh
curl -I https://<domain>/                    # 200 + security headers
curl -I https://<domain>/admin               # redirect to /admin/login
curl -s https://<domain>/api/store-settings  # valid JSON
docker compose exec postgres pg_isready      # accepting connections
docker compose logs app | grep -i migration  # no failure
ss -lntp | grep -E ':(3000|5432|6379)\b'     # must print nothing
```

A webhook endpoint with no configured secret answers `503`, and one with a
secret but a bad signature answers `401`. A `500` means something else is wrong.

### 8. Backups

`scripts/vps-backup.sh` in the repository dumps Postgres and archives the
`ppob-data` volume into `/opt/ppob/backups`, verifies the archive, and sends it
to Telegram. Once Telegram returns a message ID, the script deletes that
uploaded archive from the VPS. If Telegram is unavailable, the upload fails, or
no message ID is returned, the local archive is kept; fallback archives are
pruned to the seven most recent copies.

The maintenance scripts share one Telegram configuration with the dashboard.
Create the bot with `@BotFather`, send it a message, then read the chat id from
`https://api.telegram.org/bot<token>/getUpdates`. In Admin > Pengaturan Integrasi,
save the bot token and chat id under **Telegram gangguan produk**. Values are
encrypted in `integration_settings`; VPS scripts call the internal app endpoint,
which decrypts and sends without exposing the token to host processes.

### Telegram admin commands and success channel

The same bot can accept admin commands in private chats and publish new successful
transactions to a separate channel. Keep the operations chat ID for product
outages and admin replies. Add the bot as an administrator of the success channel
with permission to post messages, then save that channel's `-100...` ID (or
`@channelname`) separately in **Channel sukses**. The dashboard's test buttons
send only a fixed test message.

For command access, map each Telegram numeric user ID to an existing PPOB account
ID in **Pemetaan admin**, for example
`{"123456789":"<admin-account-id>"}`. The account must currently have the admin
role. Commands are accepted only in that user's private chat; groups and channels
cannot issue commands. Set a random webhook secret of at least 32 characters,
save settings, enable admin commands, and explicitly press **Daftarkan webhook
tersimpan**. The app must have a public HTTPS `BETTER_AUTH_URL`. The reconciler
worker processes queued bot actions and messages; keep its
`PAYMENT_RECONCILER_SECRET` the same as the app's and verify its logs after
registration. Webhook registration and test-message actions make external
Telegram API calls, so run them only when intentionally configuring the bot.

`/help` shows available commands. `/sync` presents separate prepaid and
postpaid actions and returns the actual sync counts. `/pesanan <kode>` or **Cek
pesanan** shows a local order status; **Perbarui status vendor** queries the
existing provider status flow and does not submit a new purchase. A retry action
is only offered for eligible failed Digiflazz wallet orders. It requires a
second confirmation and debits the customer's wallet again; first verify that
the earlier refund is recorded. Never retry an order with an ambiguous provider
outcome; reconcile its current reference first.

The public success channel contains only new success events. It shows the full
order code, product, total and time, while masking the destination and hiding
the serial number and customer email. Public order codes no longer issue a
private-detail access grant; existing unexpired grants are preserved. Telegram
delivery is queued separately from fulfillment, so an unavailable bot does not
change an order result. Network timeouts can still make Telegram delivery
ambiguous, and the system does not promise exactly-once display. Keep success
publishing disabled until the bot's channel permission and masking are verified
with a test message.

The cron still needs `PAYMENT_RECONCILER_SECRET` from the protected `/opt/ppob/.env`
to authenticate to the app. Do not put the Telegram token in a VPS secret file,
crontab, or environment variable.

`next.config.mjs` raises `experimental.proxyClientMaxBodySize` to `52mb`. The
proxy buffers each request body and capped it at 10 MB by default, which
truncated the ~11 MB nightly archive into a partial body and made
`/api/internal/telegram` answer `500`. The archive is verified on the host
before it is sent, so raising the proxy budget to just above the route's own
50 MB guard (Telegram's bot upload limit) is the intended setting.

The scripts read the keys they need out of `/opt/ppob/.env` by name and never
source it: `.env` is a Compose file, not shell, so a value containing a space
(`PPOB_SITE_ADDRESS=angkasapay.store, www.angkasapay.store`) would be parsed as
a command and abort the job. A quoted or multi-line value must therefore be read
by name too, not added to `telegram.sh`.

The payment reconciler container also processes due promotion pushes every minute. Ensure it runs in deployment and has the same `PAYMENT_RECONCILER_SECRET` as the app. For another scheduler, POST `/api/internal/push-campaigns` with `Authorization: Bearer <PAYMENT_RECONCILER_SECRET>` at least once per minute. This protected endpoint uses a Redis lease when Redis is available to avoid concurrent campaign sends.

Install the three scripts and schedule them. The VPS clock must be set to
`Asia/Jakarta` (`sudo timedatectl set-timezone Asia/Jakarta`), otherwise a crontab
hour does not mean WIB. The recap runs at `23:00` WIB and the nightly backup
follows at `00:00` WIB:

```sh
sudo mkdir -p /opt/ppob/backups && sudo chown "$USER":"$USER" /opt/ppob/backups
install -m 750 scripts/telegram.sh            /opt/ppob/telegram.sh
install -m 750 scripts/vps-backup.sh          /opt/ppob/backup.sh
install -m 750 scripts/vps-notify-failures.sh /opt/ppob/notify-failures.sh
install -m 750 scripts/vps-daily-report.sh    /opt/ppob/daily-report.sh
( crontab -l 2>/dev/null
  echo '*/5 * * * * /opt/ppob/notify-failures.sh >> /opt/ppob/backups/notify.log 2>&1'
  echo '0 23 * * * /opt/ppob/daily-report.sh >> /opt/ppob/backups/report.log 2>&1'
  echo '0 0 * * * /opt/ppob/backup.sh >> /opt/ppob/backups/backup.log 2>&1'
) | crontab -
```

Run each script once by hand before trusting the schedule. `backup.sh` must end
with `backup finished` in the log and the archive must appear in the Telegram
chat. Telegram left unconfigured in the dashboard only skips the upload; the
local archive is still written. A failed upload exits non-zero so cron records
it in `backup.log`. Successful uploads are removed from local storage, so keep
the Telegram copy available and verify it before relying on remote-only
retention.

The three jobs are:

| Script | When (host clock) | Sends |
| --- | --- | --- |
| `notify-failures.sh` | every 5 min | failed and manual-review transactions, silent when none are new |
| `daily-report.sh` | `0 22` | 24-hour recap: counts, amounts, margin, deposits, attention items, disk, backup age |
| `backup.sh` | `0 23` | the archive as a Telegram document |

Times inside the alert and recap messages are rendered in the container time
zone (`TZ`, default `Asia/Jakarta`), so a failure at `22:10` WIB reads as `22:10`
rather than `15:10`.

`notify-failures.sh` keeps reported transaction ids in `backups/.failure-state`, so
a transaction is announced once. Destinations are masked to the last four
characters before they leave the host.

Restore is rehearsed into a scratch directory, never straight over production:

```sh
cd /opt/ppob/backups
tar -tzf ppob-<stamp>.tar.gz | head        # inspect before extracting
mkdir -p /tmp/restore && tar -xzf ppob-<stamp>.tar.gz -C /tmp/restore
docker compose exec -T postgres createdb -U ppob ppob_restore_check
gunzip -c /tmp/restore/database.sql.gz | docker compose exec -T postgres psql -U ppob -d ppob_restore_check
docker compose exec -T postgres dropdb -U ppob ppob_restore_check
```

When the only copy left is the Telegram message, download it and continue the same
way:

```sh
token=$(sed -n 's/^TELEGRAM_BOT_TOKEN=//p' /opt/ppob/secrets/backup.env)
file_id=$(curl -fsS "https://api.telegram.org/bot$token/getUpdates" | grep -o '"file_id":"[^"]*"' | tail -n1 | cut -d'"' -f4)
path=$(curl -fsS "https://api.telegram.org/bot$token/getFile?file_id=$file_id" | grep -o '"file_path":"[^"]*"' | cut -d'"' -f4)
curl -fsS -o ppob-restored.tar.gz "https://api.telegram.org/file/bot$token/$path"
```

The `data.tar.gz` member restores into the `ppob-data` volume; mount it with a
throwaway container the same way the backup script does. A backup that has never
been restored is not a backup.

### Backup and restore from the dashboard

Admin > Pengaturan > Sistem has a **Backup & restore database** card. It writes
every table (users, products, transactions, deposits, balance ledger, settings)
into one gzipped JSON file and restores that file in a single transaction.

```sh
curl -fsS -b cookies.txt https://<domain>/api/admin/backup -o ppob-backup.json.gz
```

- The dump is dialect-tagged (`sqlite` or `postgres`) and rejected if it does not
  match the running database or the current table/column set, so a file from a
  different app version fails loudly instead of restoring partially.
- Restore requires typing `RESTORE`, deletes every row first, then inserts in
  foreign-key order. Nothing is committed unless the whole transaction succeeds.
- The `session` table is restored too, so every admin is logged out afterwards.
- It does **not** touch `.data/uploads`, `.env`, or `system-config.json`. File
  uploads still need `backup.sh` above, and provider credentials still live in
  `.env`/secrets.
- Prefer the dashboard file for day-to-day snapshots, but keep the nightly
  `backup.sh` archive as the off-site copy: the JSON file lives on the host you
  are restoring, which is exactly the host that can be lost.

The archive does not include `/opt/ppob/.env` or `/opt/ppob/secrets/`. Without
`BETTER_AUTH_SECRET` the encrypted fields in `.data/system-config.json` cannot be
decrypted, and without `secrets/postgres_password` the dump cannot be restored into
a fresh cluster. Store those values once in a password manager.


## Manual updates without building on the VPS

1. Wait until the `publish-image` job succeeds for the commit you want to test.
   Record its full commit SHA; its version-specific image tag is
   `ghcr.io/<owner>/<repository>:sha-<full-commit>`.
2. Before every update to a deployment with data to preserve, create a
   consistent backup. The following example briefly stops the app and worker
   so the database and `ppob-data` volume represent the same point in time:

   ```sh
   mkdir -p backups
   chmod 700 backups
   stamp="$(date -u +%Y%m%dT%H%M%SZ)"
   app_container="$(docker compose ps -q app)"
   test -n "$app_container"
   docker compose stop app payment-reconciler
   docker compose exec -T postgres sh -ec \
     'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
     > "backups/postgres-$stamp.dump"
   docker run --rm --volumes-from "$app_container:ro" \
     -v "$PWD/backups:/backup" alpine:3.22 \
     sh -ec "tar -czf /backup/ppob-data-$stamp.tar.gz -C /app/.data ."
   test -s "backups/postgres-$stamp.dump"
   test -s "backups/ppob-data-$stamp.tar.gz"
   ```

   Leave the app and worker stopped until the selected image has been pulled
   and is ready to start. If a backup command fails, do not update; run
   `docker compose start app payment-reconciler` to restore service and resolve
   the backup error first. Copy verified backups off-host before continuing.
3. In the VPS deployment `.env`, set `APP_IMAGE` to the selected SHA tag. Then
   validate the Compose configuration and run:

   ```sh
   docker compose config --quiet
   docker compose pull app payment-reconciler
   docker compose up -d --no-build app payment-reconciler
   docker compose ps
   docker compose logs --tail=100 app payment-reconciler
   ```

4. Confirm the app is healthy, sign in, and verify the flows in scope before
   considering the update complete. PostgreSQL and Redis keep their existing
   volumes; image updates do not reset application data.
5. To roll back application code, set `APP_IMAGE` to the previous known-good
   SHA tag, then repeat the pull and `up` commands. If the new image applied an
   incompatible database migration, restoring only the old image may not work:
   stop the app and worker and restore the matching pre-update database and
   `ppob-data` backups before starting the old image. Do not delete volumes as a
   rollback shortcut.

The VPS performs no `docker build`; GitHub Actions is the image builder. The
VPS only pulls the exact tag selected in `.env`. Prefer version-specific
`sha-...` tags over `latest` so an update is reproducible and can be rolled
back.

## H2H product auto-sync

Digiflazz product auto-sync is on by default at an interval of 1 day.
Successful syncs update product data and prices using the configured customer
and Member markup rules. Newly imported products remain inactive. The
`DIGIFLAZZ_AUTO_SYNC_INTERVAL` override supports `30m`, `1d`, `7d`, `14d`, or
`30d`; the legacy `DIGIFLAZZ_AUTO_SYNC_INTERVAL_DAYS` override remains
supported for day-based schedules.

The daily default exists because the sync is also what re-checks provider
availability: a product the vendor reports as closed is switched off, and one it
reports as open again is switched back on (see the outage switch below).

The `payment-reconciler` worker checks whether a product sync is due once a
minute, so a 30-minute schedule can begin within one minute after its due time.
Keep that worker running for scheduled sync to work. In Docker Compose, check
it with `docker compose ps`; it uses `PAYMENT_RECONCILER_SECRET`, which must be
the same secret used by the app and contain at least 32 bytes.

### Operating hours

Scheduled sync pauses outside its window (default **05:00–22:00 WIB**) because
vendor sellers close overnight: a price list fetched at 23:00 marks many
products as closed, and the outage switch would then disable products that are
only temporarily down. A scheduled run outside the window is skipped as
`SYNC_OUTSIDE_WINDOW`, is not recorded as a run or as a failure, and a next run
that lands outside the window is pushed to the next 05:00. A **manual** sync
from the dashboard is never restricted.

Orders have their own window (default **23:00–02:00 WIB**, wrapping midnight).
While it is active both order endpoints answer `409 ORDER_CUTOFF` before any
balance moves or vendor call is made, and the storefront shows a CUT OFF notice
with the resume hour instead of the pay button. Balance deposits are **not**
blocked; the deposit dialog only warns that a payment made at this hour may
land late.

Both windows are configured in **Admin > Pengaturan > Sistem > Jam Operasional
H2H**: a start hour, an end hour, and its own switch. They live in
`SystemConfig.operations` inside `.data/system-config.json`, and a corrupt value
falls back to the default rather than widening the pause into a full day.

For local development, set `PAYMENT_RECONCILER_SECRET` in `.env`, uncomment
the local worker URLs in `.env`, and run `npm run worker:payments` in a
separate terminal while the app is running. Provider errors are recorded in
each provider's settings and retried on the next selected interval; they do
not silently replace the last successful catalog.

## Product outage switch

A broken product should stop being sold before the refunds pile up, and it must
come back without an admin remembering to look.

- A failed order carrying a provider-outage code (`rc` 44/45/47/48, or a
  "gangguan"/"maintenance" message) disables the product immediately.
- Any other failure increments `failureStreak`; three in a row within 24 hours
  disables it too. A failure older than the window does not count, so a product
  that failed twice last month and once today is at one, not three.
- A successful order clears the streak and re-enables a product the system had
  disabled.
- The vendor sync re-enables a product once the price list lists it again, but
  only after a 30-minute cooldown from the disable. Without it, a price list that
  flips back to "available" while a biller is still flapping would re-peg a
  product the outage switch just pulled. The successful-order path is not subject
  to the cooldown: a real order that went through proves the product works.
- Postpaid rows are only listed in the `pasca` price list, so the prepaid sync
  cannot revive them; the postpaid sync revives its own codes (Admin > Integrasi
  H2H > price list, `?scope=pasca`).

The switch records `disabledBy` on the row. `system` means the app turned it off
and may turn it back on; `admin` means a person did, and no sync or success will
override that. The product table shows "Nonaktif otomatis" with the reason in
the tooltip for the system case.

## Digiflazz webhook

`POST /api/digiflazz/webhook` receives realtime prepaid transaction updates.
Configure it in the Digiflazz member panel under **Atur Koneksi > API >
Webhook**, using the public URL of this app and a secret of at least 16
characters that you also set as `DIGIFLAZZ_WEBHOOK_SECRET`. Digiflazz signs the
raw request body with HMAC-SHA1 and sends `X-Hub-Signature: sha1=<hex>`; an
unsigned or mismatched request gets `401`, and an empty secret makes the
endpoint answer `503`.

The member panel refuses a webhook secret longer than **100 characters**, so the
dashboard enforces the same limit (`WEBHOOK_SECRET_TOO_LONG`). The **Generate**
button produces 43 characters, which always fits; a value pasted by hand must be
copied without leading or trailing whitespace and must match the panel exactly.
Both sides use the same string, so rotating it in one place requires rotating it
in the other before the next callback arrives.

The webhook URL is built from `BETTER_AUTH_URL`, not from the request. Keep that
value on the public `https://<domain>`; while it points at `localhost`, the
dashboard shows a warning because Digiflazz cannot reach a loopback address.

The handler acknowledges `ping` events without touching data, including the
empty-body ping Digiflazz sends when a webhook is first saved. Each
`X-Digiflazz-Event` + reference combination is stored in `webhook_events`, so a
repeated delivery returns `{"replayed":true}` instead of crediting twice. A
callback for an already-settled transaction, a postpaid/hotel callback, and a
callback for a pending order older than 89 days are all acknowledged without
acting: Digiflazz re-creates a transaction when a status check runs past 90 days,
so those orders are parked for admin review instead.

Status is never taken from the request body alone. When the signed payload
carries a definitive `status`/`rc`, that value is applied through a
compare-and-set on `status = 'pending'`, so the webhook and the one-minute
reconciler cannot both refund the same order. Failed transactions are refunded
with the idempotency key `refund:<referenceId>`.

### Stuck orders

Some pending orders never get a definitive answer: the provider times out on
every status check, or the paid order never reached the provider at all. Without
a deadline those orders stay pending forever and the customer's money is held
silently.

The one-minute reconciler therefore ends an order once **both** conditions hold:

- `pendingAttempts >= 5` — reconciliation calls that ended without a definite
  answer. The counter resets to `0` as soon as the provider explicitly reports
  `pending`, so a slow-but-healthy order is never swept.
- the order is older than **30 minutes**.

Both conditions are required on purpose. Age alone would close game orders that
the provider is still delivering, and the customer would be refunded while the
goods still arrive.

What happens depends on where the money is:

| Order | Owner | Result |
|---|---|---|
| `balance` | registered | wallet refund, `failed` |
| `listener` | registered | wallet credit, `failed`, invoice `review` |
| any | no account (guest) | `failed` + `needsManualReview`, invoice `review` |

Guests are parked rather than credited because there is no wallet to credit; an
admin returns the money by hand from the review queue. The transaction records
`vendorResponse.code = 'STUCK_TIMEOUT'` with the attempt count, so the admin panel
shows why it was closed. The wallet write uses the idempotency key
`stuck:<referenceId>`, so the sweep, a repeated run, and a later manual
"Gagal + refund" can never credit the same order twice.

A WhatsApp message is sent to `transactions.customerPhone`, falling back to the
account's phone number. Delivery is best effort: a provider outage is logged as
`[STUCK_ORDER_NOTIFY_FAILED]` and never undoes the refund that was already
committed. `pendingNotifiedAt` records successful sends so a retry does not
re-notify.

## AutoMutasi payment webhook

Configure the AutoMutasi origin, API key, environment, QRIS ID, and webhook
secret in **Admin → Integrasi API → Pembayaran**. Copy the generated webhook URL
into AutoMutasi and use the same secret on both sides.

- **URL**: `POST /api/payment-gateway/callback/listener` on the public HTTPS
  origin. The admin panel builds it from `BETTER_AUTH_URL`, so the value shown in
  the dashboard is the value to register.
- **`x-signature`**: lowercase hex HMAC-SHA256 of the exact raw request body,
  keyed with the webhook secret. A missing or wrong signature is answered `401`
  and logged; the body is never parsed before the signature check.
- **`x-event-id`**: must equal the `id` field inside the body. This pairs the
  request with the body so a replayed body with a fresh header is rejected.
- **Events**: `payment.succeeded` triggers the status refresh. `payment.pending`,
  `payment.expired`, `payment.failed`, and `payment.cancelled` are acknowledged
  with `200` and logged, because a `4xx` makes the provider retry forever. An
  event name outside that list is answered `400`.

Payment status is always re-read from AutoMutasi before a deposit is credited or
an order is fulfilled, so a webhook is only a trigger, never the source of
truth. Duplicate deliveries are deduplicated by `(provider, eventId)` in
`webhook_events`. The payment reconciler continues to check pending deposits if
a webhook is delayed or unavailable.

Every callback attempt — including ones rejected for a bad signature or an
unknown invoice — is written to `webhook_logs`. Download it from
**Admin → Integrasi API → Pembayaran → Unduh log webhook (.jsonl)**: one JSON
object per line with `createdAt`, `provider`, `eventId`, `eventType`, `outcome`,
`httpStatus`, `detail`, and the truncated raw `payload`. Rows older than 30 days
are pruned when the file is downloaded. `outcome` is one of `processed`,
`replayed`, `unmatched`, `ignored`, `rejected`, or `failed`; `unmatched` is the
row that explains a payment the provider reports as delivered but PPOB ignored.

The app is published only on host loopback port 3000. Put a TLS-terminating
reverse proxy in front of it and expose only HTTPS to users. PostgreSQL and
Redis have no published host ports and use the private Compose network. Do not
mount the Docker socket into the app.

## Host and network requirements

A VPS with a stable public egress IP is the primary production target. Allowlist
that address with payment/provider services where supported. Homelab deployment
is suitable only when it has equally reliable public connectivity, a stable
egress address, persistent storage, monitored power/network, and tested
off-host backups. Terminate TLS at the public edge; do not expose database or
Redis ports to the Internet.

## Backups and recovery

Back up both the PostgreSQL database and the `ppob-data` volume. The latter
contains the selected-mode configuration and local uploads/assets (including
legacy deposit receipts). Keep encrypted copies off the host and periodically
test a restore into an isolated staging deployment. A database-only backup is
not sufficient to restore the complete application.

The nightly archive excludes `/opt/ppob/.env` and `/opt/ppob/secrets/` on purpose:
they hold the keys that decrypt everything else, so they belong in a password
manager rather than in a chat. Without `BETTER_AUTH_SECRET` the encrypted fields
in `.data/system-config.json` are unreadable, and without
`secrets/postgres_password` the dump cannot be restored into a fresh cluster.

For moving the deployment to another VPS, follow the dedicated
[VPS migration guide](./vps-migration.md). It covers a consistent final
snapshot, restoring PostgreSQL and `ppob-data`, DNS cutover, and rollback.

Before deploying schema changes, retain a verified database backup. PostgreSQL
backups should be made with `pg_dump` in custom format and restored with
`pg_restore` into a clean database. SQLite backups must be taken while the app
is stopped or with a SQLite-consistent backup mechanism; do not copy a live
database file as if it were guaranteed consistent. Restore uploads from the
same backup point as their database references.

The app does not currently provide a database-switch UI, automatic database
copy, encrypted backup orchestration, or automatic rollback after a failed
cutover. Treat a database migration as a separately rehearsed maintenance
operation. Do not point the app at a populated target database or switch modes
until data parity, wallet balances/ledger invariants, authentication, and
rollback have been verified in staging.

## Order payment policy and unique-code credit

Member (`agent`) orders use balance only. Customers (`user`) may use balance or
available automatic checkout. Automatic order creation requires login regardless
of the legacy `allowGuestOrders` setting. Admin shopping permissions are unchanged.
Existing Member/guest invoices still reconcile; no paid-invoice backfill runs.
Postpaid checkout retains its existing balance-only payment flow.

At production PAID confirmation, a customer invoice credits its verified unique
code (payment total minus invoice total, excluding service fees) to the owner's
wallet. Invoice claim, wallet ledger, and product transaction commit together.
The credit uses `listener-unique-credit:<invoice-id>` and does not wait for product
success. Repeated callbacks/polls cannot credit twice. Sandbox never credits this
amount. Eligibility uses the owner's role at confirmation; existing Member invoices
still fulfil without this customer-only credit. The invoice displays actual ledger
credit, not an inferred credit from its paid status.

Product failure refunds the invoice total excluding the already-credited unique
code. Discounts are already included in that total. Manual deposits credit the
stored payable total, including the reserved unique code, only after admin verifies
payment and approves. Automatic deposits credit the verified provider total only
in production. Both deposit methods remain available to Members and customers.

## Manual deposits and payment activation

Set the store's support phone to an active WhatsApp number in admin settings.
Users create a pending manual deposit in the app, then open a pre-filled
WhatsApp chat containing the deposit ID and amount and attach their payment
screenshot there. Opening WhatsApp does not credit the wallet. Admins must
verify the chat and payment before approving or rejecting the deposit in the
dashboard.

New manual deposits do not upload proof images to the application. The legacy
proof endpoint remains available for deposits that already have a stored
receipt; include local uploads in backups while those records are retained.

AutoMutasi is implemented for automatic deposits. The Compose payment worker
reconciles pending AutoMutasi deposits and pending Digiflazz wallet transactions.
Keep live payment
activation disabled until provider connectivity, reconciliation, deposit
review, backup/restore, and the complete database migration path have passed
staging verification.

Mobile Legends orders require a numeric Zone / Server ID. The app stores it
separately from the player ID and combines both only in the Digiflazz request.
PLN token entry validates only the meter/customer-number format on the server;
this check does not perform a live customer lookup. Postpaid bill inquiry and
payment remain unavailable until a real provider inquiry is integrated.

### WhatsApp failover persistence

Keep application DB and BETTER_AUTH_SECRET persistent and shared across replicas.
WhatsApp state uses an internal encrypted integration_settings row with atomic
compare-and-swap leases; no migration required. Redis is optional/advisory:
volatile Compose Redis or Redis loss cannot reset counters or create a separate
delivery authority. DB outages fail closed. Replicas need identical provider
environment settings. GOWA runs separately: pin v10.8.0, pair device, use TLS and
restrict API access to trusted backend hosts. OpenWA API keys need sessions:read
for connection checks in addition to message-send permissions.
Run `npm test` before deployment. CI discovers all `tests/**/*.test.mjs` files and requires them to pass before publishing the image. Device pairing, live provider
contract compatibility, and handset delivery require separate authorized staging
checks; automated tests do not contact live WhatsApp providers.
