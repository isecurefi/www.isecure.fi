# ISECure website agent guide

This repository builds the public marketing site and WS Channel API reference
at `https://www.isecure.fi`. It does **not** contain the operational PHP tools
served from `https://isecure.fi`.

Product direction and public claims are governed in the sibling `bankfiles-platform` repository.
Before changing product navigation, homepage positioning, module availability, integration claims,
or launch state, read its product north star, competitive landscape, public website product-launch
design, and applicable `WEBCLAIM-*`/`WEBSITE-*`/`WEBPUBLISH-*`/`WEBGROWTH-*` task. Reuse the approved
category, hero, and differentiator roles rather than inventing another slogan or taxonomy. This
repository owns presentation and publication implementation only; platform conformance and
compatibility own support status. A draft, generated contract, synthetic example, or competitor gap
is never a public availability or superiority claim.

## Project structure

- Astro static site with Finnish at `/`, English at `/en/`, and Swedish at
  `/se/`.
- Reusable page content belongs in `src/components/`; route wrappers belong in
  `src/pages/`.
- Keep Finnish, English and Swedish copy and page structure aligned in every
  change, including headings, hero text and removed sections. Update all existing
  translations together unless the owner explicitly requests a language-specific change.
- Every indexable translated page must have a self-canonical URL and reciprocal
  `fi`, `en`, `sv`, and `x-default` hreflang links.
- Use trailing-slash canonical URLs. The CloudFront viewer-request function in
  `scripts/cloudfront-redirects.js` normalizes extensionless and `index.html`
  variants.
- Avoid parallel pages for the same intent. Redirect retired slugs and remove
  them from Astro routes and the sitemap.

## API documentation is a protected contract

The canonical production API documentation is built in this repository:

- Human-readable reference: `https://www.isecure.fi/wsapi_v2/`
- OpenAPI document: `https://www.isecure.fi/wsapi_v2.json`
- Service-terms summary: `https://www.isecure.fi/ws-api-terms/`

The authoritative specification remains
`https://github.com/isecurefi/wsapi-v2`. `src/data/wsapi_v2.json` is a committed
mirror and `src/data/wsapi_v2.source.json` records its exact upstream commit.
Use `yarn api:sync` for an explicit update, then review and commit both files.
Normal `dev` and `build` commands validate the local copy and must not fetch a
floating specification from the network.

The published JSON and interactive reference sanitize legacy example
credentials and personal-data examples. Keep those publishing overrides when
syncing the upstream document; never expose plausible live secrets merely
because they appear in the source specification.

The human-readable reference uses the pinned, self-hosted
`@scalar/api-reference` package under the MIT license. Redoc and Redocly
packages are intentionally excluded. Its desktop information architecture must
retain searchable operation/schema navigation on the left, documentation in
the center, and request/response examples on the right. Do not add a custom top
bar, environment strip, site footer, marketing-led landing page, or card grid
around the renderer. Keep all operations, the Integrator tag, code samples, and
the dedicated Schemas group reachable from the left menu. Keep the light/dark
theme switch enabled and maintain visible separation between the sidebar and
content surfaces in both themes.

The TypeScript SDK at
`https://github.com/isecurefi/isecure-ts-client` is the preferred official
client. Link it from the introduction and keep a non-empty, SDK-native
TypeScript sample on every published operation. Do not substitute the retired
personal-repository URL or relabel generated JavaScript as TypeScript.

The documentation is reference-only: keep Scalar's API client, test-request,
agent, MCP, authentication persistence, telemetry, developer tools, and remote
fonts disabled, and do not configure a request proxy. Confirm the package and
its transitive dependency graph remain free of Redoc/Redocly code when
upgrading the renderer.

The previous apex paths are permanent compatibility URLs:

- `https://isecure.fi/wsapi_v2/index.html`
- `https://isecure.fi/wsapi_v2/`
- `https://isecure.fi/wsapi_v2.json`

They must redirect one-to-one to the matching `www` resources, preserving query
strings and browser fragments. Never redirect API documentation to the homepage
or a marketing alias. Keep the recoverable EC2 source until the CloudFront copy
and redirects have been stable and verified. Preserve mappings for old
operation and schema anchors when changing the documentation renderer.

The former marketing aliases `/ws-api/` and `/ws-channel/` (and their `en`/`se`
variants) are retired: the CloudFront function redirects them to the homepage
and `/web-services/`. Do not recreate them as routes and do not confuse them
with `/wsapi_v2/`.

## Legacy apex and sensitive paths

`https://isecure.fi` is served by an Apache/PHP EC2 origin behind an AWS
Application Load Balancer. `https://www.isecure.fi` is served by S3 and
CloudFront. Treat them as separate production surfaces.

- `/tiliote`, `/tiliote/**`, `/tilivuosi2011`, and `/tilivuosi2011/**` must
  remain inaccessible on the legacy apex and at the EC2 origin.
- `/ws-kanava.php` and `/ws-kanava.html` redirect to the matching Web Services
  marketing page. The apex `/wsapi_v2/**` and `/wsapi_v2.json` paths redirect to
  the corresponding CloudFront documentation resources.
