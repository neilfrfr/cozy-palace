const codes = [
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VERSION_CONFLICT",
  "INVALID_INPUT",
  "INVALID_TRANSITION",
  "CAPACITY_EXCEEDED",
  "RESOURCE_UNAVAILABLE",
  "IDEMPOTENCY_CONFLICT",
  "POLICY_RESTRICTED",
  "AVAILABILITY_CONFLICT",
  "RATE_LIMITED",
  "RESOURCE_HAS_BOOKINGS",
  "DUPLICATE_INVENTORY",
  "ROOM_IN_USE",
  "ROOM_TYPE_CHANGE_BLOCKED",
  "ROOM_TYPE_IN_USE",
  "TABLE_IN_USE",
  "EXTRA_IN_USE",
  "MENU_ITEM_IN_USE",
  "SECTION_IN_USE",
  "LAST_SECTION",
  "MENU_CHANGED",
  "DUPLICATE_NAME",
  "TOO_MANY_PENDING",
  "PAYMENT_REQUIRED",
  "CANCEL_CUTOFF",
  "REFUND_PENDING",
  "NO_CURRENT_STAY",
  "AMBIGUOUS_REFERENCE",
  "HOLD_ENDING",
  "INVALID_AMOUNT",
];
export function publicError(error: unknown): string {
  if (!error || typeof error !== "object") return "REQUEST_FAILED";
  const e = error as { code?: string; message?: string };
  if (e.code === "23P01") return "AVAILABILITY_CONFLICT";
  if (e.code === "23505") return "DUPLICATE_INVENTORY";
  return codes.includes(e.message ?? "") ? e.message! : "REQUEST_FAILED";
}
export const errorMessages: Record<string, string> = {
  UNAUTHORIZED: "Please sign in to continue.",
  PHONE_REQUIRED:
    "Add a valid mobile number so the hotel can reach you about your booking.",
  FORBIDDEN: "You do not have access to this reservation.",
  NOT_FOUND: "This reservation could not be found.",
  VERSION_CONFLICT:
    "This reservation has changed. Refresh before trying again.",
  INVALID_INPUT: "Check the dates and guest count.",
  INVALID_TRANSITION:
    "This action is not available for the current booking status.",
  CAPACITY_EXCEEDED: "Choose a room with enough space for your guests.",
  RESOURCE_UNAVAILABLE: "This room is not available for booking.",
  IDEMPOTENCY_CONFLICT:
    "This request has already been used. Refresh and try again.",
  POLICY_RESTRICTED: "Please contact the staff to make this change.",
  AVAILABILITY_CONFLICT:
    "Someone has booked this room for those dates. Choose another room or date.",
  CAPTCHA_FAILED:
    "The security check expired or failed. Complete it again, then book.",
  RATE_LIMITED:
    "Too many booking requests. Please wait a while or contact the hotel.",
  TOO_MANY_PENDING:
    "You already have 3 requests waiting for staff. Wait for one to be confirmed, or cancel one, before sending another.",
  PAYMENT_REQUIRED:
    "This booking is not paid yet. It can be confirmed once the guest pays online or staff record a payment.",
  CANCEL_CUTOFF:
    "Online cancellation closes at 11:59 PM (Manila time) two days before the booking date. Please contact the front desk to cancel.",
  EXTRAS_UNAVAILABLE:
    "One of the extras you picked is no longer offered or is over its limit. Choose again.",
  HOLD_ENDING:
    "Your room hold ends in a few minutes, so online payment is closed. Please pay at the hotel.",
  INVALID_AMOUNT:
    "That is more than the booking still owes. Check the amount and try again.",
  PAYMENT_UNAVAILABLE:
    "Online payment could not be started. Please try again or contact staff.",
  REQUEST_FAILED: "We could not save your changes. Please try again.",
};
