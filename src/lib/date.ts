/**
 * Date and Time utilities for Asia/Kolkata (IST, UTC+05:30)
 * All due dates, billing months, and expiry logic are evaluated in IST.
 */

export const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns current timestamp converted to an IST Date representation.
 */
export function getNowIST(): Date {
  const now = new Date();
  const istString = now.toLocaleString('en-US', { timeZone: IST_TIMEZONE });
  return new Date(istString);
}

/**
 * Normalizes a date to the first day of that month at 00:00:00.000 UTC
 * E.g., for 2026-04-15 -> 2026-04-01T00:00:00.000Z
 */
export function normalizeMonth(date: Date | string): Date {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0));
}

/**
 * Clamps a day-of-month (1..31) to the maximum days available in that specific year/month.
 * E.g. day 31 in February -> 28 (or 29 in leap year).
 */
export function clampDueDay(year: number, monthIndex0: number, dueDay: number): Date {
  // Month is 0-indexed (0 = Jan, 1 = Feb, ..., 11 = Dec)
  // Getting day 0 of monthIndex0 + 1 gives the last day of monthIndex0
  const daysInMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const validDay = Math.min(Math.max(1, dueDay), daysInMonth);
  // Set to 23:59:59.999 IST (which is 18:29:59.999 UTC)
  return new Date(Date.UTC(year, monthIndex0, validDay, 18, 29, 59, 999));
}

/**
 * Extracts { year, monthIndex0, day } in Asia/Kolkata regardless of host timezone.
 */
export function getISTParts(date: Date = new Date()): { year: number; monthIndex0: number; day: number } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const [y, m, d] = fmt.format(date).split('-').map(Number);
  return { year: y, monthIndex0: m - 1, day: d };
}

/**
 * Returns true if `month` (stored as YYYY-MM-01 UTC) is within the editable window:
 * the last 6 calendar months including the current IST month (i.e. current month and up to 5 prior months).
 * Safe on 31-day months, leap years, and month-start/month-end boundaries in IST.
 */
export function isEditableMonth(month: Date | string, now: Date = new Date()): boolean {
  const target = normalizeMonth(month);
  const { year: nowYear, monthIndex0: nowMonth0 } = getISTParts(now);
  const oldestEditableMs = Date.UTC(nowYear, nowMonth0 - 5, 1, 0, 0, 0, 0);
  return target.getTime() >= oldestEditableMs;
}

/**
 * Evaluates whether a due date has passed in IST.
 */
export function isOverdueIST(dueDate: Date | string, promisedDate?: Date | string | null): boolean {
  const effectiveDate = promisedDate ? new Date(promisedDate) : new Date(dueDate);
  const now = new Date();
  return now.getTime() > effectiveDate.getTime();
}

/**
 * Calculates days overdue relative to now IST.
 * Returns 0 if not overdue.
 */
export function getDaysOverdue(dueDate: Date | string, promisedDate?: Date | string | null): number {
  const effectiveDate = promisedDate ? new Date(promisedDate) : new Date(dueDate);
  const now = new Date();
  const diffMs = now.getTime() - effectiveDate.getTime();
  if (diffMs <= 0) return 0;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Financial Year Range in India (April 1 to March 31).
 * E.g., fyLabel "2025-26" starts 2025-04-01T00:00:00 IST and ends 2026-03-31T23:59:59 IST.
 */
export function getFinancialYearDates(fyLabel: string): { start: Date; end: Date } {
  // Expected format: "2025-26" or "2025-2026"
  const startYear = parseInt(fyLabel.split('-')[0], 10);
  const endYear = startYear + 1;

  // 1st April of startYear (00:00:00 IST = previous day 18:30:00 UTC)
  const start = new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0));
  // 31st March of endYear (23:59:59.999 IST)
  const end = new Date(Date.UTC(endYear, 2, 31, 23, 59, 59, 999));

  return { start, end };
}

/**
 * Calendar Year Range (January 1 to December 31).
 */
export function getCalendarYearDates(year: number): { start: Date; end: Date } {
  const start = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  return { start, end };
}

/**
 * Determines current Indian Financial Year string, e.g. "2025-26" or "2026-27"
 */
export function getCurrentFinancialYear(): string {
  const now = getNowIST();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0 = Jan, 3 = Apr

  if (month >= 3) {
    // April or later
    const nextYearShort = (year + 1).toString().slice(-2);
    return `${year}-${nextYearShort}`;
  } else {
    // January, February, March
    const currYearShort = year.toString().slice(-2);
    return `${year - 1}-${currYearShort}`;
  }
}

/**
 * Formats a month Date to human readable string, e.g. "Apr 2026"
 */
export function formatMonthYear(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: IST_TIMEZONE,
  });
}

/**
 * Formats a date to standard Indian display format: DD/MM/YYYY
 */
export function formatDateIST(date: Date | string | null | undefined): string {
  if (!date) return '-';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: IST_TIMEZONE,
  });
}
