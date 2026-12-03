import { referenceMatches } from "@/lib/format";
import "server-only";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/authorize";
import { addDays } from "@/lib/reservations/availability";

export type LedgerPayment = {
  id: string;
  status: "open" | "paid" | "review" | "refunded";
  amount: number;
  amount_paid: number | null;
  created_at: string;
  paid_at: string | null;
  refunded_at: string | null;
  refund_reference: string | null;
  refunder: { full_name: string } | null;
  provider_payment_id: string | null;
  /** Null for Xendit; set when staff recorded the payment at the desk. */
  method: "cash" | "gcash" | "maya" | "card" | "bank_transfer" | null;
  payment_reference: string | null;
  recorder: { full_name: string } | null;
  verifier: { full_name: string } | null;
  refunds: { amount: number; status: "pending" | "succeeded" | "failed" }[];
  reservations: {
    id: string;
    reference: string;
    status: string;
    guest_full_name: string | null;
    customer: { full_name: string } | null;
  };
};

const columns =
  "id,status,amount,amount_paid,created_at,paid_at,refunded_at,refund_reference,provider_payment_id,method,payment_reference,recorder:profiles!payments_recorded_by_fkey(full_name),verifier:profiles!payments_verified_by_fkey(full_name),refunds(amount,status),refunder:profiles!payments_refunded_by_fkey(full_name),reservations!inner(id,reference,status,guest_full_name,customer:profiles!reservations_customer_id_fkey(full_name))";

/** Mirrors private.mark_payment_refunded; the database re-checks. */
export const refundable = (p: LedgerPayment) =>
  p.status === "review" ||
  (p.status === "paid" &&
    ["cancelled", "expired"].includes(p.reservations.status));

/** Mirrors private.verify_payment: a review payment on a booking still going ahead, with no refund. The database also checks it doesn't overpay. */
export const verifiable = (p: LedgerPayment) =>
  p.status === "review" &&
  ["pending", "confirmed", "checked_in"].includes(p.reservations.status) &&
  p.refunds.length === 0;

export const refundPending = (p: LedgerPayment) =>
  p.refunds.some((r) => r.status === "pending");

/** Paid amount not yet sent back through Xendit, in pesos (two decimals). Mirrors private.request_refund. */
export const remainingRefundable = (p: LedgerPayment) =>
  Math.round(
    p.refunds.reduce(
      (left, r) =>
        r.status === "succeeded" ? left - Number(r.amount) * 100 : left,
      Number(p.amount_paid ?? 0) * 100,
    ),
  ) / 100;

/** A peso amount with at most two decimals, above zero and at most `max`; null otherwise. The database re-checks. */
export function parseRefundAmount(input: unknown, max = Infinity) {
  const text = String(input ?? "").trim();
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return amount > 0 && amount <= max ? amount : null;
}

export const paymentStatuses = ["open", "paid", "review", "refunded"] as const;
export const paymentMethods = ["xendit", "cash", "gcash", "maya", "card", "bank_transfer"] as const;
export type PaymentFilter = {
  q: string;
  status?: (typeof paymentStatuses)[number];
  method?: (typeof paymentMethods)[number];
  from?: string;
  to?: string;
};
/** Filters from the URL; anything malformed is dropped. */
export function parsePaymentFilter(
  input: Record<string, string | string[] | undefined>,
): PaymentFilter {
  const text = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : "");
  const pick = <T extends readonly string[]>(list: T, v: string) =>
    (list as readonly string[]).includes(v) ? (v as T[number]) : undefined;
  const day = (v: string) => z.iso.date().safeParse(v).data;
  return {
    q: text("q").trim().slice(0, 100),
    status: pick(paymentStatuses, text("status")),
    method: pick(paymentMethods, text("method")),
    from: day(text("from")),
    to: day(text("to")),
  };
}
const manilaMidnight = (d: string) => d + "T00:00:00+08:00";

/** True when the booking number matches `q` (see referenceMatches) or a guest or payment reference contains it. */
export const matchesSearch = (p: LedgerPayment, q: string) => {
  const needle = q.toLowerCase();
  return referenceMatches(p.reservations.reference, q) || [p.reservations.guest_full_name, p.reservations.customer?.full_name, p.payment_reference, p.provider_payment_id]
    .some((v) => v?.toLowerCase().includes(needle));
};

export async function getLedger(f: PaymentFilter = { q: "" }) {
  const { db } = await requireStaff();
  let all = db.from("payments").select(columns);
  if (f.status) all = all.eq("status", f.status);
  if (f.method) all = f.method === "xendit" ? all.is("method", null) : all.eq("method", f.method);
  // Dates are Manila days, on when the payment was made (or started, if still open).
  if (f.from) all = all.gte("created_at", manilaMidnight(f.from));
  if (f.to) all = all.lt("created_at", manilaMidnight(addDays(f.to, 1)));
  const [found, due] = await Promise.all([
    // shortcut: newest 200 matching only, and the search runs on those; add paging when the hotel takes more than that between reviews.
    all.order("created_at", { ascending: false }).limit(200),
    db
      .from("payments")
      .select(columns)
      .in("status", ["paid", "review"])
      .in("reservations.status", ["cancelled", "expired"])
      .order("paid_at", { ascending: true }),
  ]);
  if (found.error || due.error) throw Error("Payments could not be loaded.");
  const rows = found.data as unknown as LedgerPayment[];
  return {
    payments: f.q ? rows.filter((p) => matchesSearch(p, f.q)) : rows,
    needsRefund: due.data as unknown as LedgerPayment[],
  };
}
