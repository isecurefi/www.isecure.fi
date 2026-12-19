import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { solveChallenge } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/pbkdf2";
import { contactHandler, origin } from "./contact-service/contact.mjs";
import { proofService } from "./contact-service/proof.mjs";
import { quotas } from "./contact-service/index.mjs";

const key = randomBytes(32).toString("hex");
const ip = "192.0.2.1";
const fields = {
  name: "Test Person",
  email: "tester@example.invalid",
  company: "",
  topic: "Sales",
  message: "Synthetic message",
  website: "",
};
function event(form, sourceIp = ip) {
  return {
    routeKey: form ? "POST /contact" : "GET /challenge",
    headers: { origin, "content-type": "application/json" },
    requestContext: { http: { sourceIp } },
    body: JSON.stringify(form),
  };
}
const encode = (proof) => btoa(JSON.stringify(proof));
const now = Math.floor(Date.now() / 1000);
function setup(overrides = {}) {
  const sent = [],
    used = new Set();
  const run = contactHandler({
    now: () => now,
    secret: async () => key,
    allowChallenge: async () => true,
    consume: async (source, { nonce }) => {
      if (used.has(nonce)) return "used";
      used.add(nonce);
      return "ok";
    },
    publish: async (payload) => {
      sent.push(payload);
      return "sent";
    },
    ...overrides,
  });
  return { sent, used, run };
}
const issued = await setup().run(event());
const challenge = JSON.parse(issued.body);
const solution = await solveChallenge({ challenge, deriveKey });
const form = { ...fields, captcha: encode({ challenge, solution }) };
test("five-minute proof with no raw address, no secret and no caching", () => {
  assert.equal(issued.statusCode, 200);
  assert.equal(issued.headers["cache-control"], "no-store");
  assert.equal(challenge.parameters.expiresAt, now + 300);
  assert.ok(!issued.body.includes(key) && !issued.body.includes(ip));
});
test("SNS receives only the original contact message, including for Swedish and Finnish", async () => {
  for (const topic of ["Myynti", "Teknisk fråga", "Support"]) {
    const { run, sent } = setup();
    assert.equal((await run(event({ ...form, topic }))).statusCode, 200);
    assert.deepEqual(sent, [
      {
        Subject:
          "ISECure contact [" +
          topic +
          "]: Test Person <tester@example.invalid>",
        Message:
          "From: Test Person <tester@example.invalid>\nCompany: -\nTopic: " +
          topic +
          "\nMessage:\nSynthetic message",
      },
    ]);
  }
});
test("Odoo opt-in stays outside subject and free text, invalid categories fail before proof use", async () => {
  const { run, sent, used } = setup();
  for (const odoo of [
    null,
    1,
    [],
    {},
    "",
    "page/whatever",
    "apps/contact@example.org",
    "page/maventa\nMessage:",
    "page/none/extra",
    "url/catalog",
  ]) {
    assert.equal((await run(event({ ...form, odoo }))).statusCode, 400);
  }
  assert.equal(used.size, 0);
  assert.equal(
    (await run(event({ ...form, odoo: "apps/maventa" }))).statusCode,
    200,
  );
  assert.equal(sent.length, 1);
  assert.equal(
    sent[0].Subject,
    "ISECure contact [Sales]: Test Person <tester@example.invalid>",
  );
  assert.match(
    sent[0].Message,
    /\nTopic: Sales\nOdoo-Context: apps\/maventa\nMessage:\nSynthetic message$/u,
  );
});

test("malformed fields, unknown topic, honeypot, oversized body and missing proof are refused", async () => {
  const { run, sent, used } = setup();
  for (const data of [
    { website: "spam" },
    { captcha: "" },
    { captcha: "x".repeat(4097) },
    { name: "A\nPerson" },
    { email: "missing-at" },
    { message: "short" },
    { company: "A\rB" },
    { topic: "unknown" },
    { TopicArn: "other" },
  ]) {
    assert.equal((await run(event({ ...form, ...data }))).statusCode, 400);
  }
  for (const body of ["{", "null", " ".repeat(12289)])
    assert.equal((await run({ ...event(form), body })).statusCode, 400);
  assert.equal(used.size, 0);
  assert.equal(sent.length, 0);
});
test("reject altered puzzle, wrong solution, invalid base64 and other addresses", async () => {
  const { run, sent, used } = setup();
  for (const captcha of [
    "bad!",
    encode({
      challenge,
      solution: { ...solution, counter: solution.counter - 1 },
    }),
    encode({
      challenge: {
        ...challenge,
        parameters: { ...challenge.parameters, expiresAt: now + 60 },
      },
      solution,
    }),
  ]) {
    assert.equal((await run(event({ ...form, captcha }))).statusCode, 403);
  }
  assert.equal((await run(event(form, "192.0.2.2"))).statusCode, 403);
  assert.equal(
    (
      await run({
        ...event(form),
        headers: { origin: "https://example.invalid" },
      })
    ).statusCode,
    403,
  );
  assert.equal(used.size, 0);
  assert.equal(sent.length, 0);
});
test("proof cannot cross service, action, environment or expiry boundary", async () => {
  for (const change of [
    { audience: "https://example.invalid" },
    { action: "login" },
    { key: key + "other" },
    { now: now + 300 },
  ]) {
    assert.equal(
      await proofService({
        key,
        ip,
        audience: origin,
        action: "contact",
        now,
        ...change,
      }).verify(form.captcha),
      undefined,
    );
  }
});
test("simultaneous attempts with a single challenge publish just once", async () => {
  const { run, sent } = setup();
  const results = await Promise.all([run(event(form)), run(event(form))]);
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 403]);
  assert.equal(sent.length, 1);
});
test("limits on challenges and messages return 429 without sending", async () => {
  const { run, sent } = setup({
    allowChallenge: () => false,
    consume: () => "limit",
  });
  for (const request of [event(), event(form)])
    assert.equal((await run(request)).statusCode, 429);
  assert.equal(sent.length, 0);
});
test("database failure and missing configuration fail closed", async () => {
  for (const overrides of [
    { secret: () => null },
    {
      consume: () => {
        throw Error(fields.email);
      },
    },
  ]) {
    const { run, sent } = setup(overrides);
    const result = await run(event(form));
    assert.equal(result.statusCode, 503);
    assert.ok(!result.body.includes(fields.email));
    assert.equal(sent.length, 0);
  }
});
test("an uncertain SNS result cannot reuse the proof", async () => {
  let count = 0;
  const { run } = setup({
    publish: () => {
      count++;
      throw Error("transport");
    },
  });
  assert.equal((await run(event(form))).statusCode, 503);
  assert.equal((await run(event(form))).statusCode, 403);
  assert.equal(count, 1);
});
test("replay and rate conditions produce distinct results", async () => {
  for (const index of [0, 1]) {
    const reasons = [{ Code: "None" }, { Code: "None" }];
    reasons[index].Code = "ConditionalCheckFailed";
    const db = {
      send() {
        throw Object.assign(Error(), {
          name: "TransactionCanceledException",
          CancellationReasons: reasons,
        });
      },
    };
    const { consume } = quotas(db, "test");
    assert.equal(
      await consume("bucket", { nonce: "nonce", ttl: now + 400 }, now),
      index === 0 ? "used" : "limit",
    );
  }
});
