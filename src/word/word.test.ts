import { describe, expect, it } from "vitest";
import { DEFAULT_FORMAT } from "../engine";
import { computeState, findOrphanedMeta } from "./compute";
import { applyStore } from "./scan";
import { emptyStore, parseStore, setCalcMeta, type Store } from "./store";
import { calcTitle, parseCalcTitle, variableTag, variableTitle } from "./tags";
import { parseVariableText } from "./values";
import type { CalcField, ScanResult, VariableField } from "./scan";

function variable(partial: Partial<VariableField> & { id: number; name: string; text: string }): VariableField {
  return {
    id: partial.id,
    name: partial.name,
    text: partial.text,
    tag: partial.tag ?? variableTag(partial.name),
    title: partial.title ?? variableTitle(partial.name),
    value: partial.value ?? parseVariableText(partial.text),
    needsTagRepair: partial.needsTagRepair ?? false,
  };
}

function calc(partial: Partial<CalcField> & { id: number }): CalcField {
  return {
    id: partial.id,
    tag: partial.tag ?? "wc1:c",
    title: partial.title ?? "",
    text: partial.text ?? "",
    expression: partial.expression ?? null,
    name: partial.name,
    format: partial.format ?? { ...DEFAULT_FORMAT },
    hasMeta: partial.hasMeta ?? false,
  };
}

function scanOf(variables: VariableField[], calculations: CalcField[]): ScanResult {
  return { variables, calculations, controlsById: new Map() };
}

describe("variable text", () => {
  it("treats blank as zero", () => {
    expect(parseVariableText("")).toBe(0);
    expect(parseVariableText("   ")).toBe(0);
  });

  it("reads numbers, including thousands separators", () => {
    expect(parseVariableText("42")).toBe(42);
    expect(parseVariableText("-3.5")).toBe(-3.5);
    expect(parseVariableText("1,234.50")).toBe(1234.5);
    expect(parseVariableText("1.5e3")).toBe(1500);
  });

  it("reads booleans and leaves other text alone", () => {
    expect(parseVariableText("true")).toBe(true);
    expect(parseVariableText("FALSE")).toBe(false);
    expect(parseVariableText("hello")).toBe("hello");
    expect(parseVariableText("12 apples")).toBe("12 apples");
    expect(parseVariableText("1,23")).toBe("1,23");
  });
});

describe("store", () => {
  it("round-trips calculation metadata", () => {
    const store = emptyStore();
    setCalcMeta(store, 12, {
      expression: "a + 1",
      name: "total",
      format: { ...DEFAULT_FORMAT, decimals: 2 },
    });

    const parsed = parseStore(JSON.stringify(store));
    expect(parsed.calcs["12"]?.expression).toBe("a + 1");
    expect(parsed.calcs["12"]?.name).toBe("total");
    expect(parsed.calcs["12"]?.format.decimals).toBe(2);
  });

  it("survives corrupt or missing data", () => {
    expect(parseStore("not json").calcs).toEqual({});
    expect(parseStore(undefined).calcs).toEqual({});
    expect(parseStore(JSON.stringify({ calcs: { 1: { expression: 5 } } })).calcs).toEqual({});
  });
});

describe("title fallback", () => {
  it("round-trips a formula through the title", () => {
    expect(parseCalcTitle(calcTitle("a + b"))).toBe("a + b");
    expect(parseCalcTitle("plain title")).toBeNull();
    expect(parseCalcTitle("=")).toBeNull();
  });

  it("adopts a formula from the title when metadata is gone", () => {
    const scan = scanOf(
      [variable({ id: 1, name: "a", text: "2" })],
      [calc({ id: 2, title: "= a * 3", text: "6" })],
    );

    const applied = applyStore(scan, emptyStore());
    expect(applied.calculations[0]?.expression).toBe("a * 3");
    expect(applied.calculations[0]?.hasMeta).toBe(false);
  });

  it("prefers stored metadata over the title", () => {
    const store = emptyStore();
    setCalcMeta(store, 2, { expression: "a * 4", format: { ...DEFAULT_FORMAT } });
    const scan = scanOf([], [calc({ id: 2, title: "= a * 3" })]);

    expect(applyStore(scan, store).calculations[0]?.expression).toBe("a * 4");
    expect(applyStore(scan, store).calculations[0]?.hasMeta).toBe(true);
  });
});

describe("document state", () => {
  it("computes values and marks stale fields", () => {
    const scan = scanOf(
      [variable({ id: 1, name: "price", text: "10" })],
      [
        calc({
          id: 2,
          expression: "price * 1.5",
          text: "15",
          hasMeta: true,
        }),
      ],
    );

    const { state, stale } = computeState(scan);
    expect(state.calculations[0]?.display).toBe("15");
    expect(stale).toEqual([]);
  });

  it("detects a field that needs updating", () => {
    const scan = scanOf(
      [variable({ id: 1, name: "price", text: "20" })],
      [calc({ id: 2, expression: "price * 1.5", text: "15", hasMeta: true })],
    );

    const { state, stale } = computeState(scan);
    expect(state.calculations[0]?.display).toBe("30");
    expect(stale).toEqual([2]);
  });

  it("reports duplicate variable names and uses the first", () => {
    const scan = scanOf(
      [
        variable({ id: 1, name: "rate", text: "5" }),
        variable({ id: 2, name: "RATE", text: "9" }),
      ],
      [calc({ id: 3, expression: "rate * 2", text: "", hasMeta: true })],
    );

    const { state } = computeState(scan);
    expect(state.calculations[0]?.display).toBe("10");
    expect(state.problems.some((problem) => problem.kind === "duplicate")).toBe(true);
  });

  it("surfaces unknown names and cycles as problems", () => {
    const scan = scanOf(
      [],
      [
        calc({ id: 1, expression: "ghost", text: "", hasMeta: true }),
        calc({ id: 2, name: "a", expression: "b", text: "", hasMeta: true }),
        calc({ id: 3, name: "b", expression: "a", text: "", hasMeta: true }),
      ],
    );

    const { state } = computeState(scan);
    expect(state.calculations[0]?.error?.code).toBe("#NAME?");
    expect(state.calculations[1]?.error?.code).toBe("#CYCLE!");
    expect(state.problems.filter((problem) => problem.kind === "error")).toHaveLength(3);
  });

  it("does not rewrite a field whose formula is missing", () => {
    const scan = scanOf([], [calc({ id: 1, title: "no formula", text: "123" })]);
    const { state, stale } = computeState(scan);

    expect(state.calculations[0]?.display).toBe("123");
    expect(stale).toEqual([]);
    expect(state.problems[0]?.kind).toBe("missing-formula");
  });

  it("applies display formats", () => {
    const scan = scanOf(
      [variable({ id: 1, name: "n", text: "1234.5" })],
      [
        calc({
          id: 2,
          expression: "n",
          text: "",
          hasMeta: true,
          format: { ...DEFAULT_FORMAT, decimals: 2, thousands: true, prefix: "$" },
        }),
      ],
    );

    expect(computeState(scan).state.calculations[0]?.display).toBe("$1,234.50");
  });
});

describe("orphaned metadata", () => {
  it("lists stored entries whose controls are gone", () => {
    const store: Store = emptyStore();
    setCalcMeta(store, 1, { expression: "a", format: { ...DEFAULT_FORMAT } });
    setCalcMeta(store, 2, { expression: "b", format: { ...DEFAULT_FORMAT } });

    const scan = scanOf([], [calc({ id: 2, expression: "b", hasMeta: true })]);
    expect(findOrphanedMeta(scan, store)).toEqual(["1"]);
  });
});
