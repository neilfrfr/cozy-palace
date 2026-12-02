import { z } from "zod";
import { businessDate } from "@/lib/operations/schema";
/** Activity log action types and the stored actions each covers. Keep in step with the audit inserts in the migrations. */
export const activityTypes = {
  sign_in: { label: "Sign-ins", actions: ["signed_in"] },
  rooms: {
    label: "Room bookings",
    actions: [
      "create",
      "update",
      "submit",
      "delete",
      "confirmed",
      "checked_in",
      "completed",
      "cancelled",
      "expired",
      "hold_expired",
      "guest_booking_created",
      "guest_details_updated",
      "guest_online_created",
    ],
  },
  tables: {
    label: "Table bookings",
    actions: [
      "table_create",
      "table_cancel",
      "table_confirmed",
      "table_seated",
      "table_completed",
      "table_cancelled",
    ],
  },
  orders: {
    label: "Orders",
    actions: [
      "order_created",
      "order_completed",
      "order_cancelled",
      "order_paid",
      "room_bill_settled",
    ],
  },
  payments: {
    label: "Payments and refunds",
    actions: [
      "payment_paid",
      "payment_review",
      "payment_recorded",
      "payment_verified",
      "payment_refunded",
      "refund_requested",
      "refund_succeeded",
      "refund_failed",
    ],
  },
  inventory: {
    label: "Rates and inventory",
    actions: [
      "room_type_updated",
      "table_updated",
      "room_type_created",
      "room_type_deleted",
      "room_created",
      "room_updated",
      "room_deleted",
      "table_created",
      "table_deleted",
      "inventory_closed",
      "inventory_reopened",
      "menu_item_created",
      "menu_item_updated",
      "menu_item_deleted",
      "menu_item_archived",
      "menu_item_restored",
      "menu_reordered",
      "menu_section_created",
      "menu_section_updated",
      "menu_section_deleted",
      "extra_created",
      "extra_updated",
      "extra_deactivated",
      "extra_deleted",
    ],
  },
  staff: {
    label: "Staff and accounts",
    actions: [
      "staff_created",
      "staff_updated",
      "staff_deleted",
      "staff_activated",
      "profile_updated",
    ],
  },
} as const;
export type ActivityType = keyof typeof activityTypes;
/** The action type a stored action belongs to, or null for one no type lists. */
export function activityKind(action: string): ActivityType | null {
  return (
    (Object.keys(activityTypes) as ActivityType[]).find((k) =>
      (activityTypes[k].actions as readonly string[]).includes(action),
    ) ?? null
  );
}
/** Whether an action ended something (red), finished it well (green), or neither. */
export function activityOutcome(action: string): "loss" | "done" | null {
  if (/cancel|delete|fail|expired|deactivated|archived|closed/.test(action))
    return "loss";
  if (/paid|verified|succeeded|completed|confirmed|checked_in|settled|activated|seated/.test(action))
    return "done";
  return null;
}
export type ActivityFilter = {
  page: number;
  employee?: string;
  type?: ActivityType;
  /** Free text: a name, words of an action ("menu item"), or a record id. */
  q?: string;
  from?: string;
  to?: string;
};
/**
 * The PostgREST `or` filter for a search, or null for none. Characters that carry meaning
 * in that syntax are dropped, so the text can't add conditions of its own.
 */
export function activitySearch(q?: string) {
  const text = (q ?? "").replace(/[,()*%\\:."]/g, " ").trim().replace(/\s+/g, " ");
  if (!text) return null;
  const parts = [`actor_name.ilike.*${text}*`, `action.ilike.*${text.replaceAll(" ", "_")}*`];
  if (z.uuid().safeParse(q?.trim()).success) parts.push(`record_id.eq.${q!.trim()}`);
  return parts.join(",");
}
export function parseActivityFilter(
  input: Record<string, string | string[] | undefined>,
): ActivityFilter {
  const text = (k: string) =>
    typeof input[k] === "string" ? (input[k] as string) : "";
  const day = (k: string) => z.iso.date().safeParse(text(k)).data;
  const employee = z.uuid().safeParse(text("employee")),
    type = z
      .enum(Object.keys(activityTypes) as [ActivityType, ...ActivityType[]])
      .safeParse(text("type"));
  return {
    page: Math.max(1, Math.min(10000, Math.floor(Number(text("page"))) || 1)),
    employee: employee.success ? employee.data : undefined,
    type: type.success ? type.data : undefined,
    q: text("q").trim().slice(0, 100) || undefined,
    from: day("from"),
    to: day("to"),
  };
}
/** The Manila calendar day containing `now`. Manila is UTC+8 all year (no DST). */
export function manilaDay(now = new Date()) {
  const start = new Date(businessDate(now) + "T00:00:00+08:00");
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}
type LogRow = {
  id: string;
  action: string;
  record_id: string;
  occurred_at: string;
};
/**
 * A shift runs from the first sign-in of the Manila day to the end of that day.
 * `rows` are one employee's log rows for the day, oldest first. With no sign-in today
 * (a session carried over midnight) the whole day counts.
 */
export function shiftOf(rows: LogRow[]) {
  const first = rows.findIndex((r) => r.action === "signed_in");
  const signIn = rows[first];
  const actions = rows
    .slice(Math.max(first, 0))
    .filter((r) => r.action !== "signed_in")
    .reverse();
  const counts = new Map<string, number>();
  for (const r of actions) {
    const kind = activityKind(r.action);
    const label = kind ? activityTypes[kind].label : "Other";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return {
    signedInAt: signIn?.occurred_at ?? null,
    actions,
    counts: [...counts],
  };
}
