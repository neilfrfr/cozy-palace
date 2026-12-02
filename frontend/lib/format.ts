/** Turns stored values such as "checked_in" into display labels such as "Checked in". */
export function formatLabel(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
const manila = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short",
});
/** When a booking was made, in hotel time: "Oct 29, 2026, 9:27 PM". */
export const bookedAt = (iso: string) => manila.format(new Date(iso));
export function sourceLabel(source?: string): string {
  return source === "staff_guest"
    ? "Staff-entered guest"
    : source === "guest_online"
      ? "Online guest (no account)"
      : "Customer online";
}
/**
 * Booking numbers include dated room codes (R-YYYYMMDD-N) and legacy R-N codes;
 * table bookings remain T-N and orders use plain numbers. Older CP-/OR- codes pass through.
 */
export function normalizeReference(input: string): string {
  const ref = input.trim().toUpperCase();
  // The R is optional: "20261203-18" is a room booking too (table bookings carry no date).
  const dated = /^#?R?[\s-]*(\d{4})[\s-]?(\d{2})[\s-]?(\d{2})[\s-]+#?0*(\d+)$/.exec(ref);
  if (dated) return `R-${dated[1]}${dated[2]}${dated[3]}-${dated[4]}`;
  const legacy = /^#?([RT])?[\s-]*#?0*(\d+)$/.exec(ref);
  return legacy ? (legacy[1] ? legacy[1] + "-" : "") + legacy[2] : ref;
}
/**
 * PostgREST filter for a customer's booking-number search, same rule as private.reference_matches:
 * a short number (R-70, 70) means that booking, not every booking whose date contains 70;
 * anything longer (a date, 1125-70, a full number) matches part of the number.
 */
export function referenceSearch(input: string): string {
  const q = input.replace(/[^A-Za-z0-9-]/g, "");
  const short = /^[RT]?-?0*([1-9]\d{0,6})$/i.exec(q);
  if (short) return `reference.eq.R-${short[1]},reference.eq.T-${short[1]},reference.like.R-________-${short[1]}`;
  return `reference.ilike.*${normalizeReference(q)}*`;
}
