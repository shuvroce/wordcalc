import type { Scalar } from "../engine";

const PLAIN_NUMBER = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const GROUPED_NUMBER = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

/**
 * Turns the text a user typed into a variable into a value the engine can use.
 *
 * Blank means zero (like a blank Excel cell), `TRUE`/`FALSE` become booleans,
 * and plain numbers — including thousands separators — become numbers.
 * Everything else stays text.
 */
export function parseVariableText(raw: string): Scalar {
  const text = raw.replace(/\u00a0/g, " ").trim();
  if (text === "") return 0;

  const upper = text.toUpperCase();
  if (upper === "TRUE") return true;
  if (upper === "FALSE") return false;

  if (PLAIN_NUMBER.test(text)) {
    const value = Number(text);
    if (Number.isFinite(value)) return value;
  }

  if (GROUPED_NUMBER.test(text)) {
    const value = Number(text.replace(/,/g, ""));
    if (Number.isFinite(value)) return value;
  }

  return text;
}
