import Link from "next/link";
import { getActivity } from "@/lib/reservations/service";
import { WorkspaceNav } from "@/components/workspace-nav";
import { DatePicker } from "@/components/date-picker";
import { ActionTag, ActorTag } from "@/components/activity-tags";
import { activityTypes, parseActivityFilter } from "@/lib/activity";
export const dynamic = "force-dynamic";
export default async function Activity({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const f = parseActivityFilter(await searchParams);
  const { page } = f;
  const { rows, employees } = await getActivity(f);
  const pageHref = (n: number) =>
    "?" +
    new URLSearchParams({
      ...(f.employee && { employee: f.employee }),
      ...(f.type && { type: f.type }),
      ...(f.q && { q: f.q }),
      ...(f.from && { from: f.from }),
      ...(f.to && { to: f.to }),
      page: String(n),
    });
  return (
    <>
      <WorkspaceNav />
      <h1>Activity Log</h1>
      <p className="intro">
        Review reservation, inventory, account, and staffing changes. Customer
        and system activity are listed separately from employee actions.
      </p>
      <form className="operations-filters">
        <label>
          Search
          <input
            type="search"
            name="q"
            defaultValue={f.q}
            maxLength={100}
            placeholder="Name, action or record ID"
          />
        </label>
        <label>
          Employee
          <select name="employee" defaultValue={f.employee ?? ""}>
            <option value="">Anyone</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Action type
          <select name="type" defaultValue={f.type ?? ""}>
            <option value="">All actions</option>
            {Object.entries(activityTypes).map(([k, t]) => (
              <option key={k} value={k}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <DatePicker name="from" label="From" defaultValue={f.from} />
        <DatePicker name="to" label="To" defaultValue={f.to} />
        <button className="button">Show</button>
        {(f.q || f.employee || f.type || f.from || f.to) && (
          <Link className="text-link" href="/admin/activity">
            Clear
          </Link>
        )}
      </form>
      <div className="table-wrap activity-log-table">
        <table>
          <caption className="hidden-label">
            Employee and system activity
          </caption>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Who</th>
              <th scope="col">Action</th>
              <th scope="col">Record</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {new Intl.DateTimeFormat("en-PH", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Asia/Manila",
                  }).format(new Date(r.occurred_at))}
                </td>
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
                <td className="record">{r.record_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="empty">No activity matches these filters on this page.</p>
        )}
      </div>
      <div className="actions">
        {page > 1 && (
          <Link className="button secondary" href={pageHref(page - 1)}>
            Previous
          </Link>
        )}
        {rows.length === 25 && (
          <Link className="button secondary" href={pageHref(page + 1)}>
            Next
          </Link>
        )}
      </div>
    </>
  );
}
