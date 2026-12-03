import { normalizeReservation } from "./normalize";
import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { requireCustomer, requireStaff } from "@/lib/auth/authorize";
import type { Room, Reservation } from "./types";
import { referenceSearch } from "@/lib/format";
import {
  addDays,
  bookedNights,
  fullyBookedNights,
  type BookedRange,
} from "./availability";
import { businessDate } from "@/lib/operations/schema";
import {
  activitySearch,
  activityTypes,
  manilaDay,
  shiftOf,
  type ActivityFilter,
} from "@/lib/activity";
/** Nights with no room left at all, for the public availability search. */
export async function getFullyBookedNights(): Promise<string[]> {
  try {
    const [rooms, ranges] = await Promise.all([
      getRooms(),
      getBookedRanges(businessDate()),
    ]);
    return [
      ...fullyBookedNights(
        ranges,
        rooms.map((r) => r.id),
      ),
    ];
  } catch {
    return [];
  }
}
/** Booked nights per room id, for forms where a specific room is chosen. */
export async function getBookedNightsByRoom(
  rooms: Room[],
  excludeReservation?: string,
): Promise<Record<string, string[]>> {
  const ranges = await getBookedRanges(businessDate(), excludeReservation);
  return Object.fromEntries(
    rooms.map((r) => [r.id, [...bookedNights(ranges, r.id)]]),
  );
}
/**
 * Booked nights for the next year, used to grey out dates in the calendars.
 * Returns an empty list if the database doesn't have the function yet, so the
 * calendars still work without greyed-out dates.
 */
export async function getBookedRanges(
  from: string,
  excludeReservation?: string,
): Promise<BookedRange[]> {
  const db = await createClient();
  const { data, error } = await db.rpc("room_booked_ranges", {
    p_from: from,
    p_to: addDays(from, 366),
    p_exclude_reservation: excludeReservation ?? null,
  });
  if (error) return [];
  return (data ?? []).map(
    (r: { room_id: string; check_in: string; check_out: string }) => ({
      roomId: r.room_id,
      checkIn: r.check_in,
      checkOut: r.check_out,
    }),
  );
}
// Per-request dedupe: unfiltered calls from a page and getFullyBookedNights share one query.
export const getRooms = cache(async function getRooms(filter?: {
  checkIn: string;
  checkOut: string;
  guests: number;
}): Promise<Room[]> {
  const db = await createClient();
  let ids: string[] | undefined;
  if (filter) {
    const { data, error } = await db.rpc("search_availability", {
      p_check_in: filter.checkIn,
      p_check_out: filter.checkOut,
      p_guests: filter.guests,
    });
    if (error)
      throw new Error("Could not check availability. Please try again.");
    ids = (data ?? []).map((r: { id: string }) => r.id);
    if (ids!.length === 0) return [];
  }
  let query = db
    .from("rooms")
    .select(
      "id,room_number,room_types(id,code,name,description,capacity,nightly_rate)",
    )
    .eq("operational_state", "available")
    .order("room_number");
  if (ids) query = query.in("id", ids);
  const { data, error } = await query;
  if (error) throw new Error("Rooms could not be loaded. Please try again.");
  return data as unknown as Room[];
});
/** `reference` narrows a customer's own list, for Find my reservation. */
export async function getReservations(
  staff = false,
  reference = "",
): Promise<Reservation[]> {
  const { db, userId } = staff ? await requireStaff() : await requireCustomer();
  let query = db
    .from("reservations")
    .select(
      staff
        ? "*,room_bookings(*)"
        : "*,room_bookings(*,rooms(room_number,room_types(id,name))),payments(status,amount_paid,refunded_at)",
    )
    .eq("kind", "hotel")
    .order("created_at", { ascending: false })
    .limit(50);
  if (!staff) query = query.eq("customer_id", userId);
  if (reference) query = query.or(referenceSearch(reference));
  const { data, error } = await query;
  if (error)
    throw new Error("Reservations could not be loaded. Please try again.");
  return (data ?? []).map(normalizeReservation);
}
export async function getReservation(id: string): Promise<Reservation | null> {
  const { db, userId } = await requireCustomer();
  const { data, error } = await db
    .from("reservations")
    .select(
      "*,room_bookings(*),reservation_extras(*),payments(id,status,amount_paid,paid_at,refunded_at)",
    )
    .eq("id", id)
    .eq("customer_id", userId)
    .maybeSingle();
  if (error) throw new Error("Reservation could not be loaded.");
  return data ? normalizeReservation(data) : null;
}
export async function getActivity(f: ActivityFilter) {
  const { db } = await requireStaff(true);
  const from = (f.page - 1) * 25;
  let q = db
    .from("audit_logs")
    .select("id,actor_id,actor_name,actor_role,action,record_id,occurred_at");
  if (f.employee) q = q.eq("actor_id", f.employee);
  if (f.type) q = q.in("action", [...activityTypes[f.type].actions]);
  const search = activitySearch(f.q);
  if (search) q = q.or(search);
  // Manila days, inclusive.
  if (f.from) q = q.gte("occurred_at", f.from + "T00:00:00+08:00");
  if (f.to) q = q.lt("occurred_at", addDays(f.to, 1) + "T00:00:00+08:00");
  const [{ data, error }, employees] = await Promise.all([
    q.order("occurred_at", { ascending: false }).range(from, from + 24),
    db.from("staff_roles").select("user_id,profiles(full_name)"),
  ]);
  if (error || employees.error)
    throw new Error("Activity could not be loaded.");
  type Named = { full_name: string } | { full_name: string }[] | null;
  return {
    rows: data ?? [],
    employees: (employees.data ?? [])
      .map((e) => {
        const p = e.profiles as Named;
        return {
          id: e.user_id as string,
          name: (Array.isArray(p) ? p[0] : p)?.full_name ?? "Staff",
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
/** The signed-in employee's own log rows for today's shift (FR11), with each record's booking or order link when asked. */
export async function getMyShift(withLinks = false) {
  const { db, userId } = await requireStaff();
  const { start, end } = manilaDay();
  const { data, error } = await db
    .from("audit_logs")
    .select("id,action,record_id,occurred_at")
    .eq("actor_id", userId)
    .gte("occurred_at", start.toISOString())
    .lt("occurred_at", end.toISOString())
    .order("occurred_at", { ascending: true })
    .limit(1000);
  if (error) throw new Error("Your activity could not be loaded.");
  const shift = shiftOf(data ?? []);
  const ids = withLinks ? [...new Set(shift.actions.map((r) => r.record_id))] : [];
  return { ...shift, links: await recordLinks(db, ids) };
}
/** Booking number or order reference, and where to open it, for audit record ids that are reservations or orders. */
async function recordLinks(
  db: Awaited<ReturnType<typeof requireStaff>>["db"],
  ids: string[],
) {
  const links = new Map<string, { label: string; href: string }>();
  if (!ids.length) return links;
  const [bookings, orders] = await Promise.all([
    db.from("reservations").select("id,reference,kind").in("id", ids),
    db.from("orders").select("id,reference").in("id", ids),
  ]);
  if (bookings.error || orders.error)
    throw new Error("Your activity could not be loaded.");
  for (const r of bookings.data)
    links.set(r.id, {
      label: r.reference,
      href: r.kind === "hotel" ? `/staff/reservations/${r.id}` : "/staff/tables",
    });
  for (const o of orders.data)
    links.set(o.id, { label: o.reference, href: "/staff/orders" });
  return links;
}
