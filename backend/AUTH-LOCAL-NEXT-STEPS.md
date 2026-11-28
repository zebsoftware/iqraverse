# Step 12.8 — local authentication transport

Additive package; no migration. Latest GitHub reads failed; based on previously inspected AuthService and schema. Requires existing AuthService.login(body), refresh(token), validateAccessToken(token), PrismaService, and Express Nest adapter. Do not add duplicate login/refresh/logout/me routes if already present.

In src/auth/auth.module.js add:

```js
import { LocalAuthController, MeController } from './local-auth.controller.js';
```

Keep all existing imports/providers/exports and change `controllers: [AuthController]` to `controllers: [AuthController, LocalAuthController, MeController]`. PrismaModule must be imported (as in prior version). Do not replace AuthService or AuthController. Add the following to local backend .env, without committing .env:

```
AUTH_LOCAL_HTTP=1
AUTH_LOCAL_NATIVE=1
AUTH_WEB_ORIGIN=http://localhost:3000
```

Run `node --test src/auth/local-auth-transport.test.mjs` and restart backend. Keep local loopback only; don't expose or proxy this server to external networks. The auth transport checks direct peer loopback and production flag but cannot guarantee safety if a public reverse proxy forwards traffic. The existing server may bind all interfaces; set `await app.listen(port, '127.0.0.1')` in src/main.js for local testing (preserve current variable name and other settings). No physical phone/LAN access in this step. Native flow accepts no Origin, cookies or Sec-Fetch headers, with X-IqraVerse-Client: native; this is a local convention, not app attestation. Web flow requires exact configured Origin, X-IqraVerse-Client: web, X-IqraVerse-Csrf: 1 and JSON content type. Use a same-origin Next.js proxy, no permissive CORS. Browser uses HttpOnly Secure SameSite=Strict cookie scoped to /api/v1/auth; access JWT in memory; browser refresh/logout body {}. Localhost Secure cookie behavior must be tested in real browser; use HTTPS for any non-local host. Native stores refresh tokens in OS-backed secure storage. Never log tokens. Local native and web credentials are not DB-bound to transport type; production separation is still pending. The CSRF mechanism is exact-origin + custom header, not a per-session CSRF token. Refresh rotates the token; serialize client refresh requests, no automatic replay. Logout requires valid access JWT and current refresh credential for the same family; if access expired, refresh first. Reuse revokes family. /me uses existing bearer validation. Cookie expiry is a maximum 7 days; server family deadline is authoritative and never extended. No public verification/recovery endpoints added.

HTTP test in a second PowerShell terminal (existing verified test account, known password):

```powershell
$cred = Get-Credential -UserName 'user@example.com' -Message 'Enter your local test account password'
$env:IQRAVERSE_TEST_PASSWORD = $cred.GetNetworkCredential().Password
try { node prisma/test-local-auth.mjs user@example.com } finally { Remove-Item Env:IQRAVERSE_TEST_PASSWORD -ErrorAction SilentlyContinue; Remove-Variable cred -ErrorAction SilentlyContinue }
```

Tests simulate cookie HTTP transport in Node, not real browser behavior. They revoke temporary sessions normally; revoked rows remain, interruption can leave valid families until expiry. Do not run on account with an active secure mock. No question publication or database content import. Unit tests (4) passed; syntax checked; actual NestJS/DB integration pending. Production remains disabled; complete rate limits, audit, real email verification/recovery, client transport binding, session recovery and deployment security before release. v3.3 specifies joint review; backend owner chose local implementation now, share transport details with web/mobile and record divergence from formal review. No GitHub changes made remotely.
