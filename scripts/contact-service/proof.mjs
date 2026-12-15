import { createHmac, randomInt } from "node:crypto";
import { createChallenge, verifySolution } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/pbkdf2";

const algorithm = "PBKDF2/SHA-256";
const cost = 2500;
const lifetime = 300;

// Supply the audience, action and source address from the server. Never accept
// those bindings from a form. Each deployment owns a separate signing key.
export function proofService({ key, audience, action, ip, now }) {
  if (typeof key !== "string" || key.length < 32 || !audience || !action || !ip)
    throw Error("Missing challenge configuration");
  const hash = (...parts) =>
    createHmac("sha256", key)
      .update(JSON.stringify([audience, action, ...parts]))
      .digest("hex");
  const options = { hmacSignatureSecret: hash("signature"), deriveKey };
  const binding = (expires) => hash("binding", ip, expires);
  return {
    source: hash("rate", ip),
    issue() {
      const expiresAt = now + lifetime;
      return createChallenge({
        ...options,
        algorithm,
        cost,
        counter: randomInt(900, 1801),
        expiresAt,
        data: { action, source: binding(expiresAt) },
      });
    },
    async verify(payload) {
      try {
        if (typeof payload !== "string" || !payload || payload.length > 4096)
          return;
        const { challenge, solution } = JSON.parse(atob(payload));
        const { parameters: p } = challenge;
        if (
          p.algorithm !== algorithm ||
          p.cost !== cost ||
          !Number.isSafeInteger(p.expiresAt) ||
          p.expiresAt <= now ||
          p.expiresAt > now + lifetime ||
          p.data?.source !== binding(p.expiresAt) ||
          p.data?.action !== action ||
          !/^[a-f0-9]{32}$/.test(p.nonce) ||
          !Number.isSafeInteger(solution.counter) ||
          solution.counter < 0 ||
          solution.counter > 1800
        )
          return;
        const result = await verifySolution({
          ...options,
          challenge,
          solution,
        });
        // The caller must atomically consume this nonce with the action's rate limit.
        if (result.verified)
          return { nonce: p.nonce, ttl: p.expiresAt + lifetime };
      } catch {
        return;
      }
    },
  };
}
