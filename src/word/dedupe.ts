import type { CalcField, ScanResult } from "./scan";
import { MAX_NAME_LENGTH } from "./tags";

export interface NameChange {
  kind: "variable" | "calculation";
  id: number;
  oldName?: string;
  newName: string;
}

const COPY_SUFFIX = /_{1,2}\d+$/;

function baseName(name: string): string {
  const trimmed = name.trim();
  const base = trimmed.replace(COPY_SUFFIX, "");
  return base === "" ? trimmed : base;
}

/**
 * Builds `name__2`, `name__3`, ... while refusing to collide with any name that
 * already exists in the document. Names must start with a letter or underscore
 * to remain usable in formulas, so the copy number is a suffix, not a prefix.
 */
export function nextCopyName(base: string, taken: ReadonlySet<string>): string {
  const stem = baseName(base) || "result";
  for (let index = 2; ; index += 1) {
    const suffix = `__${index}`;
    const prefix = stem.slice(0, Math.max(1, MAX_NAME_LENGTH - suffix.length));
    const candidate = `${prefix}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * Renames fields that were duplicated by copy/paste. The first occurrence keeps
 * its name; later copies become `name__2`, `name__3`, and so on. Unnamed copies
 * of the same calculation receive `result__2`, `result__3`, ... so they are
 * listed in the Calculations tab as distinct results.
 */
export function planDuplicateNames(scan: ScanResult): NameChange[] {
  const reserved = new Set<string>();
  for (const variable of scan.variables) reserved.add(variable.name.toLowerCase());
  for (const calc of scan.calculations) {
    if (calc.name) reserved.add(calc.name.toLowerCase());
  }

  const taken = new Set(reserved);
  const changes: NameChange[] = [];

  const seenVariables = new Set<string>();
  for (const variable of scan.variables) {
    const key = variable.name.toLowerCase();
    if (!seenVariables.has(key)) {
      seenVariables.add(key);
      continue;
    }

    const oldName = variable.name;
    const newName = nextCopyName(oldName, taken);
    variable.name = newName;
    taken.add(newName.toLowerCase());
    changes.push({ kind: "variable", id: variable.id, oldName, newName });
  }

  const seenCalculations = new Set(seenVariables);
  const seenExpressions = new Map<string, CalcField>();

  for (const calc of scan.calculations) {
    const expressionKey = calc.expression?.trim() ?? "";
    const source = expressionKey === "" ? undefined : seenExpressions.get(expressionKey);
    let newName: string | undefined;

    if (calc.name) {
      const key = calc.name.toLowerCase();
      if (seenCalculations.has(key)) {
        newName = nextCopyName(calc.name, taken);
      } else {
        seenCalculations.add(key);
      }
    } else if (source) {
      newName = nextCopyName(source.name ?? "result", taken);
      if (!calc.hasMeta) calc.format = { ...source.format };
    }

    if (newName) {
      changes.push({
        kind: "calculation",
        id: calc.id,
        oldName: calc.name,
        newName,
      });
      calc.name = newName;
      taken.add(newName.toLowerCase());
    }

    if (expressionKey !== "" && !source) {
      seenExpressions.set(expressionKey, calc);
    }
  }

  return changes;
}
