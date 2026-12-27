# Authentication setup

PAYKU authentication uses Better Auth and a local SQLite database.
Customers can sign in with Google, email and password, or a WhatsApp number and
password. New WhatsApp numbers must be verified by OTP. Orders and deposits
require either a verified email or a verified WhatsApp number. Password recovery
is available through Resend email for real email addresses and through WhatsApp
OTP for phone accounts.
Passwords must contain at least 8 characters.

Optional Cloudflare Turnstile challenge protects web login, email registration, and Google sign-in when both `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are configured. WhatsApp OTP sending and verification, including registration OTP, do not require Turnstile; the OTP endpoints retain strict rate limits. Email verification links also do not require Turnstile and can be opened before signing in. The backend validates tokens with Cloudflare before processing each protected auth request; keep the secret server-only. With either key unset, the challenge is disabled.

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Generate a secret with:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

3. Generate a random secret and set it as `BETTER_AUTH_SECRET`. Keep the admin
   login and integration credentials in `.env.local`, not in source files.
4. Run `npm run dev`. The app creates `.data/app.db`, applies local schema
   migrations, and creates the admin account from the bootstrap environment
   values when enabled.

`BETTER_AUTH_SECRET` is a private server-side key Better Auth uses to protect
authentication data; it is not the admin login password. Keep it in `.env.local`
or a deployment secret manager, never in source code or client-side variables.
The existing local `.env.local` secret can be retained; rotating it invalidates
existing sessions and makes dashboard-stored integration credentials unreadable.
The local database lives at `.data/app.db`, which is ignored by Git.

## Provision the initial administrator

The application does not ship with a default admin password. For the first
administrator only, set these values in `.env.local` (local development) or
the deployment's server-side secret manager:

- `BOOTSTRAP_ADMIN_ENABLED=true`
- `BOOTSTRAP_ADMIN_PHONE` in E.164 format, such as `+6281234567890`
- `BOOTSTRAP_ADMIN_NAME`
- `BOOTSTRAP_ADMIN_PASSWORD` with at least 8 characters

Set `BOOTSTRAP_ADMIN_ENABLED=true`, `BOOTSTRAP_ADMIN_PHONE`,
`BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` in `.env.local`. The
password must be at least 8 characters. `npm run dev` provisions this account
the first time; a phone/email conflict is left unchanged, so this does not
reset an existing password. The local phone can be entered as `08...` or
`+628...`. Sign in with that phone and password. Regular customers still
register through the normal OTP flow.

Never commit `.env.local` or put real credentials in `.env.example`. After the
admin exists, set `BOOTSTRAP_ADMIN_ENABLED=false`. The SQLite database is local
development storage; do not use it as a production financial ledger or rely on
it for multi-instance deployments. Database schema changes are applied locally
when the app starts; `npm run db:generate` creates the next SQLite migration.
Do not treat demo balances or transactions as real financial records.

The `.env.example` Digiflazz variables are server-side only. Configure valid
sandbox credentials before testing wallet purchases; production transactions
also require `ENABLE_REAL_TRANSACTIONS=true`. The app does not fall back to
simulated success if the provider is unreachable. Add product records from the
admin workspace after provisioning the initial administrator.

## Trusted origins for a separate frontend

Better Auth rejects any state-changing request whose `Origin` is not in
`trustedOrigins`. That includes `signOut`, because it is a `POST` carrying the
session cookie. Sign-in from the same external frontend can still succeed while
logout returns `INVALID_ORIGIN`: a cookie-less request skips the check, so only
the cookie-bearing requests are validated.

This also applies to a second hostname of the *same* app, such as the `www`
alias beside the apex. Unlisted, it is read as an external frontend and its
`signOut` answers `401 INVALID_FRONTEND_API_SECRET` instead of `INVALID_ORIGIN`,
because the external-frontend API guard runs before Better Auth.

Add every frontend origin in one of two places:

- Admin > Pengaturan > Integrasi Frontend, one origin per line, saved to the
  system configuration and applied without a restart.
- `BETTER_AUTH_TRUSTED_ORIGINS` on the backend, comma-separated. A non-empty
  environment value overrides and locks the dashboard field.

Each entry is a bare `scheme://host[:port]` with no path and no wildcard.
`http` versus `https`, a missing `www`, and a trailing slash all count as a
different origin. The backend rebuilds the auth instance from this list on
change, so no deploy is needed; the error `Invalid origin: <value>` in the
server log prints the value that was compared.

## Google OAuth and email recovery

Configure these values in **Admin → Pengaturan → Sistem → Login dan pemulihan
akun**:

