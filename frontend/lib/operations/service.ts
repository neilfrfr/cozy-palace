import "server-only";
import { requireStaff } from "@/lib/auth/authorize";
import { normalizeReservation } from "@/lib/reservations/normalize";
import type { Reservation } from "@/lib/reservations/types";
import {
  businessDate,
  parseOperationsFilter,
  type OperationsFilter,
  type PaymentState,
} from "./schema";
import { addDays } from "@/lib/reports";
import {
  bookingMetrics,
  bookingsByDay,
  buildQueues,
  type QueueInput,
  collectedByMonth,
  movesToday,
  roomsTonight,
} from "./overview";
export type OperationalReservation = Reservation & {
  /** Only from the queue: money in, and where the booking stands on payment. */
  paid_amount?: number;
  payment_state?: PaymentState;
  customer_name: string | null;
  creator_name: string | null;
  room_number: string;
  room_type_name: string;
};
export async function getOperationalReservations(
  filter: OperationsFilter = parseOperationsFilter({}),
) {
  const { db } = await requireStaff();
  const [{ data, error }, types] = await Promise.all([
    db.rpc("operational_queue", {
      p_query: filter.q,
      p_date: filter.date ?? null,
      p_status: filter.status ?? null,
      p_source: filter.source ?? null,
      p_page: filter.page,
      p_staying: filter.staying,
      p_to: filter.to ?? null,
      p_room_type: filter.roomType ?? null,
      p_payment: filter.payment ?? null,
    }),
    db.from("room_types").select("id,name").order("name"),
  ]);
  if (error || types.error)
    throw Error(
      "The operations queue could not be loaded. Check the guest-booking migrations and try again.",
    );
  return {
    rows: (data.rows as unknown[]).map(
      (r) => normalizeReservation(r) as OperationalReservation,
    ),
    count: Number(data.count),
    roomTypes: types.data!,
  };
}
export async function getOperationalReservation(
  id: string,
): Promise<OperationalReservation | null> {
  const { db } = await requireStaff();
  const { data, error } = await db
    .from("reservations")
    .select(
      "*,customer:profiles!reservations_customer_id_fkey(full_name),creator:profiles!reservations_created_by_fkey(full_name),room_bookings(*,rooms(room_number,room_types(name))),reservation_extras(*),payments(id,status,amount_paid,paid_at)",
    )
    .eq("id", id)
    .neq("status", "draft")
    .maybeSingle();
  if (error) throw Error("The reservation could not be loaded.");
  if (!data) return null;
  const raw = data as unknown as {
    customer: { full_name: string } | null;
    creator: { full_name: string } | null;
    room_bookings: {
      rooms: { room_number: string; room_types: { name: string } };
    } | null;
  };
  return {
    ...normalizeReservation(data),
    customer_name: raw.customer?.full_name ?? null,
    creator_name: raw.creator?.full_name ?? null,
    room_number: raw.room_bookings?.rooms?.room_number ?? "Unavailable",
    room_type_name: raw.room_bookings?.rooms?.room_types?.name ?? "Unavailable",
  };
}
export async function getStaffDashboard() {
  const date = businessDate();
  const definitions: { name: string; filter: Record<string, string> }[] = [
    { name: "Pending confirmations", filter: { status: "pending" } },
    { name: "Today's arrivals", filter: { status: "confirmed", date } },
    {
      name: "Stays in house",
      filter: { status: "checked_in", date, staying: "1" },
    },
  ];
  const { db } = await requireStaff();
  const [metrics, tables] = await Promise.all([
    Promise.all(
      definitions.map(async (item) => ({
        name: item.name,
        count: (
          await getOperationalReservations(parseOperationsFilter(item.filter))
        ).count,
        href: "/staff/reservations?" + new URLSearchParams(item.filter),
      })),
    ),
    pendingTableBookings(db),
  ]);
  return {
    date,
    metrics: [
      ...metrics,
      { name: "Pending table requests", count: tables, href: "/staff/tables" },
    ],
  };
}

/** Today's moves, tonight's rooms, money collected and new bookings, for the admin overview. */
export async function getOverviewInsights() {
  const { db } = await requireStaff(true);
  const today = businessDate();
  const midnight = (d: string) => d + "T00:00:00+08:00";
  const sixMonths = addDays(today, -200).slice(0, 8) + "01";
  const [rooms, stays, closures, payments, orders, made, hotel] = await Promise.all([
    db.from("rooms").select("id,operational_state"),
    db
      .from("room_bookings")
      .select("room_id,check_in,check_out,reservations!inner(status)")
      .lte("check_in", today)
      .gte("check_out", today),
    db
      .from("resource_blocks")
      .select("room_id,starts_on,ends_on")
      .not("room_id", "is", null)
      .lte("starts_on", today)
      .gt("ends_on", today),
    db
      .from("payments")
      .select("amount_paid,paid_at")
      .eq("status", "paid")
      .gte("paid_at", midnight(sixMonths)),
    db
      .from("orders")
      .select("total,paid_at")
      .not("paid_at", "is", null)
      .gte("paid_at", midnight(sixMonths)),
    db
      .from("reservations")
      .select("kind,created_at")
      .neq("status", "draft")
      .gte("created_at", midnight(addDays(today, -29))),
    // 90 days shown plus the 90 before, for the comparison.
    db
      .from("reservations")
      .select("created_at,status,total,room_bookings(check_in,check_out)")
      .eq("kind", "hotel")
      .neq("status", "draft")
      .gte("created_at", midnight(addDays(today, -179))),
  ]);
  if ([rooms, stays, closures, payments, orders, made, hotel].some((r) => r.error))
    throw Error("The overview figures could not be loaded.");
  const stayRows = stays.data!.map((s) => {
    const r = s.reservations as { status: string } | { status: string }[];
    return { ...s, status: (Array.isArray(r) ? r[0] : r)?.status ?? "" };
  });
  // Six months ending this one: the fetch above starts early enough to cover them.
  const money = collectedByMonth(today, 6, [
    ...payments.data!.map((p) => ({
      paid_at: p.paid_at!,
      amount: Number(p.amount_paid ?? 0),
    })),
    ...orders.data!.map((o) => ({
      paid_at: o.paid_at!,
      amount: Number(o.total),
    })),
  ]);
  return {
    today,
    totalRooms: rooms.data!.length,
    moves: movesToday(today, stayRows),
    rooms: roomsTonight(today, rooms.data!, stayRows, closures.data!),
    money,
    bookings: bookingsByDay(today, 30, made.data!),
    metrics: [30, 60, 90].map((days) =>
      bookingMetrics(
        today,
        days,
        hotel.data!.map((r) => {
          const b = Array.isArray(r.room_bookings) ? r.room_bookings[0] : r.room_bookings;
          return {
            created_at: r.created_at,
            status: r.status,
            total: Number(r.total ?? 0),
            check_in: b?.check_in ?? null,
            check_out: b?.check_out ?? null,
          };
        }),
      ),
    ),
  };
}

