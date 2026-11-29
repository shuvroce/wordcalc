/**
 * Excel serial-date helpers.
 *
 * Serial 1 is 1900-01-01 and serial 25569 is 1970-01-01. Excel also carries the
 * famous 1900 leap-year bug (it believes 1900-02-29 existed); we reproduce the
 * numbering for dates from 1900-03-01 onward, which covers everything a modern
 * document will contain.
 */
export const SERIAL_EPOCH_OFFSET = 25569;

const MS_PER_DAY = 86_400_000;

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

export function dateToSerial(year: number, month: number, day: number): number {
  // Normalise out-of-range months and days the way Excel does: DATE(2024, 13, 1)
  // is January 2025, and DATE(2024, 1, 0) is the last day of 2023.
  const totalMonths = Math.trunc(year) * 12 + (Math.trunc(month) - 1);
  const normalYear = Math.floor(totalMonths / 12);
  const normalMonth = totalMonths - normalYear * 12;

  const base = new Date(Date.UTC(2000, normalMonth, 1));
  base.setUTCFullYear(normalYear);

  const ms = base.getTime() + (Math.trunc(day) - 1) * MS_PER_DAY;
  return Math.round(ms / MS_PER_DAY) + SERIAL_EPOCH_OFFSET;
}

export function serialToDateParts(serial: number): DateParts {
  const ms = (Math.floor(serial) - SERIAL_EPOCH_OFFSET) * MS_PER_DAY;
  const date = new Date(ms);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/** Today's date as a serial, using the machine's local calendar day. */
export function todaySerial(now: Date = new Date()): number {
  return dateToSerial(now.getFullYear(), now.getMonth() + 1, now.getDate());
}
