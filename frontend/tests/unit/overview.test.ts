import { expect, it } from "vitest";
import {
  bookingsByDay,
  collectedByMonth,
  movesToday,
  roomsTonight,
} from "@/lib/operations/overview";

const today = "2026-11-25";

it("counts each room once tonight: guest in, then booked, then closed, else free", () => {
  const rooms = ["a", "b", "c", "d", "e"].map((id) => ({
    id,
    operational_state: id === "d" ? "out_of_service" : "available",
  }));
  const stay = (
    room_id: string,
    check_in: string,
    check_out: string,
    status: string,
  ) => ({ room_id, check_in, check_out, status });
  const counts = roomsTonight(
    today,
    rooms,
    [
      stay("a", "2026-11-24", "2026-11-27", "checked_in"),
      stay("a", "2026-11-25", "2026-11-26", "confirmed"), // a stray double booking still counts the room once
      stay("b", today, "2026-11-26", "pending"),
      stay("c", "2026-11-23", today, "checked_in"), // leaves today, so free tonight
      stay("e", today, "2026-11-26", "cancelled"),
    ],
    [{ room_id: "c", starts_on: "2026-11-26", ends_on: "2026-11-28" }], // closes tomorrow, not tonight
  );
  expect(counts).toEqual({ occupied: 1, reserved: 1, available: 2, closed: 1 });
});

it("counts today's arrivals and departures and how many have happened", () => {
  const s = (check_in: string, check_out: string, status: string) => ({
    room_id: "r",
    check_in,
    check_out,
    status,
  });
  expect(
    movesToday(today, [
      s(today, "2026-11-27", "confirmed"),
      s(today, "2026-11-27", "checked_in"),
      s(today, "2026-11-27", "cancelled"),
      s("2026-11-23", today, "completed"),
      s("2026-11-22", today, "checked_in"),
    ]),
  ).toEqual({ checkIns: 2, arrived: 1, checkOuts: 2, left: 1 });
});

it("groups new bookings by the Manila day they were made", () => {
  const days = bookingsByDay(today, 7, [
    { kind: "hotel", created_at: "2026-11-24T16:30:00Z" }, // 00:30 on the 25th in Manila
    { kind: "dining", created_at: "2026-11-25T03:00:00Z" },
    { kind: "hotel", created_at: "2026-11-19T01:00:00Z" },
    { kind: "hotel", created_at: "2026-11-18T01:00:00Z" }, // before the window
  ]);
  expect(days).toHaveLength(7);
  expect(days[0]).toEqual({ date: "2026-11-19", rooms: 1, tables: 0 });
  expect(days[6]).toEqual({ date: today, rooms: 1, tables: 1 });
});

it("totals money per month and compares this month with the same days of last month", () => {
  const r = collectedByMonth(today, 3, [
    { paid_at: "2026-11-10T02:00:00Z", amount: 1200 },
    { paid_at: "2026-10-05T02:00:00Z", amount: 1000 },
    { paid_at: "2026-10-28T02:00:00Z", amount: 5000 }, // after the 25th: not in the comparison
    { paid_at: "2026-09-30T17:00:00Z", amount: 300 }, // 1 October in Manila
    { paid_at: "2026-08-15T02:00:00Z", amount: 999 }, // outside the window
  ]);
  expect(r.months).toEqual([
    { month: "2026-09", amount: 0 },
    { month: "2026-10", amount: 6300 },
    { month: "2026-11", amount: 1200 },
  ]);
  expect(r.soFar).toBe(1200);
  expect(r.change).toBeCloseTo(1200 / 1300 - 1);
  expect(collectedByMonth(today, 2, []).change).toBeNull();
});

it("sums a booking window against the one before, leaving lost bookings out of value", async () => {
  const { bookingMetrics } = await import("@/lib/operations/overview");
  const row = (made: string, status: string, total: number, ci: string, co: string) => ({
    created_at: made + "T04:00:00Z",
    status,
    total,
    check_in: ci,
    check_out: co,
  });
  const m = bookingMetrics(today, 30, [
    row("2026-11-25", "confirmed", 5000, "2026-12-05", "2026-12-07"),
    row("2026-10-27", "cancelled", 9000, "2026-11-01", "2026-11-02"),
    row("2026-10-26", "completed", 3000, "2026-10-26", "2026-10-27"),
    row("2026-09-01", "completed", 1, "2026-09-02", "2026-09-03"),
  ]);
  expect(m.made).toBe(2);
  expect(m.value).toBe(5000);
  expect(m.cancelRate).toBe(0.5);
  expect(m.leadDays).toBe(10);
  expect(m.nights).toBe(2);
  expect(m.prev).toEqual({ made: 1, value: 3000, cancelRate: 0 });
  expect(m.weeks).toHaveLength(5);
  expect(m.weeks[0]).toMatchObject({ start: "2026-10-27", made: 1, cancelled: 1 });
  expect(m.weeks[4]).toMatchObject({ days: 2, made: 1, value: 5000 });
  expect(m.weeks[0].days).toBe(7);
});

it("ranks dashboard queues: retried refund failures drop out, holds count down in minutes", async () => {
  const { buildQueues } = await import("@/lib/operations/overview");
  const now = Date.parse("2026-11-25T04:00:00Z");
  const at = (min: number) => new Date(now + min * 60_000).toISOString();
  const b = (id: string) => ({ id, reference: "R-" + id, guest_full_name: "Guest " + id, customer: null });
  const empty = { review: [], reviewCount: 0, refunds: [], requests: [], requestCount: 0, arrivals: [], arrivalCount: 0, departures: [], departureCount: 0, tables: [], tableCount: 0, invites: [], inviteCount: 0 };
  const failed = (id: string, later: string[]) => ({
    id,
    amount: 500,
    status: "failed",
    created_at: at(-600),
    payments: { refunds: [{ status: "failed", created_at: at(-600) }, ...later.map((s) => ({ status: s, created_at: at(-300) }))], reservations: b(id) },
  });
  const qs = buildQueues(today, now, {
    ...empty,
    refunds: [
      failed("stuck", []),
      failed("retried", ["succeeded"]),
      { id: "fresh", amount: 100, status: "pending", created_at: at(-20), payments: { refunds: [], reservations: b("fresh") } },
    ],
    requests: [
      { ...b("soon"), hold_expires_at: at(25), room_bookings: { check_in: "2026-12-05" } },
      { ...b("later"), hold_expires_at: at(600), room_bookings: null },
      { ...b("gone"), hold_expires_at: at(-1), room_bookings: null },
    ],
    requestCount: 3,
    departures: [
      { check_out: "2026-11-24", rooms: { room_number: "101" }, reservations: { ...b("late"), status: "checked_in" } },
      { check_out: today, rooms: null, reservations: { ...b("due"), status: "checked_in" } },
    ],
    departureCount: 2,
  });
  const q = (key: string) => qs.find((x) => x.key === key)!;
  expect(q("refunds").rows.map((r) => r.id)).toEqual(["stuck"]);
  expect(q("refunds").tone).toBe("urgent");
  expect(q("requests").rows.map((r) => [r.detail, r.tone])).toEqual([
    ["Hold ends in under 1h · arrives Dec 5", "urgent"],
    ["Hold ends in 10h", "soon"],
    ["Hold lapsed", "urgent"],
  ]);
  expect(q("departures").rows.map((r) => [r.detail, r.tone])).toEqual([
    ["Room 101 · Should have left Nov 24", "urgent"],
    ["Leaves today", "soon"],
  ]);
  expect(q("payments").tone).toBe("clear");
});