/** Table requests still waiting for staff, from today onward. */
async function pendingTableBookings(
  db: Awaited<ReturnType<typeof requireStaff>>["db"],
) {
  const r = await db
    .from("reservations")
    .select("id,table_bookings!inner(start_at)", { count: "exact", head: true })
    .eq("kind", "dining")
    .eq("status", "pending")
    .gte("table_bookings.start_at", businessDate() + "T00:00:00+08:00");
  if (r.error) throw Error("Table booking counts are unavailable.");
  return r.count ?? 0;
}

const booking =
  "id,reference,guest_full_name,customer:profiles!reservations_customer_id_fkey(full_name)";

/** What is waiting on someone right now, worst first within each queue, plus recent activity. */
export async function getManagementDashboard() {
  const { db } = await requireStaff(true);
  const today = businessDate();
  const [review, refunds, requests, arrivals, departures, tables, invites, recent] =
    await Promise.all([
      db
        .from("payments")
        .select(`id,amount_paid,created_at,reservations!inner(${booking})`, {
          count: "exact",
        })
        .eq("status", "review")
        .order("created_at")
        .limit(5),
      // Each refund comes with its payment's other refunds, to tell whether a failure was retried.
      db
        .from("refunds")
        .select(
          `id,amount,status,created_at,payments!inner(status,refunds(status,created_at),reservations(${booking}))`,
        )
        .in("status", ["pending", "failed"])
        .neq("payments.status", "refunded")
        .order("created_at")
        .limit(20),
      db
        .from("reservations")
        .select(`${booking},hold_expires_at,room_bookings(check_in)`, {
          count: "exact",
        })
        .eq("kind", "hotel")
        .eq("status", "pending")
        .order("hold_expires_at", { ascending: true, nullsFirst: false })
        .limit(5),
      db
        .from("room_bookings")
        .select(`check_in,rooms(room_number),reservations!inner(status,${booking})`, {
          count: "exact",
        })
        .eq("check_in", today)
        .in("reservations.status", ["pending", "confirmed"])
        .limit(5),
      db
        .from("room_bookings")
        .select(`check_out,rooms(room_number),reservations!inner(status,${booking})`, {
          count: "exact",
        })
        .lte("check_out", today)
        .eq("reservations.status", "checked_in")
        .order("check_out")
        .limit(5),
      db
        .from("reservations")
        .select(`${booking},table_bookings!inner(start_at)`, { count: "exact" })
        .eq("kind", "dining")
        .eq("status", "pending")
        .gte("table_bookings.start_at", today + "T00:00:00+08:00")
        .limit(5),
      db
        .from("staff_members")
        .select("id,full_name,job_title,created_at", { count: "exact" })
        .eq("state", "pending")
        .order("created_at")
        .limit(5),
      db
        .from("audit_logs")
        .select("id,actor_id,actor_name,actor_role,action,record_id,occurred_at")
        .order("occurred_at", { ascending: false })
        .limit(8),
    ]);
  if (
    [review, refunds, requests, arrivals, departures, tables, invites, recent].some(
      (r) => r.error,
    )
  )
    throw Error("The dashboard could not be loaded.");
  const queues = buildQueues(today, Date.now(), {
    review: review.data!,
    reviewCount: review.count ?? 0,
    refunds: refunds.data!,
    requests: requests.data!,
    requestCount: requests.count ?? 0,
    arrivals: arrivals.data!,
    arrivalCount: arrivals.count ?? 0,
    departures: departures.data!,
    departureCount: departures.count ?? 0,
    tables: tables.data!,
    tableCount: tables.count ?? 0,
    invites: invites.data!,
    inviteCount: invites.count ?? 0,
  } as QueueInput);
  const ids = recent.data!.map((r) => r.record_id);
  const refs = ids.length
    ? await db.from("reservations").select("id,reference").in("id", ids)
    : { data: [], error: null };
  if (refs.error) throw Error("Activity references could not be loaded.");
  return {
    queues,
    recent: recent.data!.map((r) => ({
      ...r,
      reference:
        refs.data?.find((v) => v.id === r.record_id)?.reference ?? null,
    })),
  };
}
