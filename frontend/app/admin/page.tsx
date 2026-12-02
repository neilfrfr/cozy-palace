import Link from "next/link";
import {
  getManagementDashboard,
  getOverviewInsights,
} from "@/lib/operations/service";
import { businessDate } from "@/lib/operations/schema";
import { deskDate } from "@/components/key-rack";
import { AttentionQueues } from "@/components/attention-queues";
import { ActionTag, ActorTag } from "@/components/activity-tags";
import {
  BookingBars,
  BookingMetrics,
  RevenueTrend,
  RoomsBar,
} from "@/components/overview-charts";
const monthName = (m: string) =>
  new Intl.DateTimeFormat("en-PH", { month: "long", timeZone: "UTC" }).format(
    new Date(m + "-01T00:00:00Z"),
  );
export default async function ManagementDashboard() {
  const [data, view] = await Promise.all([
    getManagementDashboard(),
    getOverviewInsights(),
  ]);
  const taken = view.rooms.occupied + view.rooms.reserved;
  const sellable = view.totalRooms - view.rooms.closed;
  const lastMonth = view.money.months.at(-2)!.month;
  const change = view.money.change;
  return (
    <>
      <header className="operations-heading">
        <div>
          <h1>{deskDate(businessDate())}</h1>
          <p>
            {view.moves.arrived} of {view.moves.checkIns} arrivals in ·{" "}
            {view.moves.left} of {view.moves.checkOuts} departures out ·{" "}
            {sellable
              ? `${Math.round((taken / sellable) * 100)}% of open rooms taken tonight`
              : "every room is closed tonight"}
          </p>
        </div>
        <Link className="button gold" href="/admin/staff">
          Invite staff
        </Link>
      </header>
      <div className="overview-stack">
        <AttentionQueues queues={data.queues} />
        <section className="overview-card" aria-labelledby="booking-trend">
          <div className="section-head">
            <h2 id="booking-trend">How bookings are going</h2>
            <Link className="text-link" href="/admin/reports">
              Open reports
            </Link>
          </div>
          <BookingMetrics windows={view.metrics} today={view.today} />
        </section>
        <div className="overview-pair">
          <section className="overview-card" aria-labelledby="rooms-tonight">
            <div className="section-head">
              <h2 id="rooms-tonight">Rooms tonight</h2>
              <Link className="text-link" href="/admin/rooms">
                Rooms and close dates
              </Link>
            </div>
            <RoomsBar rooms={view.rooms} today={view.today} />
          </section>
          <section className="overview-card" aria-labelledby="collected">
            <div className="section-head">
              <h2 id="collected">Collected, last 6 months</h2>
              <p className="overview-change">
                {change === null
                  ? `Nothing collected by this day in ${monthName(lastMonth)}`
                  : `${change >= 0 ? "Up" : "Down"} ${Math.abs(Math.round(change * 100))}% on the same days of ${monthName(lastMonth)}`}
              </p>
            </div>
            <RevenueTrend months={view.money.months} />
          </section>
        </div>
        <section className="overview-card" aria-labelledby="new-bookings">
          <div className="section-head">
            <h2 id="new-bookings">New bookings by day</h2>
            <span className="overview-key" aria-hidden="true">
              <span>
                <i className="rooms" /> Rooms
              </span>
              <span>
                <i className="tables" /> Tables
              </span>
            </span>
          </div>
          <BookingBars days={view.bookings} />
        </section>
        <section className="overview-card">
          <div className="section-head">
            <h2>Recent activity</h2>
            <Link className="text-link" href="/admin/activity">
              See the full activity log
            </Link>
          </div>
          {data.recent.length ? (
            <div className="table-wrap activity-log-table">
              <table>
                <caption className="hidden-label">
                  Recent attributed changes
                </caption>
                <thead>
                  <tr>
                    <th>Who</th>
                    <th>Action</th>
                    <th>Record</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <ActorTag
                          id={r.actor_id}
                          name={r.actor_name}
                          role={r.actor_role}
                        />
                      </td>
                      <td>
                        <ActionTag action={r.action} />
                      </td>
                      <td className="record">{r.reference ?? r.record_id}</td>
                      <td>
                        {new Intl.DateTimeFormat("en-PH", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Manila",
                        }).format(new Date(r.occurred_at))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="subtle">
              Nothing recorded yet. Bookings, payments and staff changes appear
              here as they happen.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
