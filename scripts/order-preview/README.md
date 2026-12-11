# Local Bank Simulator order review

Run from the website repository with Node 22.12+:

```sh
corepack yarn review:orders
```

Open **http://127.0.0.1:4321/__review/orders/**. The Finnish homepage,
simulator page and camt.053/camt.054/pain.002 guides also show the local offer.
Those CTAs and this service are absent from production builds, including when
the preview environment flag is accidentally set during a build.
After changing server/model code, restart with `yarn astro dev stop` followed
by `yarn review:orders`; static preview assets refresh on page reload.

## Customer preview

The page contains only **Tilaa** and **Oma tilaus**. After ordering, the customer
lands on their scoped order-status page. A private order link or email-code
login is the intended return path. Email delivery remains simulated locally;
there is no customer-facing mailbox, admin panel, approval control or debug
endpoint. Invoice approval, synthetic payments and activation are exercised
directly through the model in automated tests, not through the customer page.

The 150 € / three-month offer, period beginning at activation and no automatic
renewal remain proposals for review. Invoices use the actual ISECure logo and
Fennoa-verified seller/account details with a separate `ESI-` preview series.
No orders are sent or posted to accounting. All data remains local and separate
from real sales records.

## Architecture and boundaries

- `model.mjs`: validation, idempotency, events, transitions, period calculation,
  local atomic JSON persistence and transient OTP/session state.
- `server.mjs`: opt-in Vite **serve-only** middleware. Loopback host/origin
  checks, JSON/body limits, no-store, no-referrer, CSP, scoped status/PDF access.
- `invoice.mjs`: verified issuer profile, invoice snapshots, exact-cent totals,
  Finnish IBAN/reference validation and Helsinki-local invoice dates.
- `documents.mjs`: logo-bearing A4 PDF, VAT breakdown and Finnish payment QR.
  Long buyer details continue onto a second page; unsupported glyphs fail
  descriptively instead of silently changing a name.
- `src/dev/OrderPreview.astro`: injected **only** in opted-in development; uses
  the real `Layout`, `PageHero`, `Section`, `Card` and `Button` components.
  Shared theme tokens and Bootstrap form controls follow light/dark selection.
- `app.js`: local interaction; dynamic controls use the same shared card/button
  styles as the Astro components. `src/styles/order-preview.css` adds layout
  rules without defining another palette or typography system.
- `OrderPreviewOffer.astro`: shared dev-only website CTA.

Orders/events and simulated invoice-email content persist in ignored
`.order-preview/store.json` (private filesystem permissions). OTP codes and
login sessions are memory-only and vanish on restart. The local mailbox holds
capability links as an email transport would; treat the local file as private.
No credentials are read from `.env`. Use synthetic contacts only.

The local preview is not a deployable commerce backend. Production still needs
invoice numbering/delivery/accounting, email-code delivery, abuse controls,
company authorization, bank evidence, controlled activation, and operational
ownership. Internal approval work belongs in separately authenticated tooling.

```sh
corepack yarn test:orders
corepack yarn lint
corepack yarn build
```

Tests cover idempotency, payment/credit gating, cross-order access, OTP
expiry/replay/attempt limits, storage reload, calendar-month boundaries, PDFs,
HTTP protections and the serve-only implementation boundary. Browser review
should cover order → invoice → activation, wrong payment details, email login,
mobile layout and localhost-only network traffic.

## Review evidence — 11 December 2026

The internal panel and its read/write HTTP endpoints have been removed.
Only the customer tabs and scoped order/portal endpoints remain.

- All 72 website tests passed (including 16 focused order-flow tests); lint and
  formatting checks passed. Built with the preview flag deliberately enabled:
  no checkout links, pages or service were emitted into the production site.
- Before removal of the internal panel, Moli exercised guest ordering, invoice approval, wrong amount
  rejection, matching payment, activation, first test, separate production
  order, QR rendering and one-time email login. Clearly named synthetic
  completed orders remain only in the private local store.
- Visual review covered desktop checkout, invoice/QR and reviewer views, plus
  a 390px viewport without horizontal overflow. Added the price before the
  form on small screens. Corrected onboarding documentation to File Exchange,
  preserving the distinction from the separate simulator management API.
- Reviewed state/evidence semantics, local access/isolation, and buyer clarity.
  Real email, banking, entitlement and commercial records were untouched.

## Invoice provenance and publication boundary

Seller/address/VAT ID, Nordea account, BIC, payment terms, and the 3 × 50 €
simulator line were checked against the supplied Fennoa exports. No customer
invoice PDFs or exported customer records were copied into the website.
The invoice uses the existing website logo asset.

The PDF contains invoice number/date, seller/buyer identity and address,
service description, quantity/unit price, VAT basis/rate/amount, total,
payment terms, due date, account and reference. Content was checked against
[Verohallinto's invoice guidance](https://www.vero.fi/syventavat-vero-ohjeet/ohje-hakusivu/48090/laskutusvaatimukset-arvonlisaverotuksessa3/).
QR fields follow the Finnish [Finanssiala profile, §8](https://www.finanssiala.fi/wp-content/uploads/2021/03/QR_koodin_kaytto_tilisiirtolomakkeella.pdf):
BCD/001, UTF-8, BIC, beneficiary, IBAN, exact amount, structured domestic
reference and due date. Printed and encoded payment values share one snapshot.
Bank-app interoperability still needs qualification before publication.

These are complete invoice **previews**, not issued/accounted invoices. The
real account is intentional; orders, credit approvals and payment confirmations
remain simulated. Actual invoice numbering, delivery and accounting integration
are required before issuing invoices to real customers. The original invoice
snapshot is retained even after a simulated payment or an order-field change.

The separately implemented AWS backend is in `../order-service/README.md` with
CloudFormation at `../../infrastructure/order-service.json`. The local preview
continues to use its isolated simulated store; it does not call AWS or send mail.
