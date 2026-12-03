import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  getBookedNightsByRoom,
  getReservation,
  getRooms,
} from "@/lib/reservations/service";
import { businessDate, guestCanCancel } from "@/lib/operations/schema";
import { errorMessages } from "@/lib/reservations/errors";
import { WorkspaceNav } from "@/components/workspace-nav";
import { ReservationForm } from "@/components/reservation-form";
import { ReservationControls } from "@/components/reservation-controls";
import { bookedAt, formatLabel } from "@/lib/format";
import {
  canPayOnline,
  isPaid,
  paidAndBalance,
  receiptPayments,
} from "@/lib/reservations/normalize";
import { xenditKey } from "@/lib/payments/xendit";
import { extrasSummary } from "@/lib/extras";
import { peso } from "@/lib/orders";
export const dynamic = "force-dynamic";
export default async function Details({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const r = await getReservation(id);
  if (!r) notFound();
  const allocation = r.room_bookings[0];
  const money = paidAndBalance(r);
  // A cancelled booking's payment stays "paid" until its refund lands; don't tell the guest they paid or owe.
  const paidLive = isPaid(r) && !["cancelled", "expired"].includes(r.status);
  const receipts = receiptPayments(r);
  const rooms = ["draft", "pending", "confirmed"].includes(r.status)
    ? await getRooms()
    : [];
  return (
    <>
      <WorkspaceNav />
      <h1 className="details-title">Booking Number: {r.reference}</h1>
      <span className={"status " + r.status}>{formatLabel(r.status)}</span>
      <dl className="details">
        <div>
          <dt>Check-in</dt>
          <dd>{allocation?.check_in}</dd>
        </div>
        <div>
          <dt>Check-out</dt>
          <dd>{allocation?.check_out}</dd>
        </div>
        <div>
          <dt>Guests</dt>
          <dd>{r.guests}</dd>
        </div>
        <div>
          <dt>Extras</dt>
          <dd>{extrasSummary(r.reservation_extras)}</dd>
        </div>
        <div>
          <dt>Total in PHP</dt>
          <dd>₱{Number(r.total).toLocaleString("en-PH")}</dd>
        </div>
        {paidLive && (
          <>
            <div>
              <dt>Paid so far</dt>
              <dd className="amount-paid">
                ₱{money.paid.toLocaleString("en-PH")}
              </dd>
            </div>
            <div>
              <dt>Balance due at the hotel</dt>
              <dd className={money.balance > 0 ? "amount-due" : "amount-paid"}>
                ₱{money.balance.toLocaleString("en-PH")}
              </dd>
            </div>
          </>
        )}
      </dl>
      {r.status === "draft" && (
        <div className="notice info">
          Your draft is saved. The room is not reserved until you submit your
          request.
        </div>
      )}
      {r.status === "pending" && (
        <div className={"notice " + (isPaid(r) ? "info" : "warning")}>
          {isPaid(r)
            ? "Your request is awaiting staff confirmation."
            : "Pay with E-wallet checkout so our staff can confirm your booking."}{" "}
          We hold the room for you until your check-in day.
        </div>
      )}
      {paidLive && (
        <div className={"notice " + (money.balance > 0 ? "warning" : "success")}>
          {money.balance > 0
            ? `Deposit of ₱${money.paid.toLocaleString("en-PH")} received. Balance due at the hotel: ₱${money.balance.toLocaleString("en-PH")}.`
            : "Payment received. Thank you."}
        </div>
      )}
      {(r.status === "cancelled" || r.status === "expired") && (
        <div className="notice error">
          {r.status === "cancelled"
            ? "This booking was cancelled. The room is no longer held for you."
            : "This request expired before it was confirmed. The room is no longer held for you."}
        </div>
      )}
      {["pending", "confirmed"].includes(r.status) && (
        <div className="notice info">
          {guestCanCancel(allocation?.check_in ?? "")
            ? "You can cancel online until 11:59 PM (Manila time) two days before check-in."
            : errorMessages.CANCEL_CUTOFF}
        </div>
      )}
      {r.payments
        ?.filter((p) => p.status === "refunded")
        .map((p) => (
          <div className="notice info" key={p.refunded_at}>
            Your payment of ₱{Number(p.amount_paid).toLocaleString("en-PH")} was
            refunded on {bookedAt(p.refunded_at!)}. It can take a few days to
            appear in your GCash or Maya account.
          </div>
        ))}
      {receipts.length > 0 && (
        <section className="section">
          <h2>Receipts</h2>
          <ul>
            {receipts.map((p) => (
              <li key={p.id}>
                <Link href={"/receipts/" + p.id}>
                  {peso(Number(p.amount_paid))} paid {bookedAt(p.paid_at!)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ReservationControls reservation={r}>
        {xenditKey() && canPayOnline(r) && (
          <Link
            className="button secondary"
            href={`/reservations/${r.id}/checkout`}
          >
            E-wallet checkout
          </Link>
        )}
      </ReservationControls>
      {["draft", "pending", "confirmed"].includes(r.status) && (
        <section className="section reservation-update">
          <h2>Update your details</h2>
          <ReservationForm
            rooms={rooms}
            existing={r}
            requestKey={randomUUID()}
            bookedNights={await getBookedNightsByRoom(rooms, r.id)}
            today={businessDate()}
          />
        </section>
      )}
    </>
  );
}
