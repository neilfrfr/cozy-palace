import "server-only";
import { z } from "zod";
import { bookedAt, formatLabel } from "@/lib/format";
import { peso } from "@/lib/orders";
import type { createClient } from "@/lib/supabase/server";
import type { createAdminClient } from "@/lib/supabase/admin";

type Db =
  | Awaited<ReturnType<typeof createClient>>
  | ReturnType<typeof createAdminClient>;

type Stay = {
  check_in: string;
  check_out: string;
  rooms: { room_number: string; room_types: { name: string } | null } | null;
};
export type Receipt = {
  id: string;
  status: "paid" | "refunded";
  amount_paid: number;
  paid_at: string;
  refunded_at: string | null;
  method: string | null;
  payment_reference: string | null;
  provider_payment_id: string | null;
  recorder: { full_name: string } | null;
  refunds: { amount: number; status: string }[];
  reservations: {
    id: string;
    reference: string;
    total: number;
    guest_full_name: string | null;
    customer: { full_name: string } | null;
    /** PostgREST embeds this one-to-one link as an object. */
    room_bookings: Stay | Stay[] | null;
    payments: {
      status: string;
      amount_paid: number | null;
      paid_at: string | null;
    }[];
  };
};

const columns =
  "id,status,amount_paid,paid_at,refunded_at,method,payment_reference,provider_payment_id,recorder:profiles!payments_recorded_by_fkey(full_name),refunds(amount,status),reservations!inner(id,reference,total,guest_full_name,customer:profiles!reservations_customer_id_fkey(full_name),room_bookings(check_in,check_out,rooms(room_number,room_types(name))),payments(status,amount_paid,paid_at))";

/** Readable and stable per payment: the Manila day it was paid plus the start of its id. */
export function receiptNumber(r: Pick<Receipt, "id" | "paid_at">) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" })
    .format(new Date(r.paid_at))
    .replaceAll("-", "");
  return `RC-${day}-${r.id.slice(0, 6).toUpperCase()}`;
}

/** Payment notices are keyed "<payment id>:paid"; anything else has no receipt. */
export function receiptIdFromKey(key: string | null | undefined) {
  const id = /^(.+):paid$/.exec(key ?? "")?.[1];
  return z.uuid().safeParse(id).success ? id! : null;
}

// Same labels as the staff screens (components/order-list methodLabel), without pulling in their server actions.
const methodLabel = (m: string) => (m === "gcash" ? "GCash" : formatLabel(m));
const cents = (n: number | null | undefined) =>
  Math.round(Number(n ?? 0) * 100);

/** The receipt's lines, label then value, shared by the printable page and the email. */
export function receiptRows(r: Receipt): [string, string][] {
  const b = r.reservations;
  const stay = Array.isArray(b.room_bookings)
    ? b.room_bookings[0]
    : b.room_bookings;
  const room = stay?.rooms
    ? `Room ${stay.rooms.room_number}${stay.rooms.room_types ? ` (${stay.rooms.room_types.name})` : ""}, `
    : "";
  // Paid to date as of this payment, so an old receipt never changes.
  const paidToDate =
    b.payments
      .filter((p) => p.status === "paid" && p.paid_at && p.paid_at <= r.paid_at)
      .reduce((sum, p) => sum + cents(p.amount_paid), 0) / 100;
  const refunded =
    r.refunds
      .filter((x) => x.status === "succeeded")
      .reduce((sum, x) => sum + cents(x.amount), 0) / 100;
  const reference = r.method ? r.payment_reference : r.provider_payment_id;
  const rows: [string, string][] = [
    ["Receipt number", receiptNumber(r)],
    ["Date paid", bookedAt(r.paid_at)],
    ["Booking number", b.reference],
    ["Guest", b.customer?.full_name ?? b.guest_full_name ?? "Guest"],
    ...(stay
      ? [
          ["Stay", `${room}${stay.check_in} to ${stay.check_out}`] as [
            string,
            string,
          ],
        ]
      : []),
    [
      "Payment method",
      r.method
        ? `${methodLabel(r.method)} at the front desk`
        : "Online checkout (Xendit)",
    ],
    ...(reference
      ? [["Payment reference", reference] as [string, string]]
      : []),
    ...(r.method
      ? [
          ["Received by", r.recorder?.full_name ?? "Front desk"] as [
            string,
            string,
          ],
        ]
      : []),
    ["Amount paid", peso(r.amount_paid)],
  ];
  if (r.status === "refunded")
    return [
      ...rows,
      [
        "Status",
        `Refunded${r.refunded_at ? " on " + bookedAt(r.refunded_at) : ""}`,
      ],
    ];
  return [
    ...rows,
    ...(refunded > 0 ? [["Refunded", peso(refunded)] as [string, string]] : []),
    ["Booking total", peso(b.total)],
    ["Paid to date", peso(paidToDate)],
    [
      "Balance due",
      peso(Math.max(0, (cents(b.total) - cents(paidToDate)) / 100)),
    ],
  ];
}

/** A paid or refunded payment, or null. The page passes the signed-in client, so RLS limits it to the guest's own bookings and staff. */
export async function getReceipt(db: Db, id: string): Promise<Receipt | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await db
    .from("payments")
    .select(columns)
    .eq("id", id)
    .in("status", ["paid", "refunded"])
    .not("paid_at", "is", null)
    .maybeSingle();
  if (error)
    throw new Error("The receipt could not be loaded. Please try again.");
  return data as unknown as Receipt | null;
}