- Enable Google login and enter the Google OAuth Client ID and Client Secret.
- Add the **Authorized redirect URI** shown in the panel to the Web application
  OAuth client in Google Cloud Console. Also add the equivalent URI for any other
  trusted frontend origin that proxies OAuth requests (for example
  `https://shop.example.com/api/auth/callback/google`). Direct backend sign-in
  uses the backend callback; proxied frontend sign-in uses that frontend's
  callback so the OAuth state cookie stays on the same browser origin through the
  callback. A single-origin deployment that serves its own storefront needs only
  the backend callback.
- Enter a Resend API key and a sender address on a domain verified by Resend.
  Resend is used for email verification and password-reset links.

The Client Secret and Resend API key are encrypted at rest using
`BETTER_AUTH_SECRET` and are never returned to the browser. The dashboard only
shows whether each secret is configured. A non-empty `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, or `RESEND_FROM_EMAIL` environment
value overrides and locks that dashboard field. Leave them empty to manage the
values in the dashboard.

Google sign-in can create a new account. Before placing orders or making
deposits, verify either the account email or WhatsApp number. If email delivery
is configured, users can request a verification link from settings; WhatsApp is
verified by OTP.
Existing accounts can link Google while signed in. Google identities are not
silently merged into an existing account during sign-in.

## Web device limit

Customer and agent web accounts may have active sessions on at most three
browser profiles. A signed, HttpOnly browser cookie groups sessions from the
same profile as one device; this identifies browser profiles, not physical
hardware. Clearing that cookie or using another browser profile is counted as a
new device. Sessions created before this identity was added are counted
separately until they expire or are revoked.

When a fourth device signs in, web pages and APIs are restricted to
`/kelola-perangkat` and the required authentication/static resources. The user
must remove a different device; the current device cannot remove itself. Once
the active count is back to three, the new session continues automatically.
Admin accounts and native clients authenticated with a bearer token are not
subject to this web limit.

## WhatsApp providers

Set the selected provider and credentials in the server environment, or leave
those variables empty and configure them from **Admin → Integrasi API**. The
dashboard supports Fonnte, OpenWA, Digiflazz, and AutoMutasi credentials.
Environment values take precedence over dashboard values; the
dashboard indicates when a setting is locked by the environment. AutoMutasi
supports automatic deposits, which are credited only after the server confirms
the payment. Automatic product-order checkout uses the same AutoMutasi
integration: `/api/orders/listener` offers QRIS and/or the automatic transfer
accounts it publishes, and guest checkout is allowed only when
`LISTENER_ALLOW_GUEST_ORDERS=true` (Admin → Integrasi API).

Manual bank-transfer and static-QR deposits create a pending record and require
admin approval before the balance changes. Their payable amount includes a
unique code, and the full payable amount—including that code—is credited after
approval. AutoMutasi deposits are credited only after the server confirms the
payment; the credited amount also includes the unique code paid by the buyer.
Merchant QR images and legacy deposit proofs are stored under `.data/uploads`
on the local filesystem and served through authenticated routes. This is
development-only storage; use private persistent object storage before a
multi-instance or production deployment.

Dashboard credentials are encrypted in the local SQLite database with AES-256-GCM. The
encryption key is derived from `BETTER_AUTH_SECRET`; preserve that secret across
local restarts or saved integration credentials cannot be decrypted. The API
never returns secret values to the browser.

For OpenWA, create a session in the OpenWA server, start it, and pair the
WhatsApp account using its QR flow. Copy that session's ID into
`OPENWA_SESSION_ID`. Create an API key restricted to the session when OpenWA
allows session-scoped keys, and store it only in server-side environment
configuration. The app sends OTP messages to
`/api/sessions/{sessionId}/messages/send-text` with the `chatId` and `text`
fields. `OPENWA_API_URL` is the OpenWA server origin (the documented default is
`http://localhost:2785`); the API key is sent in the `X-API-Key` header.

OpenWA is an unofficial WhatsApp Web automation project and may result in
account restrictions, including in production. You chose to continue with it
for OTP delivery; monitor the linked account and have a migration path to an
approved provider if access is restricted. Never put provider tokens in
client-side configuration.

## Admin and agent access

Public registration only creates a customer account. Users cannot choose or
edit their role. Admins can promote registered accounts to agent/admin roles
from the admin panel. If access to the panel is unavailable, promote a verified
account through a controlled local SQLite operation:

```sql
UPDATE "user" SET role = 'admin' WHERE "phoneNumber" = '+6281234567890';
```

Run it only from a local SQLite client against `.data/app.db`, and confirm the
affected row before exposing the account. `/admin` and `/agent` validate the
session and role on the server; unauthenticated or mismatched sessions are
redirected to `/`.

