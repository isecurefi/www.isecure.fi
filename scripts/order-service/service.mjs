import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import {
  OFFER,
  email,
  fail,
  validateOrderInput,
} from "../order-preview/order-input.mjs";
import { createInvoiceSnapshot, dateISO } from "../order-preview/invoice.mjs";

export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("hex");
export const conflict = () =>
  Object.assign(new Error("Concurrent update"), { conflict: true });
const record = (key, data, old = null, extra = {}) => ({
  key,
  version: (old?.version || 0) + 1,
  data,
  ...extra,
});
const equal = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
function reference(value, prefix) {
  const base = `${prefix}${String(value).padStart(9, "0")}`;
  const sum = [...base]
    .reverse()
    .reduce((s, d, i) => s + Number(d) * [7, 3, 1][i % 3], 0);
  return base + ((10 - (sum % 10)) % 10);
}

/** Ports: strongly consistent get, atomic compare-and-swap transaction, owner query,
 * email delivery, PDF validation, presigning. No AWS credentials enter the browser. */
export function createService({
  db,
  mail,
  render,
  sign,
  config,
  now = Date.now,
}) {
  if (!config.authSecret || config.authSecret.length < 32)
    throw new Error("Missing authentication secret");
  if (!/^[1-9][0-9]{1,8}$/.test(config.referencePrefix || ""))
    throw new Error("Missing approved reference prefix");
  const seconds = () => Math.floor(now() / 1000);
  const mac = (value) =>
    createHmac("sha256", config.authSecret).update(value).digest("hex");
  const customer = (address) => mac(`customer:${address}`);
  const retry = async (fn) => {
    for (let i = 0; i < 8; i++) {
      try {
        return await fn();
      } catch (e) {
        if (!e.conflict) throw e;
      }
    }
    fail("Palvelu on varattu. Yritä uudelleen.", 409);
  };
  async function rates(keys) {
    const changes = [];
    for (const [key, limit, window, cost = 1] of keys) {
      const old = await db.get(key);
      const active = old?.data.until > seconds();
      const count = active ? old.data.count : 0;
      if (count + cost > limit)
        throw Object.assign(
          new Error("Liian monta yritystä. Yritä myöhemmin."),
          { status: 429, retryAfter: Math.max(1, old.data.until - seconds()) },
        );
      const until = active ? old.data.until : seconds() + window;
      changes.push(
        record(key, { count: count + cost, until }, old, { ttl: until + 3600 }),
      );
    }
    return changes;
  }
  async function requestCode(input, ip) {
    const address = email(input.email),
      id = token();
    const code = String(randomInt(1000000)).padStart(6, "0");
    await retry(async () => {
      const changes = await rates([
        [`rate/cooldown/${customer(address)}`, 1, 60],
        [`rate/email/${customer(address)}`, 5, 3600],
        [`rate/ip/${mac(ip)}`, 20, 3600],
        ["rate/login/hour", 100, 3600],
        ["rate/mail/day", 300, 86400],
      ]);
      changes.push(
        record(
          `challenge/${id}`,
          {
            email: address,
            hash: mac(`${id}:${code}`),
            attempts: 0,
            expires: seconds() + 600,
          },
          null,
          { ttl: seconds() + 600 },
        ),
      );
      await db.transact(changes);
    });
    // Codes never appear in application logs or API responses; failed delivery requires a new challenge.
    await mail({
      to: [address],
      subject: "ISECure – kirjautumiskoodi",
      text: `Kirjautumiskoodi: ${code}\nVoimassa 10 minuuttia. Jos et pyytänyt koodia, voit ohittaa viestin.`,
    });
    return { challenge: id, retryAfter: 60 };
  }
  async function login(input) {
    if (
      !/^[a-f0-9]{64}$/.test(input.challenge || "") ||
      !/^\d{6}$/.test(input.code || "")
    )
      fail("Virheellinen tai vanhentunut koodi.", 401);
    return retry(async () => {
      const old = await db.get(`challenge/${input.challenge}`),
        c = old?.data;
      if (!c || c.used || c.expires <= seconds() || c.attempts >= 5)
        fail("Virheellinen tai vanhentunut koodi.", 401);
      const ok = equal(c.hash, mac(`${input.challenge}:${input.code}`));
      const changes = [
        record(old.key, { ...c, attempts: c.attempts + 1, used: ok }, old, {
          ttl: old.ttl,
        }),
      ];
      const session = token();
      if (ok)
        changes.push(
          record(
            `session/${digest(session)}`,
            {
              email: c.email,
              owner: customer(c.email),
              expires: seconds() + 1800,
            },
            null,
            { ttl: seconds() + 1800 },
          ),
        );
      await db.transact(changes);
      if (!ok) fail("Virheellinen tai vanhentunut koodi.", 401);
      return session;
    });
  }
  async function authenticate(session) {
    if (!/^[a-f0-9]{64}$/.test(session || "")) fail("Kirjaudu sisään.", 401);
    const item = await db.get(`session/${digest(session)}`);
    if (!item || item.data.expires <= seconds() || item.data.revoked)
      fail("Kirjaudu sisään.", 401);
    return item.data;
  }
  async function logout(session) {
    await retry(async () => {
      const old = await db.get(`session/${digest(session)}`);
      if (old)
        await db.transact([
          record(old.key, { ...old.data, revoked: true }, old, {
            ttl: old.ttl,
          }),
        ]);
    });
  }
  async function createOrder(user, input, idempotencyKey) {
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(idempotencyKey || ""))
      fail("Tilaustunniste puuttuu.");
    const details = validateOrderInput({ ...input, email: user.email });
    if (input.product && input.product !== OFFER.product)
      fail("Tuntematon tuote.");
    if (input.billing && input.billing !== "email")
      fail("Verkkolaskutilaus ei ole vielä käytössä.");
    if (
      input.offerVersion !== config.offerVersion ||
      input.termsVersion !== config.termsVersion
    )
      fail("Tarkista päivitetyt hinnat ja ehdot.", 409);
    const fingerprint = digest(JSON.stringify(details));
    const idemKey = `submission/${user.owner}/${digest(idempotencyKey)}`;
    return retry(async () => {
      const existing = await db.get(idemKey);
      if (existing) {
        if (existing.data.fingerprint !== fingerprint)
          fail("Tunniste kuuluu eri tilaukselle.", 409);
        return (await db.get(`order/${existing.data.id}`)).data;
      }
      const counterKey = "counter/invoices";
      const counter = await db.get(counterKey),
        sequence = (counter?.data.value || 0) + 1;
      if (!Number.isSafeInteger(sequence) || sequence > 999999999)
        throw new Error("Invoice sequence exhausted");
      const id = token(),
        issuedAt = new Date(now()).toISOString();
      const invoice = {
        number: `${config.invoicePrefix}-${sequence}`,
        issuedAt,
        dueAt:
          new Date(`${dateISO(issuedAt)}T12:00:00Z`).getTime() + 14 * 86400000,
      };
      invoice.dueAt = new Date(invoice.dueAt).toISOString();
      const order = {
        id,
        ...details,
        offer: { ...OFFER, version: config.offerVersion },
        createdAt: issuedAt,
        termsVersion: config.termsVersion,
        reference: reference(sequence, config.referencePrefix),
        invoice,
        status: "invoice_pending",
        payment: null,
        activation: null,
      };
      invoice.document = {
        ...createInvoiceSnapshot(order, invoice),
        preview: config.mode !== "live",
      };
      // Reject unsupported characters/layout before committing a legally numbered invoice.
      await render(order);
      const limits = await rates([
        [`rate/orders/${user.owner}`, 5, 86400],
        ["rate/orders/day", 20, 86400],
        ["rate/mail/day", 300, 86400, 3],
      ]);
      const oldCustomer = await db.get(`customer/${user.owner}`);
      await db.transact([
        ...limits,
        record(counterKey, { value: sequence }, counter),
        record(idemKey, { fingerprint, id }),
        record(
          `customer/${user.owner}`,
          { email: user.email, name: details.name, lastOrderAt: issuedAt },
          oldCustomer,
        ),
        record(`order/${id}`, order, null, { owner: user.owner }),
        record(`job/${id}`, { orderId: id, status: "pending", attempts: 0 }),
      ]);
      return order;
    });
  }
  async function owned(user, id) {
    if (!/^[a-f0-9]{64}$/.test(id || "")) fail("Tilausta ei löydy.", 404);
    const order = await db.get(`order/${id}`);
    if (!order || order.owner !== user.owner) fail("Tilausta ei löydy.", 404);
    return order;
  }
  return {
    requestCode,
    login,
    authenticate,
    logout,
    createOrder,
    offer: () => ({
      ...OFFER,
      version: config.offerVersion,
      termsVersion: config.termsVersion,
      mode: config.mode,
    }),
    getOrder: async (user, id) => (await owned(user, id)).data,
    listOrders: (user) => db.list(user.owner),
    download: async (user, id) => {
      const order = await owned(user, id);
      if (!order.data.pdfKey) fail("Lasku valmistuu vielä.", 409);
      return { url: await sign(order.data.pdfKey), expiresIn: 300 };
    },
  };
}

