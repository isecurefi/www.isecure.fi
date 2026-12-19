import { isOdooContext } from "../../src/scripts/odooContact.mjs";
import { proofService } from "./proof.mjs";
export const origin = "https://www.isecure.fi";
const topics = new Set([
  "Myynti",
  "Tekninen kysymys",
  "Tuki",
  "Sales",
  "Technical question",
  "Support",
  "Försäljning",
  "Teknisk fråga",
]);
function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  };
}
function readForm(event) {
  if (
    event.isBase64Encoded ||
    typeof event.body !== "string" ||
    Buffer.byteLength(event.body) > 12288 ||
    event.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  )
    return;
  let form;
  try {
    form = JSON.parse(event.body);
  } catch {
    return;
  }
  const keys = [
    "name",
    "email",
    "company",
    "topic",
    "message",
    "captcha",
    "website",
  ];
  if (form && Object.hasOwn(form, "odoo")) {
    if (!isOdooContext(form.odoo)) return;
    keys.push("odoo");
  }
  if (
    !form ||
    Object.keys(form).length !== keys.length ||
    keys.some((k) => typeof form[k] !== "string")
  )
    return;
  const { name, email, company, topic, message, captcha } = form;
  if (
    !/^[\p{L}][\p{L} .'-]{0,48}\p{L}$/u.test(name) ||
    name.length > 50 ||
    email.length > 254 ||
    !/^[^\s<>@]+@[^\s<>@]+$/u.test(email) ||
    company.length > 80 ||
    /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name + email + company) ||
    !topics.has(topic) ||
    message.trim().length < 10 ||
    message.length > 1000 ||
    /\p{Cc}/u.test(message.replace(/[\n\r\t]/g, "")) ||
    !captcha ||
    captcha.length > 4096 ||
    form.website !== ""
  )
    return;
  return form;
}

export function contactHandler({
  secret,
  allowChallenge,
  consume,
  publish,
  scope = "contact",
  now = () => Math.floor(Date.now() / 1000),
}) {
  return async (event) => {
    const ip = event.requestContext?.http?.sourceIp;
    const route = event.routeKey;
    if (
      !ip ||
      event.headers?.origin !== origin ||
      !["GET /challenge", "POST /contact"].includes(route)
    )
      return response(403, { error: "denied" });
    const form = route === "POST /contact" ? readForm(event) : null;
    if (route === "POST /contact" && !form)
      return response(400, { error: "invalid" });
    try {
      const key = await secret();
      const time = now();
      const proofs = proofService({
        key,
        audience: origin,
        action: scope,
        ip,
        now: time,
      });
      if (!form) {
        if (!(await allowChallenge(proofs.source, time)))
          return response(429, { error: "limit" });
        return response(200, await proofs.issue());
      }
      const proof = await proofs.verify(form.captcha);
      if (!proof) return response(403, { error: "captcha" });
      const reserved = await consume(proofs.source, proof, time);
      if (reserved === "used") return response(403, { error: "captcha" });
      if (reserved === "limit") return response(429, { error: "limit" });
      if (reserved !== "ok") throw Error();
      const { name, email, company, topic, message } = form;
      const result = await publish({
        Subject: (
          "ISECure contact [" +
          topic +
          "]: " +
          name +
          " <" +
          email +
          ">"
        ).slice(0, 100),
        Message:
          "From: " +
          name +
          " <" +
          email +
          ">\nCompany: " +
          (company || "-") +
          "\nTopic: " +
          topic +
          (form.odoo ? "\nOdoo-Context: " + form.odoo : "") +
          "\nMessage:\n" +
          message,
      });
      if (result === "verified")
        return response(200, { verified: true, sent: false });
      if (result !== "sent") throw Error();
      return response(200, { sent: true });
    } catch {
      // Never log a submitted form, proof or upstream error.
      return response(503, { error: "unavailable" });
    }
  };
}
