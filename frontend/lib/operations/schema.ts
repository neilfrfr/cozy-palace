import { z } from "zod";
import { reservationSchema, updateSchema } from "@/lib/reservations/schema";
import { isValidPhone } from "@/lib/phone";
import { normalizeReference } from "@/lib/format";
const optional = <T extends z.ZodType<string>>(schema: T) =>
  z.preprocess(
    (v) => (typeof v === "string" && !v.trim() ? undefined : v),
    schema.optional(),
  );
/** Guest contact staff take for a new booking: email and phone are required. */
export const guestFields = {
  guestFullName: z.string().trim().min(1).max(100),
  guestEmail: z.email().trim().max(254),
  guestPhone: z.string().trim().max(32).refine(isValidPhone),
};
export const guestSchema = reservationSchema.extend(guestFields);
// Edits stay optional: a customer's own booking keeps its contact on the account, so the form sends none.
export const guestUpdateSchema = updateSchema.extend({
  guestFullName: guestFields.guestFullName,
  guestEmail: optional(guestFields.guestEmail),
  guestPhone: optional(guestFields.guestPhone),
});
export const operationalStatuses = [
  "pending",
  "confirmed",
  "checked_in",
  "completed",
  "cancelled",
  "expired",
] as const;
export const paymentStates = ["unpaid", "deposit", "paid", "review", "refunded"] as const;
export type PaymentState = (typeof paymentStates)[number];
export type OperationsFilter = {
  q: string;
  page: number;
  date?: string;
  /** With `date`, arrivals from `date` to `to` inclusive. */
  to?: string;
  roomType?: string;
  payment?: PaymentState;
  status?: (typeof operationalStatuses)[number];
  source?: "customer_online" | "staff_guest" | "guest_online";
  staying: boolean;
};
const addYear = (d: string) =>
  new Date(Date.parse(d + "T00:00:00Z") + 366 * 864e5).toISOString().slice(0, 10);
export function parseOperationsFilter(
  input: Record<string, string | string[] | undefined>,
): OperationsFilter {
  const text = (k: string) =>
    typeof input[k] === "string" ? (input[k] as string) : "";
  const date = z.iso.date().safeParse(text("date")),
    to = z.iso.date().safeParse(text("to")),
    roomType = z.uuid().safeParse(text("roomType")),
    payment = z.enum(paymentStates).safeParse(text("payment")),
    status = z.enum(operationalStatuses).safeParse(text("status")),
    source = z
      .enum(["customer_online", "staff_guest", "guest_online"])
      .safeParse(text("source")),
    page = Number(text("page"));
  return {
    q: text("q").trim().slice(0, 100),
    page: Number.isFinite(page)
      ? Math.max(1, Math.min(10000, Math.floor(page) || 1))
      : 1,
    date: date.success ? date.data : undefined,
    // The database refuses a range without a start, backwards, or over a year.
    to:
      date.success && to.success && to.data >= date.data && to.data <= addYear(date.data)
        ? to.data
        : undefined,
    roomType: roomType.success ? roomType.data : undefined,
    payment: payment.success ? payment.data : undefined,
    status: status.success ? status.data : undefined,
    source: source.success ? source.data : undefined,
    staying: text("staying") === "1",
  };
}
export function businessDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const p = (t: string) => parts.find((v) => v.type === t)!.value;
  return `${p("year")}-${p("month")}-${p("day")}`;
}
/** Guests may cancel until 23:59 Manila two days before `date` (YYYY-MM-DD). Keep in step with private.guest_can_cancel. */
export const guestCanCancel = (date: string, today = businessDate()) =>
  Date.parse(date) - Date.parse(today) >= 2 * 86_400_000;
/** A visitor booking without an account: the email is the only way their booking reaches them. */
export const visitorContact = guestFields;
export const visitorSchema = reservationSchema.extend(visitorContact);
/** Name and booking number a visitor gives to find, or pay for, a booking made without an account. */
export const lookupSchema = z
  .object({
    first: z.string().trim().min(1).max(50),
    last: z.string().trim().min(1).max(50),
    reference: z.string().trim().min(1).max(32).transform(normalizeReference),
  })
  .strict();
