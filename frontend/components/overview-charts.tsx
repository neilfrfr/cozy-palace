"use client";
import Link from "next/link";
import { useState } from "react";
import type {
  DayBookings,
  MetricWindow,
  MonthTotal,
  RoomsTonight,
} from "@/lib/operations/overview";

const peso = (n: number) => "₱" + Math.round(n).toLocaleString("en-PH");
const shortPeso = (n: number) =>
  n >= 1000
    ? "₱" + Math.round(n / 1000).toLocaleString("en-PH") + "k"
    : peso(n);
const monthName = (m: string, style: "short" | "long" = "short") =>
  new Intl.DateTimeFormat("en-PH", { month: style, timeZone: "UTC" }).format(
    new Date(m + "-01T00:00:00Z"),
  );
const dayLabel = (d: string, style: "weekday" | "date") =>
  new Intl.DateTimeFormat(
    "en-PH",
    style === "weekday"
      ? { weekday: "short", timeZone: "UTC" }
      : { day: "numeric", month: "short", timeZone: "UTC" },
  ).format(new Date(d + "T00:00:00Z"));

/** A round number at or above `max`; even, so the middle gridline is a whole number too. */
const niceTop = (max: number) => {
  if (max <= 2) return 2;
  const step = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / step) * step;
  return top % 2 ? top + step : top;
};

/** Y axis (ticks at fractions from the top, with a title) beside the plot, x labels and title under it. */
function Axes({
  ticks,
  yTitle,
  xTitle,
  xLabels,
  children,
}: {
  ticks: { label: string; at: number }[];
  yTitle: string;
  xTitle: string;
  xLabels: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="chart-axes">
      <span className="chart-ytitle">{yTitle}</span>
      <div className="chart-yticks" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t.label + t.at} style={{ top: `${t.at * 100}%` }}>
            {t.label}
          </span>
        ))}
      </div>
      <div className="chart-plot">{children}</div>
      <div className="chart-xlabels">{xLabels}</div>
      <span className="chart-xtitle">{xTitle}</span>
    </div>
  );
}
const thirds = (top: number, fmt: (n: number) => string) => [
  { label: fmt(top), at: 0 },
  { label: fmt(top / 2), at: 0.5 },
  { label: fmt(0), at: 1 },
];

const roomParts = [
  {
    key: "occupied",
    name: "Guests in",
    href: (today: string) =>
      `/staff/reservations?status=checked_in&date=${today}&staying=1`,
  },
  {
    key: "reserved",
    name: "Booked, not in yet",
    href: (today: string) =>
      `/staff/reservations?status=confirmed&date=${today}`,
  },
  { key: "available", name: "Free", href: () => "/admin/rooms" },
  { key: "closed", name: "Closed", href: () => "/admin/rooms" },
] as const;

