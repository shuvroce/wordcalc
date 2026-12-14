import type { CalcField, ScanResult } from "./fields";
import { MAX_NAME_LENGTH } from "./names";

export interface NameChange {
  kind: "variable" | "calculation";
  id: string;
  oldName?: string;
  newName: string;
}

// A copy of a copy stays in the same sequence. Keep older suffix names intact
// in the document, but use their original stem when making new copies.
function baseName(name: string): string {
  const trimmed = name.trim().replace(/^[1-9]\d*__/, "");
  return trimmed.replace(/__\d+$/, "") || trimmed || "result";
}

export function nextCopyName(base: string, taken: ReadonlySet<string>): string {
  const stem = baseName(base);
  for (let index = 2; ; index += 1) {
    const prefix = `${index}__`;
    const candidate = prefix + stem.slice(0, MAX_NAME_LENGTH - prefix.length);
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** The first occurrence keeps its name. Copies get 2__name, 3__name, etc. */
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
