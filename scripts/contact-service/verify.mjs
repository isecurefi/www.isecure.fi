// Operator-only acceptance test against the immutable, delivery-disabled alias target.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { solveChallenge } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/pbkdf2";
import { origin } from "./contact.mjs";

const name = "isecure-website-contact";
const aws = (...args) =>
  JSON.parse(
    execFileSync(
      "aws",
      ["--region", "eu-west-1", "--output", "json", "--no-cli-pager", ...args],
      { encoding: "utf8" },
    ),
  );
const config = aws(
  "lambda",
  "get-function-configuration",
  "--function-name",
  name,
  "--qualifier",
  "current",
);
assert.equal(config.Environment.Variables.DELIVERY, "verify");
assert.match(config.Version, /^\d+$/);
assert.equal(
  config.FunctionArn,
  "arn:aws:lambda:eu-west-1:589434896614:function:" + name + ":current",
);
const dir = mkdtempSync(join(tmpdir(), "contact-verify-"));
const out = join(dir, "reply.json");
const sourceIp =
  "2001:db8::" +
  randomBytes(2).toString("hex") +
  ":" +
  randomBytes(2).toString("hex");
function invoke(form) {
  const event = {
    routeKey: form ? "POST /contact" : "GET /challenge",
    headers: { origin, "content-type": "application/json" },
    requestContext: { http: { sourceIp } },
    body: JSON.stringify(form),
  };
  const reply = aws(
    "lambda",
    "invoke",
    "--function-name",
    name,
    "--qualifier",
    config.Version,
    "--payload",
    Buffer.from(JSON.stringify(event)).toString("base64"),
    "--cli-binary-format",
    "base64",
    out,
  );
  assert.equal(reply.StatusCode, 200);
  assert.ok(!reply.FunctionError);
  const result = JSON.parse(readFileSync(out));
  return { status: result.statusCode, ...JSON.parse(result.body) };
}
try {
  for (let i = 1; i <= 6; i++) {
    const { status, ...challenge } = invoke();
    assert.equal(status, 200);
    assert.equal(challenge.parameters.data.action, "contact-preview");
    const solution = await solveChallenge({ challenge, deriveKey });
    const form = {
      name: "Test Person",
      email: "test@example.invalid",
      company: "",
      topic: "Sales",
      message: "Synthetic delivery-disabled verification",
      website: "",
      captcha: btoa(JSON.stringify({ challenge, solution })),
    };
    if (i === 1) {
      assert.equal(invoke({ ...form, website: "filled" }).status, 400);
      assert.equal(invoke({ ...form, captcha: "" }).status, 400);
    }
    const result = invoke(form);
    if (i <= 5)
      assert.deepEqual(result, { status: 200, verified: true, sent: false });
    else assert.deepEqual(result, { status: 429, error: "limit" });
    if (i === 1)
      assert.deepEqual(invoke(form), { status: 403, error: "captcha" });
    console.log("Submission", i, result.status);
  }
  console.log(
    "PASS honeypot, mandatory proof, replay and rolling quota. No delivery.",
  );
} finally {
  rmSync(dir, { recursive: true });
}