/** Tonight's rooms as one bar; pointing at a legend row picks out its part of the bar. */
export function RoomsBar({
  rooms,
  today,
}: {
  rooms: RoomsTonight;
  today: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const total =
    rooms.occupied + rooms.reserved + rooms.available + rooms.closed;
  return (
    <div className="overview-rooms" onMouseLeave={() => setActive(null)}>
      <div
        className="overview-rooms-bar"
        role="img"
        aria-label={roomParts
          .map((p) => `${rooms[p.key]} ${p.name.toLowerCase()}`)
          .join(", ")}
      >
        {roomParts.map((p) =>
          rooms[p.key] ? (
            <span
              key={p.key}
              className={`part-${p.key}`}
              data-dim={active && active !== p.key ? "" : undefined}
              style={{ flexGrow: rooms[p.key] }}
            />
          ) : null,
        )}
        {!total && <span className="part-empty" />}
      </div>
      <ul className="overview-legend">
        {roomParts.map((p) => (
          <li key={p.key}>
            <Link
              href={p.href(today)}
              onMouseEnter={() => setActive(p.key)}
              onFocus={() => setActive(p.key)}
              onBlur={() => setActive(null)}
            >
              <i className={`part-${p.key}`} aria-hidden="true" />
              <span>{p.name}</span>
              <strong>{rooms[p.key]}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Collected per month; point at or tab to a month to read it. */
export function RevenueTrend({ months }: { months: MonthTotal[] }) {
  const [picked, setPicked] = useState(months.length - 1);
  const top = niceTop(Math.max(1, ...months.map((m) => m.amount)));
  const W = 600,
    H = 220,
    left = 16,
    right = 16,
    topPad = 0,
    base = H;
  const x = (i: number) =>
    left + (i * (W - left - right)) / Math.max(1, months.length - 1);
  const y = (v: number) => base - (v / top) * (base - topPad);
  const line = months.map((m, i) => `${x(i)},${y(m.amount)}`).join(" ");
  const now = months[picked];
  const latest = picked === months.length - 1;
  return (
    <div className="overview-trend">
      <p className="overview-readout" aria-live="polite">
        <span>
          {monthName(now.month, "long")}
          {latest ? " so far" : ""}
        </span>
        <strong>{peso(now.amount)}</strong>
      </p>
      <Axes
        ticks={thirds(top, shortPeso)}
        yTitle="Collected (₱)"
        xTitle="Month"
        xLabels={
          <div className="overview-axis" aria-hidden="true">
            {months.map((m, i) => (
              <span key={m.month} data-on={i === picked ? "" : undefined}>
                {monthName(m.month)}
              </span>
            ))}
          </div>
        }
      >
        <div className="overview-trend-plot">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {[0, 0.5, 1].map((f) => (
              <line
                key={f}
                x1={0}
                x2={W}
                y1={y(top * f)}
                y2={y(top * f)}
                className={f ? "grid" : "grid base"}
              />
            ))}
            <polygon
              points={`${x(0)},${base} ${line} ${x(months.length - 1)},${base}`}
              className="area"
            />
            <polyline points={line} className="line" />
            <line
              x1={x(picked)}
              x2={x(picked)}
              y1={topPad}
              y2={base}
              className="cursor"
            />
          </svg>
          {months.map((m, i) => (
            <button
              key={m.month}
              type="button"
              className="overview-point"
              aria-pressed={i === picked}
              aria-label={`${monthName(m.month, "long")}: ${peso(m.amount)}`}
              style={{
                left: `${(x(i) / W) * 100}%`,
                top: `${(y(m.amount) / H) * 100}%`,
              }}
              onMouseEnter={() => setPicked(i)}
              onFocus={() => setPicked(i)}
              onClick={() => setPicked(i)}
            />
          ))}
        </div>
      </Axes>
    </div>
  );
}

/** New room and table bookings per day, over the last week or month. */
export function BookingBars({ days }: { days: DayBookings[] }) {
  const [span, setSpan] = useState<7 | 30>(7);
  const [picked, setPicked] = useState<number | null>(null);
  const shown = days.slice(-span);
  const max = niceTop(Math.max(...shown.map((d) => Math.max(d.rooms, d.tables))));
  const sum = (k: "rooms" | "tables") => shown.reduce((n, d) => n + d[k], 0);
  const day = picked === null ? null : shown[picked];
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return (
    <div className="overview-bookings" onMouseLeave={() => setPicked(null)}>
      <div className="overview-bookings-head">
        <p className="overview-readout" aria-live="polite">
          <span>
            {day
              ? dayLabel(day.date, "date")
              : span === 7
                ? "Last 7 days"
                : "Last 30 days"}
          </span>
          <strong>
            {plural(day ? day.rooms : sum("rooms"), "room")} ·{" "}
            {plural(day ? day.tables : sum("tables"), "table")}
          </strong>
        </p>
        <div className="overview-switch" role="group" aria-label="Period">
          {([7, 30] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={span === n}
              onClick={() => {
                setSpan(n);
                setPicked(null);
              }}
            >
              {n} days
            </button>
          ))}
        </div>
      </div>
      <Axes
        ticks={thirds(max, String)}
        yTitle="New bookings"
        xTitle={span === 7 ? "Day booked" : "Date booked"}
        xLabels={
          <div className="overview-axis" aria-hidden="true">
            {shown.map((d, i) => (
              <span key={d.date} data-on={picked === i ? "" : undefined}>
                {span === 7
                  ? i === shown.length - 1
                    ? "Today"
                    : dayLabel(d.date, "weekday")
                  : i % 5 === 4 || i === shown.length - 1
                    ? dayLabel(d.date, "date")
                    : ""}
              </span>
            ))}
          </div>
        }
      >
        <div className="overview-bars" data-span={span}>
          {shown.map((d, i) => (
            <button
              key={d.date}
              type="button"
              className="overview-bar"
              aria-pressed={picked === i}
              aria-label={`${dayLabel(d.date, "date")}: ${plural(d.rooms, "room")}, ${plural(d.tables, "table")}`}
              onMouseEnter={() => setPicked(i)}
              onFocus={() => setPicked(i)}
              onClick={() => setPicked(i)}
            >
              <i
                className="rooms"
                style={{ height: `${(d.rooms / max) * 100}%` }}
              />
              <i
                className="tables"
                style={{ height: `${(d.tables / max) * 100}%` }}
              />
            </button>
          ))}
        </div>
      </Axes>
    </div>
  );
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const series = {
  made: {
    name: "Bookings made",
    unit: "Bookings",
    show: (w: MetricWindow) => String(w.made),
    was: (w: MetricWindow) => w.prev.made,
    now: (w: MetricWindow) => w.made,
    week: (wk: MetricWindow["weeks"][number]) => wk.made,
    fmt: String,
    lowerIsBetter: false,
  },
  value: {
    name: "Value booked",
    unit: "Value (₱)",
    show: (w: MetricWindow) => peso(w.value),
    was: (w: MetricWindow) => w.prev.value,
    now: (w: MetricWindow) => w.value,
    week: (wk: MetricWindow["weeks"][number]) => wk.value,
    fmt: shortPeso,
    lowerIsBetter: false,
  },
  cancelled: {
    name: "Cancelled or lapsed",
    unit: "Cancelled",
    show: (w: MetricWindow) => (w.cancelRate === null ? "–" : pct(w.cancelRate)),
    was: (w: MetricWindow) => w.prev.cancelRate,
    now: (w: MetricWindow) => w.cancelRate,
    week: (wk: MetricWindow["weeks"][number]) => wk.cancelled,
    fmt: String,
    lowerIsBetter: true,
  },
} as const;
type SeriesKey = keyof typeof series;

/** Change against the period before, worded and coloured by whether it is good news. */
function Delta({
  now,
  was,
  lowerIsBetter,
  rate,
}: {
  now: number | null;
  was: number | null;
  lowerIsBetter: boolean;
  rate: boolean;
}) {
  if (now === null || was === null || (!rate && !was))
    return <span className="metric-delta">No earlier figure</span>;
  const diff = rate ? now - was : (now - was) / was;
  if (Math.abs(diff) < 0.005)
    return <span className="metric-delta">Same as before</span>;
  const good = diff > 0 !== lowerIsBetter;
  return (
    <span className={"metric-delta " + (good ? "is-good" : "is-bad")}>
      {diff > 0 ? "▲" : "▼"} {rate ? `${Math.abs(Math.round(diff * 100))} pts` : pct(Math.abs(diff))}{" "}
      vs before
    </span>
  );
}

/** Room bookings over the last one, two or three months; a tile picks what the weekly chart shows. */
export function BookingMetrics({
  windows,
  today,
}: {
  windows: MetricWindow[];
  today: string;
}) {
  const [at, setAt] = useState(0);
  const [key, setKey] = useState<SeriesKey>("made");
  const [picked, setPicked] = useState<number | null>(null);
  const w = windows[at];
  const s = series[key];
  const values = w.weeks.map(s.week);
  const top = niceTop(Math.max(...values));
  const from = w.weeks[0].start;
  const week = picked === null ? null : w.weeks[picked];
  const weekLabel = (d: string) => dayLabel(d, "date");
  return (
    <div className="booking-metrics" onMouseLeave={() => setPicked(null)}>
      <div className="overview-bookings-head">
        <p className="subtle">
          Room bookings made from {weekLabel(from)} to {weekLabel(today)},
          against the {w.days} days before.
        </p>
        <div className="overview-switch" role="group" aria-label="Period">
          {windows.map((m, i) => (
            <button
              key={m.days}
              type="button"
              aria-pressed={at === i}
              onClick={() => {
                setAt(i);
                setPicked(null);
              }}
            >
              {m.days / 30} {m.days === 30 ? "month" : "months"}
            </button>
          ))}
        </div>
      </div>
      <div className="metric-tiles">
        {(Object.keys(series) as SeriesKey[]).map((k) => (
          <button
            key={k}
            type="button"
            className="metric-tile"
            aria-pressed={key === k}
            onClick={() => {
              setKey(k);
              setPicked(null);
            }}
          >
            <span className="metric-name">{series[k].name}</span>
            <strong>{series[k].show(w)}</strong>
            <Delta
              now={series[k].now(w)}
              was={series[k].was(w)}
              lowerIsBetter={series[k].lowerIsBetter}
              rate={k === "cancelled"}
            />
          </button>
        ))}
        <div className="metric-tile is-static">
          <span className="metric-name">Booked ahead</span>
          <strong>
            {w.leadDays === null ? "–" : `${Math.round(w.leadDays)} days`}
          </strong>
          <span className="metric-delta">From booking to arrival, on average</span>
        </div>
        <div className="metric-tile is-static">
          <span className="metric-name">Average stay</span>
          <strong>
            {w.nights === null ? "–" : `${w.nights.toFixed(1)} nights`}
          </strong>
          <span className="metric-delta">Per room booking</span>
        </div>
      </div>
      <p className="overview-readout" aria-live="polite">
        <span>
          {week
            ? `Week from ${weekLabel(week.start)}${week.days < 7 ? `, ${week.days} days so far` : ""}`
            : `${s.name}, week by week`}
        </span>
        <strong>
          {week
            ? key === "value"
              ? peso(week.value)
              : `${s.week(week)} ${key === "made" ? "made" : "cancelled or lapsed"}`
            : ""}
        </strong>
      </p>
      <Axes
        ticks={thirds(top, s.fmt)}
        yTitle={s.unit}
        xTitle="Week starting"
        xLabels={
          <div className="overview-axis metric-axis" aria-hidden="true">
            {w.weeks.map((wk, i) => (
              <span key={wk.start} data-on={picked === i ? "" : undefined}>
                {w.weeks.length > 9 && i % 2 && i < w.weeks.length - 1
                  ? ""
                  : weekLabel(wk.start) + (wk.days < 7 ? ` (${wk.days}d)` : "")}
              </span>
            ))}
          </div>
        }
      >
        <div className="overview-bars metric-bars">
          {w.weeks.map((wk, i) => (
            <button
              key={wk.start}
              type="button"
              className="overview-bar"
              aria-pressed={picked === i}
              aria-label={`Week from ${weekLabel(wk.start)}${wk.days < 7 ? `, ${wk.days} days so far` : ""}: ${s.fmt(values[i])}`}
              data-partial={wk.days < 7 ? "" : undefined}
              onMouseEnter={() => setPicked(i)}
              onFocus={() => setPicked(i)}
              onClick={() => setPicked(i)}
            >
              <i
                className={key === "cancelled" ? "lost" : "rooms"}
                style={{ height: `${(values[i] / top) * 100}%` }}
              />
            </button>
          ))}
        </div>
      </Axes>
      <Link
        className="text-link metric-report"
        href={`/admin/reports?from=${from}&to=${today}`}
      >
        Open the full report for this period
      </Link>
    </div>
  );
}
