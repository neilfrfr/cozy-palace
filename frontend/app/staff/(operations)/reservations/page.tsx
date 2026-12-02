import Link from "next/link";
import { getOperationalReservations } from "@/lib/operations/service";
import {
  parseOperationsFilter,
  operationalStatuses,
  paymentStates,
} from "@/lib/operations/schema";
import {
  OperationalReservationList,
  paymentLabels,
} from "@/components/operational-reservation-list";
import { formatLabel } from "@/lib/format";
import { DatePicker } from "@/components/date-picker";
export const dynamic = "force-dynamic";
export default async function OperationsQueue({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filter = parseOperationsFilter(await searchParams);
  const result = await getOperationalReservations(filter);
  const pageUrl = (page: number) => {
    const p = new URLSearchParams({ page: String(page), q: filter.q });
    if (filter.date) p.set("date", filter.date);
    if (filter.to) p.set("to", filter.to);
    if (filter.roomType) p.set("roomType", filter.roomType);
    if (filter.payment) p.set("payment", filter.payment);
    if (filter.status) p.set("status", filter.status);
    if (filter.source) p.set("source", filter.source);
    if (filter.staying) p.set("staying", "1");
    return "/staff/reservations?" + p;
  };
  return (
    <>
      <header className="operations-heading">
        <div>
          <h1>Reservations</h1>
          <p>
            Guest bookings and customer requests. Private customer drafts stay
            in customer self-service.
          </p>
        </div>
        <Link className="button gold" href="/staff/reservations/new">
          New Guest Booking
        </Link>
      </header>
      <form className="operations-filters" action="/staff/reservations">
        <label>
          Search
          <input
            type="search"
            name="q"
            defaultValue={filter.q}
            maxLength={100}
            placeholder="Booking Number, guest, email, phone or room"
          />
        </label>
        <DatePicker
          name="date"
          label="Arrival from"
          defaultValue={filter.date}
        />
        <DatePicker name="to" label="Arrival to" defaultValue={filter.to} />
        <label>
          Room type
          <select name="roomType" defaultValue={filter.roomType ?? ""}>
            <option value="">All room types</option>
            {result.roomTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Payment
          <select name="payment" defaultValue={filter.payment ?? ""}>
            <option value="">Any payment</option>
            {paymentStates.map((s) => (
              <option key={s} value={s}>
                {paymentLabels[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select name="status" defaultValue={filter.status ?? ""}>
            <option value="">All statuses</option>
            {operationalStatuses.map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Booking source
          <select name="source" defaultValue={filter.source ?? ""}>
            <option value="">All sources</option>
            <option value="customer_online">Customer online</option>
            <option value="staff_guest">Staff-entered guest</option>
            <option value="guest_online">Online guest (no account)</option>
          </select>
        </label>
        <label className="filter-checkbox">
          <input
            type="checkbox"
            name="staying"
            value="1"
            defaultChecked={filter.staying}
          />
          Include stays covering the from date (no end date)
        </label>
        <div className="actions">
          <button className="primary">Apply filters</button>
          <Link href="/staff/reservations" className="text-link">
            Clear
          </Link>
        </div>
      </form>
      <div className="queue-caption">
        <p>
          {result.count} matching reservations · Page {filter.page} of{" "}
          {Math.max(1, Math.ceil(result.count / 20))}
        </p>
      </div>
      <OperationalReservationList rows={result.rows} />
      <nav className="actions" aria-label="Reservation pages">
        {filter.page > 1 && (
          <Link className="button secondary" href={pageUrl(filter.page - 1)}>
            Previous
          </Link>
        )}
        {filter.page * 20 < result.count && (
          <Link className="button secondary" href={pageUrl(filter.page + 1)}>
            Next
          </Link>
        )}
      </nav>
    </>
  );
}
