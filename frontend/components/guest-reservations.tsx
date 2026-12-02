import Image from "next/image";
import Link from "next/link";
import { CalendarClock, UtensilsCrossed } from "lucide-react";
import type { Reservation } from "@/lib/reservations/types";
import type { TableBooking } from "@/lib/dining";
import { formatLabel } from "@/lib/format";
import { canPayOnline, isPaid } from "@/lib/reservations/normalize";
import { roomPhoto } from "@/lib/room-photos";
import { itemPhoto, type SiteContent } from "@/lib/site-content";
import { businessDate } from "@/lib/operations/schema";
import { PayButton } from "@/components/pay-button";
import { Controls as TableControls } from "@/components/table-booking-list";

const day = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "short", day: "numeric" });
const dayYear = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const longDay = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
const manila = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", ...o });
const tableMonth = manila({ month: "short" });
const tableDay = manila({ day: "2-digit" });
const tableTime = manila({ hour: "numeric", minute: "2-digit" });
const peso = (n: number) => "₱" + Number(n).toLocaleString("en-PH");
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Jun 1 – 3, 2027" or "Jun 30 – Jul 2, 2027". */
function stayLabel(r: Reservation) {
  const b = r.room_bookings[0];
  if (!b) return "Dates not set";
  const [inn, out] = [new Date(b.check_in), new Date(b.check_out)];
  return `${(inn.getUTCFullYear() === out.getUTCFullYear() ? day : dayYear).format(inn)} – ${dayYear.format(out)}`;
}

/** The status a guest needs: an unpaid booking that can be paid reads as awaiting payment. */
function statusOf(r: Reservation, payable: boolean) {
  if (payable) return { tone: "pending", label: "Awaiting payment" };
  if (r.status === "pending") return { tone: "pending", label: "Awaiting confirmation" };
  return { tone: r.status, label: formatLabel(r.status) };
}

