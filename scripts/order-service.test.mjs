import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createService,
  createWorker,
  conflict,
} from "./order-service/service.mjs";
import { createApi } from "./order-service/api.mjs";
import { queueHandler } from "./order-service/worker.mjs";
import { streamHandler } from "./order-service/relay.mjs";
import { database } from "./order-service/aws.mjs";
import { invoicePdf, qrPayload } from "./order-preview/documents.mjs";
import { marshall } from "@aws-sdk/util-dynamodb";
import { PDFDocument } from "pdf-lib";

const input = {
  company: "Esimerkki Oy",
  businessId: "2296336-9",
  name: "Testi Tilaaja",
  email: "buyer@example.com",
  billingEmail: "billing@example.com",
  address: "Testikatu 1, 00100 Helsinki",
  terms: true,
  offerVersion: "v1",
  termsVersion: "terms1",
};
function fixture() {
  const rows = new Map(),
    messages = [],
    files = new Map();
  let clock = Date.parse("2026-12-11T12:00:00Z");
  const db = {
    get: async (key) => structuredClone(rows.get(key) || null),
    transact: async (items) => {
      assert.equal(new Set(items.map((i) => i.key)).size, items.length);
      if (items.some((i) => (rows.get(i.key)?.version || 0) !== i.version - 1))
        throw conflict();
      for (const i of items) rows.set(i.key, structuredClone(i));
    },
    list: async (owner) =>
      [...rows.values()]
        .filter((i) => i.owner === owner)
        .map((i) => structuredClone(i.data)),
  };
  const config = {
    authSecret: "secret".repeat(12),
    origin: "https://www.example.com",
    portalUrl: "https://www.example.com/oma-tilaus/",
    mode: "test",
    invoicePrefix: "TEST-WEB",
    referencePrefix: "990026",
    offerVersion: "v1",
    termsVersion: "terms1",
  };
  const ports = {
    db,
    config,
    now: () => clock,
    render: invoicePdf,
    sign: async (key) => `https://private.example/${key}?signed=test`,
    mail: async (message) => {
      messages.push(message);
      return { id: `ses-${messages.length}` };
    },
    putPdf: async (key, bytes) => {
      if (!files.has(key)) files.set(key, bytes);
      return files.get(key);
    },
  };
  const service = createService(ports);
  async function login(address = input.email) {
    const challenge = await service.requestCode(
      { email: address },
      "127.0.0.1",
    );
    const code = messages.at(-1).text.match(/\d{6}/)[0];
    const token = await service.login({ ...challenge, code });
    return { token, user: await service.authenticate(token), challenge, code };
  }
  return {
    rows,
    messages,
    files,
    ports,
    service,
    login,
    tick: (ms) => {
      clock += ms;
    },
  };
}
const order = (f, u, key = "idempotency-key-0001", extra = {}) =>
  f.service.createOrder(u, { ...input, ...extra }, key);

