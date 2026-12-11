import {
  OFFER,
  fail,
  email,
  required,
  validateOrderInput,
} from "./order-input.mjs";
export { OFFER, fail, validBusinessId } from "./order-input.mjs";
import { randomBytes, randomInt, createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { dirname } from "node:path";
import { createInvoiceSnapshot, ISSUER } from "./invoice.mjs";

export const STAGES = [
  "submitted",
  "invoiced",
  "paid",
  "activated",
  "first_test",
  "production_order",
];
const token = () => randomBytes(24).toString("hex");
const hash = (value) => createHash("sha256").update(value).digest("hex");
function reference(n) {
  const base = `90000${n}`;
  const sum = [...base]
    .reverse()
    .reduce((s, v, i) => s + Number(v) * [7, 3, 1][i % 3], 0);
  return base + ((10 - (sum % 10)) % 10);
}
export function periodEnd(iso) {
  const date = new Date(iso),
    day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + OFFER.months);
  const last = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.toISOString();
}

/** Local, single-process prototype. Never connect this store to real banking or mail. */
export class PreviewStore {
  constructor(file, now = () => Date.now()) {
    this.file = file;
    this.now = now;
    this.data =
      file && existsSync(file)
        ? JSON.parse(readFileSync(file, "utf8"))
        : { version: 1, orders: [], outbox: [] };
    if (this.data.version !== 1)
      fail("Tuntematon paikallisen tallenteen versio.", 500);
    this.challenges = new Map();
    this.sessions = new Map();
    this.rates = new Map();
  }
  save() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2), {
      mode: 0o600,
    });
    renameSync(`${this.file}.tmp`, this.file);
  }
  stamp() {
    return new Date(this.now()).toISOString();
  }
  event(order, kind, evidence = "local simulation") {
    if (!order.events.some((e) => e.kind === kind))
      order.events.push({ kind, at: this.stamp(), evidence });
  }
  message(order, kind, body, to = order.email) {
    this.data.outbox.push({
      id: token(),
      orderId: order.id,
      at: this.stamp(),
      to,
      kind,
      body,
      orderLink: `/__review/orders/#order=${order.id}&key=${hash(`${order.idempotencyKey}:${order.id}`)}`,
    });
  }
  order(id) {
    return (
      this.data.orders.find((o) => o.id === id) ||
      fail("Tilausta ei löydy.", 404)
    );
  }
  publicOrder(order) {
    const safe = { ...order };
    delete safe.guestHash;
    delete safe.idempotencyKey;
    delete safe.fingerprint;
    return structuredClone(safe);
  }
  create(input, key) {
    if (!/^[\w-]{16,80}$/.test(key || ""))
      fail("Tilaustunniste puuttuu. Lataa sivu uudelleen.");
    const details = validateOrderInput(input);
    const fingerprint = hash(JSON.stringify(details));
    const existing = this.data.orders.find((o) => o.idempotencyKey === key);
    if (existing) {
      if (existing.fingerprint !== fingerprint)
        fail(
          "Tällä tunnisteella on jo toinen tilaus. Aloita uusi tilaus.",
          409,
        );
      // The secret is deterministic for retries but the random idempotency key is never returned.
      return {
        order: this.publicOrder(existing),
        guestToken: hash(`${key}:${existing.id}`),
      };
    }
    const id = token(),
      guestToken = hash(`${key}:${id}`);
    const order = {
      id,
      ...details,
      offer: { ...OFFER },
      createdAt: this.stamp(),
      idempotencyKey: key,
      fingerprint,
      guestHash: hash(guestToken),
      reference: reference(this.data.orders.length + 1001),
      events: [],
      invoice: null,
      payment: null,
      credit: null,
      entitlement: null,
      production: null,
    };
    this.event(order, "submitted");
    this.data.orders.push(order);
    this.message(
      order,
      "Tilaus vastaanotettu",
      "Kiitos tilauksesta. Tarkistamme tiedot ja vahvistamme laskun sekä aloitusajan. Tämä on paikallinen harjoitustilaus, ei oikea osto.",
    );
    this.save();
    return { order: this.publicOrder(order), guestToken };
  }
  authorize(id, guestToken, sessionToken) {
    const order = this.order(id),
      session = this.sessions.get(sessionToken);
    if (guestToken && hash(guestToken) === order.guestHash)
      return this.publicOrder(order);
    if (
      session &&
      session.expires > this.now() &&
      session.email === order.email
    )
      return this.publicOrder(order);
    fail("Avaa tilauksen oma linkki tai kirjaudu sähköpostikoodilla.", 401);
  }
  advance(id, action, input = {}) {
    const order = this.order(id);
    switch (action) {
      case "invoice":
        if (!order.invoice) {
          const invoice = {
            number: `ESI-${new Date(this.now()).getUTCFullYear()}-${order.reference}`,
            issuedAt: this.stamp(),
            dueAt: new Date(
              this.now() + ISSUER.paymentDays * 86400000,
            ).toISOString(),
          };
          order.invoice = {
            ...invoice,
            document: createInvoiceSnapshot(order, invoice),
          };
          this.event(order, "invoiced", "reviewer approved simulated invoice");
          this.message(
            order,
            "Lasku (PDF, demo)",
            "Lasku on liitteenä. Näet tilauksen tilanteen omasta tilauslinkistä. Älä maksa demolaskua.",
            order.billingEmail,
          );
          if (order.billing === "einvoice")
            this.message(
              order,
              "Verkkolaskun lähetysjono (demo)",
              `Osoite ${order.einvoice}, operaattori ${order.operator}. Ei lähetetty.`,
              order.einvoice,
            );
        }
        break;
      case "payment":
        if (!order.invoice) fail("Hyväksy lasku ensin.", 409);
        if (
          input.reference !== order.reference ||
          input.amountCents !== order.offer.totalCents
        )
          fail(
            "Viite tai summa ei täsmää laskuun. Maksua ei kohdistettu.",
            409,
          );
        if (!order.payment) {
          order.payment = {
            at: this.stamp(),
            reference: input.reference,
            amountCents: input.amountCents,
            evidence: "synthetic bank transaction",
          };
          this.event(
            order,
            "paid",
            "synthetic bank transaction matched by reference and amount",
          );
        }
        break;
      case "credit":
        if (!order.invoice) fail("Hyväksy lasku ensin.", 409);
        if (!order.credit) {
          order.credit = {
            at: this.stamp(),
            reason: required(input.reason, "laskutusluvan perustelu"),
          };
          this.event(order, "credit_approved", order.credit.reason);
        }
        break;
      case "activate":
        if (!order.payment && !order.credit)
          fail(
            "Aktivointi edellyttää kohdistettua maksua tai erikseen hyväksyttyä laskutuslupaa.",
            409,
          );
        if (!/^demo-[a-z0-9-]{3,60}$/.test(input.tenant || ""))
          fail(
            "Käytä tässä vain demo-alkuista testiympäristön asiakastunnistetta.",
          );
        if (order.entitlement && order.entitlement.tenant !== input.tenant)
          fail("Tilaus on jo aktivoitu toiselle testiasiakkaalle.", 409);
        if (!order.entitlement) {
          order.entitlement = {
            tenant: input.tenant,
            startsAt: this.stamp(),
            endsAt: periodEnd(this.stamp()),
            simulated: true,
          };
          this.event(
            order,
            "activated",
            "reviewer confirmed synthetic test-tenant mapping",
          );
          this.message(
            order,
            "Simulaattorin käyttöoikeus (demo)",
            "Kolmen kuukauden testijakso on alkanut. Käyttöohjeet: /bank-simulator/ ja /wsapi_v2/. Tuotannossa aktivointi tehdään hallitulla prosessilla; tässä ei luotu oikeaa tunnusta.",
          );
        }
        break;
      case "first_test":
        if (
          !order.entitlement ||
          Date.parse(order.entitlement.endsAt) <= this.now()
        )
          fail("Aktiivinen testikäyttöoikeus tarvitaan ensin.", 409);
        this.event(
          order,
          "first_test",
          "synthetic successful list/download cycle",
        );
        break;
      case "production_order":
        if (!order.events.some((e) => e.kind === "first_test"))
          fail(
            "Tässä kokeilupolussa kirjataan ensin onnistunut simulaattoritesti.",
            409,
          );
        if (!order.production) {
          order.production = {
            product: "file-exchange",
            at: this.stamp(),
            evidence: "synthetic purchase agreement",
            paymentConfirmed: false,
          };
          this.event(order, "production_order");
        }
        break;
      default:
        fail("Tuntematon toimenpide.");
    }
    this.save();
    return this.publicOrder(order);
  }
  requestCode(address) {
    const normalized = email(address),
      now = this.now();
    const previous = (this.rates.get(normalized) || []).filter(
      (t) => now - t < 3600000,
    );
    if (previous.length >= 5 || previous.some((t) => now - t < 30000))
      fail("Odota ennen uuden koodin pyyntöä.", 429);
    this.rates.set(normalized, [...previous, now]);
    for (const [id, challenge] of this.challenges)
      if (challenge.email === normalized || challenge.expires <= now)
        this.challenges.delete(id);
    const challengeId = token(),
      code = String(randomInt(1000000)).padStart(6, "0");
    this.challenges.set(challengeId, {
      email: normalized,
      digest: hash(code),
      expires: now + 600000,
      attempts: 0,
    });
    if (this.data.orders.some((o) => o.email === normalized)) {
      // OTP never goes to disk: the reviewer reads this transient simulated mailbox.
      this.challenges.get(challengeId).demoCode = code;
    }
    return {
      challengeId,
      message:
        "Jos osoitteella on tilauksia, lähetämme kirjautumiskoodin. Koodi on voimassa 10 minuuttia.",
    };
  }
  verifyCode(id, code) {
    const challenge = this.challenges.get(id);
    if (
      !challenge ||
      challenge.expires <= this.now() ||
      challenge.attempts >= 5 ||
      !challenge.demoCode
    )
      fail("Koodi on virheellinen tai vanhentunut.", 401);
    challenge.attempts++;
    if (!/^\d{6}$/.test(code || "") || hash(code) !== challenge.digest)
      fail("Koodi on virheellinen tai vanhentunut.", 401);
    this.challenges.delete(id);
    const sessionToken = token();
    this.sessions.set(sessionToken, {
      email: challenge.email,
      expires: this.now() + 1800000,
    });
    return {
      sessionToken,
      orders: this.data.orders
        .filter((o) => o.email === challenge.email)
        .map((o) => this.publicOrder(o)),
    };
  }
  portal(sessionToken) {
    const session = this.sessions.get(sessionToken);
    if (!session || session.expires <= this.now())
      fail("Kirjaudu sähköpostikoodilla.", 401);
    return this.data.orders
      .filter((o) => o.email === session.email)
      .map((o) => this.publicOrder(o));
  }
  review() {
    const counts = Object.fromEntries(
      STAGES.map((s) => [
        s,
        this.data.orders.filter((o) => o.events.some((e) => e.kind === s))
          .length,
      ]),
    );
    return {
      orders: this.data.orders.map((o) => this.publicOrder(o)),
      outbox: this.data.outbox,
      codes: [...this.challenges.values()]
        .filter((c) => c.demoCode && c.expires > this.now() && c.attempts < 5)
        .map((c) => ({
          email: c.email,
          code: c.demoCode,
          expires: new Date(c.expires).toISOString(),
        })),
      counts,
      credit: this.data.orders.filter((o) => o.credit && !o.payment).length,
      sources: [...new Set(this.data.orders.map((o) => o.source))].map(
        (source) => ({
          source,
          orders: this.data.orders.filter((o) => o.source === source).length,
        }),
      ),
    };
  }
}
