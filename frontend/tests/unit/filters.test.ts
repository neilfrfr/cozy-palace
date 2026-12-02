import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { activitySearch, parseActivityFilter } from "@/lib/activity";
import { filterTableBookings, seatingSlot, type TableBooking } from "@/lib/dining";
import { parseOperationsFilter } from "@/lib/operations/schema";
import { matchesSearch, parsePaymentFilter, type LedgerPayment } from "@/lib/payments/ledger";
import { orderMatches, type Order } from "@/lib/orders";

it("activity search can't inject PostgREST conditions, and matches action words and record ids", () => {
  expect(activitySearch("")).toBeNull();
  expect(activitySearch("menu item")).toBe("actor_name.ilike.*menu item*,action.ilike.*menu_item*");
  // Commas, brackets and dots would start new conditions; they become spaces.
  expect(activitySearch("a),record_id.eq.x")).toBe("actor_name.ilike.*a record_id eq x*,action.ilike.*a_record_id_eq_x*");
  const id = "0b8e6c1e-4d2a-4b7a-9c3e-2f1a0d9b8c7e";
  expect(activitySearch(id)).toContain(`record_id.eq.${id}`);
  expect(parseActivityFilter({ q: " Ana ", from: "2026-11-01", to: "nope" })).toMatchObject({ q: "Ana", from: "2026-11-01", to: undefined });
});

it("reservation filters keep a valid arrival range only", () => {
  expect(parseOperationsFilter({ date: "2026-11-01", to: "2026-11-30", payment: "deposit" })).toMatchObject({ to: "2026-11-30", payment: "deposit" });
  expect(parseOperationsFilter({ date: "2026-11-30", to: "2026-11-01" }).to).toBeUndefined();
  expect(parseOperationsFilter({ to: "2026-11-30" }).to).toBeUndefined();
  expect(parseOperationsFilter({ date: "2026-01-01", to: "2027-06-01" }).to).toBeUndefined();
  expect(parseOperationsFilter({ payment: "free" }).payment).toBeUndefined();
});

it("payment search matches booking number, guest or reference; bad filters drop out", () => {
  const p = {
    reservations: { reference: "R-42", guest_full_name: null, customer: { full_name: "Ana Cruz" } },
    payment_reference: "GC-991",
    provider_payment_id: null,
  } as unknown as LedgerPayment;
  expect(["r-42", "cruz", "gc-99"].map((q) => matchesSearch(p, q))).toEqual([true, true, true]);
  expect(matchesSearch(p, "R-43")).toBe(false);
  expect(parsePaymentFilter({ status: "review", method: "bitcoin", from: "2026-13-40" })).toEqual({ q: "", status: "review", method: undefined, from: undefined, to: undefined });
});

it("table bookings filter by text, status and Manila seating time", () => {
  const row = (reference: string, status: string, start_at: string, table: string) =>
    ({ reference, status, guest_full_name: "Ben", guest_phone: "+639171234567", table_bookings: { start_at, restaurant_tables: { table_number: table } } }) as unknown as TableBooking;
  const rows = [row("T-1", "pending", "2026-12-05T10:00:00Z", "P2"), row("T-2", "confirmed", "2026-12-05T04:30:00Z", "T5")];
  expect(seatingSlot("2026-12-05T10:00:00Z")).toBe("18:00");
  expect(filterTableBookings(rows, { q: "", slot: "18:00" }).map((r) => r.reference)).toEqual(["T-1"]);
  expect(filterTableBookings(rows, { q: "t5" }).map((r) => r.reference)).toEqual(["T-2"]);
  expect(filterTableBookings(rows, { q: "9171234", status: "confirmed" }).map((r) => r.reference)).toEqual(["T-2"]);
});

it("order search covers order and booking numbers, guest and room", () => {
  const o = { reference: "1042", reservations: { reference: "R-7", guest_full_name: "Cara", customer: null }, rooms: { room_number: "204" }, note: null } as unknown as Order;
  expect(["1042", "r-7", "cara", "204"].every((q) => orderMatches(o, q))).toBe(true);
  expect(orderMatches(o, "999")).toBe(false);
});
