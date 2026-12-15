import { FUNCTION_NAMES } from "./functions";

export interface FunctionGroup {
  header: string;
  names: string[];
}

export const FUNCTION_GROUPS: FunctionGroup[] = [
  {
    header: "Arithmetic",
    names: ["SUM", "PRODUCT", "AVERAGE", "MIN", "MAX", "COUNT", "ABS", "SQRT", "ROOT", "POWER", "MOD"],
  },
  {
    header: "Math",
    names: ["EXP", "LN", "LOG", "SIN", "COS", "TAN", "ASIN", "ACOS", "ATAN"],
  },
  { header: "Calculus", names: ["SIGMA", "INTEGRAL", "DERIVATIVE"] },
  { header: "Rounding", names: ["ROUND", "ROUNDUP", "ROUNDDOWN", "INT"] },
  { header: "Logic", names: ["IF", "IFS", "AND", "OR", "NOT", "IFERROR"] },
  { header: "Text", names: ["CONCAT", "LEFT", "RIGHT", "MID", "LEN", "UPPER", "LOWER", "TRIM", "TEXT"] },
  { header: "Date & constants", names: ["TODAY", "DATE", "YEAR", "MONTH", "DAY", "PI"] },
];

const GROUPED = new Set<string>();
for (const group of FUNCTION_GROUPS) for (const name of group.names) GROUPED.add(name);

export const UNGROUPED = FUNCTION_NAMES.filter((name) => !GROUPED.has(name));
