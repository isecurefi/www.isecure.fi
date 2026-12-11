import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { PDFDocument } from "pdf-lib";
import {
  PreviewStore,
  OFFER,
  validBusinessId,
  periodEnd,
} from "./order-preview/model.mjs";
import {
  ISSUER,
  createInvoiceSnapshot,
  invoiceView,
  validIban,
  validReference,
} from "./order-preview/invoice.mjs";
import orderPreview, {
  middleware,
  BASE,
  safeRequest,
} from "./order-preview/server.mjs";
import { invoicePdf, qrPayload, qrSvg } from "./order-preview/documents.mjs";

const input = (changes = {}) => ({
  company: "Demo Oy",
  businessId: "1234567-1",
  name: "Demo Buyer",
  email: "buyer@example.test",
  billingEmail: "billing@example.test",
  address: "Testikatu 1, 00100 Helsinki",
  terms: true,
  source: "homepage",
  ...changes,
});
const create = (store, changes = {}, key = "synthetic-order-key-0001") =>
  store.create(input(changes), key);
const paid = (store) => {
  const { order } = create(store);
  store.advance(order.id, "invoice");
  store.advance(order.id, "payment", {
    reference: order.reference,
    amountCents: OFFER.totalCents,
  });
  return order;
};

test("Fennoa invoice data: valid sales IBAN/reference, totals, and immutable issue-time snapshot", () => {
  assert.equal(validIban(ISSUER.iban), true);
  assert.equal(validIban("FI0000000000000000"), false);
  assert.equal(validReference("201606091746"), true);
  assert.equal(validReference("201606091747"), false);
  const store = new PreviewStore();
  const order = paid(store);
  const live = store.order(order.id);
  const snapshot = invoiceView(live);
  assert.equal(snapshot.seller.vatId, "FI22963369");
  assert.equal(snapshot.seller.iban, "FI3110203000137842");
  assert.deepEqual(
    snapshot.lines.map((l) => [
      l.quantity,
      l.unit,
      l.unitNetCents,
      l.netCents,
      l.vatCents,
      l.totalCents,
    ]),
    [[3, "kk", 5000, 15000, 3825, 18825]],
  );
  live.company = "Changed after invoice approval";
  live.address = "Changed address";
  live.offer.totalCents = 1;
  assert.deepEqual(invoiceView(live), snapshot);
  assert.throws(() => createInvoiceSnapshot(live, live.invoice), /summat/);
});

test("same website components and theme are used; route injected only in opted-in development", async () => {
  const { orderPreviewRoutes } = await import("./order-preview/server.mjs");
  const hook = orderPreviewRoutes().hooks["astro:config:setup"];
  const previous = process.env.ISECURE_ORDER_PREVIEW;
  process.env.ISECURE_ORDER_PREVIEW = "1";
  const routes = [];
  try {
    hook({ command: "build", injectRoute: (r) => routes.push(r) });
    assert.equal(routes.length, 0);
    hook({ command: "dev", injectRoute: (r) => routes.push(r) });
    assert.equal(routes.length, 1);
    assert.equal(routes[0].entrypoint, "./src/dev/OrderPreview.astro");
  } finally {
    if (previous === undefined) delete process.env.ISECURE_ORDER_PREVIEW;
    else process.env.ISECURE_ORDER_PREVIEW = previous;
  }
  const page = readFileSync(
    new URL("../src/components/OrderPage.astro", import.meta.url),
    "utf8",
  );
  for (const component of ["Layout", "PageHero", "Card", "Section", "Button"])
    assert.ok(page.includes(`<${component}`));
  assert.ok(page.includes("enableAnalytics={false}"));
});

test("invoice handles long buyer details without clipping and preserves Finnish text", async () => {
  const store = new PreviewStore();
  const { order } = create(store, {
    company: "W".repeat(180),
    address: "W".repeat(180),
  });
  store.advance(order.id, "invoice");
  const pdf = await PDFDocument.load(await invoicePdf(store.order(order.id)));
  assert.equal(pdf.getPageCount(), 2);
  const good = create(
    store,
    { company: "Ääkköset Åland Oy", address: "Öljykatu 2, 00100 Helsinki" },
    "invoice-glyph-key-002",
  );
  store.advance(good.order.id, "invoice");
  assert.equal(
    (
      await PDFDocument.load(await invoicePdf(store.order(good.order.id)))
    ).getPageCount(),
    1,
  );
  const unsupported = structuredClone(store.order(good.order.id));
  unsupported.invoice.document.buyer.name = "Unsupported 😀";
  await assert.rejects(() => invoicePdf(unsupported), /laskufontti/);
});

