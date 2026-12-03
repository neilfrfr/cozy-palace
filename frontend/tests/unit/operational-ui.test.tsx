import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/operations/service", () => ({
  getStaffDashboard: async () => ({
    date: "2026-10-19",
    queues: [
      {
        key: "arrivals",
        title: "Arrivals not in yet",
        count: 7,
        tone: "soon",
        note: "Due to check in today.",
        href: "/staff/reservations?status=confirmed&date=2026-10-19",
        rows: [{ id: "r1", name: "Ana Cruz", detail: "Room 204 · Due today", tone: "soon" }],
      },
    ],
  }),
}));
vi.mock("@/lib/reservations/service", () => ({
  getMyShift: async () => ({
    signedInAt: "2026-10-19T00:15:00Z",
    actions: [
      { id: "a1", action: "guest_booking_created", record_id: "b1", occurred_at: "2026-10-19T01:00:00Z" },
      { id: "a2", action: "order_created", record_id: "gone", occurred_at: "2026-10-19T02:00:00Z" },
    ],
    counts: [["Orders", 2]],
    links: new Map([["b1", { label: "R-20261019-1", href: "/staff/reservations/b1" }]]),
  }),
}));
it("staff dashboard prioritizes guest operations without customer booking links", async () => {
  const { default: Page } = await import("@/app/staff/(operations)/page");
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain("New guest booking");
  expect(html).toContain("7");
  expect(html).toContain("Ana Cruz");
  expect(html).toContain("Oct 19, 2026, 8:15 AM");
  expect(html).toContain("Orders");
  expect(html).not.toContain("My reservations");
  expect(html).not.toContain("Plan a stay");
});
it("my activity links each record by its booking number, with a dash when there is none", async () => {
  const { default: Page } = await import("@/app/staff/(operations)/activity/page");
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('href="/staff/reservations/b1">R-20261019-1</a>');
  expect(html).toContain("—");
  expect(html).not.toContain("gone");
});
it("empty operational queue offers guest booking instead of a personal stay", async () => {
  const { OperationalReservationList } = await import(
    "@/components/operational-reservation-list"
  );
  const html = renderToStaticMarkup(<OperationalReservationList rows={[]} />);
  expect(html).toContain("New Guest Booking");
  expect(html).not.toContain("Explore rooms");
});
