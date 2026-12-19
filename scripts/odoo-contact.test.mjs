import { test } from "node:test";
import assert from "node:assert/strict";
import { contactContext, odooEntry } from "../src/scripts/odooContact.mjs";
test("Odoo journey retains public categories only", () => {
  const link = new URL(
    "https://www.isecure.fi/odoo/?app=isecure_maventa&user=test@example.org",
  );
  assert.equal(odooEntry(link, "https://apps.odoo.com/"), "apps");
  assert.equal(odooEntry(link, "https://apps.odoo.com.example.org/"), "module");
  link.searchParams.set("app", "isecure_invalid");
  assert.equal(odooEntry(link, ""), "page");
  for (const value of [
    "apps/none",
    "module/catalog",
    "page/bank_payment",
    "page/reconciliation",
    "page/mobilepay",
    "apps/maventa",
    "apps/bank_statement",
  ])
    assert.equal(contactContext("#contact:odoo:" + value), value);
  for (const hash of [
    "#contact",
    "#other:odoo:page/none",
    "#contact:odoo:page/none?email=buyer",
    "#contact:odoo:page/test",
    "",
  ])
    assert.equal(contactContext(hash), undefined);
});
