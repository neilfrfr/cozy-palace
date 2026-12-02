import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
const gate = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/authorize", () => ({ requireStaff: gate }));
vi.mock("@/lib/operations/service", () => ({
  getManagementDashboard: async () => ({
    queues: [
      { key: "tables", title: "Table requests", count: 3, tone: "soon", note: "Waiting.", href: "/staff/tables", rows: [{ id: "t1", name: "Ana Cruz", detail: "2 Dec", tone: "soon" }] },
      { key: "payments", title: "Payments to accept", count: 1, tone: "urgent", note: "Paid.", href: "/staff/payments", rows: [{ id: "p1", name: "Ben Uy", detail: "₱1,000 sent 2h ago", tone: "urgent" }] },
      { key: "invites", title: "Staff invitations", count: 0, tone: "clear", note: "", href: "/admin/staff", rows: [] },
    ],
    recent: [
      { id: "a1", actor_id: "u1", actor_name: "Maria Santos", actor_role: "admin", action: "refund_failed", record_id: "r1", reference: "CP-1", occurred_at: "2026-11-25T02:00:00Z" },
    ],
  }),
  getOverviewInsights: async () => ({
    today: "2026-11-25",
    totalRooms: 17,
    moves: { checkIns: 4, arrived: 1, checkOuts: 2, left: 2 },
    rooms: { occupied: 9, reserved: 3, available: 4, closed: 1 },
    money: {
      months: [
        { month: "2026-10", amount: 50000 },
        { month: "2026-11", amount: 61234 },
      ],
      soFar: 61234,
      change: 0.25,
    },
    bookings: [{ date: "2026-11-25", rooms: 2, tables: 5 }],
    metrics: [30, 60, 90].map((days) => ({
      days,
      made: 8,
      value: 40000,
      cancelRate: 0.25,
      leadDays: 6,
      nights: 2,
      prev: { made: 4, value: 20000, cancelRate: 0.5 },
      weeks: [{ start: "2026-11-19", made: 8, value: 40000, cancelled: 2 }],
    })),
  }),
}));
it("admin dashboard leads with triage queues, worst first, and labels its chart axes", async () => {
  const { default: Page } = await import("@/app/admin/page");
  const html = renderToStaticMarkup(await Page());
  // Urgent queue sorts ahead of the one listed first.
  expect(html.indexOf("Payments to accept")).toBeLessThan(html.indexOf("Table requests"));
  expect(html).toContain('class="attention-card tone-urgent"');
  expect(html).toContain("₱1,000 sent 2h ago");
  expect(html).toContain("1 queue needs someone now.");
  expect(html).toContain("1 of 4 arrivals in");
  expect(html).toContain("75% of open rooms taken tonight");
  expect(html).toContain("Up 25% on the same days of October");
  expect(html).toContain("₱61,234");
  expect(html).toContain("▲ 100% vs before");
  expect(html).toContain("▼ 25 pts vs before");
  expect(html).toContain("Week starting");
  expect(html).toContain("Collected (₱)");
  expect(html).toContain("action-tag kind-payments");
  expect(html).toContain("action-dot is-loss");
  expect(html).toContain("role-badge role-admin");
  expect(html).not.toMatch(/The hotel|Finished bookings/);
});
it("admin layout requires administrator authority before returning its content", async () => {
  const { default: Layout } = await import("@/app/admin/layout");
  gate.mockRejectedValue(new Error("FORBIDDEN"));
  await expect(Layout({ children: "private" })).rejects.toThrow("FORBIDDEN");
  expect(gate).toHaveBeenCalledWith(true);
});
