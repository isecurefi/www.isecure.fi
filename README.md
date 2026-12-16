# ISECure.fi website

The public ISECure website and developer documentation, built as a static Astro
site and published through Amazon S3 and CloudFront.

## Product-content authority

The sibling `bankfiles-platform` repository owns the target product strategy, dated competitive
evidence, public-launch design, implementation tasks, conformance, and support status. In a shared
workspace, start with:

- `../bankfiles-platform/docs/reports/isecure-financial-action-control-plane.html`;
- `../bankfiles-platform/docs/reports/competitive-landscape.html`;
- `../bankfiles-platform/docs/public-website-product-launch-design.md`; and
- the `WEBCLAIM-*`, `WEBSITE-*`, `WEBPUBLISH-*`, and `WEBGROWTH-*` outcomes in
  `../bankfiles-platform/TASKS.md`.

This repository implements the approved multilingual Astro presentation. It does not independently
define product categories, competitor conclusions, availability, qualification, or regulatory
claims. Existing WebServices pages remain the sold-product path until an exact reviewed task admits
a new product route or homepage promotion.

## What is in this repository

- Finnish marketing pages at `/`, English pages at `/en/`, and Swedish pages at
  `/se/`.
- ISO 20022 and Finnish bank-connectivity guides.
- The WS Channel API reference at `/wsapi_v2/`.
- The machine-readable OpenAPI 2.0 document at `/wsapi_v2.json`.
- CloudFront canonical redirects and scripts for the remaining legacy EC2/ALB
  routes.

The site is statically generated; it is not a client-side SPA. Directory index
aliases are uploaded separately so routes ending in `/` work with the S3 REST
origin.

## Local development

Requirements:

- Node.js 22.12 or newer
- Corepack with Yarn 4.6.0

```sh
corepack enable
corepack yarn install
corepack yarn dev
```

Open `http://localhost:4321/` for the website or
`http://localhost:4321/wsapi_v2/` for the API documentation.

Useful commands:

| Command                           | Purpose                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| `corepack yarn dev`               | Validate the bundled OpenAPI document and run Astro locally                              |
| `corepack yarn build`             | Validate the OpenAPI document and create the static site in `dist/`                      |
| `corepack yarn preview`           | Serve the completed static build locally                                                 |
| `corepack yarn lint`              | Lint Astro, JavaScript, and TypeScript source files                                      |
| `corepack yarn api:validate`      | Check the OpenAPI contract, security schemes, operations, responses, and source metadata |
| `corepack yarn api:sync`          | Explicitly update the bundled API specification from its authoritative repository        |
| `corepack yarn verify:production` | Check production pages, redirects, headers, protected paths, and API documentation       |
| `corepack yarn growth:report`     | Compare the latest complete 28-day GSC and GA4 windows and write an ignored local report |
| `corepack yarn gsc:reconcile`     | Read sitemap and selected URL indexing state without changing Search Console             |
| `corepack yarn publish:plan`      | Show the committed release and current CloudFront predecessor without changing AWS       |
| `corepack yarn publish:rollback`  | Restore the predecessor recorded for the active immutable release                        |

Normal development and production builds do not access the network. The
OpenAPI sync is intentionally separate so a build is deterministic and remains
possible if GitHub is unavailable.

## API documentation workflow

