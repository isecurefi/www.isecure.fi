import QRCode from "qrcode";
import { readFile } from "node:fs/promises";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  invoiceView,
  money,
  dateFi,
  formattedIban,
  paymentQrPayload,
} from "./invoice.mjs";

// Finnish Finanssiala QR profile, July 2015 §8: BCD/001, UTF-8,
// structured domestic reference and the due date in beneficiary information.
export function qrPayload(order) {
  const invoice = invoiceView(order);
  return paymentQrPayload(invoice);
}
export const qrSvg = (order) =>
  QRCode.toString(qrPayload(order), {
    type: "svg",
    margin: 4,
    errorCorrectionLevel: "M",
  });

export async function invoicePdf(
  order,
  logoPath = new URL(
    "../../public/images/isecure-small-logo.png",
    import.meta.url,
  ),
) {
  const invoice = invoiceView(order),
    seller = invoice.seller;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`ISECure Oy - Lasku ${invoice.number}`);
  pdf.setAuthor(seller.name);
  pdf.setSubject(invoice.preview ? "Laskun paikallinen esikatselu" : "Lasku");
  pdf.setCreationDate(new Date(`${invoice.issuedDate}T12:00:00Z`));
  pdf.setModificationDate(new Date(`${invoice.issuedDate}T12:00:00Z`));
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595.28, 841.89]);
  const ink = rgb(0.08, 0.13, 0.17),
    muted = rgb(0.33, 0.38, 0.42),
    line = rgb(0.78, 0.82, 0.84),
    pale = rgb(0.94, 0.96, 0.96);
  const text = (value, x, top, size = 9, strong = false, color = ink) =>
    page.drawText(String(value), {
      x,
      y: 841.89 - top - size,
      size,
      font: strong ? bold : regular,
      color,
    });
  const right = (value, x, top, size = 9, strong = false) =>
    text(
      value,
      x - (strong ? bold : regular).widthOfTextAtSize(String(value), size),
      top,
      size,
      strong,
    );
  const rule = (top) =>
    page.drawLine({
      start: { x: 34, y: 841.89 - top },
      end: { x: 561, y: 841.89 - top },
      thickness: 0.6,
      color: line,
    });
  const rect = (x, top, width, height, color = pale) =>
    page.drawRectangle({ x, y: 841.89 - top - height, width, height, color });
  const wrap = (value, x, top, width, size = 9, strong = false) => {
    const font = strong ? bold : regular;
    let row = "",
      y = top;
    for (const word of String(value).split(/\s+/)) {
      const candidate = row ? `${row} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        row = candidate;
        continue;
      }
      if (row) {
        text(row, x, y, size, strong);
        y += size + 4;
        row = "";
      }
      for (const char of word) {
        if (font.widthOfTextAtSize(row + char, size) > width && row) {
          text(row, x, y, size, strong);
          y += size + 4;
          row = "";
        }
        row += char;
      }
    }
    if (row) {
      text(row, x, y, size, strong);
      y += size + 4;
    }
    return y;
  };
  // Reject unsupported glyphs explicitly; never replace a customer's name with '?'.
  try {
    regular.encodeText(JSON.stringify(invoice));
  } catch {
    throw Object.assign(
      new Error(
        "Laskun tekstissä on merkki, jota laskufontti ei tue. Tarkista nimi ja osoite.",
      ),
      { status: 422 },
    );
  }
  const logo = await pdf.embedPng(await readFile(logoPath));
  page.drawImage(logo, {
    x: 40,
    y: 841.89 - 73,
    width: 95,
    height: (95 * logo.height) / logo.width,
  });
  text(seller.name, 40, 82, 10, true);
  text(seller.street, 40, 98);
  text(seller.city, 40, 112);
  text("Lasku", 320, 40, 24, true);
  const meta = [
    ["Laskunumero", invoice.number],
    ["Laskupäivä", dateFi(invoice.issuedDate)],
    ["Maksuehdot", seller.paymentTerms],
    ["Eräpäivä", dateFi(invoice.dueDate)],
    ["Viivästyskorko", seller.lateInterest],
    ["Huomautusaika", `${seller.complaintDays} pv`],
  ];
  for (const [i, [label, value]] of meta.entries()) {
    rect(320, 86 + i * 20, 112, 20);
    text(label, 327, 91 + i * 20, 9, true);
    text(value, 439, 91 + i * 20, 9);
  }
  text("Laskutusosoite", 40, 154, 8, false, muted);
  let buyerBottom = wrap(invoice.buyer.name, 40, 169, 252, 11, true);
  buyerBottom = wrap(invoice.buyer.address, 40, buyerBottom + 4, 252, 9);
  text(`Y-tunnus: ${invoice.buyer.businessId}`, 40, buyerBottom + 5, 9);
  const tableTop =
    wrap(
      invoice.serviceDescription,
      34,
      Math.max(254, buyerBottom + 35),
      527,
      10,
    ) + 20;
  rect(34, tableTop, 527, 28);
  const headers = [
    ["Tuote / Selite", 40],
    ["Lkm", 305],
    ["Yks.", 334],
    ["Hinta", 397],
    ["ALV-%", 443],
    ["Veroton", 499],
    ["Yhteensä", 555],
  ];
  for (const [label, x] of headers) {
    if (x < 300) text(label, x, tableTop + 9, 9, true);
    else right(label, x, tableTop + 9, 8, true);
  }
  const item = invoice.lines[0],
    rowTop = tableTop + 40;
  text(item.description, 40, rowTop, 10);
  right(money(item.quantity * 100), 305, rowTop);
  right(item.unit, 334, rowTop);
  right(money(item.unitNetCents), 397, rowTop);
  right("25,5", 443, rowTop);
  right(money(item.netCents), 499, rowTop);
  right(money(item.totalCents), 555, rowTop);
  rule(rowTop + 25);
  const totalTop = rowTop + 44;
  [
    ["Yhteensä (ALV 0 %)", invoice.netCents],
    ["ALV 25,5 %", invoice.vatCents],
    ["Yhteensä (sis. ALV)", invoice.totalCents],
  ].forEach(([label, cents], i) => {
    text(label, 322, totalTop + i * 21, 10);
    right(`${money(cents)} EUR`, 555, totalTop + i * 21, 10);
  });
  rect(316, totalTop + 69, 245, 32);
  text("Maksettavaa", 324, totalTop + 78, 11, true);
  right(`${money(invoice.totalCents)} EUR`, 553, totalTop + 78, 13, true);
  let taxTop = Math.max(536, totalTop + 125);
  if (taxTop + 36 > 621) {
    page = pdf.addPage([595.28, 841.89]);
    text(seller.name, 40, 40, 18, true);
    text(`Lasku ${invoice.number} - erittely ja maksutiedot`, 40, 73, 11);
    taxTop = 118;
  }
  text("ALV-erittely", 40, taxTop, 10, true);
  right("Netto", 195, taxTop, 9, true);
  right("ALV", 246, taxTop, 9, true);
  right("Brutto", 305, taxTop, 9, true);
  text("ALV 25,5 %", 40, taxTop + 19);
  right(money(invoice.netCents), 195, taxTop + 19);
  right(money(invoice.vatCents), 246, taxTop + 19);
  right(money(invoice.totalCents), 305, taxTop + 19);
  rule(621);
  text("Maksutiedot", 40, 634, 11, true);
  const payment = [
    ["Saaja", seller.name],
    ["Pankki", `${seller.bank} / ${seller.bic}`],
    ["IBAN", formattedIban(seller.iban)],
    ["Viitenumero", invoice.reference],
    ["Eräpäivä", dateFi(invoice.dueDate)],
    ["Yhteensä", `${money(invoice.totalCents)} EUR`],
  ];
  payment.forEach(([label, value], i) => {
    text(label, 40, 656 + i * 16, 9, true);
    text(value, 132, 656 + i * 16, 10, i === 2 || i === 3);
  });
  const png = await QRCode.toBuffer(qrPayload(order), {
    type: "png",
    width: 480,
    margin: 4,
    errorCorrectionLevel: "M",
  });
  page.drawImage(await pdf.embedPng(png), {
    x: 454,
    y: 841.89 - 744,
    width: 99,
    height: 99,
  });
  text("Maksun QR-koodi", 462, 746, 7, false, muted);
  for (const [index, invoicePage] of pdf.getPages().entries()) {
    page = invoicePage;
    right(`Sivu ${index + 1} / ${pdf.getPageCount()}`, 555, 46, 8);
    rule(762);
    text(`${seller.name} | ${seller.street} | ${seller.city}`, 40, 774, 8);
    text(
      `Y-tunnus ${seller.businessId} | ALV ${seller.vatId} | Kotikunta: ${seller.domicile}`,
      40,
      786,
      8,
    );
    text(`${seller.email} | ${seller.phone} | ${seller.website}`, 40, 798, 8);
    text(
      invoice.preview
        ? "Esikatselu - ei lähetetty eikä kirjattu laskutukseen."
        : "Säilytä lasku kirjanpitoa varten.",
      40,
      818,
      8,
      false,
      muted,
    );
  }
  return Buffer.from(await pdf.save());
}
