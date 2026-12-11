# Order service deployment

Account: `589434896614` (`AWS_PROFILE=dforsber`), region `eu-west-1`.

- Foundation: `isecure-website-orders-foundation` (CloudFormation).
- Test: `isecure-website-orders-test`, `https://orders-test-api.isecure.fi`.
- Planned live: `isecure-website-orders`, `https://orders-api.isecure.fi`.
- Website routes: `/tilaa/`, `/oma-tilaus/`; noindex, no analytics or sitemap entries.
- Public promotion is gated by `src/data/order-service.json`; initial release uses
  the test stack without marketing CTAs while real browser/email verification runs.
- Shared origin: `https://www.isecure.fi`; email codes with durable abuse limits.
- Turnstile removed by owner instruction; no Cloudflare requests in the checkout.
- Sender `orders@isecure.fi`; replies `support@isecure.fi`.
- Current test recipient allowlist: owner mailbox only.
- Alarms: existing `cw-alarms-topic` and its Lambda subscriber.

Source and exact S3 artifact versions are retained by CloudFormation. Local ZIP hashes
are in `.order-service-build/manifest.json`; per-environment parameter snapshots are
ignored local deployment outputs. No credentials or OTPs belong in this document.

Local verification: 97 repository tests, CloudFormation lint, packaged Lambda tests,
Moli browser purchase-flow tests, full website build and source lint. Live verification
will be recorded here before checkout promotion. Payment reconciliation and activation
remain manual; the order portal does not grant bank account access.
