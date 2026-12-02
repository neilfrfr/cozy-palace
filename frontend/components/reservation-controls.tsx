"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  submitReservationAction,
  deleteDraftAction,
  transitionReservationAction,
} from "@/app/actions/reservations";
import { errorMessages } from "@/lib/reservations/errors";
import { isPaid } from "@/lib/reservations/normalize";
import type { Reservation } from "@/lib/reservations/types";
import { useConfirm } from "@/components/confirm-dialog";
import { guestCanCancel } from "@/lib/operations/schema";
export function ReservationControls({
  reservation: r,
  staff = false,
  businessDay,
  unpaidCharges = "",
  children,
}: {
  reservation: Reservation;
  staff?: boolean;
  businessDay?: string;
  /** Formatted unpaid room-charge amount; empty when the room bill is settled. */
  unpaidCharges?: string;
  children?: React.ReactNode;
}) {
  const [pending, start] = useTransition(),
    [error, setError] = useState("");
  const router = useRouter();
  const [ask, dialog] = useConfirm();
  async function act(kind: string) {
    if (
      kind === "delete" &&
      !(await ask({
        title: "Delete this draft?",
        message: "This unpaid draft will be removed. This cannot be undone.",
        confirmLabel: "Delete draft",
        cancelLabel: "Keep draft",
        danger: true,
      }))
    )
      return;
    if (
      kind === "cancelled" &&
      !(staff && isPaid(r)) &&
      !(await ask({
        title: "Cancel this booking?",
        message: isPaid(r)
          ? "The room will be released. Your payment is not refunded automatically: the hotel will contact you about the refund."
          : "The room will be released. This cannot be undone.",
        confirmLabel: "Cancel booking",
        cancelLabel: "Keep booking",
        danger: true,
      }))
    )
      return;
    if (
      kind === "cancelled" &&
      staff &&
      isPaid(r) &&
      !(await ask({
        title: "Cancel a paid booking?",
        message:
          "This booking has been paid. Cancelling it does not refund the guest: send the refund under Payments afterwards.",
        confirmLabel: "Cancel booking",
        cancelLabel: "Keep booking",
        danger: true,
      }))
    )
      return;
    if (
      kind === "completed" &&
      unpaidCharges &&
      !(await ask({
        title: "Room bill not settled",
        message: `This guest still owes ${unpaidCharges} in room charges. Settle the room bill before completing the stay, or complete it anyway and settle later.`,
        confirmLabel: "Complete anyway",
        cancelLabel: "Go back",
        danger: true,
      }))
    )
      return;
    if (
      kind === "completed" &&
      !unpaidCharges &&
      !(await ask({
        title: "Complete this stay?",
        message: "The guest is checked out and the booking is closed. This cannot be undone.",
        confirmLabel: "Complete stay",
        cancelLabel: "Go back",
      }))
    )
      return;
    setError("");
    start(async () => {
      const input = { id: r.id, version: r.version };
      const result =
        kind === "delete"
          ? await deleteDraftAction(input)
          : kind === "submit"
            ? await submitReservationAction(input)
            : await transitionReservationAction({ ...input, status: kind });
      if (!result.ok) {
        setError(errorMessages[result.code] || "Please try again.");
        return;
      }
      if (kind === "delete") router.push("/reservations");
      router.refresh();
    });
  }
  return (
    <>
      {dialog}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      <div className="actions">
        {!staff && r.status === "draft" && (
          <>
            <button
              type="button"
              className="primary"
              onClick={() => act("submit")}
              disabled={pending}
            >
              Submit booking request
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={() => act("delete")}
              disabled={pending}
            >
              Delete draft
            </button>
          </>
        )}
        {staff && r.status === "pending" && (
          <button
            className="primary"
            disabled={pending}
            onClick={() => act("confirmed")}
          >
            Confirm booking
          </button>
        )}
        {/* Stays visible once done, so staff can see the booking was confirmed. */}
        {staff &&
          ["confirmed", "checked_in", "completed"].includes(r.status) && (
            <button
              className="primary"
              disabled
              title="This booking is confirmed"
            >
              Booking confirmed
            </button>
          )}
        {staff &&
          r.status === "confirmed" &&
          (!businessDay ||
            (r.room_bookings[0]?.check_in <= businessDay &&
              r.room_bookings[0]?.check_out > businessDay)) && (
            <button
              className="primary"
              disabled={pending}
              onClick={() => act("checked_in")}
            >
              Check in
            </button>
          )}
        {staff && r.status === "checked_in" && (
          <button
            className="primary"
            disabled={pending}
            onClick={() => act("completed")}
          >
            Complete stay
          </button>
        )}
        {(staff || guestCanCancel(r.room_bookings[0]?.check_in ?? "")) &&
          ["pending", "confirmed"].includes(r.status) && (
            <button
              className="button secondary"
              disabled={pending}
              onClick={() => act("cancelled")}
            >
              Cancel booking
            </button>
          )}
        {children}
        {pending && (
          <span className="saving-status" role="status">
            Saving changes…
          </span>
        )}
      </div>
    </>
  );
}
