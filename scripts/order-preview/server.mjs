import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { PreviewStore, OFFER, fail } from "./model.mjs";
import { ISSUER, invoiceView } from "./invoice.mjs";
import { invoicePdf, qrSvg } from "./documents.mjs";

export const BASE = "/__review/orders";
const assets = new Map([["/app.js", ["app.js", "text/javascript"]]]);
const sessionOf = (req) =>
  /(?:^|;\s*)order_preview_session=([a-f0-9]+)/.exec(
    req.headers.cookie || "",
  )?.[1];
export function safeRequest(req) {
  const host = req.headers.host;
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host || ""))
    fail("Local preview only.", 403);
  if (req.method !== "GET" && req.headers.origin !== `http://${host}`)
    fail("Same-origin requests only.", 403);
  if (req.headers["sec-fetch-site"] === "cross-site")
    fail("Cross-site access refused.", 403);
}
async function body(req) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    fail("JSON request required.", 415);
  let size = 0,
    text = "";
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 12000) fail("Request too large.", 413);
    text += chunk;
  }
  try {
    const result = JSON.parse(text);
    if (!result || typeof result !== "object" || Array.isArray(result))
      fail("Invalid object.");
    return result;
  } catch {
    fail("Invalid JSON.");
  }
}
export function middleware(store) {
  return async (req, res, next) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== BASE && !url.pathname.startsWith(`${BASE}/`))
      return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const send = (data, type = "application/json", status = 200) => {
      res.statusCode = status;
      res.setHeader("Content-Type", type);
      res.end(type === "application/json" ? JSON.stringify(data) : data);
    };
    try {
      safeRequest(req);
      const path = url.pathname.slice(BASE.length) || "/";
      // Astro renders the opt-in page using the real shared website components.
      if (req.method === "GET" && path === "/") return next();
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      );
      if (req.method === "GET" && assets.has(path)) {
        const [file, type] = assets.get(path);
        return send(await readFile(new URL(file, import.meta.url)), type);
      }
      if (req.method === "GET" && path === "/api/config")
        return send({ offer: OFFER, issuer: ISSUER });
      if (req.method === "GET" && path === "/api/portal")
        return send({ orders: store.portal(sessionOf(req)) });
      const match = /^\/api\/orders\/([a-f0-9]{48})(?:\/(invoice|qr))?$/.exec(
        path,
      );
      if (req.method === "GET" && match) {
        const order = store.authorize(
          match[1],
          req.headers["x-order-key"],
          sessionOf(req),
        );
        if (!match[2])
          return send({
            order,
            invoice: order.invoice ? invoiceView(order) : null,
          });
        if (!order.invoice) fail("Laskua ei ole vielä hyväksytty.", 409);
        if (match[2] === "qr") return send(await qrSvg(order), "image/svg+xml");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${order.invoice.number}.pdf"`,
        );
        return send(await invoicePdf(order), "application/pdf");
      }
      if (req.method === "POST") {
        const input = await body(req);
        if (path === "/api/orders")
          return send(store.create(input, req.headers["idempotency-key"]));
        if (path === "/api/code") return send(store.requestCode(input.email));
        if (path === "/api/login") {
          const result = store.verifyCode(input.challengeId, input.code);
          res.setHeader(
            "Set-Cookie",
            `order_preview_session=${result.sessionToken}; HttpOnly; SameSite=Strict; Path=${BASE}; Max-Age=1800`,
          );
          return send({ orders: result.orders });
        }
        if (path === "/api/logout") {
          store.sessions.delete(sessionOf(req));
          res.setHeader(
            "Set-Cookie",
            `order_preview_session=; HttpOnly; SameSite=Strict; Path=${BASE}; Max-Age=0`,
          );
          return send({ ok: true });
        }
      }
      fail("Not found.", 404);
    } catch (error) {
      send(
        {
          error: error.status
            ? error.message
            : "Paikallisen esikatselun käsittely epäonnistui.",
        },
        "application/json",
        error.status || 500,
      );
    }
  };
}
export function orderPreviewRoutes() {
  return {
    name: "isecure-local-order-page",
    hooks: {
      "astro:config:setup": ({ command, injectRoute }) => {
        if (command === "dev" && process.env.ISECURE_ORDER_PREVIEW === "1") {
          injectRoute({
            pattern: BASE,
            entrypoint: "./src/dev/OrderPreview.astro",
            prerender: false,
          });
        }
      },
    },
  };
}
export default function orderPreview() {
  return {
    name: "isecure-local-order-review",
    apply: "serve",
    configureServer(server) {
      if (process.env.ISECURE_ORDER_PREVIEW !== "1") return;
      const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));
      const store = new PreviewStore(
        resolve(root, ".order-preview/store.json"),
      );
      server.middlewares.use(middleware(store));
    },
  };
}
