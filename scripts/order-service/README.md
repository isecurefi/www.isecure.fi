# Order and invoice backend

AWS deployment and website wiring are tracked in `DEPLOYMENT.md`.
The isolated customer preview runs with `yarn review:orders`. The public checkout
uses the live AWS stack; test invoices and owner-only test email delivery use a
separate stack and `/oma-tilaus/test/`. Tests never issue live invoices.

## Architecture

```text
Website (existing theme/components; verified live API)
    │ HTTPS + rate limits + verified email session
    ▼
API Gateway HTTP API ── API Lambda (Node.js 26, arm64)
                         │ one DynamoDB transaction
                         ▼
              customer + order + invoice snapshot + job + sequence
                         │ DynamoDB Streams
                         ▼
                    relay Lambda ── SQS ── invoice worker Lambda
                                                ├─ branded PDF → private S3
                                                └─ PDF attachment + stable order-page link → SES

Signed-in buyer → GET /orders/{id}/invoice → five-minute S3 download URL
```

Three small handlers keep permissions and failure recovery separate. The relay
closes the gap where a database write succeeds but enqueueing fails. A customer
order, invoice number, payment reference and delivery job are committed atomically.
Customer data and immutable billing details live in DynamoDB; PDFs live in private,
versioned S3. Email login is **not** a banking login or a simulator entitlement.

