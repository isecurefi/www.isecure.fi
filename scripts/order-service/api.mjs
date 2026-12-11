import { createService } from "./service.mjs";
import { dependencies } from "./aws.mjs";
import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from "@aws-sdk/client-secrets-manager";

const cookieName = "__Host-isecure-order";
const cookie = (value, age) =>
  `${cookieName}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
export function createApi(service, { origin, verifyHuman }) {
  return async (event) => {
    const headers = {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
      vary: "Origin",
    };
    try {
      const method = event.requestContext?.http?.method,
        path = event.rawPath;
      if (event.headers?.origin !== origin)
        return {
          statusCode: 403,
          headers,
          body: JSON.stringify({ error: "Pyyntö estetty." }),
        };
      if (method === "OPTIONS")
        return {
          statusCode: 204,
          headers: {
            ...headers,
            "access-control-allow-methods": "GET,POST,OPTIONS",
            "access-control-allow-headers": "Content-Type,Idempotency-Key",
          },
          body: "",
        };
      let input = {};
      if (method === "POST") {
        if (
          event.isBase64Encoded ||
          Buffer.byteLength(event.body || "") > 12000 ||
          !/^application\/json(?:;|$)/i.test(
            event.headers?.["content-type"] || "",
          )
        )
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: "Virheellinen pyyntö." }),
          };
        try {
          input = JSON.parse(event.body || "{}");
        } catch {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: "Virheellinen JSON." }),
          };
        }
        if (!input || typeof input !== "object" || Array.isArray(input))
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: "Virheellinen pyyntö." }),
          };
      }
      const session = (event.cookies || [])
        .flatMap((c) => c.split(";"))
        .map((c) => c.trim())
        .find((c) => c.startsWith(`${cookieName}=`))
        ?.slice(cookieName.length + 1);
      const ok = (data) => ({
        statusCode: 200,
        headers,
        body: JSON.stringify(data),
      });
      if (method === "GET" && path === "/offer") return ok(service.offer());
      if (method === "POST" && path === "/auth/code") {
        await verifyHuman(
          input.turnstileToken,
          event.requestContext?.http?.sourceIp,
        );
        return ok(
          await service.requestCode(input, event.requestContext.http.sourceIp),
        );
      }
      if (method === "POST" && path === "/auth/login")
        return {
          ...ok({ authenticated: true }),
          cookies: [cookie(await service.login(input), 1800)],
        };
      const user = await service.authenticate(session);
      if (method === "GET" && path === "/auth/session")
        return ok({ email: user.email });
      if (method === "POST" && path === "/auth/logout") {
        await service.logout(session);
        return { ...ok({}), cookies: [cookie("", 0)] };
      }
      if (method === "POST" && path === "/orders")
        return {
          ...ok(
            await service.createOrder(
              user,
              input,
              event.headers?.["idempotency-key"],
            ),
          ),
          statusCode: 201,
        };
      if (method === "GET" && path === "/orders")
        return ok({ orders: await service.listOrders(user) });
      const match = /^\/orders\/([a-f0-9]{64})(\/invoice)?$/.exec(path);
      if (method === "GET" && match)
        return ok(
          match[2]
            ? await service.download(user, match[1])
            : await service.getOrder(user, match[1]),
        );
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ error: "Ei löydy." }),
      };
    } catch (error) {
      const status = error.status || 503;
      if (status >= 500)
        console.error(
          JSON.stringify({
            event: "order_api_failure",
            requestId: event.requestContext?.requestId,
            code: "ORDER_API_UNAVAILABLE",
          }),
        );
      return {
        statusCode: status,
        headers,
        body: JSON.stringify({
          error:
            status < 500
              ? error.message
              : "Palvelu on tilapäisesti poissa käytöstä. Yritä uudelleen.",
        }),
      };
    }
  };
}
let api;
export async function handler(event) {
  try {
    if (!api) {
      const deps = await dependencies({ authentication: true });
      const secret = await new SecretsManagerClient({}).send(
        new GetSecretValueCommand({
          SecretId: process.env.TURNSTILE_SECRET_ARN,
        }),
      );
      api = createApi(createService(deps), {
        origin: deps.config.origin,
        verifyHuman: async (token, ip) => {
          if (typeof token !== "string" || token.length > 2048)
            throw Object.assign(new Error("Vahvista, että olet ihminen."), {
              status: 400,
            });
          const response = await fetch(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              signal: AbortSignal.timeout(5000),
              body: JSON.stringify({
                secret: secret.SecretString,
                response: token,
                remoteip: ip,
              }),
            },
          );
          const result = await response.json();
          if (
            !response.ok ||
            !result.success ||
            result.hostname !== new URL(deps.config.origin).hostname ||
            result.action !== "order-login"
          )
            throw Object.assign(
              new Error("Vahvistus epäonnistui. Yritä uudelleen."),
              { status: 400 },
            );
        },
      });
    }
    return await api(event);
  } catch {
    // Never log a SecretString JSON parse error: its message can contain the secret.
    console.error(
      JSON.stringify({
        event: "order_api_failure",
        code: "ORDER_API_INITIALIZATION_FAILED",
        requestId: event.requestContext?.requestId,
      }),
    );
    return {
      statusCode: 503,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "access-control-allow-origin": process.env.WEB_ORIGIN,
        "access-control-allow-credentials": "true",
        vary: "Origin",
      },
      body: JSON.stringify({
        error: "Palvelu on tilapäisesti poissa käytöstä. Yritä uudelleen.",
      }),
    };
  }
}
