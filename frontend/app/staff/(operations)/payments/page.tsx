import Link from "next/link";
import {
  getLedger,
  parsePaymentFilter,
  paymentMethods,
  paymentStatuses,
  refundable,
  refundPending,
  verifiable,
  remainingRefundable,
  type LedgerPayment,
} from "@/lib/payments/ledger";
import { refundAction, verifyPaymentAction } from "@/app/actions/payments";
import { methodLabel } from "@/components/order-list";
import { ConfirmButton } from "@/components/confirm-button";
import { bookedAt, formatLabel } from "@/lib/format";
import { peso } from "@/lib/orders";
import { RefundExpansion } from "@/components/refund-expansion";
import { DatePicker } from "@/components/date-picker";
export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  refunded: "Payment marked as refunded and logged in the activity log.",
  verified: "Payment accepted. It now counts toward the booking.",
  refund_sent:
    "Refund sent to Xendit. It shows as pending until Xendit confirms it, usually within minutes.",
  INVALID_AMOUNT:
    "Enter an amount above ₱0 with up to two decimals, no more than what is left to refund.",
  REFUND_PENDING:
    "A refund for this payment is already pending with Xendit. Wait for it to be confirmed before sending another.",
  REFUND_UNCONFIRMED:
    "Xendit did not answer. The refund stays pending until Xendit confirms it; check the Xendit dashboard before trying anything else.",
  REFUND_REJECTED:
    "Xendit rejected this refund, so nothing was sent. Check the Xendit dashboard, or refund there and mark it refunded below.",
  PAYMENT_UNAVAILABLE: "Xendit is not set up on this site.",
  INVALID_INPUT:
    "Enter the Xendit refund ID or a short note (up to 200 characters).",
  INVALID_TRANSITION:
    "This payment can't be changed now. Refresh: it may already be refunded or accepted, or the booking may have ended. Paid money on a live booking is refunded only after cancelling it.",
  INVALID_AMOUNT_VERIFY:
    "This payment is more than the booking still owes, so it can't be accepted. Refund it instead.",
  NOT_FOUND: "This payment could not be found.",
  FORBIDDEN: "Only staff can record refunds.",
};

