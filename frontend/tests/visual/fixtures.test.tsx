// Synthetic, private visual evidence rendered from the actual production components.
import { it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
const state = vi.hoisted(() => ({ role: "staff", path: "/staff" }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.path,
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/auth/authorize", () => ({
  requireStaff: async () => ({ role: state.role }),
}));
const data = vi.hoisted(() => ({
  reservation: {
    id: "20000000-0000-4000-8000-000000000001",
    reference: "CP-VISUAL-FIXTURE",
    customer_id: null,
    created_by: "staff",
    booking_source: "staff_guest",
    guest_full_name: "Synthetic guest for layout testing",
    guest_email: null,
    guest_phone: null,
    creator_name: "Test employee",
    customer_name: null,
    room_number: "101",
    room_type_name: "Garden Deluxe",
    status: "confirmed",
    guests: 2,
    total: 6400,
    currency: "PHP",
    version: 1,
    created_at: "2026-10-18T00:00:00Z",
    room_bookings: [
      {
        room_id: "10000000-0000-4000-8000-000000000001",
        check_in: "2026-10-19",
        check_out: "2026-10-21",
        rate_at_booking: 3200,
      },
    ],
  },
  rooms: [
    {
      id: "10000000-0000-4000-8000-000000000001",
      room_number: "101",
      room_types: {
        name: "Garden Deluxe",
        description: "Database fixture",
        capacity: 2,
        nightly_rate: 3200,
      },
    },
  ],
}));
vi.mock("@/lib/orders", async (original) => ({
  ...(await original<typeof import("@/lib/orders")>()),
  getRoomCharges: async () => [],
}));
vi.mock("@/lib/reservations/service", () => ({
  getRooms: async () => data.rooms,
  getBookedNightsByRoom: async () => ({}),
  getMyShift: async () => ({ signedInAt: null, actions: [], counts: [] }),
}));
vi.mock("@/lib/operations/service", () => ({
  getStaffDashboard: async () => ({
    date: "2026-10-19",
    metrics: [
      {
        name: "Pending confirmations",
        count: 4,
        href: "/staff/reservations?status=pending",
      },
      {
        name: "Today's arrivals",
        count: 7,
        href: "/staff/reservations?date=2026-10-19",
      },
      {
        name: "Stays in house",
        count: 3,
        href: "/staff/reservations?status=checked_in",
      },
      { name: "Pending table requests", count: 0, href: "/staff/tables" },
    ],
  }),
  getOverviewInsights: async () => ({
    today: "2026-10-19",
    totalRooms: 12,
    moves: { checkIns: 2, arrived: 1, checkOuts: 1, left: 0 },
    rooms: { occupied: 3, reserved: 4, available: 4, closed: 1 },
    money: {
      months: ["05", "06", "07", "08", "09", "10"].map((m, i) => ({
        month: "2026-" + m,
        amount: 40000 + i * 9000,
      })),
      soFar: 85000,
      change: 0.12,
    },
    bookings: Array.from({ length: 30 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 8, 20 + i)).toISOString().slice(0, 10),
      rooms: i % 4,
      tables: (i * 3) % 7,
    })),
    metrics: [30, 60, 90].map((days) => ({
      days,
      made: days / 3,
      value: days * 1500,
      cancelRate: 0.1,
      leadDays: 9,
      nights: 2.4,
      prev: { made: days / 4, value: days * 1200, cancelRate: 0.15 },
      weeks: Array.from({ length: Math.ceil(days / 7) }, (_, i) => ({
        start: new Date(Date.UTC(2026, 7, 1 + i * 7)).toISOString().slice(0, 10),
        made: (i * 5) % 7,
        value: ((i * 5) % 7) * 4000,
        cancelled: i % 2,
      })),
    })),
  }),
  getManagementDashboard: async () => ({
    queues: [
      { key: "payments", title: "Payments to accept", count: 2, tone: "urgent", note: "Guests paid.", href: "/staff/payments", rows: [{ id: "p1", name: "Test guest", detail: "₱4,500 sent 3h ago", tone: "urgent" }] },
      { key: "requests", title: "Booking requests", count: 4, tone: "soon", note: "Held rooms.", href: "/staff/reservations?status=pending", rows: [{ id: "r1", name: "Test guest", detail: "Hold ends in 9h", tone: "soon" }] },
      { key: "invites", title: "Staff invitations", count: 0, tone: "clear", note: "", href: "/admin/staff", rows: [] },
    ],
    recent: [
      {
        id: "fixture",
        actor_id: "fixture-actor",
        actor_name: "Test employee",
        actor_role: "staff",
        action: "guest_booking_created",
        reference: "CP-VISUAL-FIXTURE",
        record_id: "fixture",
        occurred_at: "2026-10-18T12:00:00Z",
      },
    ],
  }),
  getOperationalReservations: async () => ({
    rows: [{ ...data.reservation, payment_state: "deposit", paid_amount: 1000 }],
    count: 1,
    roomTypes: [{ id: "fixture-type", name: "Deluxe" }],
  }),
  getOperationalReservation: async () => data.reservation,
}));
it("renders production staff/admin pages as explicitly synthetic fixtures", async () => {
  const { default: Layout } = await import("@/app/staff/(operations)/layout");
  const { default: Staff } = await import("@/app/staff/(operations)/page");
  const { default: Admin } = await import("@/app/admin/page");
  const { default: Queue } =
    await import("@/app/staff/(operations)/reservations/page");
  const { default: New } =
    await import("@/app/staff/(operations)/reservations/new/page");
  const { default: Detail } =
    await import("@/app/staff/(operations)/reservations/[id]/page");
  const css = readFileSync("app/globals.css", "utf8").replace(
    '@import "tailwindcss";',
    "",
  );
  mkdirSync(".superpowers/visual", { recursive: true });
  for (const [name, path, role, page] of [
    ["staff", "/staff", "staff", () => Staff()],
    ["admin", "/admin", "admin", () => Admin()],
    [
      "queue",
      "/staff/reservations",
      "staff",
      () => Queue({ searchParams: Promise.resolve({}) }),
    ],
    ["guest-form", "/staff/reservations/new", "staff", () => New()],
    [
      "guest-detail",
      "/staff/reservations/id",
      "staff",
      () =>
        Detail({
          params: Promise.resolve({ id: data.reservation.id }),
          searchParams: Promise.resolve({}),
        }),
    ],
  ] as const) {
    state.role = role;
    state.path = path;
    const layout = await Layout({ children: await page() });
    const html = renderToStaticMarkup(layout);
    writeFileSync(
      ".superpowers/visual/" + name + ".html",
      `<!doctype html><html><head><base href="http://localhost:3000/"><style>${css}</style></head><body><div style="padding:8px 16px;background:#fff;color:#152238;font:12px Inter,sans-serif">Synthetic visual test fixture — not live records</div><main>${html}</main></body></html>`,
    );
  }
});