The authoritative specification is maintained in
[`isecurefi/wsapi-v2`](https://github.com/isecurefi/wsapi-v2). This repository
keeps a versioned mirror in `src/data/wsapi_v2.json`, together with the exact
upstream commit in `src/data/wsapi_v2.source.json`.

To publish an upstream API change:

```sh
corepack yarn api:sync
corepack yarn api:validate
corepack yarn build
```

Review and commit both data files. Do not fetch a floating specification during
`dev`, `build`, or deployment.

The documentation experience is implemented in
`src/pages/wsapi_v2/index.astro`. It provides:

- a pinned, locally bundled Scalar API Reference renderer under the MIT
  license, without a CDN or Redoc/Redocly dependency;
- a responsive reference layout with search and navigation on the left,
  operation documentation in the center, and generated HTTP plus official
  TypeScript SDK examples on the right;
- all 26 operations, grouped workflows, TypeScript SDK samples, and a dedicated
  schema section in the navigation;
- preserved mappings for links into both previous documentation renderers;
- a downloadable raw specification;
- read-only browsing: API client, test-request, agent, MCP, persistence,
  telemetry, and developer-tool controls are disabled, and no request proxy is
  configured;
- system fonts and renderer-native spacing, without remote font requests or a
  custom site header, environment strip, or footer around the reference;
- user-selectable light and dark themes, with distinct sidebar and content
  surfaces in both modes.

The renderer is pinned in `package.json`. Keep it self-hosted, MIT-licensed, and
free of Redoc/Redocly packages. Preserve the left navigation and right example
column when changing its theme or upgrading it, and do not add a separate top
bar around the reference. The published specification adds presentation-only
tag descriptions, navigation groups, and official TypeScript SDK samples so
every operation and schema remains reachable from the left menu.

The local published specification overrides the obsolete Terms URL and
sanitizes legacy credential and personal-data examples. The mirrored upstream
file remains unchanged so source drift stays visible and reviewable.

## Quality checks

Before committing or deploying, run:

```sh
corepack yarn lint
corepack yarn build
corepack yarn npm audit --all --recursive
```

Also inspect the built sitemap, check internal links, and test the API reference
at desktop and mobile widths. Production verification should run only after the
CloudFront deployment and legacy redirect migration are complete.

## Growth measurement

The site loads Google Analytics automatically on the canonical `www.isecure.fi` hostname. It does
not load analytics on localhost, raw CloudFront hostnames, or other preview hosts. Events contain
stable product, surface, language, and path identifiers only. Form values, query strings, customer
identifiers, bank data, and task IDs must never be analytics parameters. `generate_lead` is emitted
only after successful form delivery. `select_content` measures the documented product, access, and
developer resource links.

The tag blocks automatic user-provided-data detection with a Google tag policy before loading
Google's script, clears `user_data`, and denies advertising storage, advertising user data, and
ad personalization. Keep that policy even when automatic collection is disabled in the account:
account configuration must not cause the website to scan contact details or submitted values.
Automatic analytics remains enabled without a consent prompt under the current site policy.

For the read-only monthly report, configure `.env` from `.env.example`:

- grant the service account Search Console access;
- grant the same account **Analytics Viewer** access to the ISECure GA4 property; and
- set `GA4_PROPERTY_ID` to the numeric property ID, not the public `G-` measurement ID.

Then run:

```sh
corepack yarn growth:report
corepack yarn gsc:reconcile
corepack yarn verify:production
```

The first command compares two adjacent 28-day windows behind a three-day reporting delay, so fresh
Search Console data is not mistaken for a decline, and writes `.growth-data/latest.{json,md}`. Both
`.growth-data/` and raw `.gsc-data/` are ignored because search queries are review data, not website
content. The report covers organic clicks, impressions, CTR, position, low-CTR and
striking-distance queries, legacy results, GA4 sessions/page views, product or resource
selections, successful contacts, and session-to-contact conversion. Missing GA4 access is reported
as unavailable, never as zero.

Search reporting separates **marketing** (`www.isecure.fi`, excluding the Sympatia path) from
**Sympatia** (`/registers/sympatia` and its descendants on the apex or `www` hostname).
Both comparison windows and the marketing keyword opportunities use the same API page filters.
Sympatia results do not trigger legacy redirect/removal recommendations. The separate legacy
review still examines domain-wide query/page rows for other legacy URLs and protected paths.
Whole-domain totals remain context only: page-filtered metrics and property totals are not
additive, and other apex paths/subdomains are not included in either named segment. GA4 remains
restricted to `www.isecure.fi`. The JSON report uses schema version 2 with
`search.marketing`, `search.sympatia`, and `search.domain`, each containing `current` and `prior`
metrics and Google's returned aggregation type. Compare like segments within the new report;
older reports' `search.current` and `search.prior` were whole-domain totals. `yarn gsc` remains a
raw domain-wide diagnostic pull.

For marketing reviews in Google's consoles, use the existing
[www Search Console property](https://search.google.com/search-console/performance/search-analytics?resource_id=https%3A%2F%2Fwww.isecure.fi%2F).
The domain property remains the sitemap-submission and operational-monitoring property.
The saved GA4 [Pages and screens](https://analytics.google.com/analytics/web/#/a18425424p282066512/reports/explorer?r=16288957019)
and [Traffic acquisition](https://analytics.google.com/analytics/web/#/a18425424p282066512/reports/explorer?r=16288947937)
reports were verified on 6 November 2026 with `Hostname exactly matches www.isecure.fi`.
These report filters exclude apex-hosted Sympatia traffic without deleting historical data or
changing collection. They are report-specific, not a property-wide exclusion for every GA4 view.

GA collection changed to explicit consent on 21 August 2026 and back to automatic collection on
28 August 2026. These dates describe the intended collection policy. An audit on 5 September 2026
found that the shared tag wrapper queued arrays instead of Google's required `arguments` objects:
the live tag loaded but did not send page views. GA4 recorded no page views from 24 August through
4 September, so the automatic-collection period is not a valid baseline. Record the actual repair
deployment on 5 September 2026 after verifying collection; 6 September is the first complete day
for the new baseline. The growth report filters GA4 data to `www.isecure.fi` so historical apex and
preview traffic is excluded. Compare only windows fully after the repair. With
the three-day reporting delay, two complete adjacent 28-day windows are required for comparison.

When checking analytics, verify a real browser `page_view` request to Google's collection endpoint
with the expected measurement ID. A loaded script or the `isecure-analytics` HTML marker alone does
not prove collection. Keep the wrapper's `arguments` object: replacing it with a rest-parameter array
silently breaks Google's command protocol. `scripts/analytics.test.mjs` covers this regression.

Use `corepack yarn analytics:configure` to inspect the account changes needed for lead key events,
custom dimensions, email redaction, and limiting automatic measurement to events without arbitrary
link URLs or search/form parameters. Append `--apply` to apply the plan with an Analytics Editor
service account. Existing settings are saved to `.growth-data/analytics-settings-plan.json` first.
The account's user-provided-data switch is read-only in the Admin API and must be disabled in
Google tag settings; the website's detection policy also enforces this boundary locally.

On 6 November 2026, `generate_lead` was marked as a GA4 key event with once-per-event
counting. It represents a contact request accepted by the delivery service, not a qualified
sales prospect. Historical submissions remain event counts; key-event reporting is not backfilled.
The event-scoped dimensions `source_surface` (Website link location), `form_name` (Website form),
and `lead_type` (Website lead type) were registered. Use Website link location with
`eventName = select_content`, and Website form/Website lead type with `eventName = generate_lead`.
Keep the marketing hostname filter on these breakdowns. Allow 24–48 hours for new dimension
values to populate; older `(not set)` values do not establish that tracking has failed.

`growth:report` includes these three breakdowns for both comparison windows, using the same
`www.isecure.fi` hostname filter as the aggregate GA4 metrics. JSON schema version 2 gains additive
`analytics.current.breakdowns` and `analytics.prior.breakdowns` fields with `sourceSurface`,
`formName`, and `leadType` entries. Each entry records its availability; available entries include
the queried date range, full/partial coverage, event-count rows, and Google's thresholding/aggregation
flags. The first complete day is 7 November 2026. Earlier windows are marked `historical-unavailable`,
and overlapping windows query only dates from that day onward. Full-period totals remain unchanged;
partial breakdowns must not be treated as a reconciliation of those totals or compared as equal
periods. Form and lead type are two views of the same submissions and must not be added together.

The Markdown report shows up to ten named values per breakdown plus `(not set)` counts; all
paginated rows remain in JSON. Unknown values, empty API results, and failed queries are labelled
separately, and an unavailable breakdown does not discard the aggregate metrics or other breakdowns.
With the three-day reporting delay, the first eligible breakdown day enters the report on
10 November. No events or submitted form values are created or changed by this read-only report.

The same review enabled email redaction, disabled the property's user-provided data collection
and automatic-detection switches, and disabled the Google tag's user-provided-data capability.
Automatic outbound clicks, site search,
history-change page views, form interactions, and file downloads are disabled. Ordinary page-load
views, scrolls, video engagement, and explicit website events remain enabled. Treat 7 November as
the first complete day with these settings; automatic event totals and key-event rates across this
change are not comparable. The existing session/page-view and explicit-event growth metrics keep
their definitions. Google's per-dimension ads-personalization exclusion supports user scope only;
these event dimensions rely on the site's existing advertising-signal and consent controls.

Stable public HTML, directory aliases, sitemap/robots files, and JSON resources revalidate on each
visit. Astro's content-hashed assets retain their one-year immutable cache. CloudFront invalidation
cannot evict HTML already stored under the old cache policy in a visitor's browser.

Review the report with the production/build checks, Search Console indexing state, current claim
evidence, and short buyer observations. A metric may justify investigation but never approves a
claim, homepage promotion, redirect, or retirement. Admit each concrete change as its own task in
`bankfiles-platform/TASKS.md`; compare the following complete period after the change rather than
crediting normal traffic noise.

## Production architecture

- `https://www.isecure.fi`: static S3 origin behind CloudFront
- `https://isecure.fi`: legacy Apache/PHP EC2 origin behind an Application Load
  Balancer
- `https://ws-api.isecure.fi/v2`: production WS Channel API
- `https://ws-api.test.isecure.fi/v2`: staging WS Channel API

API documentation belongs on `www`. The old apex documentation URLs must remain
recoverable until the replacement has been deployed and verified, after which
the ALB maintains one-to-one permanent redirects to CloudFront.

## Deployment

The existing AWS workflow publishes a clean committed build under the immutable
`s3://www2.isecure.fi/_releases/<git-revision>/` prefix, uploads directory-index aliases, and then
switches CloudFront distribution `E2OQLWDIQMPMBP` to that complete release. It records the previous
origin path before the switch, invalidates the cache, and verifies production against the exact
release manifest. A failed verification automatically restores and verifies the predecessor.

```sh
corepack yarn deploy
```

The deploy script refuses a dirty worktree, scans the static output for high-confidence secret
shapes, and never uses destructive S3 synchronization. Preview the intended switch with
`corepack yarn publish:plan`. Restore the recorded predecessor with
`corepack yarn publish:rollback`; use `--to <full-git-revision>` only for a release whose immutable
manifest already exists.

Missing paths are served by the built `404.html` with HTTP 404. Each release switch reasserts
that CloudFront error-response mapping, and `verify:production` checks it.

After the new API documentation is healthy on CloudFront, run
`scripts/legacy-redirects.sh` to reconcile the apex redirects and edge security
configuration. The script verifies the replacement before changing the ALB.

AWS and Google credentials belong in local profiles or the untracked `.env`
file. Never commit API keys, OAuth tokens, submitted lead data, or customer bank
files.

## Processing and Bank Simulator references

The public references at `/apis/processing/` and `/apis/bank-simulator/` use the
same self-hosted Scalar renderer as File Exchange. Each has an OpenAPI 3.0.3
export at `openapi.json` below its route. Processing follows the verified production release;
Bank Simulator retains its separate snapshot. Neither exposes the complete generated platform model. Both explain the
shared ISECure identity and link to the live File Exchange registration, login,
MFA and account-management operations. The separate Processing session and
product permissions remain explicit.

`src/data/platform-api.source-metadata.json` pins the exact platform source
revision and original artifact digest. `platform-api.source.json` retains only
reviewed deployed operations, SDK input shapes and their schema dependencies.
Source examples and private infrastructure extensions are not imported. Numeric
representation extensions are retained. No build fetches a floating upstream
contract.

For the legacy combined test snapshot, the original import remains available for explicit
review of historical evidence. Do not use it to update Processing production or restore the retired
test deployment. The production command is shown below. Legacy command:

```sh
corepack yarn api:sync:products \
  --repository=/absolute/path/to/bankfiles-platform \
  --manifest=/absolute/path/to/processing-release-manifest.json \
  --gateway-export=/absolute/path/to/deployed-openapi.json
corepack yarn api:generate:products
corepack yarn prettier --write src/data/*.json
corepack yarn api:validate
```

The sync checks the manifest's source digest against the exact Git commit and
matches every published operation to the deployed gateway. Review the allowed
product operation counts, operation copy, SDK parity and schemas before accepting
a new release. The generator fails when a newly admitted operation lacks reviewed
wording. Host authentication, session and streaming details are maintained in
`scripts/platform-api-docs.mjs`; verify them against the same deployed host source
when updating. Identical generated `oneOf` error alternatives are deduplicated so
the published error schema can actually match a response.

Edit introductory guides under `src/content/api/`, then regenerate. Operation
samples use the official TypeScript SDK and can be checked against its installed
package with:

```sh
node scripts/check-api-sdk-samples.mjs /absolute/path/to/isecure-ts-client
```

This checks the distinct session, notification and product-operation samples,
plus the worked simulator workflow. Normal validation rejects generated drift,
missing references, unreviewed operations and loss of authentication requirements.
Processing uses the separately pinned `processing-api.source.json` and
`processing-api.source-metadata.json`. The existing `platform-api.source*` files continue to own
the Bank Simulator snapshot. The production sync never overwrites Simulator data.

For Processing, collect read-only evidence for the current CloudFormation release: its release
manifest and versioned gateway document, the stage's Gateway export with integrations, branded
base-path mapping, and live Lambda configuration. Build the private binding receipt from those
reads, including runtime/source/release identity, code hash, artifact keys/versions, stage and
verification date. Never put raw configurations, credentials or customer data in this repository.

```sh
corepack yarn api:sync:products --product=processing \
  --repository=/absolute/path/to/bankfiles-platform \
  --manifest=/private/evidence/release-manifest.json \
  --gateway-export=/private/evidence/gateway-export.json \
  --gateway-document=/private/evidence/release-gateway.json \
  --binding=/private/evidence/binding.json
corepack yarn api:generate:products
corepack yarn api:validate
```

The production guard checks the exact account, stage, branded mapping, source revision, runtime
hash, artifact versions and deployed route inventory. The current integration invokes `$LATEST`,
so provenance records the observed code hash rather than claiming an immutable Lambda version.
Recheck the deployment and code hash before publication. The source snapshot contains only the
28 deployed payment operations and reachable schemas; session schemas are reviewed against the
same host source. No event stream is added where none is deployed. The generator converts OpenAPI
3.1 schemas to 3.0.3 for Scalar without altering the request contract. Production uses
`https://processing-api.isecure.fi`; no DNS or service change is part of this publication.

The authoritative platform model stays in OpenAPI 3.1. The public publisher
converts its `const` constraints to equivalent one-value `enum` constraints for
OpenAPI 3.0.3 and preserves schema-reference annotations with `allOf`. It rejects
unreviewed 3.1-only constructs rather than silently dropping their meaning.
Public references omit AWS integrations; use the separately generated deployment
contract for API Gateway imports, which have additional AWS-specific limitations.

### PGP policy API documentation

The production and Test PGP guide at `/apis/pgp-policy/` reuses the standard Scalar
renderer. `yarn api:sync --ref=<wsapi-v2-commit>` updates it together with the main
V2 mirror. The normal validation/build verifies its exact local snapshot and rejects
regression to RC targeting or missing authorization/lock fields. Its schemas originate
from the upstream `pgp-policy-api.json`, generated from a recorded backend revision.
After building, compile all File Exchange and PGP samples against the released SDK:
`node scripts/check-file-exchange-sdk-samples.mjs /path/to/isecure-ts-client`.

## Odoo registration reporting

Run `corepack yarn odoo:report` with the existing GA4 Viewer configuration. The report counts first visits from Odoo Apps (`odoo_apps`) separately from tagged module links without an Apps referrer (`odoo_module`). A browser can count once per 30 days for each of referral, simulator signup and live signup. The report covers the last 30 complete days. A signup can follow an earlier reporting period's visit, so these totals do not represent a cohort conversion rate.

The optional return link is shown after successful authentication of a newly registered Admin. The landing page uses a local referral record and sends `sign_up` for live and `odoo_simulator_signup` for practice. The return is a browser signal, unsuitable for billing or proof of account ownership. Declined sharing, blocked analytics, switching browsers and clearing site data can all reduce the count. The setup guide, store and contact buttons emit `select_content`. A successful contact form is still a lead. The report uses GA4 event counts independently of key-event settings.
