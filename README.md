# Vault / CF-2FA

Single-user private TOTP authenticator on Cloudflare Workers + D1. Independent implementation inspired by [wuzf/2fa](https://github.com/wuzf/2fa). Early review build — **test with synthetic credentials only** until deployed security and offline tests pass.

## Features

- Password only; fixed 365-day server-side sessions, remote device revocation.
- AES-256-GCM encrypted D1 vault; secret values displayed in full on every card by default.
- Local TOTP generation; copy codes, seed and URI; QR image import and QR export.
- Search, groups, favorite, edit/delete; mobile layout and light/dark mode.
- PWA offline read-only with device-local non-exportable Web Crypto key stored in IndexedDB.
- Encrypted portable backup, URI batch import; conflict-safe D1 revision updates.

Not yet implemented: live camera scanning, Google Authenticator migration protobuf, vendor-specific import, R2 scheduled backups, drag ordering, English interface, comprehensive integration/browser/security testing. SVG-only PWA icon installation must be verified on mobile.

## Deploy (test instance first)

Requires Node.js 22+, npm, a Cloudflare account on the free plan, and an interactive shell. Do not use real account seeds during testing.

1. Clone repository and checkout the implementation branch:

   ```sh
   git clone https://github.com/openhomek/cf-2fa.git
   cd cf-2fa
   git checkout feat/initial-vault
   npm install
   npm test
   npx wrangler login
   npx wrangler d1 create cf-2fa
   ```

2. Copy the returned database_id into the D1 binding in wrangler.toml. Do not recreate the DB on updates. Apply the schema:

   ```sh
   npx wrangler d1 migrations apply cf-2fa --remote
   npm run deploy
   ```

   The unconfigured Worker fails closed: APIs return 503 until both secrets exist.

3. Generate a 32-byte hexadecimal encryption key locally (for example `openssl rand -hex 32`). Save it in an independent secure password manager/offline backup before continuing. Never commit the key, password or seed values to GitHub. Set it interactively:

   ```sh
   npx wrangler secret put VAULT_KEY
   npm run auth:configure
   ```

   Enter a non-empty login password of your choice when prompted. A long, unique password is strongly recommended because this vault is accessible from the internet. The script generates the salted PBKDF2 verifier locally and uploads it as AUTH_CONFIG. The password is not sent to GitHub or printed by the script.

4. Open the deployed workers.dev URL in a browser. Test with the public example seed JBSWY3DPEHPK3PXP (never use it for a real account). Use your own custom domain only after testing. Keep Cloudflare recovery codes outside this application.

## Password recovery

Run `npm run auth:configure` in the configured checkout with Wrangler access. This changes AUTH_CONFIG, invalidates old online sessions, and leaves VAULT_KEY and data unchanged. Disconnected devices cannot be immediately revoked; offline access may continue until local authorization expires. A stolen device with access to the browser profile may be able to decrypt local data. Rotate affected 2FA seeds if a device is compromised.

## Security and limits

- PBKDF2-SHA256 (600,000 iterations) executed on the client, server stores only SHA-256 verifier in Worker Secrets. The derived proof is a password-equivalent credential: protect it with HTTPS, never log it. No public setup endpoint.
- Random opaque session tokens, hashed in D1; secure HttpOnly SameSite=Strict cookie. Fixed one-year expiry. Rate limits per IP plus global D1 budget; global budget can be exhausted by an attacker.
- Cloudflare administrators and compromised runtime/browser can decrypt seeds. This is not zero-knowledge encryption. Offline key is non-exportable, but malicious same-origin code can invoke it. Browser cache is not a trusted device security boundary.
- API responses are no-store; Service Worker caches static assets only. Offline authorization is a client-side 30-day convenience policy, not tamper-resistant enforcement. Offline edits disabled. Browser may purge local storage.
- Vault is one encrypted document (max 500 entries and 450 KB plaintext). D1 conditional updates reject concurrent writes instead of silently overwriting. D1 Time Travel is separate from portable backups. Never restore a database snapshot without also rotating AUTH_CONFIG to invalidate old sessions.
- Free-plan CPU, rate limit binding, static asset headers, clipboard, iOS installation and offline behavior require real environment testing. No billing guarantee; keep all resources on free plan.
- Before production: verify login failure/expiry, CSRF, wrong key fail-closed, cross-device conflict, logout/remote revocation, cache expiration, backup round-trip, browser security headers and RFC 6238 vectors. Keep independent backup and do not import real secrets before validation.

## Development

`npm install`, `npm test`, `npm run build`. See source under src/, migrations/ and public/. The initial dependency versions are specified in package.json; generate and commit a lockfile after a successful install. No credentials belong in the repository.

## Frontend refresh

Responsive 12-column grid (3 / 2 / 1 columns), static-asset shimmer skeleton, viewport entry motion, icon copy feedback with a two-second check state, 180 ms press/rebound, 220–240 ms dialogs/drawer, and reduced-motion support. Account DOM is keyed by ID; unchanged cloud revisions no longer recreate cards. Builds version CSS/JS asset names to prevent old service-worker caches from mixing new HTML with old scripts. No database migration or credential change is required. When upgrading an existing PWA, close other app tabs and reopen online to activate the new service worker. Browser/mobile visual QA still required.

## Design system (second frontend revision)

See [DESIGN.md](DESIGN.md) and [AGENTS.md](AGENTS.md). The application uses a responsive 12/8/4 grid, semantic light/dark tokens, a 4px spacing scale, elevation, accessible controls, a pre-paint theme initializer and structured dialogs. Deployment uses the existing Worker and D1; no schema or credentials change. Test with synthetic data before updating production.
