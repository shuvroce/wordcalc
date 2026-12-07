import { getFunction } from "../engine";
import { tokenize, type Token } from "../engine/tokenizer";

/** Display glyphs for operators, used only for rendering — never stored. */
const PRETTY_OPERATORS: Record<string, string> = {
  "*": "\u00d7",
  "/": "\u00f7",
  "-": "\u2212",
  "<=": "\u2264",
  ">=": "\u2265",
  "<>": "\u2260",
};

/**
 * Renders an expression with natural math symbols while leaving everything
 * else — names, numbers, whitespace and string literals — exactly as written.
 * Returns the input unchanged when it cannot be tokenized.
 */
export function prettyExpression(expression: string): string {
  const trimmed = expression.trim();
  if (trimmed === "") return "";

  let tokens: Token[];
  try {
    tokens = tokenize(trimmed);
  } catch {
    return expression;
  }

  let output = "";
  let cursor = 0;
  for (const token of tokens) {
    if (token.kind !== "operator") continue;
    const display = PRETTY_OPERATORS[token.value];
    if (!display) continue;
    output += trimmed.slice(cursor, token.start) + display;
    cursor = token.end;
  }
  return output + trimmed.slice(cursor);
}

export interface Insertion {
  text: string;
  /** Caret position relative to the start of the inserted text. */
  caretOffset: number;
}

/**
 * Builds the skeleton for a function call. Multi-argument functions get a
 * comma placeholder so the caret lands on the first argument.
 */
export function functionScaffold(name: string): Insertion {
  const info = getFunction(name);
  const upper = name.toUpperCase();
  if (info && info.minArgs >= 2) {
    const placeholders = Array.from({ length: info.minArgs }, () => "").join(", ");
    return { text: `${upper}(${placeholders})`, caretOffset: upper.length + 1 };
  }
  return { text: `${upper}()`, caretOffset: upper.length + 1 };
}
