import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const paymentId = "3f9a21c7-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({ send: vi.fn(), finish: vi.fn() }));
vi.mock("@/lib/email", () => ({
  emailConfigured: () => true,
  sendEmail: mocks.send,
}));
vi.mock("@/lib/site-content", () => ({
  getSiteContent: async () => ({}),
  text: (_c: unknown, key: string) => key,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
// Each query resolves to the row its table holds; every filter call returns the same query.
const rows: Record<string, unknown> = {
  reservations: {
    reference: "R-20261203-4",
    kind: "hotel",
    guests: 2,
    guest_full_name: "Ana Reyes",
    customer: null,
    room_bookings: [],
    table_bookings: [],
  },
  payments: {
    id: paymentId,
    status: "paid",
    amount_paid: 3000,
    paid_at: "2026-12-02T23:30:00+00:00",
    refunded_at: null,
    method: "cash",
    payment_reference: null,
    provider_payment_id: null,
    recorder: null,
    refunds: [],
    reservations: {
      id: "r1",
      reference: "R-20261203-4",
      total: 7400,
      guest_full_name: "Ana Reyes",
      customer: null,
      room_bookings: null,
      payments: [],
    },
  },
};
const query = (data: unknown): unknown =>
  new Proxy(
    {},
    {
      get: (_t, prop) =>
        prop === "then"
          ? (ok: (v: unknown) => void) => ok({ data, error: null })
          : () => query(data),
    },
  );
vi.mock("@/lib/supabase/admin", () => ({
  adminConfigured: () => true,
  createAdminClient: () => ({
    from: (table: string) => query(rows[table]),
    rpc: async (name: string) =>
      name === "claim_notifications"
        ? {
            data: [
              {
                id: "n1",
                event: "paid",
                email: "ana@example.test",
                event_key: paymentId + ":paid",
                reservation_id: "r1",
                order_id: null,
                amount: 3000,
              },
            ],
            error: null,
          }
        : (mocks.finish(), { data: null, error: null }),
  }),
}));
import { deliverNotifications } from "@/lib/notifications";

it("the payment email goes out with the receipt PDF attached", async () => {
  mocks.send.mockResolvedValue(null);
  expect(await deliverNotifications()).toBe(1);
  const mail = mocks.send.mock.calls[0][0];
  expect(mail.rows).toContainEqual(["Receipt number", "RC-20261203-3F9A21"]);
  expect(mail.attachments).toHaveLength(1);
  expect(mail.attachments[0].filename).toBe(
    "Cozy-Palace-receipt-RC-20261203-3F9A21.pdf",
  );
  expect(
    new TextDecoder().decode(mail.attachments[0].content.slice(0, 5)),
  ).toBe("%PDF-");
  expect(mocks.finish).toHaveBeenCalledTimes(1);
});
