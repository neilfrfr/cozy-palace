import Link from "next/link";
import type { OperationalReservation } from "@/lib/operations/service";
import { bookedAt, formatLabel, sourceLabel } from "@/lib/format";
import type { PaymentState } from "@/lib/operations/schema";

export const paymentLabels: Record<PaymentState, string> = {
  unpaid: "Unpaid",
  deposit: "Deposit paid",
  paid: "Paid in full",
  review: "Payment to check",
  refunded: "Refunded",
};
export function OperationalReservationList({
  rows,
}: {
  rows: OperationalReservation[];
}) {
  if (!rows.length)
    return (
      <section className="operations-empty">
        <h2>No matching reservations</h2>
        <p>
          Try another filter, or create a booking for a guest visiting the
          hotel.
        </p>
        <Link className="button gold" href="/staff/reservations/new">
          New Guest Booking
        </Link>
      </section>
    );
  return (
    <div className="table-wrap operations-table">
      <table>
        <caption className="hidden-label">
          Operational hotel reservations
        </caption>
        <thead>
          <tr>
            <th>Booking number</th>
            <th>Stay</th>
            <th>Room</th>
            <th>Booked on</th>
            <th>Source</th>
            <th>Status</th>
            <th>Payment</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <strong>{r.reference}</strong>
                <br />
                <span>
                  {r.guest_full_name ?? r.customer_name ?? "Name unavailable"}
                </span>
              </td>
              <td>
                {r.room_bookings[0]?.check_in}
                <br />
                {r.room_bookings[0]?.check_out}
                <br />
                <small>{r.guests} guests</small>
              </td>
              <td>
                {r.room_type_name}
                <br />
                Room {r.room_number}
              </td>
              <td>{bookedAt(r.created_at)}</td>
              <td>
                {sourceLabel(r.booking_source)}
              </td>
              <td>
                <span className={"status " + r.status}>
                  {formatLabel(r.status)}
                </span>
              </td>
              <td>
                {r.payment_state && (
                  <span className={"pay-chip pay-" + r.payment_state}>
                    {paymentLabels[r.payment_state]}
                    {r.payment_state === "deposit" && (
                      <small>
                        {" "}
                        ₱{Number(r.paid_amount).toLocaleString("en-PH")} of ₱
                        {Number(r.total).toLocaleString("en-PH")}
                      </small>
                    )}
                  </span>
                )}
              </td>
              <td>
                <Link
                  className="text-link"
                  href={"/staff/reservations/" + r.id}
                >
                  Open<span className="hidden-label"> {r.reference}</span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
