import {
  CalcError,
  evaluateFormula,
  formatValue,
  type CalcFormat,
  type Scalar,
} from "../engine";
import type { DocumentState } from "../word";
import { normalizeExpression } from "../word/tags";

export interface PreviewResult {
  ok: boolean;
  text: string;
  detail?: string;
}

/**
 * Evaluates a formula against the values currently in the document so the
 * editor can show the result before it is inserted.
 */
export function previewExpression(
  expression: string,
  format: CalcFormat,
  state: DocumentState,
): PreviewResult {
  const variables = new Map<string, Scalar>();
  for (const variable of state.variables) {
    const key = variable.name.toLowerCase();
    if (!variables.has(key)) variables.set(key, variable.value);
  }

  const named = new Map<string, Scalar>();
  for (const calc of state.calculations) {
    if (!calc.name || calc.value === undefined) continue;
    const key = calc.name.toLowerCase();
    if (!named.has(key)) named.set(key, calc.value);
  }

  try {
    const value = evaluateFormula(normalizeExpression(expression), {
      resolve: (name) => {
        const key = name.toLowerCase();
        if (variables.has(key)) return variables.get(key) as Scalar;
        if (named.has(key)) return named.get(key) as Scalar;
        throw new CalcError("#NAME?", name);
      },
    });
    return { ok: true, text: formatValue(value, format) };
  } catch (error) {
    const calcError = error instanceof CalcError ? error : new CalcError("#ERROR!");
    return { ok: false, text: calcError.code, detail: calcError.detail };
  }
}
