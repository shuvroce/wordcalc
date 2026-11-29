import { formatValue, recalculate, type CalcFormat, type Scalar } from "../engine";
import type { CalcField, ScanResult } from "./scan";
import { validateName } from "./tags";
import type { Store } from "./store";

export type ProblemKind = "duplicate" | "missing-formula" | "invalid-name" | "error" | "orphan";

export interface Problem {
  kind: ProblemKind;
  controlId?: number;
  label: string;
  message: string;
}

export interface VariableView {
  id: number;
  name: string;
  text: string;
  value: Scalar;
}

export interface CalculationView {
  id: number;
  expression: string | null;
  name?: string;
  format: CalcFormat;
  /** What is currently written in the document. */
  text: string;
  /** What the engine says it should be. */
  display: string;
  /** Underlying value, used for live previews and chained names. */
  value?: Scalar;
  error?: { code: string; detail?: string };
}

export interface DocumentState {
  variables: VariableView[];
  calculations: CalculationView[];
  problems: Problem[];
}

export interface ComputedState {
  state: DocumentState;
  /** Control ids whose document text no longer matches the computed value. */
  stale: number[];
}

export function computeState(scan: ScanResult): ComputedState {
  const variables = new Map<string, Scalar>();
  const problems: Problem[] = [];
  const seenVariables = new Map<string, number>();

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
    const previous = seenVariables.get(key);
    if (previous !== undefined) {
      problems.push({
        kind: "duplicate",
        controlId: variable.id,
        label: variable.name,
        message: `The variable name "${variable.name}" is used more than once. Only the first one is used in calculations.`,
      });
      continue;
    }
    seenVariables.set(key, variable.id);
    variables.set(key, variable.value);
  }

  const definitions = scan.calculations
    .filter((calc): calc is CalcField & { expression: string } => calc.expression !== null)
    .map((calc) => ({
      id: String(calc.id),
      name: calc.name,
      expression: calc.expression,
    }));

  const report = recalculate(definitions, variables);

  const calculations: CalculationView[] = scan.calculations.map((calc) => {
    if (calc.expression === null) {
      problems.push({
        kind: "missing-formula",
        controlId: calc.id,
        label: `Control ${calc.id}`,
        message: "This calculation has no stored formula. Run Repair to recover it from the control title.",
      });
      return {
        id: calc.id,
        expression: null,
        format: calc.format,
        text: calc.text,
        display: calc.text,
        error: { code: "#ERROR!", detail: "No formula stored" },
      };
    }

    const result = report.results.get(String(calc.id));
    if (!result) {
      return {
        id: calc.id,
        expression: calc.expression,
        name: calc.name,
        format: calc.format,
        text: calc.text,
        display: "#ERROR!",
        error: { code: "#ERROR!" },
      };
    }

    if (result.error) {
      problems.push({
        kind: "error",
        controlId: calc.id,
        label: `=${calc.expression}`,
        message: describeError(result.error.code, result.error.detail),
      });
      return {
        id: calc.id,
        expression: calc.expression,
        name: calc.name,
        format: calc.format,
        text: calc.text,
        display: result.error.code,
        error: { code: result.error.code, detail: result.error.detail },
      };
    }

    const display = formatValue(result.value as Scalar, calc.format);
    return {
      id: calc.id,
      expression: calc.expression,
      name: calc.name,
      format: calc.format,
      text: calc.text,
      display,
      value: result.value,
    };
  });

  for (const name of report.duplicateNames) {
    problems.push({
      kind: "duplicate",
      label: name,
      message: `The calculation name "${name}" clashes with another name. Rename one of them.`,
    });
  }

  const stale = calculations
    .filter((calc) => calc.display !== calc.text)
    .map((calc) => calc.id);

  return {
    state: {
      variables: scan.variables.map((variable) => ({
        id: variable.id,
        name: variable.name,
        text: variable.text,
        value: variable.value,
      })),
      calculations,
      problems,
    },
    stale,
  };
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

/** Drops stored metadata for controls that no longer exist. */
export function findOrphanedMeta(scan: ScanResult, store: Store): string[] {
  const live = new Set(scan.calculations.map((calc) => String(calc.id)));
  return Object.keys(store.calcs).filter((id) => !live.has(id));
}