export function GuestReservations({
  rows,
  tables,
  content,
  paymentsOn,
  searching,
}: {
  rows: Reservation[];
  tables: TableBooking[];
  content: SiteContent;
  paymentsOn: boolean;
  searching: boolean;
}) {
  const today = businessDate();
  const room = (r: Reservation) => r.room_bookings[0]?.rooms;
  const photo = (r: Reservation) => {
    const type = room(r)?.room_types;
    return (type && (itemPhoto(content, "room", type.id) ?? roomPhoto(type.name))) || "/design/hotel-hero.jpg";
  };
  const payable = (r: Reservation) => paymentsOn && canPayOnline(r);
  const upcoming = rows
    .filter((r) => ["confirmed", "checked_in"].includes(r.status) && (r.room_bookings[0]?.check_out ?? "") >= today)
    .sort((a, b) => (a.room_bookings[0]?.check_in ?? "").localeCompare(b.room_bookings[0]?.check_in ?? ""));
  // Checked in beats a later stay; otherwise the soonest check-in.
  const next = searching ? undefined : (upcoming.find((r) => r.status === "checked_in") ?? upcoming[0]);
  const rest = rows.filter((r) => r !== next);
  const needsAction = rest.filter((r) => r.status === "draft" || r.status === "pending" || payable(r));
  const comingUp = rest.filter((r) => upcoming.includes(r) && !needsAction.includes(r));
  const past = rest.filter((r) => !needsAction.includes(r) && !comingUp.includes(r));
  const counts = [
    ["Upcoming", upcoming.length],
    ["Drafts", rows.filter((r) => r.status === "draft").length],
    ["Completed", rows.filter((r) => r.status === "completed").length],
    ["Cancelled", rows.filter((r) => r.status === "cancelled" || r.status === "expired").length],
  ] as const;

  const action = (r: Reservation) => {
    if (payable(r))
      return <PayButton id={r.id} label={`Pay ${peso(r.total)}`} className="button" />;
    if (r.status === "draft")
      return (
        <Link className="button" href={"/reservations/" + r.id}>
          Finish booking
        </Link>
      );
    if (r.status === "completed" && r.room_bookings[0])
      return (
        <Link className="button secondary" href={"/rooms/" + r.room_bookings[0].room_id}>
          Book again
        </Link>
      );
    return null;
  };

  const row = (r: Reservation) => {
    const s = statusOf(r, payable(r));
    const b = r.room_bookings[0];
    const nights = b ? daysBetween(b.check_in, b.check_out) : 0;
    return (
      <li key={r.id} className={"gr-row tone-" + s.tone}>
        <div className="gr-shot">
          <Image src={photo(r)} alt="" fill sizes="88px" />
        </div>
        <div className="gr-row-main">
          <h4>
            <Link href={"/reservations/" + r.id}>{room(r)?.room_types.name ?? "Room booking"}</Link>
            <span className={"status " + s.tone}>{s.label}</span>
          </h4>
          <p>
            {stayLabel(r)}
            {nights > 0 && ` · ${plural(nights, "night")}`} · {plural(r.guests, "guest")} · {r.reference}
          </p>
        </div>
        <p className={"gr-total" + (["cancelled", "expired"].includes(r.status) ? " void" : "")}>{peso(r.total)}</p>
        <div className="gr-action">{action(r)}</div>
      </li>
    );
  };

  const group = (title: string, list: Reservation[], tone = "") =>
    list.length > 0 && (
      <>
        <h3 className={"gr-group " + tone}>{title}</h3>
        <ul className="gr-list">{list.map(row)}</ul>
      </>
    );

  return (
    <div className="gr-layout">
      <div className="gr-main">
        {next && (
          <section className="gr-next" aria-labelledby="next-stay-title">
            <div className="gr-next-photo">
              <Image src={photo(next)} alt="" fill sizes="(max-width: 1000px) 100vw, 460px" priority />
            </div>
            <div className="gr-next-body">
              <p className="eyebrow">{next.status === "checked_in" ? "Your current stay" : "Your next stay"}</p>
              <h2 id="next-stay-title">
                <Link href={"/reservations/" + next.id}>{room(next)?.room_types.name ?? "Room booking"}</Link>
              </h2>
              <p className="gr-next-meta">
                <span className={"status " + statusOf(next, payable(next)).tone}>{statusOf(next, payable(next)).label}</span>
                {room(next) && `Room ${room(next)!.room_number} · `}
                {next.reference}
              </p>
              <dl className="gr-next-facts">
                <div>
                  <dt>Check-in</dt>
                  <dd>{longDay.format(new Date(next.room_bookings[0].check_in))}</dd>
                </div>
                <div>
                  <dt>Check-out</dt>
                  <dd>{longDay.format(new Date(next.room_bookings[0].check_out))}</dd>
                </div>
                <div>
                  <dt>Guests</dt>
                  <dd>{plural(next.guests, "guest")}</dd>
                </div>
                <div>
                  <dt>{isPaid(next) ? "Total · Paid" : "Total"}</dt>
                  <dd className="gr-money">{peso(next.total)}</dd>
                </div>
              </dl>
              <div className="gr-next-foot">
                <p className="gr-countdown">
                  <CalendarClock size={16} aria-hidden="true" />
                  {next.status === "checked_in"
                    ? `Check-out ${daysBetween(today, next.room_bookings[0].check_out) <= 0 ? "today" : "in " + plural(daysBetween(today, next.room_bookings[0].check_out), "day")}`
                    : daysBetween(today, next.room_bookings[0].check_in) <= 0
                      ? "Check-in today"
                      : `Check-in in ${plural(daysBetween(today, next.room_bookings[0].check_in), "day")}`}
                </p>
                {action(next) ?? (
                  <Link className="button secondary" href={"/reservations/" + next.id}>
                    View booking
                  </Link>
                )}
              </div>
            </div>
          </section>
        )}

        <section className="gr-card" aria-labelledby="room-bookings-title">
          <div className="gr-card-head">
            <h2 id="room-bookings-title">{next ? "Other room bookings" : "Room bookings"}</h2>
          </div>
          {rest.length === 0 ? (
            <div className="gr-empty">
              <p>{searching ? "No room booking matches that number." : next ? "Nothing else booked yet." : "No room bookings yet. Pick a room and save your first draft."}</p>
              {!searching && (
                <Link className="button" href="/rooms">
                  Explore rooms
                </Link>
              )}
            </div>
          ) : (
            <>
              {group("Needs your action", needsAction, "tone-action")}
              {group("Coming up", comingUp)}
              {group("Past", past)}
            </>
          )}
        </section>
      </div>

      <aside className="gr-side">
        {!searching && (
          <section className="gr-card gr-pad" aria-labelledby="glance-title">
            <h2 id="glance-title">At a glance</h2>
            <dl className="gr-counts">
              {counts.map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{n}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section className="gr-card gr-pad" aria-labelledby="table-bookings-title">
          <h2 id="table-bookings-title">Table bookings</h2>
          {tables.length === 0 ? (
            <p className="gr-muted">{searching ? "No table booking matches that number." : "No table bookings yet."}</p>
          ) : (
            <ul className="gr-tables">
              {tables.map((t) => {
                const at = new Date(t.table_bookings.start_at);
                return (
                  <li key={t.id}>
                    <div className="gr-date" aria-hidden="true">
                      <span>{tableMonth.format(at)}</span>
                      {tableDay.format(at)}
                    </div>
                    <div>
                      <p className="gr-table-title">
                        <span className="hidden-label">{dayYear.format(at)}, </span>
                        {tableTime.format(at)}
                      </p>
                      <p className="gr-muted">
                        Table {t.table_bookings.restaurant_tables.table_number} · {plural(t.guests, "guest")} · {t.reference}
                      </p>
                      <span className={"status " + t.status}>{formatLabel(t.status)}</span>
                      <div className="gr-table-controls">
                        <TableControls row={t} staff={false} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Link className="button gr-wide" href="/dining">
            <UtensilsCrossed size={16} aria-hidden="true" />
            Book a table
          </Link>
        </section>
      </aside>
    </div>
  );
}
