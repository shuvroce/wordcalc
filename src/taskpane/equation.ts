import { FUNCTION_NAMES, parse, type Node } from "../engine";

/**
 * MathLive renders math the way it looks on paper and serializes it as
 * ASCIIMath. This module turns that linear form back into the expression
 * syntax the engine evaluates, and turns a stored expression into LaTeX so an
 * existing calculation can be reopened in the equation editor.
 */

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

const COMPARISONS = new Set(["=", "<>", "<", ">", "<=", ">="]);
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
  output = output.replace(/(\d)\s*(?![eE][+-]?\d)([A-Za-z])/g, "$1*$2");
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
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable) || start === "") return null;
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

  // MathLive renders a multi-letter name as separate letters, so join them
  // back into one identifier. Subscripts become part of the name (tax_rate).
  text = text.replace(/_\(([^()]*)\)/g, (_, inner: string) => `_${inner.replace(/\s+/g, "")}`);

  let previous = "";
  while (previous !== text) {
    previous = text;
    text = text.replace(/([A-Za-z])\s+([A-Za-z])/g, "$1$2");
  }

  return addImplicitMultiplication(text);
}

/** Converts MathLive's ASCIIMath output into a WordCalc expression. */
export function asciiMathToExpression(asciiMath: string): string {
  const text = asciiMath.trim();
  if (text === "") return "";
  return mapOutsideQuotes(text, convertAsciiChunk).trim();
}

function escapeLatex(text: string): string {
  return text.replace(/[\\{}#$%&_^~]/g, (character) => `\\${character}`);
}

function precedenceOf(node: Node): number {
  switch (node.kind) {
    case "binary":
      if (COMPARISONS.has(node.operator)) return 1;
      if (node.operator === "&") return 2;
      if (node.operator === "+" || node.operator === "-") return 3;
      if (node.operator === "*" || node.operator === "/") return 4;
      return 6;
    case "unary":
      return 5;
    case "percent":
      return 7;
    default:
      return 8;
  }
}

function renderChild(
  node: Node,
  source: string,
  parentPrecedence: number,
  wrapEqual: boolean,
): string {
  const text = renderNode(node, source);
  const precedence = precedenceOf(node);
  const needsParentheses = wrapEqual ? precedence <= parentPrecedence : precedence < parentPrecedence;
  return needsParentheses ? `\\left(${text}\\right)` : text;
}

function renderBinary(node: Extract<Node, { kind: "binary" }>, source: string): string {
  const operator = node.operator;

  if (operator === "/") {
    return `\\frac{${renderNode(node.left, source)}}{${renderNode(node.right, source)}}`;
  }

  if (operator === "^") {
    const base = renderChild(node.left, source, 6, true);
    return `${base}^{${renderNode(node.right, source)}}`;
  }

  if (operator === "&") {
    return `\\operatorname{CONCAT}\\left(${renderNode(node.left, source)}, ${renderNode(node.right, source)}\\right)`;
  }

  const precedence = precedenceOf(node);
  const rightWrapEqual = operator !== "+" && operator !== "*";
  const left = renderChild(node.left, source, precedence, false);
  const right = renderChild(node.right, source, precedence, rightWrapEqual);

  const symbol =
    operator === "*"
      ? "\\times"
      : operator === "<>"
        ? "\\ne"
        : operator === "<="
          ? "\\le"
          : operator === ">="
            ? "\\ge"
            : operator;

  return `${left} ${symbol} ${right}`;
}

function renderCall(node: Extract<Node, { kind: "call" }>, source: string): string {
  const name = node.name.toUpperCase();
  const args = node.args.map((argument) => renderNode(argument, source));
  const call = (text: string) => `\\left(${text}\\right)`;

  switch (name) {
    case "ABS":
      if (args.length === 1) return `\\left|${args[0]}\\right|`;
      break;
    case "SQRT":
      if (args.length === 1) return `\\sqrt{${args[0]}}`;
      break;
    case "ROOT":
      if (args.length === 2) return `\\sqrt[${args[0]}]{${args[1]}}`;
      break;
    case "POWER":
      if (args.length === 2) {
        return `${renderChild(node.args[0], source, 6, true)}^{${args[1]}}`;
      }
      break;
    case "LN":
      if (args.length === 1) return `\\ln${call(args[0])}`;
      break;
    case "LOG":
      if (args.length === 1) return `\\log${call(args[0])}`;
      if (args.length === 2) return `\\log_{${args[1]}}${call(args[0])}`;
      break;
    case "SIN":
    case "COS":
    case "TAN":
      if (args.length === 1) return `\\${name.toLowerCase()}${call(args[0])}`;
      break;
    case "ASIN":
      if (args.length === 1) return `\\arcsin${call(args[0])}`;
      break;
    case "ACOS":
      if (args.length === 1) return `\\arccos${call(args[0])}`;
      break;
    case "ATAN":
      if (args.length === 1) return `\\arctan${call(args[0])}`;
      break;
    case "SIGMA":
      if (args.length === 4 && node.args[0].kind === "name") {
        return `\\sum_{${renderNode(node.args[0], source)}=${args[1]}}^{${args[2]}}\\left(${args[3]}\\right)`;
      }
      break;
    case "INTEGRAL":
      if (args.length === 4 && node.args[0].kind === "name") {
        return `\\int_{${args[1]}}^{${args[2]}}\\left(${args[3]}\\right)\\,d${renderNode(node.args[0], source)}`;
      }
      break;
    case "DERIVATIVE":
      if (args.length === 2 && node.args[0].kind === "name") {
        return `\\frac{d}{d${renderNode(node.args[0], source)}}\\left(${args[1]}\\right)`;
      }
      break;
  }

  return `\\operatorname{${escapeLatex(node.name)}}\\left(${args.join(", ")}\\right)`;
}

function renderNode(node: Node, source: string): string {
  switch (node.kind) {
    case "number":
      return source.slice(node.start, node.end);
    case "string":
      return `\\text{${escapeLatex(node.value)}}`;
    case "boolean":
      return node.value ? "TRUE" : "FALSE";
    case "name":
      return `\\mathrm{${escapeLatex(node.name)}}`;
    case "unary":
      return `${node.operator === "-" ? "-" : "+"}${renderChild(node.operand, source, 5, true)}`;
    case "percent":
      return `${renderChild(node.operand, source, 7, false)}\\%`;
    case "call":
      return renderCall(node, source);
    case "binary":
      return renderBinary(node, source);
  }
}

/**
 * Produces LaTeX for the equation editor. Falls back to plain text when the
 * stored expression cannot be parsed.
 */
export function expressionToLatex(expression: string): string {
  const trimmed = expression.trim();
  if (trimmed === "") return "";
  try {
    return renderNode(parse(trimmed), trimmed);
  } catch {
    return `\\text{${escapeLatex(trimmed)}}`;
  }
}