/** SQS is at-least-once. A durable lease covers rendering; an ambiguous SES send
 * is held for investigation, never blindly retried and charged/issued again. */
export function createWorker({
  db,
  render,
  putPdf,
  mail,
  config,
  now = Date.now,
}) {
  return async (id) => {
    if (!/^[a-f0-9]{64}$/.test(id || "")) throw new Error("Invalid job");
    let job = await db.get(`job/${id}`);
    if (!job) throw new Error("Missing job");
    if (job.data.status === "sent") return;
    if (job.data.status === "sending" || job.data.status === "needs_review")
      throw new Error("DELIVERY_RECONCILIATION_REQUIRED");
    if (job.data.leaseUntil > now()) throw new Error("JOB_LEASE_ACTIVE");
    const claim = record(
      job.key,
      {
        ...job.data,
        status: "rendering",
        attempts: job.data.attempts + 1,
        leaseUntil: now() + 180000,
      },
      job,
    );
    await db.transact([claim]);
    job = claim;
    const order = await db.get(`order/${id}`);
    if (!order) throw new Error("Missing order");
    const pdfKey = `invoices/${id}.pdf`;
    let pdf;
    try {
      pdf = await render(order.data);
      // Conditional create returns the existing bytes on retry, preserving the original PDF.
      pdf = await putPdf(pdfKey, pdf);
      const readyOrder = record(
        order.key,
        { ...order.data, pdfKey, status: "invoiced" },
        order,
        { owner: order.owner },
      );
      const sending = record(job.key, { ...job.data, status: "sending" }, job);
      await db.transact([readyOrder, sending]);
      job = sending;
    } catch (error) {
      // Conditional failure may mean a write succeeded but the response was lost: re-read before retry.
      const latest = await db.get(job.key);
      if (latest?.version === job.version)
        await db.transact([
          record(
            job.key,
            { ...job.data, status: "pending", leaseUntil: 0 },
            job,
          ),
        ]);
      throw error;
    }
    try {
      const result = await mail({
        to: [...new Set([order.data.email, order.data.billingEmail])],
        subject: `${config.mode === "live" ? "" : "[TESTI] "}ISECure – lasku ${order.data.invoice.number}`,
        text: `Kiitos tilauksesta. Lasku on liitteenä.\nOma tilaus: ${config.portalUrl}#order=${id}\nKirjaudu tilaajan sähköpostiosoitteella. Palvelun aktivointi vahvistetaan erikseen.`,
        attachment: { name: `${order.data.invoice.number}.pdf`, bytes: pdf },
      });
      await db.transact([
        record(
          job.key,
          {
            ...job.data,
            status: "sent",
            messageId: result.id,
            sentAt: new Date(now()).toISOString(),
          },
          job,
        ),
      ]);
    } catch (error) {
      // SES has no idempotency key. A timeout can mean the email WAS delivered.
      const latest = await db.get(job.key);
      if (latest?.data.status === "sent") return;
      if (latest?.version === job.version)
        await db.transact([
          record(job.key, { ...job.data, status: "needs_review" }, job),
        ]);
      throw error;
    }
  };
}
