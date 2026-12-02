import Link from "next/link";
import { BedDouble, Search } from "lucide-react";
import { getReservations } from "@/lib/reservations/service";
import { WorkspaceNav } from "@/components/workspace-nav";
import { GuestReservations } from "@/components/guest-reservations";
import { getMyTableBookings } from "@/lib/reservations/dining";
import { getSiteContent } from "@/lib/site-content";
import { xenditKey } from "@/lib/payments/xendit";
export const dynamic = "force-dynamic";
export default async function Reservations({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; q?: string }>;
}) {
  const p = await searchParams;
  // Letters, digits and dashes only, so the text can't act as a LIKE wildcard.
  const q = (typeof p.q === "string" ? p.q : "")
    .replace(/[^A-Za-z0-9-]/g, "")
    .slice(0, 32);
  const [rows, tableRows, content] = await Promise.all([
    getReservations(false, q),
    getMyTableBookings(q),
    getSiteContent(),
  ]);
  return (
    <>
      <WorkspaceNav />
      <div className="gr-head">
        <div>
          <h1>Your Reservations</h1>
          <p className="intro">Your next stay first, then everything else you have booked or saved.</p>
        </div>
        <Link className="button" href="/rooms">
          <BedDouble size={18} aria-hidden="true" />
          Plan a stay
        </Link>
      </div>
      {p.notice === "forbidden" && (
        <div className="notice error" role="alert">
          That workspace is available only to authorized staff.
        </div>
      )}
      <form className="gr-search" action="/reservations" role="search">
        <label>
          <span className="hidden-label">Search my bookings</span>
          <Search size={18} aria-hidden="true" />
          <input name="q" defaultValue={q} maxLength={32} placeholder="Booking Number, e.g. R-20261203-41" />
        </label>
        <button className="button secondary">Find booking</button>
        {q && (
          <Link className="text-link" href="/reservations">
            Show all bookings
          </Link>
        )}
      </form>
      <GuestReservations
        rows={rows}
        tables={tableRows}
        content={content}
        paymentsOn={!!xenditKey()}
        searching={!!q}
      />
    </>
  );
}
