/** "Wednesday, 18 November" for a YYYY-MM-DD business date. */
export function deskDate(date: string) {
  return new Intl.DateTimeFormat("en-PH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}
