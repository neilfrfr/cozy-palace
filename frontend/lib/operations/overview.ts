import { addDays } from "@/lib/reports";

/** Figures for the admin overview. All dates are Manila hotel dates (YYYY-MM-DD). */

type Stay = {
  room_id: string;
  check_in: string;
  check_out: string;
  status: string;
};
type Closure = { room_id: string | null; starts_on: string; ends_on: string };

export type RoomsTonight = {
  occupied: number;
  reserved: number;
  available: number;
  closed: number;
};

/** Each room counted once for tonight: a guest in it beats a booking, a booking beats a closure. */
export function roomsTonight(
  today: string,
  rooms: { id: string; operational_state: string }[],
  stays: Stay[],
  closures: Closure[],
): RoomsTonight {
  const counts = { occupied: 0, reserved: 0, available: 0, closed: 0 };
  for (const room of rooms) {
    const tonight = stays.filter(
      (s) =>
        s.room_id === room.id && s.check_in <= today && s.check_out > today,
    );
    const shut =
      room.operational_state !== "available" ||
      closures.some(
        (c) =>
          c.room_id === room.id && c.starts_on <= today && c.ends_on > today,
      );
    if (tonight.some((s) => s.status === "checked_in")) counts.occupied++;
    else if (
      tonight.some((s) => s.status === "pending" || s.status === "confirmed")
    )
      counts.reserved++;
    else if (shut) counts.closed++;
    else counts.available++;
  }
  return counts;
}

/** Today's room arrivals and departures, and how many have already happened. */
export function movesToday(today: string, stays: Stay[]) {
  const arriving = stays.filter(
    (s) =>
      s.check_in === today &&
      ["pending", "confirmed", "checked_in"].includes(s.status),
  );
  const leaving = stays.filter(
    (s) =>
      s.check_out === today && ["checked_in", "completed"].includes(s.status),
  );
  return {
    checkIns: arriving.length,
    arrived: arriving.filter((s) => s.status === "checked_in").length,
    checkOuts: leaving.length,
    left: leaving.filter((s) => s.status === "completed").length,
  };
}

const manilaDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

export type DayBookings = { date: string; rooms: number; tables: number };

/** New bookings per day for the `days` days ending today, by the day they were made. */
export function bookingsByDay(
  today: string,
  days: number,
  rows: { kind: string; created_at: string }[],
): DayBookings[] {
  const out = Array.from({ length: days }, (_, i) => ({
    date: addDays(today, i - days + 1),
    rooms: 0,
    tables: 0,
  }));
  const at = new Map(out.map((d) => [d.date, d]));
  for (const r of rows) {
    const day = at.get(manilaDate(r.created_at));
    if (!day) continue;
    if (r.kind === "hotel") day.rooms++;
    else if (r.kind === "dining") day.tables++;
  }
  return out;
}

export type MonthTotal = { month: string; amount: number };

/**
 * Money collected per month for the `months` months ending this one (the Reports page's "Collected"),
 * plus this month so far against the same days of last month.
 */
export function collectedByMonth(
  today: string,
  months: number,
  rows: { paid_at: string; amount: number }[],
) {
  const first = (d: string) => d.slice(0, 8) + "01";
  const keys: string[] = [];
  for (let m = first(today), i = 0; i < months; i++) {
    keys.unshift(m.slice(0, 7));
    m = first(addDays(m, -1));
  }
  const totals: MonthTotal[] = keys.map((month) => ({ month, amount: 0 }));
  const lastMonth = keys.at(-2);
  const day = today.slice(8);
  let soFar = 0;
  let lastSoFar = 0;
  for (const r of rows) {
    const date = manilaDate(r.paid_at);
    const row = totals.find((t) => t.month === date.slice(0, 7));
    if (row) row.amount += r.amount;
    if (date.slice(0, 7) === keys.at(-1)) soFar += r.amount;
    if (date.slice(0, 7) === lastMonth && date.slice(8) <= day)
      lastSoFar += r.amount;
  }
  return {
    months: totals,
    soFar,
    // null when last month had nothing by this day, so there's no fair comparison.
    change: lastSoFar ? (soFar - lastSoFar) / lastSoFar : null,
  };
}

export type MetricWindow = {
  days: number;
  made: number;
  value: number;
  cancelRate: number | null;
  leadDays: number | null;
  nights: number | null;
  prev: { made: number; value: number; cancelRate: number | null };
  weeks: { start: string; days: number; made: number; value: number; cancelled: number }[];
};
type BookingRow = {
  created_at: string;
  status: string;
  total: number;
  check_in: string | null;
  check_out: string | null;
};
const lost = (s: string) => s === "cancelled" || s === "expired";
const dayGap = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Room bookings made in the `days` days ending today, against the `days` before that.
 * Value, lead time and stay length leave out cancelled and expired bookings; weeks run from the window's first day.
 */
