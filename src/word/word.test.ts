import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FORMAT } from "../engine";
import { computeState } from "./compute";
import { nextCopyName, planDuplicateNames } from "./dedupe";
import { parseVariableText } from "./values";
import type { CalcField, ScanResult, VariableField } from "./fields";

function variable(partial: Partial<VariableField> & { id: string; name: string; text: string }): VariableField {
  return {
    id: partial.id,
    name: partial.name,
    text: partial.text,
    value: partial.value ?? parseVariableText(partial.text),
  };
}

function calc(partial: Partial<CalcField> & { id: string }): CalcField {
  return {
    id: partial.id,
    text: partial.text ?? "",
    expression: partial.expression ?? null,
    name: partial.name,
    format: partial.format ?? { ...DEFAULT_FORMAT },
    hasMeta: partial.hasMeta ?? false,
  };
}

function scanOf(variables: VariableField[], calculations: CalcField[]): ScanResult {
  return { variables, calculations };
}

describe("variable text", () => {
  it("treats blank as zero", () => {
    assert.equal(parseVariableText(""), 0);
    assert.equal(parseVariableText("   "), 0);
  });

  it("reads numbers, including thousands separators", () => {
    assert.equal(parseVariableText("42"), 42);
    assert.equal(parseVariableText("-3.5"), -3.5);
    assert.equal(parseVariableText("1,234.50"), 1234.5);
    assert.equal(parseVariableText("1.5e3"), 1500);
  });

  it("reads booleans and leaves other text alone", () => {
    assert.equal(parseVariableText("true"), true);
    assert.equal(parseVariableText("FALSE"), false);
    assert.equal(parseVariableText("hello"), "hello");
    assert.equal(parseVariableText("12 apples"), "12 apples");
    assert.equal(parseVariableText("1,23"), "1,23");
  });
});

describe("document state", () => {
  it("matches an up-to-date field", () => {
    const scan = scanOf(
      [variable({ id: "1", name: "price", text: "10" })],
      [
        calc({
          id: "2",
          expression: "price * 1.5",
          text: "15",
          hasMeta: true,
        }),
      ],
    );

    const state = computeState(scan);
    assert.equal(state.calculations[0]?.display, "15");
    assert.equal(state.calculations[0].display, scan.calculations[0].text);
  });

  it("detects a field that needs updating", () => {
    const scan = scanOf(
      [variable({ id: "1", name: "price", text: "20" })],
      [calc({ id: "2", expression: "price * 1.5", text: "15", hasMeta: true })],
    );

    const state = computeState(scan);
    assert.equal(state.calculations[0]?.display, "30");
    assert.notEqual(state.calculations[0].display, scan.calculations[0].text);
  });

  it("reports duplicate variable names and uses the first", () => {
    const scan = scanOf(
      [
        variable({ id: "1", name: "rate", text: "5" }),
        variable({ id: "2", name: "RATE", text: "9" }),
      ],
      [calc({ id: "3", expression: "rate * 2", text: "", hasMeta: true })],
    );

    const state = computeState(scan);
    assert.equal(state.calculations[0]?.display, "10");
    assert.equal(state.problems.some((problem) => problem.kind === "duplicate"), true);
  });

  it("surfaces unknown names and cycles as problems", () => {
    const scan = scanOf(
      [],
      [
        calc({ id: "1", expression: "ghost", text: "", hasMeta: true }),
        calc({ id: "2", name: "a", expression: "b", text: "", hasMeta: true }),
        calc({ id: "3", name: "b", expression: "a", text: "", hasMeta: true }),
      ],
    );

    const state = computeState(scan);
    assert.equal(state.calculations[0]?.display, "#NAME?");
    assert.equal(state.calculations[1]?.display, "#CYCLE!");
    assert.equal(state.problems.filter((problem) => problem.kind === "error").length, 3);
  });

  it("does not rewrite a field whose formula is missing", () => {
    const scan = scanOf([], [calc({ id: "1", text: "123" })]);
    const state = computeState(scan);

    assert.equal(state.calculations[0]?.display, "123");
    assert.equal(state.calculations[0].display, scan.calculations[0].text);
    assert.equal(state.problems[0]?.kind, "missing-formula");
  });

  it("applies display formats", () => {
    const scan = scanOf(
      [variable({ id: "1", name: "n", text: "1234.5" })],
      [
        calc({
          id: "2",
          expression: "n",
          text: "",
          hasMeta: true,
          format: { ...DEFAULT_FORMAT, decimals: 2, thousands: true, prefix: "$" },
        }),
      ],
    );

    assert.equal(computeState(scan).calculations[0]?.display, "$1,234.5");
  });
});

