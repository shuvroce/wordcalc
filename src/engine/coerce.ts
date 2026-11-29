import { CalcError } from "./errors";
import type { Scalar } from "./types";

/**
 * Renders a number the way Excel's "General" format does: no trailing zeros,
 * no scientific notation for everyday magnitudes, up to 15 significant digits.
 */
export function generalNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return "#NUM!";
  }
  if (Object.is(value, -0) || value === 0) return "0";
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);

  let text = value.toPrecision(15);
  const exponentIndex = Math.max(text.indexOf("e"), text.indexOf("E"));
  if (exponentIndex >= 0) {
    const mantissa = text.slice(0, exponentIndex);
    const exponent = text.slice(exponentIndex + 1).replace("+", "");
    const trimmed = mantissa.includes(".")
      ? mantissa.replace(/0+$/, "").replace(/\.$/, "")
      : mantissa;
    return `${trimmed}E${exponent}`;
  }
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

export function toNumber(value: Scalar, context = "value"): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new CalcError("#NUM!", `${context} is not finite`);
    return value;
  }
  if (typeof value === "boolean") return value ? 1 : 0;
  const text = value.trim();
  if (text === "") {
    throw new CalcError("#VALUE!", `${context} is empty text`);
  }
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) {
    throw new CalcError("#VALUE!", `${context} "${value}" is not a number`);
  }
  return parsed;
}

export function toText(value: Scalar): string {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  return generalNumber(value);
}

export function toBoolean(value: Scalar, context = "value"): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = value.trim().toUpperCase();
  if (text === "TRUE") return true;
  if (text === "FALSE") return false;
  throw new CalcError("#VALUE!", `${context} "${value}" is not a boolean`);
}

/** Numeric values used by aggregate functions; text numbers count, text does not. */
export function numbersOnly(args: Scalar[]): number[] {
  const out: number[] = [];
  for (const arg of args) {
    if (typeof arg === "number") {
      out.push(arg);
    } else if (typeof arg === "boolean") {
      out.push(arg ? 1 : 0);
    } else if (arg.trim() !== "" && Number.isFinite(Number(arg))) {
      out.push(Number(arg));
    }
  }
  return out;
}