export function bookingMetrics(
  today: string,
  days: number,
  rows: BookingRow[],
): MetricWindow {
  const from = addDays(today, 1 - days);
  const prevFrom = addDays(from, -days);
  const made = (r: BookingRow) => manilaDate(r.created_at);
  const now = rows.filter((r) => made(r) >= from && made(r) <= today);
  const before = rows.filter((r) => made(r) >= prevFrom && made(r) < from);
  const sum = (rs: BookingRow[]) =>
    rs.reduce((n, r) => n + (lost(r.status) ? 0 : r.total), 0);
  const rate = (rs: BookingRow[]) =>
    rs.length ? rs.filter((r) => lost(r.status)).length / rs.length : null;
  const avg = (ns: number[]) =>
    ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : null;
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => ({
    start: addDays(from, i * 7),
    // The last week stops at today, so it can be short.
    days: Math.min(7, days - i * 7),
    made: 0,
    value: 0,
    cancelled: 0,
  }));
  for (const r of now) {
    const w = weeks[Math.floor(dayGap(from, made(r)) / 7)];
    w.made++;
    if (lost(r.status)) w.cancelled++;
    else w.value += r.total;
  }
  const stays = now.filter((r) => r.check_in && r.check_out && !lost(r.status));
  return {
    days,
    made: now.length,
    value: sum(now),
    cancelRate: rate(now),
    leadDays: avg(stays.map((r) => Math.max(0, dayGap(made(r), r.check_in!)))),
    nights: avg(stays.map((r) => dayGap(r.check_in!, r.check_out!))),
    prev: { made: before.length, value: sum(before), cancelRate: rate(before) },
    weeks,
  };
}

