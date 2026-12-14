import { FUNCTION_NAMES, tokenize } from "../engine";
import { isIdentifier } from "../engine/tokenizer";

export const MAX_NAME_LENGTH = 40;

const RESERVED = new Set(["TRUE", "FALSE", ...FUNCTION_NAMES]);

export function normalizeExpression(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.startsWith("=") ? trimmed.slice(1).trim() : trimmed;
}

/**
 * Returns a human-readable reason the name is unusable, or `null` when valid.
 */
export function validateName(rawName: string, existing: readonly string[] = []): string | null {
  const name = rawName.trim();
  if (name === "") return "Enter a name.";
  if (name.length > MAX_NAME_LENGTH) return `Names can be at most ${MAX_NAME_LENGTH} characters.`;
  if (!isIdentifier(name)) {
    return "Start with a letter, underscore, or copy prefix such as 2__. Use only letters, digits and underscores.";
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
