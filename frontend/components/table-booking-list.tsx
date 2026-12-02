"use client";
import { useState, useTransition } from "react";
import {
  cancelTableBookingAction,
  setTableBookingStatusAction,
} from "@/app/actions/dining";
import {
  diningError,
  seatingLabel,
  tableStatuses,
  type TableBooking,
} from "@/lib/dining";
import { bookedAt, formatLabel } from "@/lib/format";
import { useConfirm } from "@/components/confirm-dialog";
import { businessDate, guestCanCancel } from "@/lib/operations/schema";
import { errorMessages } from "@/lib/reservations/errors";

export function Controls({ row, staff }: { row: TableBooking; staff: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());
  const [ask, dialog] = useConfirm();
  const run = (action: () => ReturnType<typeof cancelTableBookingAction>) =>
    startTransition(async () => {
      setError("");
      const result = await action();
      if (!result.ok) setError(diningError(result.code));
    });
  const upcoming =
    ["pending", "confirmed"].includes(row.status) &&
    Date.parse(row.table_bookings.start_at) > now;
  const cancellable =
    upcoming &&
    guestCanCancel(
      businessDate(new Date(row.table_bookings.start_at)),
      businessDate(new Date(now)),
    );
  return (
    <>
      {dialog}
      {staff ? (
        <select
          aria-label={`Change status of ${row.reference}`}
          value=""
          disabled={pending}
          onChange={async (e) => {
            const status = e.target.value as (typeof tableStatuses)[number];
            if (
              status === "cancelled" &&
              !(await ask({
                title: `Cancel table booking ${row.reference}?`,
                message: "The table is released and the booking is closed. This cannot be undone.",
                confirmLabel: "Cancel booking",
                cancelLabel: "Go back",
                danger: true,
              }))
            )
              return;
            run(() =>
              setTableBookingStatusAction({
                id: row.id,
                version: row.version,
                status,
              }),
            );
          }}
        >
          <option value="">{pending ? "Saving…" : "Change status…"}</option>
          {tableStatuses
            .filter((s) => s !== row.status)
            .map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
        </select>
      ) : upcoming && !cancellable ? (
        <small>{errorMessages.CANCEL_CUTOFF}</small>
      ) : (
        cancellable && (
          <button
            className="text-link"
            disabled={pending}
            onClick={async () => {
              if (
                await ask({
                  title: "Cancel this table booking?",
                  message: `Booking ${row.reference} will be cancelled and the table released.`,
                  confirmLabel: "Cancel booking",
                  cancelLabel: "Keep booking",
                  danger: true,
                })
              )
                run(() =>
                  cancelTableBookingAction({
                    id: row.id,
                    version: row.version,
                  }),
                );
            }}
          >
            {pending ? "Cancelling…" : "Cancel"}
          </button>
        )
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function TableBookingList({
  rows,
  staff = false,
}: {
  rows: TableBooking[];
  staff?: boolean;
}) {
  if (!rows.length)
    return (
      <p className="empty">
        {staff
          ? "No table bookings on this day."
          : "No table bookings yet. Book one from the Dining page."}
      </p>
    );
  return (
    <div className="table-wrap">
      <table>
        <caption className="hidden-label">Table bookings</caption>
        <thead>
          <tr>
            <th scope="col">Booking</th>
            <th scope="col">Seating</th>
            <th scope="col">Table</th>
            {staff && <th scope="col">Guest</th>}
            {staff && <th scope="col">Booked on</th>}
            <th scope="col">Guests</th>
            <th scope="col">Status</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.reference}</td>
              <td>{seatingLabel(r.table_bookings)}</td>
              <td>{r.table_bookings.restaurant_tables.table_number}</td>
              {staff && (
                <td>
                  {r.guest_full_name ?? r.customer?.full_name ?? "Guest"}
                  {r.guest_phone && (
                    <>
                      <br />
                      {r.guest_phone}
                    </>
                  )}
                </td>
              )}
              {staff && <td>{bookedAt(r.created_at)}</td>}
              <td>{r.guests}</td>
              <td>
                <span className={"status " + r.status}>
                  {formatLabel(r.status)}
                </span>
              </td>
              <td>
                <Controls row={r} staff={staff} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
