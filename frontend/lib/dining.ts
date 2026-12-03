import { referenceMatches } from "@/lib/format";
import { z } from "zod";
import { guestFields, visitorContact } from "@/lib/operations/schema";
import { errorMessages } from "@/lib/reservations/errors";

const halfHours = (from: number, to: number) =>
  Array.from({ length: (to - from) * 2 + 1 }, (_, i) => {
    const minutes = from * 60 + i * 30;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 ? "30" : "00"}`;
  });
/** Bookable start times (Manila). Keep in step with private.dining_slot. */
export const diningSlots = [...halfHours(11, 14), ...halfHours(17, 21)];
/** "17:30" -> "5:30 PM" for display; slot values stay 24-hour. */
export const slotLabel = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const SEATING_MS = 2 * 60 * 60 * 1000;
/** Furthest ahead a table can be booked; the database enforces the same. */
export const BOOKING_WINDOW_DAYS = 180;
/** Manila has no daylight saving, so a fixed offset is exact. */
export const slotStart = (date: string, time: string) =>
  `${date}T${time}:00+08:00`;

const booking = {
  tableId: z.uuid(),
  date: z.iso.date(),
  time: z.enum(diningSlots),
  guests: z.number().int().min(1).max(20),
  idempotencyKey: z.uuid(),
};
export const tableBookingSchema = z.object(booking).strict();
export const walkInSchema = z.object({ ...booking, ...guestFields }).strict();
export const visitorTableSchema = z
  .object({ ...booking, ...visitorContact })
  .strict();
export const tableStatuses = [
  "confirmed",
  "seated",
  "completed",
  "cancelled",
] as const;

export type TableBooking = {
  id: string;
  reference: string;
  status: string;
  guests: number;
  version: number;
  booking_source: "customer_online" | "staff_guest" | "guest_online";
  guest_full_name: string | null;
  guest_phone: string | null;
  created_at: string;
  customer?: { full_name: string } | null;
  table_bookings: {
    start_at: string;
    end_at: string;
    restaurant_tables: { table_number: string };
  };
};

const manila = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short",
});
const manilaTime = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  timeStyle: "short",
});
/** "Nov 4, 2026, 7:00 PM – 9:00 PM" */
export const seatingLabel = (b: TableBooking["table_bookings"]) =>
  `${manila.format(new Date(b.start_at))} – ${manilaTime.format(new Date(b.end_at))}`;

const diningErrors: Record<string, string> = {
  CAPACITY_EXCEEDED: "Choose a table with enough seats for your party.",
  RESOURCE_UNAVAILABLE: "This table isn't taking bookings right now.",
  AVAILABILITY_CONFLICT:
    "Someone has just booked this table for that time. Choose another table or time.",
  INVALID_INPUT: "Check the date, time, party size and guest details.",
  POLICY_RESTRICTED:
    "This booking can't be changed now. Seating and completing are for the booking's own day.",
  NOT_FOUND: "This table booking could not be found.",
};
export const diningError = (code: string) =>
  diningErrors[code] ?? errorMessages[code] ?? errorMessages.REQUEST_FAILED;

export type TableFilter = { q: string; status?: string; slot?: string };
/** Seating time as "HH:MM" in Manila, matching `diningSlots`. */
export const seatingSlot = (startAt: string) =>
  new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Manila",
  }).format(new Date(startAt));
/** Narrows table bookings by booking number, guest name or phone, table, status and seating time. */
export function filterTableBookings(rows: TableBooking[], f: TableFilter) {
  const q = f.q.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!f.status || r.status === f.status) &&
      (!f.slot || seatingSlot(r.table_bookings.start_at) === f.slot) &&
      (!q ||
        referenceMatches(r.reference, q) ||
        [
          r.guest_full_name,
          r.customer?.full_name,
          r.guest_phone,
          r.table_bookings.restaurant_tables.table_number,
        ].some((v) => v?.toLowerCase().includes(q))),
  );
}
