import Link from "next/link";
import type { Reservation } from "@/lib/reservations/types";
import type { InventoryRoom } from "@/lib/inventory/service";
import { PayButton } from "@/components/pay-button";
import { extrasSummary } from "@/lib/extras";
export function CheckoutSummary({
  reservation: r,
  room,
  payment = "unavailable",
  returned = false,
}: {
  reservation: Reservation;
  room: InventoryRoom | null;
  payment?: "unavailable" | "open" | "closed";
  returned?: boolean;
}) {
  const allocation = r.room_bookings[0];
  return (
    <>
      <p className="eyebrow">YOUR RESERVATION</p>
      <h1>E-wallet Checkout</h1>
      <p className="intro">Review your reservation and payment availability.</p>
      <section
        className="panel checkout-panel"
        aria-label="Reservation checkout summary"
      >
        <dl className="checkout-summary">
          <div>
            <dt>Booking Number</dt>
            <dd>{r.reference}</dd>
          </div>
          <div>
            <dt>Room</dt>
            <dd>
              {room
                ? `${room.room_types.name} · Room ${room.room_number}`
                : "Room details unavailable"}
            </dd>
          </div>
          <div>
            <dt>Dates and guests</dt>
            <dd>
              {allocation
                ? `${allocation.check_in} to ${allocation.check_out}`
                : "Dates unavailable"}{" "}
              · {r.guests} guests
            </dd>
          </div>
          {!!r.reservation_extras?.length && (
            <div>
              <dt>Extras</dt>
              <dd>{extrasSummary(r.reservation_extras)}</dd>
            </div>
          )}
          <div>
            <dt>Booking status</dt>
            <dd>
              <span className={"status " + r.status}>
                {r.status.replaceAll("_", " ")}
              </span>
            </dd>
          </div>
          <div>
            <dt>Payment method</dt>
            <dd>
              {payment === "unavailable"
                ? "E-wallet · unavailable"
                : "GCash, Maya or card · Xendit"}
            </dd>
          </div>
          <div className="total">
            <dt>Reservation total ({r.currency})</dt>
            <dd>
              {new Intl.NumberFormat("en-PH", {
                style: "currency",
                currency: r.currency,
              }).format(Number(r.total))}
            </dd>
          </div>
        </dl>
      </section>
      {returned && (
        <p className="notice success" role="status">
          Thank you. Xendit reports the payment to us, usually within a
          minute. Our staff confirm your reservation if they haven&apos;t
          already.
        </p>
      )}
      {payment === "unavailable" && (
        <p className="notice" id="payment-unavailable">
          E-wallet payments are not available yet. Contact staff for payment
          arrangements.
        </p>
      )}
      {payment === "closed" && !returned && (
        <p className="notice" id="payment-unavailable">
          Online payment is open for submitted and confirmed reservations
          that haven&apos;t been paid yet.
        </p>
      )}
      <div className="actions">
        {payment === "open" && !returned ? (
          <PayButton id={r.id} />
        ) : (
          <button
            className="primary gold"
            type="button"
            disabled
            aria-describedby={returned ? undefined : "payment-unavailable"}
          >
            Payment unavailable
          </button>
        )}
        <Link className="button secondary" href={`/reservations/${r.id}`}>
          Back to reservation
        </Link>
      </div>
    </>
  );
}