## Promo and Flash Sale

Admins can manage homepage banners and scheduled product offers from **Admin →
Promo & Flash Sale**. Banner destinations must be internal paths; banner images
may use HTTPS URLs or local paths. Flash Sale schedules for the same product
cannot overlap. Leave the end time empty for an offer without a deadline; it
stays active until paused or its quota runs out. A sale price must be at least the product's vendor cost and
lower than both regular customer and member prices; the sale price is the same
for both roles. An empty quota means unlimited availability. Reserved payment
orders count against quota so simultaneous purchases cannot exceed the limit.
Wallet orders count as sold after the provider confirms success; failed orders
release their reservation. AutoMutasi orders release their reservation when the
invoice expires or enters review, and count as sold once payment is confirmed.
The SQLite and PostgreSQL runtime migrations must be applied before using these
features.

## Native (Android) clients

Native clients cannot keep a cookie jar in sync with the API host, so the auth
instance enables the `bearer` plugin. A native app sends the session token as
`Authorization: Bearer <token>` and the plugin converts it into the normal
session lookup; web clients keep using cookies unchanged because the hook only
runs when an `Authorization` header is present.

The token is returned in the `set-auth-token` response header on sign-in and
sign-up, and is also exposed through `Access-Control-Expose-Headers`. Store it
in `EncryptedSharedPreferences`, never in plain preferences or a log.

Two rules matter for the app:

- Do **not** ship `x-frontend-api-secret` inside the APK. It is a server-side
  proxy credential, it decrypts nothing for the app, and an APK is trivially
  decompiled. The external-frontend guard skips requests with no `Origin`,
  `Referer`, or `Sec-Fetch-Site` header, which is exactly what an HTTP client
  sends, so the app reaches the API without the secret.
- Guest orders keep working: the invoice endpoints accept
  `X-Order-Access-Token`, which the app stores next to the bearer token.

## Current scope

Auth, catalog, and transaction schema use local SQLite for development. Public
catalog reads, admin product changes, customer transaction history, wallet
orders, and admin deposit review are server-side. Signed-in customers can pay
for orders with wallet balance. Manual bank-transfer and static-QR payments
are deposit-only. Manual deposits create a pending record; the ledger is
credited only after admin approval. AutoMutasi deposits are credited once,
after server-side payment confirmation. AutoMutasi order creation is available
when AutoMutasi is enabled and its origin, API key, and QRIS ID are configured;
guest checkout is offered only while "Izinkan pesanan tanpa akun" is on. Admin user listing,
role changes, and balance adjustments are also persisted server-side. The admin
workspace can search and paginate transaction history and retry a failed
wallet transaction. A retry debits the user's balance again and records the
admin and provider attempt; an explicit provider failure is refunded. An
unclear provider outcome remains pending while the payment worker checks
Digiflazz using the original vendor reference; confirmed failures are refunded
once. In the admin transaction list, **Sinkron status** checks pending or
successful Digiflazz wallet orders against the provider using their original
reference; it does not retry or create an order. A provider result of `pending`
does not undo a local success. If Digiflazz confirms failure for a locally
successful order, the status correction and one-time wallet refund are applied
atomically. Status checks are blocked after the 89-day safety window because a
late Digiflazz query can create a new provider transaction. Orders that cannot
be queried (for example, because credentials or the provider mode changed)
still require admin review. Do not use checkout, balances, or deposits for real
money.

Customers (role `user`) and agents (shown as `Member` in the UI) must create
and enter a six-digit transaction PIN for every wallet-balance purchase. The
PIN is salted and hashed server-side using a key derived from
`BETTER_AUTH_SECRET`; the secret must remain stable or saved PINs cannot be
verified. Five incorrect PIN attempts lock verification for 15 minutes. Admins
are not subject to this check.

The AutoMutasi payment callback validates its webhook secret and payment status;
other generic payment-gateway callbacks remain unavailable. Wallet orders
require a verified account, an active database product, and server-side
Digiflazz credentials. Provider timeouts leave a wallet checkout pending for
background reconciliation; prolonged or ambiguous outcomes still require
admin review.

The auth and role routes use the Node.js runtime and local SQLite. Cloudflare
Workers and D1 are not configured in this stage.

### GOWA, OpenWA health and WhatsApp failover

Save each provider independently under Admin ? Integrasi API before selecting
**Jadikan utama** and confirming. Only one primary is stored. Previous configured
primary becomes backup unless an explicit backup choice was submitted. Selecting
**Tidak ada backup** clears it. Credentials remain encrypted and retained.
Environment values lock their corresponding fields.

