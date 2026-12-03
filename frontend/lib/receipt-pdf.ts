import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { receiptNumber, receiptRows, type Receipt } from "@/lib/receipts";

type Hotel = { address: string; phone: string; email: string };

const navy = rgb(0.08, 0.13, 0.22),
  grey = rgb(0.42, 0.4, 0.37),
  rule = rgb(0.91, 0.88, 0.83);

/** The built-in PDF fonts have no peso sign or most non-Latin letters, so those are spelled out or replaced. */
function printable(font: PDFFont, s: string) {
  return [...s.replaceAll("₱", "PHP ")]
    .map((c) => {
      try {
        font.encodeText(c);
        return c;
      } catch {
        return "?";
      }
    })
    .join("");
}

/** Splits text into lines no wider than the given width. */
function wrap(font: PDFFont, size: number, s: string, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of s.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}

/** A one-page A4 receipt with the same lines as the printable page, for attaching to the payment email. */
export async function receiptPdf(r: Receipt, hotel: Hotel) {
  const doc = await PDFDocument.create();
  const number = receiptNumber(r);
  doc.setTitle(`Cozy Palace receipt ${number}`);
  doc.setAuthor("Cozy Palace Hotel and Restaurant");
  const page = doc.addPage([595.28, 841.89]);
  const [regular, bold] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
  ]);
  const left = 56,
    right = 539;
  let y = 780;
  const write = (
    s: string,
    o: { size?: number; font?: PDFFont; color?: typeof navy; x?: number } = {},
  ) =>
    page.drawText(printable(o.font ?? regular, s), {
      x: o.x ?? left,
      y,
      size: o.size ?? 11,
      font: o.font ?? regular,
      color: o.color ?? navy,
    });

  write("Cozy Palace Hotel and Restaurant", { size: 16, font: bold });
  y -= 18;
  for (const line of [hotel.address, `${hotel.phone} · ${hotel.email}`]) {
    write(line, { size: 9.5, color: grey });
    y -= 13;
  }
  y -= 22;
  write("Acknowledgement receipt", { size: 22, font: bold });
  y -= 20;
  write(number, { size: 12, color: grey });
  y -= 26;

  const valueX = 230,
    size = 11;
  for (const [label, value] of receiptRows(r).filter(
    ([label]) => label !== "Receipt number",
  )) {
    const lines = wrap(
      regular,
      size,
      printable(regular, value),
      right - valueX,
    );
    page.drawLine({
      start: { x: left, y: y + 14 },
      end: { x: right, y: y + 14 },
      thickness: 0.75,
      color: rule,
    });
    write(label, { size, color: grey });
    for (const line of lines) {
      write(line, {
        size,
        font: label === "Amount paid" ? bold : regular,
        x: valueX,
      });
      y -= 15;
    }
    y -= 9;
  }
  page.drawLine({
    start: { x: left, y: y + 14 },
    end: { x: right, y: y + 14 },
    thickness: 0.75,
    color: rule,
  });
  y -= 10;
  for (const line of wrap(
    regular,
    9.5,
    "Amounts in Philippine pesos (PHP); times in Manila. This acknowledges a payment to Cozy Palace and is not an official receipt.",
    right - left,
  )) {
    write(line, { size: 9.5, color: grey });
    y -= 13;
  }
  return {
    filename: `Cozy-Palace-receipt-${number}.pdf`,
    content: await doc.save(),
  };
}
