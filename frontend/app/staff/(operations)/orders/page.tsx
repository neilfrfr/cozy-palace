import { randomUUID } from "node:crypto";
import { requireStaff } from "@/lib/auth/authorize";
import { createOrderAction } from "@/app/actions/orders";
import Link from "next/link";
import { z } from "zod";
import {
  getMenu,
  getMenuSections,
  getOrders,
  orderMessages,
  type OrderFilter,
} from "@/lib/orders";
import { DatePicker } from "@/components/date-picker";
import { OrderList } from "@/components/order-list";
import { OrderPos } from "@/components/order-pos";
export const dynamic = "force-dynamic";
export default async function Orders({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireStaff();
  const params = await searchParams;
  const { notice, error } = params;
  const f: OrderFilter = {
    q: (params.q ?? "").slice(0, 100),
    status: (["open", "completed", "cancelled"] as const).find((s) => s === params.status),
    payment: (["paid", "unpaid", "room"] as const).find((s) => s === params.payment),
    date: z.iso.date().safeParse(params.date).data,
  };
  const filtered = !!(f.q || f.status || f.payment || f.date);
  const [menu, sections, orders] = await Promise.all([
    getMenu(),
    getMenuSections(),
    getOrders(undefined, filtered ? 200 : 50, f),
  ]);
  const message = orderMessages[error ?? notice ?? ""];
  return (
    <>
      <header className="operations-heading">
        <div>
          <h1>Orders</h1>
          <p>
            Record food and drink orders. Prices come from the menu. Add a
            booking reference to save the order to that guest&apos;s account, or
            a room number to charge it to the room bill of the guest checked in
            there. Leave both blank for walk-ins.
          </p>
        </div>
      </header>
      {message && (
        <p
          className={"notice" + (error ? " error" : " success")}
          role={error ? "alert" : "status"}
        >
          {message}
        </p>
      )}
      {!menu.some((item) => item.available) && (
        <p className="notice" role="status">
          No available menu items were returned by the database. Saved recent orders are listed below.
        </p>
      )}
      <h2 className="hidden-label">New order</h2>
      <form action={createOrderAction}>
        {/* A fresh key per page load makes a double-submitted form save one order. */}
        <input type="hidden" name="key" value={randomUUID()} />
        <OrderPos
          sections={sections
            .map(({ name }) => ({
              name,
              items: menu
                .filter((m) => m.section === name && m.available)
                .map(({ id, name, price }) => ({
                  id,
                  name,
                  price: Number(price),
                })),
            }))
            .filter((s) => s.items.length)}
        />
      </form>
      <section className="operations-section recent-orders-card">
        <div className="recent-orders-heading"><h2>Recent orders</h2><span>{orders.length} {orders.length === 1 ? "order" : "orders"}</span></div>
        <form className="operations-filters" role="search" aria-label="Orders">
          <label>
            Search
            <input
              type="search"
              name="q"
              defaultValue={f.q}
              maxLength={100}
              placeholder="Order, booking number, guest or room"
            />
          </label>
          <DatePicker name="date" label="Date" defaultValue={f.date} />
          <label>
            Status
            <select name="status" defaultValue={f.status ?? ""}>
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label>
            Payment
            <select name="payment" defaultValue={f.payment ?? ""}>
              <option value="">Any payment</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid</option>
              <option value="room">On room bill</option>
            </select>
          </label>
          <button className="button">Show</button>
          {filtered && (
            <Link className="text-link" href="/staff/orders">
              Clear
            </Link>
          )}
        </form>
        {filtered && !orders.length ? (
          <p className="empty">
            {f.q && !f.date
              ? "No match among the newest 200 orders. Pick a date to search further back."
              : "No orders match these filters."}
          </p>
        ) : (
          <OrderList rows={orders} staff />
        )}
      </section>
    </>
  );
}