- Operational applications such as `/registers/sympatia/**` must not be
  redirected or removed without an explicit migration decision.
- Reconcile legacy redirects with `scripts/legacy-redirects.sh`; keep the
  checked-in CloudFront function and deployed function synchronized.

## Analytics and lead handling

- GA4 property tag: `G-BJ6B7H7K8E`.
- Google Ads is not in use. Do not restore the retired `AW-1025469048`
  destination without an explicit advertising decision.
- Load `gtag.js` once and use the shared `dataLayer` for analytics events.
- Fire `generate_lead` only after the lead-delivery request succeeds.
- Contact and early-access forms use the shared lead-delivery utility. Do not
  log or expose submitted personal data.
- Cloudflare Turnstile must not be implemented as a client-only check. Route
  form submissions through a server endpoint that validates the token with
  Siteverify before publishing to SNS, and keep the Turnstile secret out of the
  static bundle.

## Search Console

- The canonical sitemap submission is
  `https://www.isecure.fi/sitemap-index.xml` for the `sc-domain:isecure.fi`
  property.
- Use `yarn gsc` for read-only search-performance pulls.
- Use `yarn gsc:reconcile` to preview sitemap and URL-index status, and append
  `--apply` only when deliberately removing the retired sitemap submissions and
  resubmitting the canonical sitemap.
- The URL Inspection API cannot request indexing for ordinary pages. Submit the
  sitemap and use Search Console's manual request only when necessary.

## Validation

The local Bank Simulator purchase prototype is documented in
`scripts/order-preview/README.md` and starts with `yarn review:orders`. It is
opt-in, loopback-only, and Vite serve-only. Keep simulated checkout CTAs behind both
the dev-mode and explicit preview flag; never publish mocked checkout,
invoices, OTP delivery or payment/activation evidence. Keep internal review,
approval controls and debug mailboxes off the customer page and its API.
Its state is separate from the real sales dashboard. Payment confirmation,
invoice credit, simulator activation and File Exchange purchases remain
distinct facts, and email order login never grants bank/tenant authority.
The checkout must reuse `Layout`, `PageHero`, `Section`, `Card`, `Button` and
the website theme/form controls, including light/dark mode. Do not fork a
standalone HTML theme. Invoice previews use the actual ISECure logo and the
Fennoa-verified seller/Nordea details in `scripts/order-preview/invoice.mjs`;
keep them in a separate `ESI-` numbering series until real issuance is wired.
PDF, on-screen payment details and QR must use the same issue-time snapshot.
Never copy exported customer invoices or customer data into public assets.

Use the repository's Yarn version through Corepack and Node 22.12 or newer.

```sh
corepack yarn lint
corepack yarn build
corepack yarn verify:production
```

Before publishing, also verify:

- no broken internal links;
- one title, description, canonical, and H1 per indexable page;
- reciprocal hreflang links;
- no retired routes in the sitemap;
- `www` `/wsapi_v2/`, `/wsapi_v2.json`, and `/ws-api-terms/` return HTTP 200;
- the OpenAPI document passes `yarn api:validate`, has the expected JSON MIME
  type, and is sourced from a recorded upstream commit;
- apex `/wsapi_v2/index.html`, `/wsapi_v2/`, and `/wsapi_v2.json` return
  one-to-one HTTP 301 redirects to `www`, preserving query strings;
- the API reference remains keyboard searchable, responsive, and usable
  without browser-executed production requests;
- sensitive legacy paths return HTTP 403 at the apex and no successful response
  from a direct-origin request;
- legacy and canonical redirects preserve query strings.

## Publishing

Production uses the existing S3/CloudFront workflow, not OpenAI Sites:

- S3 bucket: `s3://www2.isecure.fi/`
- CloudFront distribution: `E2OQLWDIQMPMBP`
- Viewer-request function: `isecure-legacy-redirects`
- CloudFront requires TLS 1.2 (`TLSv1.2_2021`) and advertises HTTP/2 and HTTP/3.
- The legacy apex ALB HTTPS listener uses
  `ELBSecurityPolicy-TLS13-1-2-Res-2021-06`; do not weaken it when changing
  legacy routing.

Before publication, fetch the current remote branch and inspect the active website release. The
candidate must include that deployed revision in its Git ancestry; the publisher rejects stale or
divergent history. Merge newer changes and preserve unrelated local work before building.

Build from a clean commit and use `yarn deploy`; it uploads one immutable revision prefix, records
the predecessor, switches the CloudFront origin path, invalidates caches, verifies the exact release
manifest, and automatically restores the predecessor on failure. Use `yarn publish:plan` for the
read-only preflight and `yarn publish:rollback` to restore the recorded predecessor. Do not bypass
this release switch with a direct live-root upload. Verify the new API documentation on `www` before running
`scripts/legacy-redirects.sh`; that script must refuse the ALB migration if the
replacement is unhealthy. Do not use destructive S3 synchronization. Preserve
the recoverable legacy documentation files, unrelated EC2 content, and existing
user changes.

