import Link from "next/link";
import { z } from "zod";
import { getDiningTables } from "@/lib/inventory/service";
import { getTableBookings } from "@/lib/reservations/dining";
import { businessDate } from "@/lib/operations/schema";
import { addDays } from "@/lib/reservations/availability";
import { DatePicker } from "@/components/date-picker";
import { TableBookingList } from "@/components/table-booking-list";
import { TablePicker } from "@/components/table-picker";
import { diningSlots, filterTableBookings, slotLabel } from "@/lib/dining";
import { formatLabel } from "@/lib/format";
// Table booking statuses staff see (drafts never reach this page).
const tableStatuses = ["pending", "confirmed", "seated", "completed", "cancelled", "expired"];
export const dynamic = "force-dynamic";
export default async function TableService({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; q?: string; status?: string; slot?: string }>;
}) {
  const today = businessDate();
  const params = await searchParams;
  const picked = z.iso.date().safeParse(params.date);
  const date = picked.success ? picked.data : undefined;
  const f = {
    q: (params.q ?? "").slice(0, 100),
    status: tableStatuses.includes(params.status ?? "") ? params.status : undefined,
    slot: diningSlots.includes(params.slot ?? "") ? params.slot : undefined,
  };
  const filtered = !!(f.q || f.status || f.slot);
  const [all, tables] = await Promise.all([
    date ? getTableBookings(date, addDays(date, 1)) : getTableBookings(today),
    getDiningTables(),
  ]);
  const rows = filterTableBookings(all, f);
  return (
    <>
      <header className="operations-heading">
        <div>
          <h1>Table Service</h1>
          <p>
            Confirm guest requests, seat parties and free tables as service
            runs. Seating and completing are available on the booking&apos;s own
            day.
          </p>
        </div>
      </header>
      <form className="operations-filters" action="/staff/tables">
        <label>
          Search
          <input
            type="search"
            name="q"
            defaultValue={f.q}
            maxLength={100}
            placeholder="Booking number, guest, phone or table"
          />
        </label>
        <DatePicker name="date" label="Seating date" defaultValue={date ?? today} />
        <label>
          Time
          <select name="slot" defaultValue={f.slot ?? ""}>
            <option value="">Any time</option>
            {diningSlots.map((t) => (
              <option key={t} value={t}>
                {slotLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select name="status" defaultValue={f.status ?? ""}>
            <option value="">All statuses</option>
            {tableStatuses.map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <button className="button">Show</button>
        {(date || filtered) && (
          <Link className="text-link" href="/staff/tables">
            Clear, show all upcoming
          </Link>
        )}
      </form>
      <section className="table-service-upcoming"><h2>{date ? "Bookings for " + date : "Upcoming bookings"}</h2>
      {filtered && !rows.length ? (
        <p className="empty">No table bookings match these filters.</p>
      ) : (
        <TableBookingList rows={rows} staff />
      )}</section>
      <section className="table-service-walkin"><h2>Book a Walk-in</h2>
      <TablePicker tables={tables} today={today} walkIn /></section>
    </>
  );
}