function PaymentTable({
  rows,
  caption,
}: {
  rows: LedgerPayment[];
  caption: string;
}) {
  return (
    <div className="table-wrap payments-table">
      <table>
        <caption className="hidden-label">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Booking</th>
            <th scope="col">Guest</th>
            <th scope="col">Amount</th>
            <th scope="col">Payment</th>
            <th scope="col">Refund</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <Link href={"/staff/reservations/" + p.reservations.id}>
                  {p.reservations.reference}
                </Link>
                <br />
                <small>
                  Booking {formatLabel(p.reservations.status).toLowerCase()}
                </small>
              </td>
              <td className="wrap">
                {p.reservations.guest_full_name ??
                  p.reservations.customer?.full_name ??
                  "Unavailable"}
              </td>
              <td>
                {peso(Number(p.amount_paid ?? p.amount))}
                {p.amount_paid != null &&
                  Number(p.amount_paid) !== Number(p.amount) && (
                    <>
                      <br />
                      <small>Expected {peso(Number(p.amount))}</small>
                    </>
                  )}
              </td>
              <td>
                <span className={"status " + p.status}>
                  {p.status === "open"
                    ? "Checkout opened"
                    : formatLabel(p.status)}
                </span>
                <br />
                <small>
                  {bookedAt(p.paid_at ?? p.created_at)}
                  <br />
                  {p.method
                    ? `${methodLabel(p.method)}${p.payment_reference ? " · " + p.payment_reference : ""} · by ${p.recorder?.full_name ?? "staff"}`
                    : p.provider_payment_id
                      ? "Xendit " + p.provider_payment_id
                      : "Xendit"}
                  {p.verifier && (
                    <>
                      <br />
                      Accepted by {p.verifier.full_name}
                    </>
                  )}
                </small>
                {(p.status === "paid" || p.status === "refunded") && p.paid_at && (
                  <>
                    <br />
                    <Link href={"/receipts/" + p.id} className="text-link">
                      Receipt
                      <span className="hidden-label"> for {p.reservations.reference}</span>
                    </Link>
                  </>
                )}
                {verifiable(p) && (
                  <form action={verifyPaymentAction} className="inline-form">
                    <input type="hidden" name="id" value={p.id} />
                    <ConfirmButton
                      className="button secondary"
                      title={`Accept ${peso(Number(p.amount_paid))} for ${p.reservations.reference}?`}
                      message="Only accept it once the money has arrived. The payment then counts toward the booking."
                      confirmLabel="Accept payment"
                    >
                      Accept payment
                    </ConfirmButton>
                  </form>
                )}
              </td>
              <td className="wrap refund">
                {p.status === "refunded" ? (
                  <>
                    {p.refund_reference}
                    <br />
                    <small>
                      {p.refunder?.full_name ?? "Staff"}
                      <br />
                      {bookedAt(p.refunded_at!)}
                    </small>
                  </>
                ) : refundable(p) ? (
                  <>
                    {remainingRefundable(p) < Number(p.amount_paid) && (
                      <small>
                        {peso(remainingRefundable(p))} of{" "}
                        {peso(Number(p.amount_paid))} left to refund
                        <br />
                      </small>
                    )}
                    {refundPending(p) ? (
                      <p>
                        <span className="status pending">Refund pending</span>
                        <br />
                        <small>Waiting for Xendit to confirm.</small>
                      </p>
                    ) : (
                      p.provider_payment_id && (
                        <form action={refundAction} className="inline-form">
                          <input type="hidden" name="id" value={p.id} />
                          <label>
                            <span className="hidden-label">
                              Amount to refund for {p.reservations.reference}
                            </span>
                            <input
                              name="amount"
                              type="number"
                              required
                              min={0.01}
                              step={0.01}
                              max={remainingRefundable(p)}
                              defaultValue={remainingRefundable(p)}
                            />
                          </label>
                          <ConfirmButton
                            title={`Refund {amount} to the guest?`}
                            message={`Xendit sends {amount} back for ${p.reservations.reference}. Once sent, a refund cannot be cancelled.`}
                            confirmLabel="Send refund"
                            danger
                            pendingLabel="Sending to Xendit…"
                          >
                            Refund via Xendit
                          </ConfirmButton>
                        </form>
                      )
                    )}
                  </>
                ) : (
                  "—"
                )}
                <RefundExpansion
                  id={p.id}
                  reference={p.reservations.reference}
                  enabled={p.status !== "refunded" && refundable(p)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function Payments({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const notice = typeof params.notice === "string" ? params.notice : undefined;
  const error = typeof params.error === "string" ? params.error : undefined;
  const f = parsePaymentFilter(params);
  const filtered = !!(f.q || f.status || f.method || f.from || f.to);
  const { payments, needsRefund } = await getLedger(f);
  const message = messages[error ?? notice ?? ""];
  return (
    <>
      <header className="operations-heading">
        <div>
          <h1>Payments</h1>
          <p>
            Every payment, online or recorded at the desk. A payment in review
            (wrong amount, or a second payment) counts only once you accept it;
            if it would pay more than the booking owes, refund it. Refund a
            cancelled booking&apos;s payment, in full or in part, with Refund
            via Xendit. If you refunded from the Xendit dashboard instead, mark
            the payment refunded here so it is recorded and logged.
          </p>
        </div>
      </header>
      {message && (
        <p
          className={"notice" + (error ? " error" : " success")}
          role={error ? "alert" : "status"}
        >
          {message}
        </p>
      )}
      <section className="operations-section">
        <h2>Needs refund ({needsRefund.length})</h2>
        <p className="subtle">
          Paid or review payments on cancelled or expired bookings. GCash
          refunds must be sent within 180 days, Maya within 365.
        </p>
        {needsRefund.length ? (
          <PaymentTable
            rows={needsRefund}
            caption="Payments that need a refund"
          />
        ) : (
          <p className="empty">Nothing to refund.</p>
        )}
      </section>
      <section className="operations-section">
        <h2>All payments</h2>
        <form className="operations-filters" role="search" aria-label="Payments">
          <label>
            Search
            <input
              type="search"
              name="q"
              defaultValue={f.q}
              maxLength={100}
              placeholder="Booking Number, guest or payment reference"
            />
          </label>
          <label>
            Status
            <select name="status" defaultValue={f.status ?? ""}>
              <option value="">All statuses</option>
              {paymentStatuses.map((s) => (
                <option key={s} value={s}>
                  {s === "open" ? "Awaiting payment" : s === "review" ? "To check" : formatLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Method
            <select name="method" defaultValue={f.method ?? ""}>
              <option value="">All methods</option>
              {paymentMethods.map((m) => (
                <option key={m} value={m}>
                  {m === "xendit" ? "Online (Xendit)" : methodLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <DatePicker name="from" label="From" defaultValue={f.from} />
          <DatePicker name="to" label="To" defaultValue={f.to} />
          <div className="actions">
            <button className="primary">Apply filters</button>
            {filtered && (
              <Link href="/staff/payments" className="text-link">
                Clear
              </Link>
            )}
          </div>
        </form>
        <PaymentTable rows={payments} caption="All payments, newest first" />
        {payments.length === 0 && (
          <p className="empty">
            {filtered ? "No payments match these filters." : "No payments yet."}
          </p>
        )}
      </section>
    </>
  );
}
