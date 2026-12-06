// Rent dates are IST calendar dates ("YYYY-MM-DD"), matching kiraya_today() in the database.

const istDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today's date in IST, as "YYYY-MM-DD". */
export function istToday(now: Date = new Date()): string {
  return istDate.format(now);
}

const istTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Minutes since midnight in IST (0–1439), e.g. 9:30 AM → 570. */
export function istMinutes(now: Date = new Date()): number {
  const [h, m] = istTime.format(now).split(":").map(Number);
  return h! * 60 + m!;
}

/** First day of the month containing `date` ("YYYY-MM-DD" → "YYYY-MM-01"). */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

const dayMonthYear = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-03-05" → "5 Mar 2026" */
export function formatDate(date: string): string {
  return dayMonthYear.format(new Date(`${date}T00:00:00Z`));
}

/** "2026-03-01" → "March 2026" */
export function formatMonth(date: string): string {
  return monthYear.format(new Date(`${date}T00:00:00Z`));
}