export type Tone = "urgent" | "soon" | "info" | "clear";
export type QueueRow = { id: string; name: string; detail: string; tone: Tone };
export type Queue = {
  key: string;
  title: string;
  count: number;
  tone: Tone;
  note: string;
  href: string;
  rows: QueueRow[];
};
type Many<T> = T | T[] | null;
type Booked = {
  id: string;
  reference: string;
  guest_full_name: string | null;
  customer: Many<{ full_name: string }>;
};
type RoomRow = { rooms: Many<{ room_number: string }>; reservations: Many<Booked & { status: string }> };
/** The dashboard's queue queries, as Supabase returns them. */
export type QueueInput = {
  review: { id: string; amount_paid: number | null; created_at: string; reservations: Many<Booked> }[];
  reviewCount: number;
  refunds: {
    id: string;
    amount: number;
    status: string;
    created_at: string;
    payments: Many<{ refunds: { status: string; created_at: string }[]; reservations: Many<Booked> }>;
  }[];
  requests: (Booked & { hold_expires_at: string | null; room_bookings: Many<{ check_in: string }> })[];
  requestCount: number;
  arrivals: (RoomRow & { check_in: string })[];
  arrivalCount: number;
  departures: (RoomRow & { check_out: string })[];
  departureCount: number;
  tables: (Booked & { table_bookings: Many<{ start_at: string }> })[];
  tableCount: number;
  invites: { id: string; full_name: string; job_title: string; created_at: string }[];
  inviteCount: number;
};
const one = <T>(v: Many<T> | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
const guest = (r: Many<Booked> | undefined) => {
  const b = one(r);
  return b ? b.guest_full_name || one(b.customer)?.full_name || b.reference : "Booking";
};
const minutesUntil = (iso: string, now: number) =>
  Math.floor((Date.parse(iso) - now) / 60_000);
const ago = (iso: string, now: number) => {
  const h = Math.floor(-minutesUntil(iso, now) / 60);
  return h < 1 ? "under an hour ago" : h < 48 ? `${h}h ago` : `${Math.floor(h / 24)} days ago`;
};
const shortDay = (d: string) =>
  new Intl.DateTimeFormat("en-PH", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(d + "T00:00:00Z"),
  );
const wholePeso = (n: number) => "₱" + Math.round(n).toLocaleString("en-PH");
const worst = (rows: QueueRow[], fallback: Tone): Tone =>
  rows.some((r) => r.tone === "urgent") ? "urgent" : rows.length ? fallback : "clear";

/** Turns the queue queries into dashboard cards: what each row says and how urgent it is. */
export function buildQueues(today: string, now: number, q: QueueInput): Queue[] {
  const reviewRows: QueueRow[] = q.review.map((p) => ({
    id: p.id,
    name: guest(p.reservations),
    detail: `${wholePeso(Number(p.amount_paid ?? 0))} sent ${ago(p.created_at, now)}`,
    tone: "urgent",
  }));
  // A failure needs someone only until a later refund on that payment is tried; a pending one, once Xendit has had an hour.
  const refundRows: QueueRow[] = q.refunds
    .filter((r) =>
      r.status === "failed"
        ? !one(r.payments)?.refunds.some((o) => o.created_at > r.created_at)
        : minutesUntil(r.created_at, now) <= -60,
    )
    .map((r) => ({
      id: r.id,
      name: guest(one(r.payments)?.reservations),
      detail:
        r.status === "failed"
          ? `${wholePeso(Number(r.amount))} refund failed`
          : `${wholePeso(Number(r.amount))} pending since ${ago(r.created_at, now)}`,
      tone: r.status === "failed" ? "urgent" : "soon",
    }));
  const requestRows: QueueRow[] = q.requests.map((r) => {
    const m = r.hold_expires_at ? minutesUntil(r.hold_expires_at, now) : null;
    const stay = one(r.room_bookings)?.check_in;
    return {
      id: r.id,
      name: guest(r),
      detail:
        (m === null
          ? "No hold"
          : m <= 0
            ? "Hold lapsed"
            : m < 60
              ? "Hold ends in under 1h"
              : `Hold ends in ${Math.floor(m / 60)}h`) + (stay ? ` · arrives ${shortDay(stay)}` : ""),
      tone: m !== null && m <= 180 ? "urgent" : "soon",
    };
  });
  const roomRow = (b: RoomRow, detail: string, tone: Tone): QueueRow => {
    const r = one(b.reservations);
    const room = one(b.rooms)?.room_number;
    return { id: r?.id ?? detail, name: guest(r), detail: (room ? `Room ${room} · ` : "") + detail, tone };
  };
  const arrivalRows = q.arrivals.map((b) =>
    roomRow(b, one(b.reservations)?.status === "pending" ? "Not confirmed yet" : "Due today", "soon"),
  );
  const departureRows = q.departures.map((b) =>
    b.check_out < today
      ? roomRow(b, `Should have left ${shortDay(b.check_out)}`, "urgent")
      : roomRow(b, "Leaves today", "soon"),
  );
  const tableRows: QueueRow[] = q.tables.map((r) => ({
    id: r.id,
    name: guest(r),
    detail: new Intl.DateTimeFormat("en-PH", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Manila",
    }).format(new Date(one(r.table_bookings)!.start_at)),
    tone: "soon",
  }));
  const inviteRows: QueueRow[] = q.invites.map((s) => ({
    id: s.id,
    name: s.full_name,
    detail: `${s.job_title} · invited ${ago(s.created_at, now)}`,
    tone: "info",
  }));
  return [
    {
      key: "payments",
      title: "Payments to accept",
      count: q.reviewCount,
      tone: worst(reviewRows, "urgent"),
      note: "Guests paid; the booking waits until someone accepts it.",
      href: "/staff/payments",
      rows: reviewRows,
    },
    {
      key: "refunds",
      title: "Refunds stuck",
      // shortcut: counts only the 20 oldest open refunds; query the count if a hotel ever has more.
      count: refundRows.length,
      tone: worst(refundRows, "soon"),
      note: "Failed with Xendit and not retried, or pending for over an hour.",
      href: "/staff/payments",
      rows: refundRows.slice(0, 5),
    },
    {
      key: "requests",
      title: "Booking requests",
      count: q.requestCount,
      tone: worst(requestRows, "soon"),
      note: "Rooms held for a guest; the hold lapses unless confirmed.",
      href: "/staff/reservations?status=pending",
      rows: requestRows,
    },
    {
      key: "departures",
      title: "Check-outs due",
      count: q.departureCount,
      tone: worst(departureRows, "soon"),
      note: "Guests still checked in on or past their last night.",
      href: "/staff/reservations?status=checked_in",
      rows: departureRows,
    },
    {
      key: "arrivals",
      title: "Arrivals not in yet",
      count: q.arrivalCount,
      tone: worst(arrivalRows, "soon"),
      note: "Due to check in today.",
      href: `/staff/reservations?status=confirmed&date=${today}`,
      rows: arrivalRows,
    },
    {
      key: "tables",
      title: "Table requests",
      count: q.tableCount,
      tone: worst(tableRows, "soon"),
      note: "Restaurant bookings waiting for a yes or no.",
      href: "/staff/tables",
      rows: tableRows,
    },
    {
      key: "invites",
      title: "Staff invitations",
      count: q.inviteCount,
      tone: worst(inviteRows, "info"),
      note: "Invited staff who have not activated their account.",
      href: "/admin/staff",
      rows: inviteRows,
    },
  ];
}
