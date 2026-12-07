import { describe, expect, it } from "vitest";
import { functionScaffold, prettyExpression } from "./formula";

describe("prettyExpression", () => {
  it("swaps ASCII operators for natural symbols", () => {
    expect(prettyExpression("subtotal * tax_rate")).toBe("subtotal \u00d7 tax_rate");
    expect(prettyExpression("total / months")).toBe("total \u00f7 months");
    expect(prettyExpression("5 - 2")).toBe("5 \u2212 2");
  });

  it("renders comparison operators", () => {
    expect(prettyExpression("a <= b")).toBe("a \u2264 b");
    expect(prettyExpression("a >= b")).toBe("a \u2265 b");
    expect(prettyExpression("a <> b")).toBe("a \u2260 b");
  });

  it("leaves string literals untouched", () => {
    expect(prettyExpression('"a*b-c" & "5<=2"')).toBe('"a*b-c" & "5<=2"');
  });

  it("keeps already-natural symbols", () => {
    expect(prettyExpression("2 \u00d7 3 \u2212 1")).toBe("2 \u00d7 3 \u2212 1");
  });

  it("returns malformed input unchanged", () => {
    expect(prettyExpression("1 +")).toBe("1 +");
    expect(prettyExpression("")).toBe("");
  });
});

describe("functionScaffold", () => {
  it("places the caret inside a single-argument call", () => {
    expect(functionScaffold("ABS")).toEqual({ text: "ABS()", caretOffset: 4 });
  });

  it("adds a comma placeholder for multi-argument calls", () => {
    expect(functionScaffold("MOD")).toEqual({ text: "MOD(, )", caretOffset: 4 });
  });

  it("handles zero-argument calls", () => {
    expect(functionScaffold("PI")).toEqual({ text: "PI()", caretOffset: 3 });
  });
});
