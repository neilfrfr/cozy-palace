import Link from "next/link";
import { getMyShift, recordLinks } from "@/lib/reservations/service";
import { ActionTag } from "@/components/activity-tags";
import { ShiftFigures } from "@/components/shift-figures";
import { businessDate } from "@/lib/operations/schema";
import { deskDate } from "@/components/key-rack";
export const dynamic = "force-dynamic";
const clock = new Intl.DateTimeFormat("en-PH", {
  timeStyle: "short",
  timeZone: "Asia/Manila",
});
export default async function MyActivity() {
  const shift = await getMyShift();
  const links = await recordLinks([
    ...new Set(shift.actions.map((r) => r.record_id)),
  ]);
  return (
    <>
      <p className="eyebrow">STAFF WORKSPACE</p>
      <h1>My Activity</h1>
      <p className="intro">
        Everything you have done since you signed in today,{" "}
        {deskDate(businessDate())}. Newest first.
      </p>
      <ShiftFigures shift={shift} />
      <div className="table-wrap activity-table">
        <table>
          <caption className="hidden-label">Your actions this shift</caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">What you did</th>
              <th scope="col">Booking or order</th>
            </tr>
          </thead>
          <tbody>
            {shift.actions.map((r) => {
              const link = links.get(r.record_id);
              return (
                <tr key={r.id}>
                  <td>{clock.format(new Date(r.occurred_at))}</td>
                  <td>
                    <ActionTag action={r.action} />
                  </td>
                  <td className="record">
                    {link ? (
                      <Link className="text-link" href={link.href}>
                        {link.label}
                      </Link>
                    ) : (
                      <span className="subtle">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shift.actions.length === 0 && (
          <p className="empty">
            Nothing yet. Bookings, payments and orders you handle today show up
            here.
          </p>
        )}
      </div>
    </>
  );
}
