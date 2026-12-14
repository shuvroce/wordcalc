import { CalcError } from "./errors";

export type TokenKind =
  | "number"
  | "string"
  | "identifier"
  | "operator"
  | "lparen"
  | "rparen"
  | "comma"
  | "eof";

export interface Token {
  kind: TokenKind;
  /** Raw text for identifiers/operators, decoded text for strings. */
  value: string;
  /** Numeric value, only for number tokens. */
  number?: number;
  start: number;
  end: number;
}

const OPERATORS = ["<>", "<=", ">=", "<", ">", "=", "+", "-", "*", "/", "^", "&", "%"];

/**
 * Natural math symbols people type (or that the formula palette inserts) are
 * accepted as aliases for the ASCII operators. Mapping happens after strings
 * are tokenized, so a symbol inside a text literal is left alone.
 */
const SYMBOL_OPERATORS: Record<string, string> = {
  "\u00d7": "*",
  "\u00f7": "/",
  "\u2212": "-",
  "\u2264": "<=",
  "\u2265": ">=",
  "\u2260": "<>",
};

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

/** Only a copy prefix can precede an identifier with digits. */
const IDENTIFIER = /^(?:[1-9]\d*__)?[A-Za-z_][A-Za-z0-9_]*/;

export function isIdentifier(text: string): boolean {
  return IDENTIFIER.exec(text)?.[0] === text;
}

/**
 * Converts formula source into tokens.
 *
 * The tokenizer is deliberately strict: anything it does not recognise raises
 * `#ERROR!` with a position so the UI can point at the offending character.
 */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i];

    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }

    // Check before numbers so 2__price stays one token and 2e3 stays a number.
    const identifier = IDENTIFIER.exec(source.slice(i));
    if (identifier) {
      const start = i;
      i += identifier[0].length;
      tokens.push({ kind: "identifier", value: identifier[0], start, end: i });
      continue;
    }

    if (isDigit(ch) || (ch === "." && isDigit(source[i + 1] ?? ""))) {
      const start = i;
      let seenDot = false;
      let seenExponent = false;

      while (i < source.length) {
        const c = source[i];
        if (isDigit(c)) {
          i += 1;
        } else if (c === "." && !seenDot && !seenExponent) {
          seenDot = true;
          i += 1;
        } else if ((c === "e" || c === "E") && !seenExponent && i > start) {
          const next = source[i + 1];
          const afterSign = next === "+" || next === "-" ? source[i + 2] : next;
          if (afterSign && isDigit(afterSign)) {
            seenExponent = true;
            i += next === "+" || next === "-" ? 2 : 1;
          } else {
            break;
          }
        } else {
          break;
        }
      }

      const raw = source.slice(start, i);
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        throw new CalcError("#ERROR!", `Invalid number "${raw}"`);
      }
      tokens.push({ kind: "number", value: raw, number: value, start, end: i });
      continue;
    }

    if (ch === '"') {
      const start = i;
      i += 1;
      let text = "";
      let closed = false;
      while (i < source.length) {
        const c = source[i];
        if (c === '"') {
          if (source[i + 1] === '"') {
            text += '"';
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        text += c;
        i += 1;
      }
      if (!closed) {
        throw new CalcError("#ERROR!", "Unterminated string");
      }
      tokens.push({ kind: "string", value: text, start, end: i });
      continue;
    }

    if (ch === "(") {
      tokens.push({ kind: "lparen", value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ kind: "rparen", value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    if (ch === ",") {
      tokens.push({ kind: "comma", value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    const symbol = SYMBOL_OPERATORS[ch];
    if (symbol) {
      tokens.push({ kind: "operator", value: symbol, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    const operator = OPERATORS.find((op) => source.startsWith(op, i));
    if (operator) {
      tokens.push({ kind: "operator", value: operator, start: i, end: i + operator.length });
      i += operator.length;
      continue;
    }

    throw new CalcError("#ERROR!", `Unexpected character "${ch}" at position ${i + 1}`);
  }

  tokens.push({ kind: "eof", value: "", start: source.length, end: source.length });
  return tokens;
}
