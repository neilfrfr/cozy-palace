import Link from "next/link";
import { notFound } from "next/navigation";
import { readRole, requireIdentity } from "@/lib/auth/authorize";
import { getReceipt, receiptNumber, receiptRows } from "@/lib/receipts";
import { getSiteContent, text } from "@/lib/site-content";
import { PrintButton } from "@/components/print-button";
export const dynamic = "force-dynamic";

/** A printable acknowledgement of one payment. RLS shows it only to the booking's guest and to staff. */
export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, userId } = await requireIdentity("/receipts/" + id);
  const [receipt, role, content] = await Promise.all([
    getReceipt(db, id),
    readRole(db, userId),
    getSiteContent(),
  ]);
  if (!receipt) notFound();
  const booking = receipt.reservations.id;
  const back =
    role === "customer"
      ? { href: "/reservations/" + booking, label: "Back to my booking" }
      : { href: "/staff/payments", label: "Back to payments" };
  return (
    <section className="section receipt">
      <div className="receipt-actions">
        <Link href={back.href} className="text-link">
          {back.label}
        </Link>
        <PrintButton />
      </div>
      <article className="receipt-sheet" aria-labelledby="receipt-title">
        <header>
          <p className="receipt-hotel">Cozy Palace Hotel and Restaurant</p>
          <p className="receipt-contact">
            {text(content, "contact.address").replace(/\s*\n\s*/g, ", ")}
            <br />
            {text(content, "contact.phone")} · {text(content, "contact.email")}
          </p>
          <h1 id="receipt-title">Acknowledgement receipt</h1>
          <p className="receipt-number">{receiptNumber(receipt)}</p>
        </header>
        <dl>
          {/* The number is already the sheet's heading. */}
          {receiptRows(receipt)
            .filter(([label]) => label !== "Receipt number")
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
        <p className="receipt-note">
          Amounts in Philippine pesos; times in Manila. This acknowledges a
          payment to Cozy Palace and is not an official receipt.
        </p>
      </article>
    </section>
  );
}