## Additional public API references

Processing and Bank Simulator have separate customer references at
`/apis/processing/` and `/apis/bank-simulator/`, each with an `openapi.json`
export in OpenAPI 3.0.3. Reuse `ApiReferenceScript.astro` and `ApiDocsLayout.astro`
for all three references. Keep the existing File Exchange contract and legacy
anchors compatible.

Processing uses a separately pinned production source in `processing-api.source.json` and
`processing-api.source-metadata.json`. The Bank Simulator retains its separate historical source;
never overwrite one product's snapshot when updating the other. Processing test was retired on
2026-10-17. Use `https://processing-api.isecure.fi`, never an AWS internal URL or the retired test
endpoint, for current Processing guidance. Keep the independent Simulator service separate.

Use the exact-release sync documented in README.md. It verifies the branded API mapping, deployed
route set, CloudFormation release, stored gateway artifact and live Lambda code hash against the
recorded source revision. Never publish future platform operations as available. Normal builds
remain offline and reject source/spec drift. Registration and account management link to File
Exchange; the Processing session and operation permissions remain separate. A docs update never
changes API deployment, DNS or tenant access.

The user authorized public product discovery on the homepage: the primary
navigation uses Products instead of Home, and the concise overview reuses public
catalog records. Draft/unlisted products remain excluded. This promotion does not
change product maturity or grant access.

## PGP authorization reference

`/apis/pgp-policy/` and its `openapi.json` provide a focused production/Test
guide. The same PGP operations belong in the main V2 reference: production
promotion was independently verified on 26 November 2026 against deployment
`i7hvpf` and the 25 November release evidence. SDK 6.1.0 needs no separate activation. The reusable reference component and
reference-only security settings apply unchanged. `yarn api:sync --ref=<commit>`
synchronizes both File Exchange and the PGP companion from the same exact
`wsapi-v2` revision; normal builds remain offline and validate the companion digest.
The upstream companion is generated from pinned backend config/template/render
sources and records provenance. Update schemas there, not in a website-only copy.

When SDK methods or policy semantics change, compile the built public samples with
`node scripts/check-file-exchange-sdk-samples.mjs /path/to/released-sdk`, verify
live route/stage availability read-only, and review named signers versus N, omission
versus clearing, revision conflicts, initialization consent and irreversible locking.
Keep opaque action credentials and fresh codes out of samples/logs except synthetic
placeholders. PGP policy belongs to an account and bank; SDK publication never
implies V2 promotion. Use public environment names and branded URLs.

## Order backend

The Node.js order backend and CloudFormation templates are documented in
`scripts/order-service/README.md` and `infrastructure/order-service.json`.
Run `yarn test:order-service`, `yarn test:orders`, `yarn build:orders` and local
CloudFormation lint when changing it. Keep browser pricing untrusted, invoice
snapshots immutable, sequence/order/outbox writes atomic, and purchaser access
separate from billing contacts and bank tenants. Never treat an SES acknowledgement,
QR scan or browser action as payment or activation. Preserve the durable hold for
ambiguous email delivery; do not blindly retry it or allocate a replacement invoice.
Keep test mode and recipient allowlisting as defaults. Public UI wiring, accounting,
payment reconciliation and simulator activation require their own verified release.

The owner authorised AWS deployment in account 589434896614, eu-west-1, and website
checkout wiring. `/tilaa/` and `/oma-tilaus/` share `OrderPage` with the local preview.
Only the preview uses simulated state. Public checkout promotion is controlled by
`src/data/order-service.json`; enable it only against the verified live stack. Keep
these transactional pages noindex, outside sitemaps and free of analytics/PII tracking.
The test stack has separate invoices, customer records and auth secrets. Never copy
test invoices into live. Use the existing CloudWatch alarm receiver and send an
internal invoice copy for manual accounting and activation follow-up.

Owner decision (2026-12-11): the order portal does not use Turnstile. Preserve its
atomic email/IP limits, 60-second cooldown and global send budget instead. The
existing contact-form guidance is separate. Publish immutable Lambda versions and
route API/queue/stream calls through the current alias; retain rollback versions.

Owner decision (2026-12-11): omit the Bank Simulator Beta marketing badge using
`showStageBadge: false` in the product registry. Keep its test-only access and
synthetic-data limitations visible; this wording change does not qualify additional
capabilities or promote the separate simulator control API.

## Maventa and MobilePay provider setup

Production V2 exposes these account-owned credential connections. Keep them distinct
from bank certificate enrollment in navigation, examples and onboarding. Recommend
PUT `/providers/{provider}/connection`; document `/certs/{provider}` only as legacy
compatibility with a JSON-string Code, never a bank activation PIN. ISECure does not
create partner credentials or provide shared provider keys. Provider entitlement,
account-owned credentials and source scope are separate requirements. Maventa exposes
received-invoice details JSON; MobilePay exposes funds/fees reports, not payment
initiation. MobilePay uses real production reporting even through the test API.
Keep the supported-services scope and all FI/EN/SE homepage wording aligned.
