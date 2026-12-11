// Verified against Fennoa invoices 20160609174 / 20160609171 and the
// sales-invoice-enabled account in ~/fennoa_export/pankki/pankkitilit.json.
export const ISSUER = Object.freeze({
  name: "ISECure Oy",
  businessId: "2296336-9",
  vatId: "FI22963369",
  street: "Vattuniemenkatu 10 B 45",
  city: "00210 HELSINKI",
  domicile: "Helsinki, Finland",
  email: "dan.forsberg@isecure.fi",
  phone: "+358404835507",
  website: "www.isecure.fi",
  bank: "Nordea",
  iban: "FI3110203000137842",
  bic: "NDEAFIHH",
  paymentDays: 14,
  paymentTerms: "14 päivää netto",
  // Terms reproduced from the supplied invoices, not a statutory-rate claim.
  lateInterest: "7,50 %",
  complaintDays: 8,
});
export function validIban(value) {
  if (!/^FI\d{16}$/.test(value || "")) return false;
  return BigInt(value.slice(4) + "1518" + value.slice(2, 4)) % 97n === 1n;
}
export function validReference(value) {
  if (!/^[1-9]\d{3,19}$/.test(value || "")) return false;
  const digits = [...value].map(Number),
    check = digits.pop();
  const sum = digits.reverse().reduce((s, d, i) => s + d * [7, 3, 1][i % 3], 0);
  return check === (10 - (sum % 10)) % 10;
}
export const money = (cents) =>
  (cents / 100).toLocaleString("fi-FI", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const formattedIban = (iban) => iban.match(/.{1,4}/g).join(" ");
export function dateISO(value) {
  if (!Number.isFinite(Date.parse(value)))
    throw new Error("Virheellinen laskun päiväys.");
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Helsinki",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}
export const dateFi = (value) => dateISO(value).split("-").reverse().join(".");
export function createInvoiceSnapshot(order, invoice) {
  const { netCents, vatCents, totalCents, months } = order.offer;
  if (
    ![netCents, vatCents, totalCents, months].every(Number.isSafeInteger) ||
    months <= 0 ||
    netCents <= 0 ||
    netCents % months !== 0 ||
    vatCents !== Math.round((netCents * 255) / 1000) ||
    totalCents !== netCents + vatCents
  )
    throw new Error("Laskun summat eivät täsmää.");
  if (!validIban(ISSUER.iban) || !validReference(order.reference))
    throw new Error("Virheelliset laskun maksutiedot.");
  if (!order.company?.trim() || !order.address?.trim())
    throw new Error("Laskun ostajan nimi tai osoite puuttuu.");
  if (
    !invoice.number ||
    Date.parse(invoice.dueAt) < Date.parse(invoice.issuedAt)
  )
    throw new Error("Virheelliset laskun tunnistetiedot.");
  return {
    version: 1,
    preview: true,
    number: invoice.number,
    issuedDate: dateISO(invoice.issuedAt),
    dueDate: dateISO(invoice.dueAt),
    seller: { ...ISSUER },
    buyer: {
      name: order.company,
      businessId: order.businessId,
      address: order.address,
      contact: order.name,
      email: order.billingEmail,
    },
    reference: order.reference,
    currency: "EUR",
    lines: [
      {
        description: "Pankkisimulaattori",
        quantity: months,
        unit: "kk",
        unitNetCents: netCents / months,
        vatPercent: 25.5,
        netCents,
        vatCents,
        totalCents,
      },
    ],
    netCents,
    vatCents,
    totalCents,
    serviceDescription: `Ennakkolasku: pankkisimulaattorin ${months} kuukauden käyttöjakso aktivoinnista. Aloitus vahvistetaan erikseen.`,
  };
}
export function invoiceView(order) {
  if (!order.invoice) throw new Error("Laskua ei ole vielä hyväksytty.");
  // Compatibility only with the previous local preview fixture. All new
  // invoices retain an issue-time snapshot rather than reading mutable orders.
  return structuredClone(
    order.invoice.document || createInvoiceSnapshot(order, order.invoice),
  );
}

export function paymentQrPayload(invoice) {
  if (!validIban(invoice.seller.iban) || !validReference(invoice.reference))
    throw new Error("Virheelliset QR-maksutiedot.");
  return [
    "BCD",
    "001",
    "1",
    "SCT",
    invoice.seller.bic,
    invoice.seller.name,
    invoice.seller.iban,
    `EUR${(invoice.totalCents / 100).toFixed(2)}`,
    "",
    invoice.reference,
    "",
    `ReqdExctnDt/${invoice.dueDate}`,
  ].join("\n");
}
