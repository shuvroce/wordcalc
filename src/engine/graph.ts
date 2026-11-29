import { CalcError, toCalcError } from "./errors";
import { evaluate } from "./evaluator";
import { parse, type Node } from "./parser";
import type { Scalar } from "./types";

export interface CalcDefinition {
  id: string;
  /** Optional name so other formulas can reference this calculation. */
  name?: string;
  expression: string;
}

export interface CalcResult {
  id: string;
  value?: Scalar;
  error?: CalcError;
}

export interface RecalcReport {
  results: Map<string, CalcResult>;
  /** Calculation ids in the order they were evaluated. */
  order: string[];
  /** Names declared more than once (case-insensitive). */
  duplicateNames: string[];
  /** Calculation ids caught in a dependency cycle. */
  cycleIds: string[];
}

interface Entry {
  definition: CalcDefinition;
  ast?: Node;
  parseError?: CalcError;
}

/**
 * Evaluates every calculation, resolving references between variables and
 * named calculations, and reports cycles instead of looping forever.
 */
export function recalculate(
  calculations: readonly CalcDefinition[],
  variables: ReadonlyMap<string, Scalar>,
  now?: Date,
): RecalcReport {
  const entries = new Map<string, Entry>();
  const byName = new Map<string, Entry>();
  const duplicateNames: string[] = [];

  for (const definition of calculations) {
    const entry: Entry = { definition };
    try {
      entry.ast = parse(definition.expression);
    } catch (error) {
      entry.parseError = toCalcError(error);
    }
    entries.set(definition.id, entry);

    const name = definition.name?.trim();
    if (name) {
      const key = name.toLowerCase();
      if (byName.has(key) || variables.has(key)) {
        duplicateNames.push(name);
      } else {
        byName.set(key, entry);
      }
    }
  }

  const results = new Map<string, CalcResult>();
  const order: string[] = [];
  const visiting = new Set<string>();
  const stack: string[] = [];
  const cycleIds = new Set<string>();

  const evaluateEntry = (entry: Entry): CalcResult => {
    const id = entry.definition.id;
    const existing = results.get(id);
    if (existing) return existing;

    if (visiting.has(id)) {
      // Back edge. Only the entries from the repeated id onward form the cycle;
      // anything below it merely depends on the cycle.
      const start = stack.lastIndexOf(id);
      for (const stackId of stack.slice(start)) {
        cycleIds.add(stackId);
        results.set(stackId, { id: stackId, error: new CalcError("#CYCLE!") });
      }
      return { id, error: new CalcError("#CYCLE!") };
    }

    visiting.add(id);
    stack.push(id);
    let result: CalcResult;
    try {
      if (entry.parseError) throw entry.parseError;
      const value = evaluate(entry.ast as Node, {
        now,
        resolve: (name) => {
          const key = name.toLowerCase();
          if (variables.has(key)) return variables.get(key) as Scalar;

          const target = byName.get(key);
          if (!target) throw new CalcError("#NAME?", name);

          const resolved = evaluateEntry(target);
          if (resolved.error) throw resolved.error;
          return resolved.value as Scalar;
        },
      });
      result = { id, value };
    } catch (error) {
      result = { id, error: toCalcError(error) };
    } finally {
      visiting.delete(id);
      stack.pop();
    }

    // A cycle may already have written a result for this id.
    if (!results.has(id)) results.set(id, result);
    if (!order.includes(id)) order.push(id);
    return results.get(id) as CalcResult;
  };

  for (const entry of entries.values()) evaluateEntry(entry);

  return {
    results,
    order,
    duplicateNames,
    cycleIds: [...cycleIds],
  };
}
