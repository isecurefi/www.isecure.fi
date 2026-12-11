export const OFFER = Object.freeze({
  product: "bank-simulator",
  netCents: 15000,
  vatCents: 3825,
  totalCents: 18825,
  months: 3,
  version: "local-review-v1",
});
export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
export function required(value, label, max = 180) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max ||
    [...value].some((char) => char.charCodeAt(0) < 32)
  )
    fail(`Tarkista ${label}.`);
  return value.trim();
}
export function email(value) {
  const result = required(value, "sähköpostiosoite").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result))
    fail("Tarkista sähköpostiosoite.");
  return result;
}
export function validBusinessId(value) {
  if (!/^\d{7}-\d$/.test(value)) return false;
  const remainder =
    [...value.slice(0, 7)].reduce(
      (sum, n, i) => sum + Number(n) * [7, 9, 10, 5, 8, 4, 2][i],
      0,
    ) % 11;
  return (
    remainder !== 1 &&
    Number(value[8]) === (remainder === 0 ? 0 : 11 - remainder)
  );
}
export function validateOrderInput(input) {
  const details = {
    company: required(input.company, "yrityksen nimi"),
    businessId: required(input.businessId, "Y-tunnus", 9),
    name: required(input.name, "tilaajan nimi"),
    email: email(input.email),
    billing: input.billing === "einvoice" ? "einvoice" : "email",
    billingEmail: email(input.billingEmail || input.email),
    address: required(input.address, "laskutusosoite"),
    accountEmail: input.accountEmail ? email(input.accountEmail) : null,
    einvoice:
      input.billing === "einvoice"
        ? required(input.einvoice, "verkkolaskuosoite", 50)
        : null,
    operator:
      input.billing === "einvoice"
        ? required(input.operator, "operaattoritunnus", 50)
        : null,
    source: [
      "homepage",
      "simulator",
      "camt-053",
      "camt-054",
      "pain-002",
    ].includes(input.source)
      ? input.source
      : "direct",
  };
  if (!validBusinessId(details.businessId))
    fail("Tarkista Y-tunnuksen muoto ja tarkistusnumero.");
  if (input.terms !== true) fail("Hyväksy tilauksen ehdot.");
  return details;
}
