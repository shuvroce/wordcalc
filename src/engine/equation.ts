import { FUNCTION_NAMES } from "./functions";
import { isIdentifier } from "./tokenizer";

const ASCII_REPLACEMENTS: [RegExp, string][] = [
  [/\u2260/g, "<>"],
  [/\u2264/g, "<="],
  [/\u2265/g, ">="],
  [/\u00d7/g, "*"],
  [/\u00f7/g, "/"],
  [/\u2212/g, "-"],
  [/\u22c5/g, "*"],
  [/\u00b7/g, "*"],
  [/-:/g, "/"],
];

const FUNCTION_LOOKUP = new Set(FUNCTION_NAMES.map((name) => name.toUpperCase()));

const ARC_FUNCTIONS: Record<string, string> = {
  arcsin: "ASIN",
  arccos: "ACOS",
  arctan: "ATAN",
};

const INVERSE_FUNCTIONS: Record<string, string> = {
  sin: "ASIN",
  cos: "ACOS",
  tan: "ATAN",
};

/** Applies a transform to the parts of the text that are not string literals. */
function mapOutsideQuotes(text: string, transform: (chunk: string) => string): string {
  return text
    .split('"')
    .map((chunk, index) => (index % 2 === 0 ? transform(chunk) : chunk))
    .join('"');
}

function addImplicitMultiplication(text: string): string {
  let output = text;
  // A name next to a bracket is multiplication unless it is a function.
  output = output.replace(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/g, (_, name: string) =>
    FUNCTION_LOOKUP.has(name.toUpperCase()) ? `${name}(` : `${name}*(`,
  );
  // A number next to a name is multiplication: 2x -> 2*x (but 2e3 stays valid).
  // Consume copied names first, including any digit-letter pairs in the stem.
  output = output.replace(/\b[1-9]\d*__[A-Za-z_]\w*|(\d)\s*(?![eE][+-]?\d)([A-Za-z])/g,
    (match, digit, letter) => digit ? digit + "*" + letter : match,
  );
  // A number next to a bracket: 2(x+1) -> 2*(x+1)
  output = output.replace(/(\d)\s*\(/g, "$1*(");
  // A closing bracket next to another value: (a+b)(a-b) -> (a+b)*(a-b)
  output = output.replace(/\)\s*(?=[A-Za-z0-9(])/g, ")*");
  return output;
}

function stripOuterParentheses(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("(") || !trimmed.endsWith(")")) return trimmed;
  let depth = 0;
  for (let index = 0; index < trimmed.length; index += 1) {
    const character = trimmed[index];
    if (character === "(") depth += 1;
    else if (character === ")") {
      depth -= 1;
      if (depth === 0 && index < trimmed.length - 1) return trimmed;
    }
  }
  return depth === 0 ? trimmed.slice(1, -1).trim() : trimmed;
}

function parseRangeBounds(text: string): { variable: string; start: string } | null {
  const equals = text.indexOf("=");
  if (equals < 0) return null;
  const variable = text.slice(0, equals).trim();
  const start = text.slice(equals + 1).trim();
  if (!isIdentifier(variable) || start === "") return null;
  return { variable, start };
}

function convertConstructs(text: string, convert: (chunk: string) => string): string {
  let output = text;

  output = output.replace(
    /\b(arcsin|arccos|arctan)\b/gi,
    (_, name: string) => ARC_FUNCTIONS[name.toLowerCase()],
  );

  output = output.replace(
    /\b(sin|cos|tan)\s*\^\s*\(\s*-\s*1\s*\)\s*\(/gi,
    (_, name: string) => `${INVERSE_FUNCTIONS[name.toLowerCase()]}(`,
  );

  output = output.replace(
    /\blog\s*_\(?([A-Za-z0-9_]+)\)?\s*\(([^()]*)\)/gi,
    (_, base: string, argument: string) => `LOG(${convert(argument)}, ${convert(base)})`,
  );

  output = output.replace(
    /\broot\s*\(([^()]*)\)\s*\(([^()]*)\)/gi,
    (_, index: string, radicand: string) => `ROOT(${convert(index)}, ${convert(radicand)})`,
  );

  output = output.replace(/\|([^|]*)\|/g, (_, inner: string) => `ABS(${convert(inner)})`);

  output = output.replace(
    /^\s*sum\s*_\(([^()]*)\)\s*\^\s*(?:\(([^()]*)\)|([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([^\s()]+))\s*([\s\S]*)$/i,
    (
      match,
      lower: string,
      upperParenthesized: string | undefined,
      upperNumber: string | undefined,
      upperSimple: string | undefined,
      body: string,
    ) => {
      const bounds = parseRangeBounds(lower);
      const upper = upperParenthesized ?? upperNumber ?? upperSimple ?? "";
      if (!bounds || upper === "") return match;
      return `SIGMA(${bounds.variable}, ${convert(bounds.start)}, ${convert(upper)}, ${convert(stripOuterParentheses(body))})`;
    },
  );

  output = output.replace(
    /^\s*int\s*_(?:\(([^()]*)\)|([^\s^()]+))\s*\^\s*(?:\(([^()]*)\)|([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([^\s^()]+))\s*([\s\S]*?)\s*d\s*([A-Za-z])\s*$/i,
    (
      match,
      lowerParenthesized: string | undefined,
      lowerSimple: string | undefined,
      upperParenthesized: string | undefined,
      upperNumber: string | undefined,
      upperSimple: string | undefined,
      body: string,
      variable: string,
    ) => {
      const lower = lowerParenthesized ?? lowerSimple ?? "";
      const upper = upperParenthesized ?? upperNumber ?? upperSimple ?? "";
      if (lower === "" || upper === "") return match;
      return `INTEGRAL(${variable}, ${convert(lower)}, ${convert(upper)}, ${convert(stripOuterParentheses(body))})`;
    },
  );

  output = output.replace(
    /^\(\s*d\s*\)\s*\/\s*\(\s*d\s*([A-Za-z])\s*\)\s*(\([\s\S]*\))$/i,
    (_, variable: string, body: string) =>
      `DERIVATIVE(${variable}, ${convert(stripOuterParentheses(body))})`,
  );

  return output;
}

function convertAsciiChunk(chunk: string): string {
  let text = chunk;

  for (const [pattern, replacement] of ASCII_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  text = convertConstructs(text, convertAsciiChunk);

  // Some pasted formulas split a name into letters. Join them
  // back into one identifier. Subscripts become part of the name (tax_rate).
  text = text.replace(/_\(([^()]*)\)/g, (_, inner: string) => `_${inner.replace(/\s+/g, "")}`);

  let previous = "";
  while (previous !== text) {
    previous = text;
    text = text.replace(/([A-Za-z])\s+([A-Za-z])/g, "$1$2");
  }

  return addImplicitMultiplication(text);
}

/** Converts natural math input into a WordCalc expression. */
export function asciiMathToExpression(asciiMath: string): string {
  const text = asciiMath.trim();
  if (text === "") return "";
  return mapOutsideQuotes(text, convertAsciiChunk).trim();
}
