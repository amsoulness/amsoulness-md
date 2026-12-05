# Heroku account connection

## Activation (owner setup, once)

Register an ASLNS OAuth client in Heroku Account Settings / Applications.
Use this exact callback URL:

https://aslns-pairing-production.up.railway.app/api/cloud/heroku/oauth/callback

On the Railway `aslns-pairing` service, set these server-only variables:

- `HEROKU_OAUTH_CLIENT_ID`: the registered client ID
- `HEROKU_OAUTH_CLIENT_SECRET`: the registered client secret
- `HEROKU_OAUTH_CALLBACK_URL`: the callback above

Never add these to Vite variables or send the secret in chat. Keep the existing
ALLOWED_ORIGINS for https://aslns.online and https://www.aslns.online.
Redeploy the backend. GET /api/cloud/heroku/oauth/config must return available:true.
The website discovers availability automatically; manual keys remain a fallback.

## Behavior

Sign-in opens Heroku in the top window. Heroku global access is requested because
deployment creates apps, writes config variables and creates a separate update
authorization. Permission is account-wide, not restricted to the new bot app.
No resources are created by sign-in itself. The existing resource-storage and paid
Basic-dyno consent boxes are still mandatory before deployment.

The backend creates a distinct 30-day update authorization with read/write scopes
(the bot only needs app/build access, not config variables). Its token is stored
in HEROKU_API_KEY on the user's bot app. Renew after 30 days, or revoke it in Heroku
Account Settings. If authorization creation is rejected by Heroku, deployment
stops before app creation; use the manual path. No silent permission escalation.
An unused authorization is revoked on launch failure when possible.

The temporary deployment token is held in process memory, expires after 15 minutes
before consumption, and is wiped when the job finishes. Refresh tokens are discarded.
States are cookie-bound and expire after 10 minutes; tickets expire after one minute,
are one-use, origin-bound and protected by a SHA-256 browser verifier. Tickets in
URL fragments are cleared on return. Browser storage holds only the verifier.
One Railway replica is required for this in-memory flow. Restarting loses pending
connections; users reconnect. Do not scale replicas without a shared expiring store.

## Verification / limitations

Automated tests cover state/cookie validation, ticket replay, verifier, origin,
expiry, denied authorization, provider failures, paid consent and generated-update
credential isolation. Browser tests cover top-window navigation and manual fallback.
A real Heroku account approval and paid deployment are NOT exercised by these tests.
After client registration, verify sign-in and token creation against a test account
before declaring the integration fully active. Existing resources are never deleted.

Official references:
https://devcenter.heroku.com/articles/oauth
https://devcenter.heroku.com/articles/platform-api-reference#oauth-authorization-create