test("order input: validated business ID, consent, billing, email and safe source", () => {
  assert.equal(validBusinessId("1234567-1"), true);
  for (const id of ["1234567-0", "123", "0000001-1", "abc4567-1"])
    assert.equal(validBusinessId(id), false);
  const store = new PreviewStore();
  for (const bad of [
    { email: "bad" },
    { businessId: "1234567-0" },
    { terms: false },
    { billing: "einvoice" },
    { company: "" },
    { address: "a\nb" },
  ])
    assert.throws(() => create(store, bad));
  const { order } = create(store, {
    source: "secret-customer-id",
    email: "BUYER@example.test",
    totalCents: 1,
  });
  assert.equal(order.offer.totalCents, 18825);
  assert.equal(order.source, "direct");
  assert.equal(order.email, "buyer@example.test");
  assert.equal(order.guestHash, undefined);
  assert.equal(order.idempotencyKey, undefined);
  const electronic = create(
    store,
    { billing: "einvoice", einvoice: "003712345671", operator: "DEMO" },
    "synthetic-order-key-0002",
  ).order;
  store.advance(electronic.id, "invoice");
  assert.equal(
    store.review().outbox.at(-1).kind,
    "Verkkolaskun lähetysjono (demo)",
  );
});

test("retrying a submission returns the same order and token; changed input cannot reuse it", () => {
  const store = new PreviewStore();
  const first = create(store),
    retry = create(store);
  assert.equal(first.order.id, retry.order.id);
  assert.equal(first.guestToken, retry.guestToken);
  assert.equal(store.review().counts.submitted, 1);
  assert.equal(store.data.outbox.length, 1);
  assert.throws(
    () => create(store, { company: "Another company" }),
    /toinen tilaus/,
  );
  const second = create(store, {}, "synthetic-order-key-0002");
  assert.notEqual(second.order.reference, first.order.reference);
});

test("reference/amount matching, invoice approval and payment gate activation", () => {
  const store = new PreviewStore(),
    { order } = create(store);
  assert.throws(
    () => store.advance(order.id, "activate", { tenant: "demo-001" }),
    /edellyttää/,
  );
  assert.throws(
    () =>
      store.advance(order.id, "payment", {
        reference: order.reference,
        amountCents: OFFER.totalCents,
      }),
    /lasku ensin/,
  );
  store.advance(order.id, "invoice");
  store.advance(order.id, "invoice");
  for (const data of [
    { reference: "bad", amountCents: 18825 },
    { reference: order.reference, amountCents: 18824 },
    { reference: order.reference, amountCents: 18826 },
    { reference: order.reference, amountCents: "18825" },
  ])
    assert.throws(() => store.advance(order.id, "payment", data), /ei täsmää/);
  assert.equal(store.order(order.id).payment, null);
  store.advance(order.id, "payment", {
    reference: order.reference,
    amountCents: 18825,
  });
  assert.throws(
    () => store.advance(order.id, "activate", { tenant: "production-001" }),
    /demo/,
  );
  store.advance(order.id, "activate", { tenant: "demo-001" });
  store.advance(order.id, "activate", { tenant: "demo-001" });
  assert.throws(
    () => store.advance(order.id, "activate", { tenant: "demo-002" }),
    /toiselle/,
  );
  assert.equal(
    store.order(order.id).events.filter((e) => e.kind === "activated").length,
    1,
  );
  assert.equal(
    store.data.outbox.filter((m) => m.kind === "Lasku (PDF, demo)").length,
    1,
  );
});

test("credit approval is not payment and has a reason; eventual payment stays separate", () => {
  const store = new PreviewStore(),
    { order } = create(store);
  store.advance(order.id, "invoice");
  assert.throws(() => store.advance(order.id, "credit"), /perustelu/);
  store.advance(order.id, "credit", { reason: "Synthetic credit approval" });
  store.advance(order.id, "activate", { tenant: "demo-credit" });
  assert.equal(store.review().counts.paid, 0);
  assert.equal(store.review().counts.activated, 1);
  assert.equal(store.review().credit, 1);
  store.advance(order.id, "payment", {
    reference: order.reference,
    amountCents: 18825,
  });
  assert.equal(store.review().counts.paid, 1);
  assert.equal(store.review().credit, 0);
});

