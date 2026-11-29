import { generalNumber } from "./coerce";
import { serialToDateParts } from "./dates";
import type { Scalar } from "./types";

export interface CalcFormat {
  /** Digits after the decimal point; `null` means General. */
  decimals: number | null;
  thousands: boolean;
  prefix: string;
  suffix: string;
  percent: boolean;
  /** Date pattern such as `yyyy-mm-dd`, or `null` for a plain number. */
  date: string | null;
}

export const DEFAULT_FORMAT: CalcFormat = {
  decimals: null,
  thousands: false,
  prefix: "",
  suffix: "",
  percent: false,
  date: null,
};

export const DATE_PATTERNS = [
  "yyyy-mm-dd",
  "dd/mm/yyyy",
  "mm/dd/yyyy",
  "d mmm yyyy",
  "dd mmm yyyy",
  "mmmm d, yyyy",
  "ddd d mmm yyyy",
] as const;

const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = MONTHS_LONG.map((name) => name.slice(0, 3));

const DAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAYS_SHORT = DAYS_LONG.map((name) => name.slice(0, 3));

export function formatDate(serial: number, pattern: string): string {
  const { year, month, day } = serialToDateParts(serial);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");

  return pattern.replace(
    /yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d/g,
    (token: string): string => {
      switch (token) {
        case "yyyy":
          return String(year);
        case "yy":
          return pad(year % 100);
        case "mmmm":
          return MONTHS_LONG[month - 1];
        case "mmm":
          return MONTHS_SHORT[month - 1];
        case "mm":
          return pad(month);
        case "m":
          return String(month);
        case "dddd":
          return DAYS_LONG[weekday];
        case "ddd":
          return DAYS_SHORT[weekday];
        case "dd":
          return pad(day);
        case "d":
          return String(day);
        default:
          return token;
      }
    },
  );
}

function groupThousands(text: string): string {
  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;
  const [integer, fraction] = body.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
}

/**
 * Renders a computed value for display. Only the visible text is formatted;
 * calculations always chain on the underlying number.
 */
export function formatValue(value: Scalar, format: CalcFormat): string {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";

  if (format.date) return formatDate(value, format.date);

  let number = value;
  if (format.percent) number *= 100;

  const decimals =
    format.decimals === null || format.decimals === undefined
      ? format.percent
        ? 2
        : null
      : Math.max(0, Math.min(20, Math.trunc(format.decimals)));

  let body = decimals === null ? generalNumber(number) : number.toFixed(decimals);
  if (format.thousands) body = groupThousands(body);
  if (format.percent) body += "%";

  return `${format.prefix}${body}${format.suffix}`;
}

export function isDefaultFormat(format: CalcFormat): boolean {
  return (
    format.decimals === null &&
    !format.thousands &&
    format.prefix === "" &&
    format.suffix === "" &&
    !format.percent &&
    format.date === null
  );
}

/** Coerces stored JSON into a valid format, filling in anything missing. */
export function parseFormat(raw: unknown): CalcFormat {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_FORMAT };
  const record = raw as Record<string, unknown>;
  const decimals = record.decimals;
  return {
    decimals:
      typeof decimals === "number" && Number.isFinite(decimals)
        ? Math.max(0, Math.min(20, Math.trunc(decimals)))
        : null,
    thousands: record.thousands === true,
    prefix: typeof record.prefix === "string" ? record.prefix : "",
    suffix: typeof record.suffix === "string" ? record.suffix : "",
    percent: record.percent === true,
    date: typeof record.date === "string" && record.date.length > 0 ? record.date : null,
  };
}