describe("pasted copies", () => {
  it("prefixes duplicate variable names", () => {
    const scan = scanOf(
      [
        variable({ id: "1", name: "price", text: "10" }),
        variable({ id: "2", name: "price", text: "10" }),
        variable({ id: "3", name: "price", text: "10" }),
      ],
      [],
    );

    planDuplicateNames(scan);

    assert.deepEqual(scan.variables.map((item) => item.name), [
      "price",
      "2__price",
      "3__price",
    ]);
  });

  it("avoids stacked copy numbers and keeps old suffix references intact", () => {
    const scan = scanOf([
      variable({ id: "1", name: "price__2", text: "8" }),
      variable({ id: "2", name: "2__price", text: "5" }),
      variable({ id: "3", name: "2__price", text: "3" }),
    ], [
      calc({ id: "4", name: "2__sum", expression: "price__2 + 2__price" }),
      calc({ id: "5", expression: "2__sum + 3__price" }),
    ]);
    planDuplicateNames(scan);
    assert.deepEqual(scan.variables.map(v => v.name), ["price__2", "2__price", "3__price"]);
    assert.equal(computeState(scan).calculations[1].display, "16");
    const before = JSON.stringify(scan);
    planDuplicateNames(scan);
    assert.equal(JSON.stringify(scan), before);
    assert.equal(nextCopyName("price__2", new Set(["2__price"])), "3__price");
    assert.equal(nextCopyName("tax_2026", new Set()), "2__tax_2026");
  });

  it("avoids names that already exist", () => {
    const scan = scanOf(
      [
        variable({ id: "1", name: "price", text: "10" }),
        variable({ id: "2", name: "price", text: "10" }),
      ],
      [calc({ id: "3", name: "2__price", expression: "1 + 1" })],
    );

    planDuplicateNames(scan);

    assert.equal(scan.variables[1]?.name, "3__price");
    assert.equal(scan.calculations[0]?.name, "2__price");
  });

  it("keeps repeated unnamed calculations anonymous", () => {
    const scan = scanOf(
      [],
      [
        calc({ id: "1", expression: "a * 2" }),
        calc({ id: "2", expression: "a * 2" }),
        calc({ id: "3", expression: "a * 2" }),
      ],
    );

    planDuplicateNames(scan);

    assert.deepEqual(scan.calculations.map((item) => item.name), [
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("leaves a matching calculation unnamed beside a named one", () => {
    const scan = scanOf(
      [],
      [
        calc({ id: "1", name: "total", expression: "a * 2" }),
        calc({ id: "2", expression: "a * 2" }),
      ],
    );

    planDuplicateNames(scan);

    assert.equal(scan.calculations[1]?.name, undefined);
  });

  it("keeps formatting independent for repeated calculations", () => {
    const format = { ...DEFAULT_FORMAT, decimals: 2, prefix: "$" };
    const scan = scanOf(
      [],
      [
        calc({ id: "1", expression: "a * 2", format }),
        calc({ id: "2", expression: "a * 2" }),
      ],
    );

    planDuplicateNames(scan);

    assert.equal(scan.calculations[1]?.format.prefix, "");
    assert.equal(scan.calculations[1]?.format.decimals, 2);
  });

  it("prefixes duplicate result names", () => {
    const scan = scanOf(
      [],
      [
        calc({ id: "1", name: "total", expression: "1" }),
        calc({ id: "2", name: "TOTAL", expression: "2" }),
      ],
    );

    planDuplicateNames(scan);

    assert.equal(scan.calculations[1]?.name, "2__TOTAL");
  });

  it("truncates long names to fit their copy prefix", () => {
    const base = "a".repeat(40);
    assert.equal(nextCopyName(base, new Set([base])).length, 40);
  });
});