test("first test requires active entitlement; production purchase is a separate product fact", () => {
  let time = Date.parse("2026-12-11T12:00:00Z");
  const store = new PreviewStore(undefined, () => time),
    order = paid(store);
  assert.throws(() => store.advance(order.id, "first_test"), /käyttöoikeus/);
  store.advance(order.id, "activate", { tenant: "demo-test" });
  assert.throws(() => store.advance(order.id, "production_order"), /testi/);
  store.advance(order.id, "first_test");
  store.advance(order.id, "first_test");
  store.advance(order.id, "production_order");
  store.advance(order.id, "production_order");
  assert.equal(store.review().counts.first_test, 1);
  assert.equal(store.review().counts.production_order, 1);
  assert.equal(store.order(order.id).production.product, "file-exchange");
  assert.equal(store.order(order.id).production.paymentConfirmed, false);
  time += 100 * 86400000;
  assert.throws(() => store.advance(order.id, "first_test"), /käyttöoikeus/);
});

test("three calendar months clamp month-end correctly", () => {
  assert.equal(periodEnd("2026-11-30T12:00:00Z"), "2027-02-28T12:00:00.000Z");
  assert.equal(periodEnd("2027-11-30T12:00:00Z"), "2028-02-29T12:00:00.000Z");
  assert.equal(periodEnd("2026-12-11T12:00:00Z"), "2027-03-11T12:00:00.000Z");
});

test("capability access is scoped to one order; code login only to purchaser mailbox", () => {
  const store = new PreviewStore();
  const a = create(store);
  const b = create(
    store,
    { email: "other@example.test" },
    "synthetic-order-key-0002",
  );
  assert.equal(store.authorize(a.order.id, a.guestToken).id, a.order.id);
  assert.throws(() => store.authorize(b.order.id, a.guestToken), /kirjaudu/);
  assert.throws(() => store.authorize(a.order.id, "bad"), /kirjaudu/);
  const challenge = store.requestCode(a.order.email);
  const code = store.review().codes[0].code;
  const login = store.verifyCode(challenge.challengeId, code);
  assert.equal(login.orders.length, 1);
  assert.equal(store.portal(login.sessionToken)[0].id, a.order.id);
  assert.throws(
    () => store.authorize(b.order.id, null, login.sessionToken),
    /kirjaudu/,
  );
  const billingChallenge = store.requestCode("billing@example.test");
  assert.equal(
    store.challenges.get(billingChallenge.challengeId).demoCode,
    undefined,
  );
});

test("OTP: wrong codes, five attempts, single use, resends, expiry and session expiry", () => {
  let time = 1800000000000;
  const store = new PreviewStore(undefined, () => time);
  create(store);
  const first = store.requestCode("buyer@example.test"),
    firstCode = store.review().codes[0].code;
  assert.throws(() => store.requestCode("buyer@example.test"), /Odota/);
  for (let i = 0; i < 5; i++)
    assert.throws(
      () => store.verifyCode(first.challengeId, "not-a-code"),
      /virheellinen/,
    );
  assert.throws(
    () => store.verifyCode(first.challengeId, firstCode),
    /virheellinen/,
  );
  time += 31000;
  const second = store.requestCode("buyer@example.test"),
    secondCode = store.review().codes[0].code;
  assert.throws(
    () => store.verifyCode(first.challengeId, firstCode),
    /virheellinen/,
  );
  const login = store.verifyCode(second.challengeId, secondCode);
  assert.throws(
    () => store.verifyCode(second.challengeId, secondCode),
    /virheellinen/,
  );
  time += 1800001;
  assert.throws(() => store.portal(login.sessionToken), /Kirjaudu/);
  const third = store.requestCode("buyer@example.test"),
    thirdCode = store.review().codes[0].code;
  time += 600001;
  assert.throws(
    () => store.verifyCode(third.challengeId, thirdCode),
    /vanhentunut/,
  );
  const unknown = store.requestCode("unknown@example.test");
  assert.equal(unknown.message, first.message);
  assert.throws(
    () => store.verifyCode(unknown.challengeId, "000000"),
    /virheellinen/,
  );
});

test("OTP rate limit blocks sixth request within an hour even with resend delays", () => {
  let time = 1800000000000;
  const store = new PreviewStore(undefined, () => time);
  create(store);
  for (let i = 0; i < 5; i++) {
    store.requestCode("buyer@example.test");
    time += 31000;
  }
  assert.throws(() => store.requestCode("buyer@example.test"), /Odota/);
});

