import { formatValue, recalculate, type Scalar } from "../engine";
import type { CalcField, ScanResult } from "./fields";
import { validateName } from "./names";

export type ProblemKind = "duplicate" | "missing-formula" | "invalid-name" | "error";

export interface Problem {
  kind: ProblemKind;
  controlId?: string;
  label: string;
  message: string;
}

/** Compute the display text and diagnostics consumed by the native dialogs. */
export function computeState(scan: ScanResult) {
  const variables = new Map<string, Scalar>();
  const problems: Problem[] = [];

  for (const variable of scan.variables) {
    const nameProblem = validateName(variable.name);
    if (nameProblem) {
      problems.push({
        kind: "invalid-name",
        controlId: variable.id,
        label: variable.name,
        message: `${nameProblem} Rename this variable to use it in formulas.`,
      });
    }

    const key = variable.name.toLowerCase();
    if (variables.has(key)) {
      problems.push({
        kind: "duplicate",
        controlId: variable.id,
        label: variable.name,
        message: `The variable name "${variable.name}" is used more than once. Only the first one is used in calculations.`,
      });
      continue;
    }
    variables.set(key, variable.value);
  }

  const definitions = scan.calculations
    .filter((calc): calc is CalcField & { expression: string } => calc.expression !== null)
    .map((calc) => ({
      id: calc.id,
      name: calc.name,
      expression: calc.expression,
    }));

  const report = recalculate(definitions, variables);

  const calculations = scan.calculations.map((calc) => {
    if (calc.expression === null) {
      problems.push({
        kind: "missing-formula",
        controlId: calc.id,
        label: `Control ${calc.id}`,
        message: "This calculation has no stored formula. Run Repair to recover it from the control title.",
      });
      return { id: calc.id, display: calc.text };
    }

    const result = report.results.get(calc.id);
    if (!result || result.error) {
      const code = result?.error?.code ?? "#ERROR!";
      problems.push({
        kind: "error",
        controlId: calc.id,
        label: `=${calc.expression}`,
        message: describeError(code, result?.error?.detail),
      });
      return { id: calc.id, display: code };
    }

    return { id: calc.id, display: formatValue(result.value as Scalar, calc.format) };
  });

  for (const name of report.duplicateNames) {
    problems.push({
      kind: "duplicate",
      label: name,
      message: `The calculation name "${name}" clashes with another name. Rename one of them.`,
    });
  }

  return { calculations, problems };
}

function describeError(code: string, detail?: string): string {
  switch (code) {
    case "#NAME?":
      return detail
        ? `"${detail}" is not a known variable or calculation name.`
        : "A name in this formula could not be found.";
    case "#CYCLE!":
      return "This calculation depends on itself, directly or through other calculations.";
    case "#DIV/0!":
      return "A division by zero was attempted.";
    case "#VALUE!":
      return detail ? `Wrong type of value: ${detail}.` : "A value has the wrong type.";
    case "#NUM!":
      return "The result is not a valid number.";
    case "#REF!":
      return "A referenced value is no longer available.";
    default:
      return detail ?? "The formula could not be evaluated.";
  }
}
