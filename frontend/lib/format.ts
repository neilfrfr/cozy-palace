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
 * How typed text matches a booking number, same rule as the staff list (private.reference_matches):
 * a full number (R-20261203-4) is that booking; a short one (R-4, 4) every booking numbered 4 on any day,
 * since room numbers restart daily; other text (a date such as 20261203, 1203-4) matches part of the number.
 */
function readReference(input: string) {
  const text = normalizeReference(input.replace(/[^A-Za-z0-9-]/g, ""));
  const m = /^(?:[RT]-?)?(?:(\d{8})-)?0*([1-9]\d{0,6})$/i.exec(text);
  return { text, date: m?.[1], n: m?.[2] };
}
/** PostgREST filter for a booking-number search; see readReference. */
export function referenceSearch(input: string): string {
  const { text, date, n } = readReference(input);
  if (date) return `reference.eq.R-${date}-${n}`;
  if (n) return `reference.eq.T-${n},reference.like.R-________-${n}`;
  return `reference.ilike.*${text}*`;
}
/** True when a stored booking number matches typed text; see readReference. */
export function referenceMatches(stored: string | null | undefined, input: string): boolean {
  if (!stored) return false;
  const { text, date, n } = readReference(input);
  if (date) return stored === `R-${date}-${n}`;
  if (n) return new RegExp(`^[RT]-([0-9]{8}-)?${n}$`).test(stored);
  return stored.toUpperCase().includes(text);
}
