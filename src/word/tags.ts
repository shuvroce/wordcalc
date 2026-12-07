import { FUNCTION_NAMES, tokenize } from "../engine";

export const VARIABLE_TAG_PREFIX = "wc1:v:";
export const VARIABLE_TAG = "v";
export const CALC_TAG = "c";
export const LEGACY_CALC_TAG = "wc1:c";
export const VARIABLE_TITLE_PREFIX = "WordCalc variable: ";
export const CALC_TITLE_PREFIX = "=";

/** Word truncates tags at 64 characters; keep names well inside that. */
export const MAX_NAME_LENGTH = 40;

const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(["TRUE", "FALSE", ...FUNCTION_NAMES]);

/** New variables use a short tag; the name lives in the title. */
export function variableTag(): string {
  return VARIABLE_TAG;
}

export function isVariableTag(tag: string): boolean {
  return tag === VARIABLE_TAG || tag.startsWith(VARIABLE_TAG_PREFIX);
}

export function variableTitle(name: string): string {
  return `${VARIABLE_TITLE_PREFIX}${name}`;
}

export function calcTitle(expression: string): string {
  return `${CALC_TITLE_PREFIX}${expression}`;
}

/**
 * Accepts the `=` prefix people habitually type in Excel and stores the bare
 * expression, which is what the parser and the title fallback expect.
 */
export function normalizeExpression(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.startsWith(CALC_TITLE_PREFIX) ? trimmed.slice(1).trim() : trimmed;
}

export function parseVariableTag(tag: string): string | null {
  return tag.startsWith(VARIABLE_TAG_PREFIX) ? tag.slice(VARIABLE_TAG_PREFIX.length) : null;
}

export function parseVariableTitle(title: string): string | null {
  return title.startsWith(VARIABLE_TITLE_PREFIX)
    ? title.slice(VARIABLE_TITLE_PREFIX.length).trim()
    : null;
}

/** Reads the fallback expression stored in a calculation's title. */
export function parseCalcTitle(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed.startsWith("=")) return null;
  const expression = trimmed.slice(1).trim();
  return expression === "" ? null : expression;
}

export function isCalcTag(tag: string): boolean {
  return tag === CALC_TAG || tag === LEGACY_CALC_TAG;
}

/**
 * Returns a human-readable reason the name is unusable, or `null` when valid.
 */
export function validateName(rawName: string, existing: readonly string[] = []): string | null {
  const name = rawName.trim();
  if (name === "") return "Enter a name.";
  if (name.length > MAX_NAME_LENGTH) return `Names can be at most ${MAX_NAME_LENGTH} characters.`;
  if (!NAME_PATTERN.test(name)) {
    return "Use letters, numbers and underscores, starting with a letter or underscore.";
  }
  if (RESERVED.has(name.toUpperCase())) return `"${name}" is reserved by a function.`;
  if (existing.some((candidate) => candidate.toLowerCase() === name.toLowerCase())) {
    return `A variable named "${name}" already exists.`;
  }
  return null;
}

/**
 * Rewrites bare name references in a formula, leaving function names and
 * string literals untouched. Used when a variable is renamed.
 */
export function renameInExpression(
  expression: string,
  oldName: string,
  newName: string,
): { expression: string; replacements: number } {
  let tokens;
  try {
    tokens = tokenize(expression);
  } catch {
    return { expression, replacements: 0 };
  }

  let output = "";
  let cursor = 0;
  let replacements = 0;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind !== "identifier") continue;
    if (token.value.toLowerCase() !== oldName.toLowerCase()) continue;

    const next = tokens[index + 1];
    if (next && next.kind === "lparen") continue; // function name, not a reference

    output += expression.slice(cursor, token.start) + newName;
    cursor = token.end;
    replacements += 1;
  }

  output += expression.slice(cursor);
  return { expression: output, replacements };
}
