import type { ScanResult } from "./fields";
import { MAX_NAME_LENGTH } from "./names";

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
export function planDuplicateNames(scan: ScanResult): void {
  const taken = new Set<string>();
  for (const variable of scan.variables) taken.add(variable.name.toLowerCase());
  for (const calc of scan.calculations) {
    if (calc.name) taken.add(calc.name.toLowerCase());
  }

  // Equal expressions are independent. Only an existing name can collide.
  const seen = new Set<string>();
  for (const field of [...scan.variables, ...scan.calculations]) {
    if (!field.name) continue;
    const key = field.name.toLowerCase();
    if (seen.has(key)) {
      field.name = nextCopyName(field.name, taken);
      taken.add(field.name.toLowerCase());
    } else {
      seen.add(key);
    }
  }
}
