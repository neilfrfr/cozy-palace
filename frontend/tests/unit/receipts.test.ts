import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ adminConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
import {
  receiptIdFromKey,
  receiptNumber,
  receiptRows,
  type Receipt,
} from "@/lib/receipts";
import { emailFor } from "@/lib/notifications";
import { receiptPdf } from "@/lib/receipt-pdf";
import { PDFDocument } from "pdf-lib";

const id = "3f9a21c7-0000-4000-8000-000000000001";
// 23:30 UTC on Dec 2 is Dec 3 in Manila.
const desk: Receipt = {
  id,
  status: "paid",
  amount_paid: 3000,
  paid_at: "2026-12-02T23:30:00+00:00",
  refunded_at: null,
  method: "cash",
  payment_reference: null,
  provider_payment_id: null,
  recorder: { full_name: "Maria Santos" },
  refunds: [],
  reservations: {
    id: "r1",
    reference: "R-20261203-4",
    total: 7400,
    guest_full_name: "Ana Reyes",
    customer: null,
    room_bookings: {
      check_in: "2026-12-10",
      check_out: "2026-12-12",
      rooms: { room_number: "101", room_types: { name: "Deluxe" } },
    },
    payments: [
      {
        status: "paid",
        amount_paid: 1000,
        paid_at: "2026-12-01T02:00:00+00:00",
      },
      {
        status: "paid",
        amount_paid: 3000,
        paid_at: "2026-12-02T23:30:00+00:00",
      },
      // Paid after this receipt, so it must not change it.
      {
        status: "paid",
        amount_paid: 3400,
        paid_at: "2026-12-05T02:00:00+00:00",
      },
      { status: "open", amount_paid: null, paid_at: null },
    ],
  },
};
const rows = (r: Receipt) => Object.fromEntries(receiptRows(r));

it("numbers a receipt by its Manila day and payment id", () => {
  expect(receiptNumber(desk)).toBe("RC-20261203-3F9A21");
});

it("reads the payment id only from a payment notice key", () => {
  expect(receiptIdFromKey(id + ":paid")).toBe(id);
  expect(receiptIdFromKey(id + ":refunded")).toBeNull();
  expect(receiptIdFromKey("not-a-uuid:paid")).toBeNull();
  expect(receiptIdFromKey(null)).toBeNull();
});

it("a desk payment shows the method, who took it, and the balance as of that payment", () => {
  const r = rows(desk);
  expect(r["Payment method"]).toBe("Cash at the front desk");
  expect(r["Received by"]).toBe("Maria Santos");
  expect(r["Stay"]).toBe("Room 101 (Deluxe), 2026-12-10 to 2026-12-12");
  expect(r["Amount paid"]).toBe("₱3,000.00");
  expect(r["Paid to date"]).toBe("₱4,000.00");
  expect(r["Balance due"]).toBe("₱3,400.00");
  expect(r["Payment reference"]).toBeUndefined();
});

it("an online payment shows the Xendit reference and no desk details", () => {
  const r = rows({
    ...desk,
    method: null,
    recorder: null,
    provider_payment_id: "inv_123",
  });
  expect(r["Payment method"]).toBe("Online checkout (Xendit)");
  expect(r["Payment reference"]).toBe("inv_123");
  expect(r["Received by"]).toBeUndefined();
});

it("a refunded payment says so instead of showing a balance", () => {
  const r = rows({
    ...desk,
    status: "refunded",
    refunded_at: "2026-12-04T01:00:00+00:00",
  });
  expect(r["Status"]).toMatch(/^Refunded on Dec 4, 2026/);
  expect(r["Balance due"]).toBeUndefined();
});

it("the payment email carries the receipt details only when it has them", () => {
  const booking = {
    reference: "R-20261203-4",
    kind: "hotel" as const,
    guests: 2,
    guest_full_name: null,
    customer: { full_name: "Ana Reyes" },
    room_bookings: [{ check_in: "2026-12-10", check_out: "2026-12-12" }],
    table_bookings: [],
  };
  const m = emailFor(
    { id: "n", event: "paid", email: "a@example.test" },
    booking,
    {
      amount: 3000,
      receipt: desk,
    },
  );
  expect(m.lines.join(" ")).toContain("receipt is attached as a PDF");
  expect(m.rows).toContainEqual(["Receipt number", "RC-20261203-3F9A21"]);
  const plain = emailFor(
    { id: "n", event: "paid", email: "a@example.test" },
    booking,
    { amount: 3000 },
  );
  expect(plain.rows).toBeUndefined();
  expect(plain.lines.join(" ")).not.toContain("your receipt");
});

it("builds a one-page PDF receipt, even for names the PDF font cannot draw", async () => {
  const f = await receiptPdf(
    {
      ...desk,
      reservations: { ...desk.reservations, guest_full_name: "Ana 李 Reyes" },
    },
    {
      address: "1 Rizal St, Manila",
      phone: "0917 123 4567",
      email: "hi@example.test",
    },
  );
  expect(f.filename).toBe("Cozy-Palace-receipt-RC-20261203-3F9A21.pdf");
  const doc = await PDFDocument.load(f.content);
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getTitle()).toBe("Cozy Palace receipt RC-20261203-3F9A21");
});
