import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const { outputText } = ts.transpileModule(
  readFileSync(
    new URL("../src/scripts/odooJourney.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
);
const marketplace =
  "https://apps.odoo.com/apps/modules/19.0/isecure_maventa?private=ignored";
function browser(initial = null) {
  const calls = [];
  let state = initial;
  const document = {
    referrer: "",
    body: { dataset: { analyticsLanguage: "en" } },
    getElementById: () => null,
  };
  const window = {
    gtag: (...args) => calls.push(args),
    history: { replaceState() {} },
    localStorage: {
      getItem: () => state,
      setItem: (_, v) => {
        state = v;
      },
      removeItem: () => {
        state = null;
      },
    },
  };
  const context = { window, document, URL, exports: {} };
  runInNewContext(outputText, context);
  function visit(tail = "", source = "") {
    window.location = new URL("https://www.isecure.fi/en/odoo/" + tail);
    document.referrer = source;
    context.exports.trackOdooJourney();
  }
  return { window, visit, calls, state: () => state };
}
test("Odoo referrals count once and each type of opt-in return counts once", () => {
  const b = browser();
  b.visit("?app=isecure_maventa&email=private", marketplace);
  b.visit("?app=isecure_mobilepay", marketplace);
  b.visit("#setup");
  b.visit("#registered-simulator");
  b.visit("#registered-simulator");
  b.visit("#registered-live");
  b.visit("#registered-live");
  assert.deepEqual(
    b.calls.map((c) => c[1]),
    ["odoo_referral", "odoo_simulator_signup", "sign_up"],
  );
  assert.ok(
    b.calls.every(
      (c) =>
        c[2].source_surface === "odoo_apps" &&
        c[2].item_id === "isecure_maventa",
    ),
  );
  assert.doesNotMatch(
    JSON.stringify([b.calls, b.state()]),
    /email|private|@|https:/u,
  );
});
test("No sign-up on direct, invalid, expired or unrecognized referrals", () => {
  for (const old of [
    null,
    "{",
    JSON.stringify({
      started: Date.now() - 30 * 86400000,
      app: "unknown",
      source: "odoo_apps",
    }),
    JSON.stringify({
      started: Date.now(),
      app: "private",
      source: "odoo_module",
    }),
  ]) {
    const b = browser(old);
    b.visit("?app=private", "https://apps.odoo.com.example.org/");
    b.visit("#registered-live");
    assert.equal(b.calls.length, 0);
  }
});
test("Module links without an Odoo Apps referrer are separate and only allow public app names", () => {
  const b = browser();
  b.visit("?app=isecure_bank_statement");
  b.visit("?private=1#registered-live");
  assert.equal(b.calls.length, 1);
  assert.equal(b.calls[0][2].source_surface, "odoo_module");
  const c = browser();
  c.visit("?app=private", marketplace);
  assert.equal(c.calls[0][2].item_id, "unknown");
});
test("Storage denial and disabled analytics do not interrupt setup", () => {
  const b = browser();
  Object.defineProperty(b.window, "localStorage", {
    get() {
      throw Error("denied");
    },
  });
  b.visit("", marketplace);
  b.window.gtag = undefined;
  b.visit("#registered-live");
  assert.equal(b.calls.length, 0);
});