test("private atomic persistence survives reload without persisting OTP/session data", () => {
  const dir = mkdtempSync(join(tmpdir(), "isecure-order-test-"));
  try {
    const file = join(dir, "store.json"),
      store = new PreviewStore(file),
      order = paid(store);
    store.requestCode("buyer@example.test");
    const restored = new PreviewStore(file);
    assert.equal(restored.order(order.id).payment.amountCents, 18825);
    assert.equal(restored.challenges.size, 0);
    assert.equal(restored.sessions.size, 0);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(readFileSync(file, "utf8").includes('"demoCode"'), false);
    assert.equal(create(restored).order.id, order.id);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("PDF is a branded invoice; payment QR uses the Fennoa sales account and reference", async () => {
  const store = new PreviewStore(),
    order = paid(store);
  const full = store.publicOrder(store.order(order.id));
  const bytes = await invoicePdf(full);
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  assert.match(pdf.getTitle(), /ISECure Oy - Lasku ESI-/);
  assert.match(qrPayload(full), /EUR188.25/);
  const fields = qrPayload(full).split("\n");
  assert.deepEqual(fields.slice(0, 7), [
    "BCD",
    "001",
    "1",
    "SCT",
    "NDEAFIHH",
    "ISECure Oy",
    "FI3110203000137842",
  ]);
  assert.equal(fields[9], full.reference);
  assert.equal(fields[10], "");
  assert.match(fields[11], /^ReqdExctnDt\/\d{4}-\d{2}-\d{2}$/);
  assert.ok(qrPayload(full).includes(ISSUER.iban));
  assert.ok(qrPayload(full).includes(order.reference));
  assert.match(await qrSvg(full), /^<svg/);
});

test("server rejects nonlocal host, cross-site access, wrong content-type and oversized bodies", async (t) => {
  assert.throws(
    () =>
      safeRequest({
        method: "GET",
        headers: { host: "attacker.example:4321" },
      }),
    /Local/,
  );
  const store = new PreviewStore();
  const handle = middleware(store);
  const server = createServer((req, res) =>
    handle(req, res, () => {
      res.statusCode = 404;
      res.end();
    }),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`,
    url = `${origin}${BASE}`;
  const post = (path, data, headers = {}) =>
    fetch(`${url}/api${path}`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(data),
    });
  const rejected = await post("/orders", input(), {
    Origin: "http://attacker.example",
  });
  assert.equal(rejected.status, 403);
  assert.equal(
    (await post("/orders", input(), { "Content-Type": "text/plain" })).status,
    415,
  );
  assert.equal((await post("/orders", { big: "a".repeat(13000) })).status, 413);
  const response = await post("/orders", input(), {
    "Idempotency-Key": "http-request-key-0001",
  });
  assert.equal(response.status, 200);
  const { order, guestToken } = await response.json();
  assert.equal((await fetch(`${url}/api/orders/${order.id}`)).status, 401);
  const status = await fetch(`${url}/api/orders/${order.id}`, {
    headers: { "X-Order-Key": guestToken },
  });
  assert.equal(status.status, 200);
  assert.equal(status.headers.get("cache-control"), "no-store");
  assert.match(
    status.headers.get("content-security-policy"),
    /frame-ancestors 'none'/,
  );
  assert.equal(
    (
      await fetch(`${url}/api/orders/${order.id}/invoice`, {
        headers: { "X-Order-Key": guestToken },
      })
    ).status,
    409,
  );
  assert.equal((await fetch(`${url}/api/review`)).status, 404);
  assert.equal(
    (await post("/review/action", { id: order.id, action: "invoice" })).status,
    404,
  );
  assert.equal(store.order(order.id).invoice, null);
  store.advance(order.id, "invoice");
  const invoice = await fetch(`${url}/api/orders/${order.id}/invoice`, {
    headers: { "X-Order-Key": guestToken },
  });
  assert.equal(invoice.headers.get("content-type"), "application/pdf");
  assert.equal(invoice.status, 200);
  const challenge = await (await post("/code", { email: order.email })).json();
  const login = await post("/login", {
    challengeId: challenge.challengeId,
    code: store.review().codes[0].code,
  });
  assert.match(login.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (await fetch(`${url}/api/portal`, { headers: { Cookie: cookie } })).status,
    200,
  );
  await post("/logout", {}, { Cookie: cookie });
  assert.equal(
    (await fetch(`${url}/api/portal`, { headers: { Cookie: cookie } })).status,
    401,
  );
});

test("preview requires explicit opt-in and is never a build plugin", () => {
  const plugin = orderPreview();
  assert.equal(plugin.apply, "serve");
  const previous = process.env.ISECURE_ORDER_PREVIEW;
  delete process.env.ISECURE_ORDER_PREVIEW;
  let registered = false;
  try {
    plugin.configureServer({
      middlewares: {
        use() {
          registered = true;
        },
      },
    });
    assert.equal(registered, false);
  } finally {
    if (previous !== undefined) process.env.ISECURE_ORDER_PREVIEW = previous;
  }
  const component = readFileSync(
    new URL("../src/components/OrderOffer.astro", import.meta.url),
    "utf8",
  );
  assert.match(component, /import\.meta\.env\.DEV/);
  assert.match(component, /ISECURE_ORDER_PREVIEW === "1"/);
});
