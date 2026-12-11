# Order service deployment

Account: `589434896614` (`AWS_PROFILE=dforsber`), region `eu-west-1`.

- Foundation: `isecure-website-orders-foundation` (CloudFormation).
- Test: `isecure-website-orders-test`, `https://orders-test-api.isecure.fi`.
- Live: `isecure-website-orders`, `https://orders-api.isecure.fi`.
- Website routes: `/tilaa/`, `/oma-tilaus/`; noindex, no analytics or sitemap entries.
- Public checkout is connected to the live stack via `src/data/order-service.json`.
- Test invoices remain at `/oma-tilaus/test/` with their own backend and login.
- Shared origin: `https://www.isecure.fi`; email codes with durable abuse limits.
- Turnstile removed by owner instruction; no Cloudflare requests in the checkout.
- Sender `orders@isecure.fi`; replies `support@isecure.fi`.
- Current test recipient allowlist: owner mailbox only.
- Alarms: existing `cw-alarms-topic` and its Lambda subscriber.

Source and exact S3 artifact versions are retained by CloudFormation. Local ZIP hashes
are in `.order-service-build/manifest.json`; per-environment parameter snapshots are
ignored local deployment outputs. No credentials or OTPs belong in this document.

Local verification: 97 repository tests, four deployment-helper tests, CloudFormation lint, packaged Lambda tests,
Moli browser purchase-flow tests, full website build and source lint. Live test-stack verification passed: concurrent idempotent ordering, private PDF
download, SES invoice receipt in the owner mailbox, real email-code browser login,
customer isolation and logout. Live stack readiness checks verify offer, origin/auth
boundaries, exact Lambda aliases and empty invoice/customer tables; no synthetic
invoices are issued in live. Payment reconciliation and activation
remain manual; the order portal does not grant bank account access.