test("email verification, one-use codes, attempts, expiry, logout and no token in responses", async () => {
  const f = fixture(),
    signed = await f.login();
  assert.equal(signed.user.email, input.email);
  await assert.rejects(
    f.service.login({ ...signed.challenge, code: signed.code }),
    { status: 401 },
  );
  await f.service.logout(signed.token);
  await assert.rejects(f.service.authenticate(signed.token), { status: 401 });
  f.tick(60000);
  const second = await f.login();
  f.tick(1800000);
  await assert.rejects(f.service.authenticate(second.token), { status: 401 });
  const challenge = await f.service.requestCode(
    { email: input.email },
    "127.0.0.1",
  );
  const code = f.messages.at(-1).text.match(/\d{6}/)[0];
  for (let i = 0; i < 5; i++)
    await assert.rejects(
      f.service.login({
        ...challenge,
        code: code === "000000" ? "999999" : "000000",
      }),
      { status: 401 },
    );
  await assert.rejects(f.service.login({ ...challenge, code }), {
    status: 401,
  });
  f.tick(60000);
  const expiring = await f.service.requestCode(
    { email: input.email },
    "127.0.0.1",
  );
  const expiredCode = f.messages.at(-1).text.match(/\d{6}/)[0];
  f.tick(600000);
  await assert.rejects(f.service.login({ ...expiring, code: expiredCode }), {
    status: 401,
  });
});
test("simultaneous code redemption allows exactly one session", async () => {
  const f = fixture(),
    c = await f.service.requestCode({ email: input.email }, "ip");
  const code = f.messages[0].text.match(/\d{6}/)[0];
  const results = await Promise.allSettled([
    f.service.login({ ...c, code }),
    f.service.login({ ...c, code }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
});
test("durable rate limits survive service restart and limit concurrent requests", async () => {
  const f = fixture();
  const results = await Promise.allSettled(
    Array.from({ length: 10 }, () =>
      f.service.requestCode({ email: input.email }, "ip"),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(
    createService(f.ports).requestCode({ email: input.email }, "ip"),
    { status: 429 },
  );
});
test("concurrent duplicate submissions create one invoice, job and sequence; altered retry rejected", async () => {
  const f = fixture(),
    { user } = await f.login();
  const results = await Promise.all([order(f, user), order(f, user)]);
  assert.equal(results[0].id, results[1].id);
  assert.equal(
    [...f.rows.keys()].filter((k) => k.startsWith("job/")).length,
    1,
  );
  assert.equal(f.rows.get("counter/invoices").data.value, 1);
  await assert.rejects(order(f, user, undefined, { company: "Different Oy" }), {
    status: 409,
  });
});
test("parallel distinct orders never mix files, numbers, recipients or payment references", async () => {
  const f = fixture(),
    a = await f.login(),
    b = await f.login("other@example.com");
  const [one, two] = await Promise.all([
    order(f, a.user),
    order(f, b.user, undefined, { company: "Second Oy" }),
  ]);
  assert.notEqual(one.reference, two.reference);
  assert.notEqual(one.invoice.number, two.invoice.number);
  assert.equal(one.email, input.email);
  assert.equal(two.email, "other@example.com");
  assert.equal(one.invoice.document.buyer.name, "Esimerkki Oy");
  assert.equal(two.invoice.document.buyer.name, "Second Oy");
  await assert.rejects(f.service.getOrder(a.user, two.id), { status: 404 });
  await assert.rejects(f.service.download(a.user, two.id), { status: 404 });
  assert.equal((await f.service.listOrders(a.user)).length, 1);
});
test("server pricing, accepted offer/terms, unsupported e-invoices, invalid buyer and Unicode validation", async () => {
  const f = fixture(),
    { user } = await f.login();
  const created = await order(f, user, undefined, {
    totalCents: 1,
    email: "spoof@example.com",
    invoice: { number: "evil" },
  });
  assert.equal(created.invoice.document.totalCents, 18825);
  assert.equal(created.email, user.email);
  assert.equal(created.invoice.document.preview, true);
  for (const extra of [
    { terms: false },
    { offerVersion: "old" },
    { termsVersion: "old" },
    { businessId: "1234567-8" },
    { billing: "einvoice", einvoice: "123", operator: "123" },
    { company: "Testi 🚀 Oy" },
  ])
    await assert.rejects(order(f, user, "another-request-0002", extra));
  assert.equal(f.rows.get("counter/invoices").data.value, 1);
});
test("transaction failure creates no invoice or partial customer and retry is safe", async () => {
  const f = fixture(),
    { user } = await f.login();
  const original = f.ports.db.transact;
  f.ports.db.transact = async (items) => {
    if (items.some((i) => i.key.startsWith("job/")))
      throw new Error("DynamoDB unavailable");
    await original(items);
  };
  await assert.rejects(order(f, user));
  assert.equal(
    [...f.rows.keys()].filter((k) => k.startsWith("order/")).length,
    0,
  );
  f.ports.db.transact = original;
  const created = await order(f, user);
  assert.equal(created.invoice.number, "TEST-WEB-1");
});
test("PDF creation, immutable stored bytes, attachments, stable portal link and no activation on invoicing", async () => {
  const f = fixture(),
    { user } = await f.login(),
    created = await order(f, user);
  const work = createWorker(f.ports);
  await work(created.id);
  await work(created.id);
  const invoiceMail = f.messages.filter((m) => m.attachment);
  assert.equal(invoiceMail.length, 1);
  assert.deepEqual(invoiceMail[0].to, [input.email, input.billingEmail]);
  assert.match(
    invoiceMail[0].text,
    /https:\/\/www.example.com\/oma-tilaus\/#order=/,
  );
  const pdf = await PDFDocument.load(invoiceMail[0].attachment.bytes);
  assert.equal(pdf.getPageCount(), 1);
  assert.match(qrPayload(created), /FI3110203000137842/);
  assert.match(qrPayload(created), /EUR188.25/);
  const result = await f.service.getOrder(user, created.id);
  assert.equal(result.payment, null);
  assert.equal(result.activation, null);
  assert.equal(result.status, "invoiced");
  assert.equal((await f.service.download(user, created.id)).expiresIn, 300);
});
test("render/storage failures retry without consuming another invoice number", async () => {
  const f = fixture(),
    { user } = await f.login(),
    created = await order(f, user);
  await assert.rejects(
    createWorker({
      ...f.ports,
      putPdf: async () => {
        throw new Error("storage failed");
      },
    })(created.id),
  );
  assert.equal(f.rows.get(`job/${created.id}`).data.status, "pending");
  await createWorker(f.ports)(created.id);
  assert.equal(f.rows.get("counter/invoices").data.value, 1);
});
test("ambiguous SES timeout is retained for investigation and never automatically resent", async () => {
  const f = fixture(),
    { user } = await f.login(),
    created = await order(f, user);
  let attempts = 0;
  const work = createWorker({
    ...f.ports,
    mail: async () => {
      attempts++;
      throw new Error("timeout after delivery");
    },
  });
  await assert.rejects(work(created.id));
  await assert.rejects(work(created.id), /RECONCILIATION_REQUIRED/);
  assert.equal(attempts, 1);
  assert.equal(f.rows.get(`job/${created.id}`).data.status, "needs_review");
});
test("lost acknowledgement after successful delivery state write does not mark sent job uncertain", async () => {
  const f = fixture(),
    { user } = await f.login(),
    created = await order(f, user);
  const original = f.ports.db.transact;
  f.ports.db.transact = async (items) => {
    await original(items);
    if (items.some((i) => i.data.status === "sent"))
      throw new Error("lost acknowledgement");
  };
  await createWorker(f.ports)(created.id);
  await createWorker(f.ports)(created.id);
  assert.equal(f.messages.filter((m) => m.attachment).length, 1);
});
test("parallel worker deliveries cannot send twice; expired rendering lease can resume", async () => {
  const f = fixture(),
    { user } = await f.login(),
    created = await order(f, user);
  await Promise.allSettled([
    createWorker(f.ports)(created.id),
    createWorker(f.ports)(created.id),
  ]);
  assert.equal(f.messages.filter((m) => m.attachment).length, 1);
  const next = await order(f, user, "idempotency-next-0002");
  const job = f.rows.get(`job/${next.id}`);
  job.data.status = "rendering";
  job.data.leaseUntil = f.ports.now() + 180000;
  await assert.rejects(createWorker(f.ports)(next.id), /LEASE_ACTIVE/);
  f.tick(180001);
  await createWorker(f.ports)(next.id);
});
test("HTTP auth, cookies, origin, resend limit, parser and route boundary", async () => {
  const f = fixture();
  const api = createApi(f.service, { origin: f.ports.config.origin });
  const request = (path, body, extra = {}) => ({
    rawPath: path,
    headers: {
      origin: f.ports.config.origin,
      "content-type": "application/json",
    },
    requestContext: {
      http: { method: body === undefined ? "GET" : "POST", sourceIp: "ip" },
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...extra,
  });
  assert.equal((await api(request("/orders"))).statusCode, 401);
  assert.equal(
    (
      await api(
        request("/offer", undefined, {
          headers: { origin: "https://evil.example" },
        }),
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (await api(request("/auth/code", { email: "invalid" }))).statusCode,
    400,
  );
  const c = await api(request("/auth/code", { email: input.email }));
  assert.equal(c.statusCode, 200);
  assert.equal(
    (await api(request("/auth/code", { email: input.email }))).statusCode,
    429,
  );
  const code = f.messages[0].text.match(/\d{6}/)[0];
  const logged = await api(
    request("/auth/login", { ...JSON.parse(c.body), code }),
  );
  assert.equal(logged.statusCode, 200);
  assert.match(logged.cookies[0], /HttpOnly; Secure; SameSite=Strict/);
  assert.doesNotMatch(logged.body, /session|token/);
  assert.equal(
    (await api(request("/orders", undefined, { cookies: logged.cookies })))
      .statusCode,
    200,
  );
  assert.equal(
    (await api(request("/auth/login", {}, { body: "{" }))).statusCode,
    400,
  );
  assert.equal(
    (await api(request("/auth/login", {}, { body: "x".repeat(12001) })))
      .statusCode,
    400,
  );
  assert.equal(
    (await api(request("/review", {}, { cookies: logged.cookies }))).statusCode,
    404,
  );
  assert.equal(
    (
      await api(
        request(
          "/orders",
          {},
          {
            cookies: logged.cookies,
            headers: {
              origin: f.ports.config.origin,
              "content-type": "text/plain",
            },
          },
        ),
      )
    ).statusCode,
    400,
  );
});
test("stream relay enqueues only inserted outbox jobs, surfaces failures for replay", async () => {
  const sent = [],
    handler = streamHandler(async (id) => {
      sent.push(id);
      if (id === "fail") throw new Error("SQS down");
    });
  const item = (key, id, seq, eventName = "INSERT") => ({
    eventName,
    dynamodb: {
      NewImage: marshall({ key, data: { orderId: id } }),
      SequenceNumber: seq,
    },
  });
  const result = await handler({
    Records: [
      item("order/1", "1", "1"),
      item("job/1", "1", "2"),
      item("job/1", "1", "3", "MODIFY"),
      item("job/fail", "fail", "4"),
    ],
  });
  assert.deepEqual(sent, ["1", "fail"]);
  assert.deepEqual(result.batchItemFailures, [{ itemIdentifier: "4" }]);
});
test("queue partial failures retain only failed messages", async () => {
  const handler = queueHandler(async (id) => {
    if (id === "bad") throw new Error("failed");
  });
  const result = await handler({
    Records: [
      { messageId: "1", body: '{"orderId":"ok"}' },
      { messageId: "2", body: '{"orderId":"bad"}' },
      { messageId: "3", body: "malformed" },
    ],
  });
  assert.deepEqual(result.batchItemFailures, [
    { itemIdentifier: "2" },
    { itemIdentifier: "3" },
  ]);
});
test("DynamoDB adapter uses conditional transactions, strongly consistent reads and all owner query pages", async () => {
  const commands = [];
  let pages = 0;
  const client = {
    send: async (cmd) => {
      commands.push(cmd);
      if (cmd.constructor.name === "QueryCommand")
        return ++pages === 1
          ? {
              Items: [{ data: { id: "a", createdAt: "2026-01" } }],
              LastEvaluatedKey: { key: "a" },
            }
          : { Items: [{ data: { id: "b", createdAt: "2026-02" } }] };
      return {};
    },
  };
  const db = database(client, "table");
  await db.get("key");
  await db.transact([
    { key: "new", version: 1 },
    { key: "old", version: 2 },
  ]);
  assert.equal(commands[0].input.ConsistentRead, true);
  assert.equal(
    commands[1].input.TransactItems[0].Put.ConditionExpression,
    "attribute_not_exists(#key)",
  );
  assert.equal(
    commands[1].input.TransactItems[1].Put.ExpressionAttributeValues[
      ":version"
    ],
    1,
  );
  assert.deepEqual(
    (await db.list("owner")).map((x) => x.id),
    ["b", "a"],
  );
});
test("CloudFormation safety contract: current runtime, private durable storage, queue retries and narrow roles", async () => {
  const t = JSON.parse(
      await readFile(
        new URL("../infrastructure/order-service.json", import.meta.url),
      ),
    ),
    r = t.Resources;
  for (const name of ["Api", "Worker", "Relay"]) {
    assert.equal(r[`${name}Function`].Properties.Runtime, "nodejs26.x");
    assert.equal(
      r[`${name}Function`].Properties.Environment.Variables.RELEASE_REVISION
        .Ref,
      "ReleaseRevision",
    );
    assert.equal(
      r[`${name}Release`].Properties.Description.Ref,
      "ReleaseRevision",
    );
    assert.deepEqual(r[`${name}Alias`].Properties.FunctionVersion, {
      "Fn::GetAtt": [`${name}Release`, "Version"],
    });
    assert.equal(
      r[`${name}Function`].Properties.Code.S3ObjectVersion.Ref,
      `${name}Version`,
    );
  }
  assert.equal(
    r.Table.Properties.PointInTimeRecoverySpecification
      .PointInTimeRecoveryEnabled,
    true,
  );
  assert.equal(r.Invoices.DeletionPolicy, "Retain");
  assert.equal(r.AuthSecret.DeletionPolicy, "Retain");
  assert.ok(
    Object.values(r.Invoices.Properties.PublicAccessBlockConfiguration).every(
      Boolean,
    ),
  );
  assert.equal(
    r.InvoiceQueue.Properties.VisibilityTimeout >=
      r.WorkerFunction.Properties.Timeout * 6,
    true,
  );
  assert.equal(t.Parameters.Mode.Default, "test");
  assert.equal(t.Parameters.TestRecipients.Default, "");
  assert.equal(
    r.WorkerMapping.Properties.FunctionResponseTypes[0],
    "ReportBatchItemFailures",
  );
  assert.doesNotMatch(
    JSON.stringify(r.WorkerRole),
    /GetSecretValue|dynamodb:Scan/,
  );
  assert.doesNotMatch(
    JSON.stringify(r.ApiRole),
    /s3:PutObject|sqs:SendMessage/,
  );
});

test("changing invoice series cannot reset payment references or invoice counter", async () => {
  const f = fixture(),
    { user } = await f.login();
  const one = await order(f, user);
  f.ports.config.invoicePrefix = "WEB-2027";
  const two = await order(f, user, "new-series-request2");
  assert.notEqual(one.reference, two.reference);
  assert.equal(two.invoice.number, "WEB-2027-2");
});
test("billing recipients cannot authenticate into purchaser account; list and downloads stay scoped", async () => {
  const f = fixture(),
    buyer = await f.login(),
    created = await order(f, buyer.user);
  await createWorker(f.ports)(created.id);
  const billing = await f.login(input.billingEmail);
  assert.deepEqual(await f.service.listOrders(billing.user), []);
  await assert.rejects(f.service.download(billing.user, created.id), {
    status: 404,
  });
});
test("SES sends exact attachment bytes and reply address, and test mode blocks unlisted recipients", async () => {
  const { mailDelivery } = await import("./order-service/aws.mjs");
  const commands = [],
    bytes = Buffer.from("synthetic PDF");
  const send = mailDelivery({
    ses: {
      send: async (cmd) => {
        commands.push(cmd);
        return { MessageId: "message" };
      },
    },
    config: { mode: "test" },
    env: {
      TEST_RECIPIENTS: "buyer@example.com",
      SENDER_EMAIL: "orders@example.com",
      REPLY_EMAIL: "support@example.com",
      SES_CONFIGURATION_SET: "orders",
    },
  });
  await assert.rejects(
    send({ to: ["outside@example.com"], subject: "test", text: "test" }),
    /TEST_RECIPIENT/,
  );
  assert.equal(commands.length, 0);
  await send({
    to: ["buyer@example.com"],
    subject: "test",
    text: "test",
    attachment: { name: "invoice.pdf", bytes },
  });
  assert.deepEqual(
    commands[0].input.Content.Simple.Attachments[0].RawContent,
    bytes,
  );
  assert.deepEqual(commands[0].input.ReplyToAddresses, ["support@example.com"]);
});

test("live invoices omit preview marking; separate approved reference ranges cannot collide", async () => {
  const f = fixture(),
    { user } = await f.login();
  f.ports.config.mode = "live";
  f.ports.config.referencePrefix = "830027";
  const live = await order(f, user);
  const pdf = await PDFDocument.load(await invoicePdf(live));
  assert.equal(live.invoice.document.preview, false);
  assert.equal(pdf.getSubject(), "Lasku");
  const other = fixture(),
    signed = await other.login();
  const sample = await order(other, signed.user);
  assert.notEqual(sample.reference, live.reference);
});

test("email cooldown and hourly limit are durable, exact-boundary and concurrency safe", async () => {
  const f = fixture();
  await f.service.requestCode({ email: input.email }, "ip");
  await assert.rejects(
    createService(f.ports).requestCode({ email: input.email }, "ip"),
    { status: 429, retryAfter: 60 },
  );
  f.tick(59999);
  await assert.rejects(f.service.requestCode({ email: input.email }, "ip"), {
    status: 429,
  });
  f.tick(1);
  for (let i = 0; i < 4; i++) {
    await f.service.requestCode({ email: input.email }, "ip");
    f.tick(60000);
  }
  await assert.rejects(f.service.requestCode({ email: input.email }, "ip"), {
    status: 429,
  });
  assert.equal(f.messages.length, 5);
  f.tick(3600000);
  await f.service.requestCode({ email: input.email }, "ip");
  assert.equal(f.messages.length, 6);
});
test("rotating email addresses cannot bypass the per-IP cap", async () => {
  const f = fixture();
  for (let i = 0; i < 20; i++)
    await f.service.requestCode({ email: `buyer${i}@example.test` }, "same-ip");
  await assert.rejects(
    f.service.requestCode({ email: "extra@example.test" }, "same-ip"),
    { status: 429 },
  );
  assert.equal(f.messages.length, 20);
});
test("global hourly and daily budgets cannot be bypassed with new emails and IPs", async () => {
  const f = fixture();
  for (let hour = 0; hour < 3; hour++) {
    for (let i = 0; i < 100; i++)
      await f.service.requestCode(
        { email: `buyer${hour}-${i}@example.test` },
        `ip-${hour}-${i}`,
      );
    await assert.rejects(
      f.service.requestCode(
        { email: `blocked${hour}@example.test` },
        "different-ip",
      ),
      { status: 429 },
    );
    f.tick(3600000);
  }
  await assert.rejects(
    createService(f.ports).requestCode(
      { email: "daily@example.test" },
      "new-ip",
    ),
    { status: 429 },
  );
  assert.equal(f.messages.length, 300);
  f.tick(86400000);
  await f.service.requestCode({ email: "reset@example.test" }, "new-ip");
  assert.equal(f.messages.length, 301);
});
test("invoice recipient budget is reserved atomically and duplicate submissions consume it once", async () => {
  const f = fixture(),
    { user } = await f.login();
  await Promise.all([order(f, user), order(f, user)]);
  assert.equal(f.rows.get("rate/mail/day").data.count, 4);
  f.rows.get("rate/mail/day").data.count = 299;
  await assert.rejects(order(f, user, "new-submission-key-2"), { status: 429 });
  assert.equal(f.rows.get("counter/invoices").data.value, 1);
  assert.equal(
    [...f.rows.keys()].filter((k) => k.startsWith("job/")).length,
    1,
  );
});
