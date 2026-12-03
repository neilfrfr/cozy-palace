import Link from "next/link";
import { getStaffDashboard } from "@/lib/operations/service";
import { getMyShift } from "@/lib/reservations/service";
import { ShiftFigures } from "@/components/shift-figures";
import { deskDate } from "@/components/key-rack";
import { AttentionQueues } from "@/components/attention-queues";
export const dynamic = "force-dynamic";
export default async function StaffDashboard() {
  const [data, shift] = await Promise.all([getStaffDashboard(), getMyShift()]);
  return (
    <>
      <header className="operations-heading">
        <div>
          <h1>{deskDate(data.date)}</h1>
          <p>What&apos;s waiting at the front desk today, most urgent first.</p>
        </div>
        <Link className="button gold" href="/staff/reservations/new">
          New guest booking
        </Link>
      </header>
      <div className="overview-stack">
        <AttentionQueues queues={data.queues} />
        <section className="overview-card" aria-labelledby="my-shift">
          <div className="section-head">
            <h2 id="my-shift">My shift today</h2>
            <Link className="text-link" href="/staff/activity">
              See what I did
            </Link>
          </div>
          <ShiftFigures shift={shift} />
        </section>
      </div>
    </>
  );
}