GOWA targets v10.8.0: Basic Auth, `X-Device-Id`, POST `send/message` with `phone`
and `message`, authenticated GET `devices/{deviceId}/status`. Base URL prefixes
are preserved. Use HTTPS except loopback; redirects are refused. Pair the device
on the separate GOWA server. Acceptance requires `code: SUCCESS` and nonempty
`results.message_id`; this does not prove handset delivery. GOWA is unofficial
and can cause account restrictions.

Existing v10.8.0 Basic Auth needs no server update. Servers supporting Device API
keys (upstream v10.10 contract) may instead use `GOWA_DEVICE_API_KEY`, or the
optional encrypted Device API key field in Admin → Integrasi API. A configured
key takes precedence over Basic Auth for both send and status requests; there
is no fallback to Basic Auth on rejection. Grant `whatsapp:send` and
`whatsapp:read`, and keep `GOWA_DEVICE_ID` matched to the key's device. Environment
values override and lock dashboard values. Clear the key to restore Basic only
when the external device permits it. No server upgrade or key provisioning is
performed by this app. See the pinned [Device API contract](https://github.com/aldinokemal/go-whatsapp-web-multidevice/blob/4cc0851dd1e1aad343ec3370351c25f0d6f13fd6/docs/device-api.md).

OpenWA send acceptance requires a JSON object with string `messageId` and finite
numeric `timestamp`. An empty message ID is valid after engine acceptance;
acceptance is not proof of handset delivery. Malformed 2xx responses and HTTP
409 are unconfirmed, never automatically retried or failed over. See the pinned
[send controller](https://github.com/rmyndharis/OpenWA/blob/c8f6cc97f43627a0296a45acd1230d46c313c501/src/modules/message/message.controller.ts).
Registration and native phone-password reset keep the already-stored OTP usable
when delivery is unconfirmed; confirmed rejection still returns an error.
Better Auth's successful OTP response means the request was processed, not that
WhatsApp arrived. Clients must keep code entry available and use qualified copy
like the registration and custom recovery UI. Existing rate limits, OTP expiry,
provider cooldown and OpenWA-only operation without a backup are unchanged.

**Uji konfigurasi tersimpan** calls admin-only
`POST /api/admin/settings/whatsapp-test` with only a provider ID. No customer
phone/message is accepted. GOWA requires connected and logged-in device status.
OpenWA means [rmyndharis/OpenWA](https://github.com/rmyndharis/OpenWA), not
@open-wa/wa-automate. Its authenticated `GET /api/sessions/{sessionId}` requires
`X-API-Key` with `sessions:read` access to that session. Healthy requires matching
ID, `status: ready`, `engineLoaded: true`, and `restriction: null`. Missing fields
or older unsupported contracts fail closed. `/health`, `/health/live`, and
`/health/ready` do not prove a paired WhatsApp session. Fonnte checks configuration
only, not connectivity.

Contract evidence: upstream [session controller](https://github.com/rmyndharis/OpenWA/blob/main/src/modules/session/session.controller.ts),
[response DTO](https://github.com/rmyndharis/OpenWA/blob/main/src/modules/session/dto/session-response.dto.ts),
[status enum](https://github.com/rmyndharis/OpenWA/blob/main/src/modules/session/entities/session.entity.ts),
and [API prefix](https://github.com/rmyndharis/OpenWA/blob/main/src/config/app-validation.ts).
Pin and verify your deployed OpenWA release; upstream main can change.

Two consecutive safe primary rejections (HTTP 401, 403 or 429) activate explicit
backup. Other 4xx do not count as outages. Timeouts, transport errors, redirects,
5xx, and malformed/unconfirmed responses are unknown: never automatically resend
through another provider. Body-level failures remain conservative unknown outcomes.
Primary success resets failures; backup success does not restore primary.
Without backup, stop after threshold until a 60-second candidate cooldown expires.

On backup, at most once per 60 seconds, GOWA/OpenWA health permits a primary
candidate. Fonnte uses the next real message as a candidate, not a health claim.
Only confirmed primary send success restores primary. No customer probe messages
are generated. Configuration saves reset state on next acquisition. In-flight
sends may finish with captured settings.

Encrypted internal integration_settings state uses a 120-second DB CAS lease;
no DB transaction spans provider HTTP. Concurrent sends fail busy instead of
racing counters. Redis lease/cache is advisory: DB always authorizes delivery,
even when Redis is down. DB failure before send stops delivery. Bookkeeping
failure after accepted delivery does not turn acceptance into a retryable error.
Crashes may hold lease until expiry; interrupted messages are never replayed.