The runtime is `nodejs26.x`, the newest supported Node.js Lambda runtime checked
against [AWS documentation](https://docs.aws.amazon.com/lambda/latest/dg/lambda-nodejs.html).
AWS SDK dependencies are pinned and bundled; we do not depend on Lambda's built-in
SDK version. The build includes the same ISECure logo and PDF renderer as the local
website prototype. PDF, QR, invoice number, reference and amounts share one stored
snapshot. The verified invoice bank account is FI31 1020 3000 1378 42.

## Local verification and packages

Use Node.js 26 (local verification used **26.15.0**):

```sh
corepack yarn test:order-service
corepack yarn test:orders
corepack yarn lint
corepack yarn build:orders
corepack yarn test:order-packages
uvx --from cfn-lint cfn-lint infrastructure/order-service.json
corepack yarn build
```

`build:orders` writes `.order-service-build/{api,relay,worker}.zip` and a release
manifest. No AWS calls are made. Tests use an atomic in-memory database port and
recording AWS clients plus an isolated AWS protocol stub for the extracted ZIPs; they cover concurrency, replay, isolation, snapshots,
failures and SDK request construction. They do **not** prove deployed IAM, SES,
DNS or actual AWS delivery. A test-stack smoke test remains mandatory.

## HTTP contract

All calls send the exact configured `Origin`. JSON POSTs require
`Content-Type: application/json`. Use `credentials: "include"` in fetch.

| Method/path                | Request / result                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/offer`               | Current price, offer version, terms version and test/live mode.                                                                         |
| POST `/auth/code`          | `{email}` → `{challenge, retryAfter}`. One code per 60 seconds.                                                                         |
| POST `/auth/login`         | `{challenge, code}` → HttpOnly/Secure/SameSite=Strict cookie, 30 min.                                                                   |
| POST `/auth/logout`        | Revokes session in DynamoDB and clears cookie.                                                                                          |
| POST `/orders`             | Verified purchaser, customer/billing fields, `terms: true`, current `offerVersion` and `termsVersion`; unique `Idempotency-Key` header. |
| GET `/orders`              | Purchaser's orders. GSI list may lag briefly; GET by returned order ID is strongly consistent.                                          |
| GET `/orders/{id}`         | Purchaser-owned order and immutable invoice details.                                                                                    |
| GET `/orders/{id}/invoice` | `{url, expiresIn: 300}` once PDF is available.                                                                                          |

Order fields: `company`, Finnish `businessId`, contact `name`, `address`,
`billing: "email"`, optional `billingEmail`, optional `accountEmail`, optional
allowlisted `source`. Email ownership comes from the authenticated session,
not the submitted body. Billing contacts receive the invoice but **do not** gain
portal access. The production backend rejects e-invoicing until an actual delivery
integration exists. Unsupported invoice font characters are rejected before issuance.

There are no public approval, payment, activation, reviewer or debug endpoints.
The frontend must show order details and a clear final purchase confirmation before
POSTing; login alone never creates an order. Keep the current customer UI components.

## CloudFormation and deployment order

Template: `infrastructure/order-service.json` (plain CloudFormation, no SAM transform).

1. Review the commercial terms, service period, VAT, dedicated invoice number series
   and a payment-reference range unique across all live invoicing systems (`ReferencePrefix`), plus the accounting workflow. Current offer is Bank Simulator: 3 × €50 + 25.5% VAT,
   total €188.25. It does not include the separate simulator-management API.
2. Provision/verify the prerequisites: versioned private artifact bucket, regional
   SES identity with DKIM/SPF/DMARC and required SES sending access; regional ACM certificate;
   Route53 zone. Domain verification and DNS ownership cannot be invented by the stack.
3. Build the three ZIPs. Upload to immutable release keys in the artifact bucket;
   record SHA-256 and **S3 VersionId** for every package. Supply those exact keys and
   versions as the template's `Api*`, `Worker*`, `Relay*` parameters.
4. Create a test stack with `Mode=test`, `InvoicePrefix=TEST-WEB-2026`, and an explicit
   comma-separated `TestRecipients` allowlist. Empty allowlist prevents all delivery.
   Use synthetic buyers. Both purchaser and any billing address must be allowlisted.
5. Set `WebOrigin` to the exact HTTPS website origin (no trailing slash), `PortalUrl`
   to the real order-page URL, and `ApiDomainName` to a **same-site** hostname, e.g.
   `orders-api.isecure.fi` for `https://www.isecure.fi`. The template provisions the API
   domain/mapping and Route53 alias using `ApiCertificateArn` and `HostedZoneId`.
   The raw execute-api hostname is for diagnostics, not the browser cookie flow.
6. Configure `SenderEmail`, monitored `ReplyEmail`, `SesIdentityArn`,
   `TermsVersion`. The `AlarmTopicArn` parameter reuses the existing CloudWatch alarm receiver. Verify its subscription before release.
7. On the test stack verify email code delivery, login/logout, cross-account denial,
   duplicate submission, invoice attachment and download, link expiry, SQS retries,
   dead-letter alarms, and a synthetic SES bounce. Never pay the synthetic invoice.
8. Wire the existing website customer UI to the tested API, including rate-limit feedback,
   login before checkout, final purchase confirmation and useful errors. Publish only
   through the existing website release process after approval.
9. Only after accounting and delivery are accepted, provision live with `Mode=live`
   and dedicated accounting-approved `InvoicePrefix` and `ReferencePrefix` values. Test data must not be copied
   into live. The global sequence never resets when the display prefix changes.

CloudFormation creates IAM roles (`CAPABILITY_IAM`), DynamoDB/PITR, private versioned
S3, encrypted SQS/DLQs, an authentication secret, API/domain/DNS, Lambdas, log groups,
SES configuration/event destinations and CloudWatch alarms. Test mode is not a mail
mock: an explicitly deployed test stack can send to its allowlist through SES.

## Operations, failure recovery and boundaries

- **Invoice retries:** the same submission key/body returns the original order. A
  different body with that key is rejected. S3 conditional creation reuses original
  PDF bytes. Never delete/recreate an invoice to retry email delivery.
- **Email status:** `sent` means SES accepted it, not that it reached the inbox.
  Bounces, complaints, rejects and delays reach `SesFeedbackQueue` and an alarm.
  Investigate within 14 days (queue retention). Correlate SES message IDs with job
  `messageId`; correct address/delivery problems before an authorised resend.
- **Uncertain sends:** a worker records `sending` before calling SES. A send or final
  persistence timeout leaves `needs_review`/`sending`. Automatic retry stops to avoid
  duplicates. Check SES evidence before changing that state; absence of evidence is
  not proof that no email was delivered. Never allocate another invoice number.
- **Queue failures:** the worker retries rendering/storage and failed messages only;
  persistent failures reach `DeliveryDeadLetters`. Relay failures retry and then reach
  `RelayDeadLetters`. Streams retain events for 24 hours; after a prolonged outage,
  page through stored `job/` records and requeue pending/expired-rendering jobs by
  `orderId`. Never blindly replay `sending`/`needs_review` jobs.
- **Expiry/security:** 10-minute single-use codes, five attempts, per-email and per-IP
  durable rates, keyed code hashes, 30-minute revocable sessions. Application code
  checks expiry; DynamoDB TTL is asynchronous cleanup. Logs omit bodies, codes,
  cookies, signed URLs and customer details. SES feedback contains email addresses;
  restrict operator access accordingly.
- **Backups/DR:** retain table, bucket and authentication secret; DynamoDB has PITR,
  S3 has versioning. Restore/import these resources into CloudFormation before
  enabling API/worker mappings. Preserve `counter/invoices`, invoice snapshots,
  idempotency records, PDF versions, and the original secret. The secret also keys
  opaque customer IDs: do not regenerate/rotate it without migrating those IDs.
  Restoring an older DB snapshot must be reconciled against every issued invoice
  since that snapshot before new numbers are allocated. PITR and versioning alone
  are not cross-account disaster backups; configure AWS Backup/cross-account copies
  and escrow the auth secret before claiming clean-account disaster recovery.
- **Accounting/payment/activation:** Fennoa export/posting, bank payment reconciliation,
  refunds/credit notes and real simulator activation are deliberately not implemented
  in this stack. A PDF or email does not mean payment or activation. The owner receives an internal
  invoice copy for these operational handoffs. No private banking credentials are stored.

## Three review passes

1. **Invoice correctness:** shared validated input and invoice rendering, server-owned
   amounts, atomic order/number/job, immutable issue snapshot, exact PDF reuse, and
   global counter across invoice-prefix changes. Concurrent distinct/duplicate orders
   and failed writes tested. A preview refactor export regression was caught and fixed.
2. **Access security:** purchaser identity from session only, separate billing contact,
   atomic single-use code redemption/attempt limits, expiry despite TTL lag, origin and
   content checks, durable abuse limits, secure cookie and same-site API DNS,
   private downloads, narrow API/worker/relay roles and no internal customer controls.
3. **Failure recovery:** durable outbox, lease/replay handling, SDK SES retry disabled
   specifically because SES lacks idempotency, ambiguous send hold, partial-batch
   retries, original PDF preserved, SES failure feedback retained/alerted, explicit
   deployment/restore prerequisites. CloudFormation, Lambda packages and local tests
   verified. Test-stack delivery, real email login and live readiness evidence are
   recorded in `DEPLOYMENT.md`.

The public routes `/tilaa/` and `/oma-tilaus/` share `src/components/OrderPage.astro`
with the isolated local preview. The connected client uses HttpOnly sessions; only an
opaque unfinished submission ID is retained in sessionStorage for safe retries.
Run `python3 -m unittest discover -s scripts/order-service -p 'test_*.py'` for
release configuration and artifact reuse checks.
Run `node scripts/order-service/browser-test.mjs` against the local server to verify
email-first ordering, explicit final confirmation, duplicate-click protection and logout.
Turnstile was removed by owner decision. Codes are protected by atomic limits:
60-second resend cooldown, 5/address/hour, 20/IP/hour, 100 login emails/hour and a
shared daily budget of 300 recipient deliveries. Each invoice reserves three recipient
slots; orders are also capped at 5/buyer/day and 20 globally/day. Failed delivery does
not refund the budget, and retries cannot bypass it.
The foundation template creates the release bucket, both API certificates. `AWS_PROFILE=dforsber AWS_REGION=eu-west-1 python3 scripts/order-service/deploy.py
--mode test` prepares a change set with content-addressed, version-pinned ZIPs; inspect
it before execution. Use `--execute` for subsequent reviewed deployments.

Live invoices are copied internally to `OperationsEmail` for manual accounting and
activation follow-up. Import the original invoice into bookkeeping without issuing
a second invoice. Invoice numbers use `WEB-2026`; the new reference range starts
with `9152026`. Test mode uses a separate stack, numbering and storage.

All public/event integrations invoke the `current` Lambda alias. CloudFormation
publishes immutable versions after verifying each ZIP SHA-256. A deterministic
release digest covers the template and all parameters, so configuration-only changes
also publish a version; identical releases reuse their S3 objects and versions. Old versions remain
available for rollback. Application errors use structured JSON and matching
CloudWatch metric filters; no email addresses, codes or secret values are logged.
