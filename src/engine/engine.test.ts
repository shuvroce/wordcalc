import { describe, expect, it } from "vitest";
import {
  CalcError,
  DEFAULT_FORMAT,
  collectNames,
  dateToSerial,
  evaluateFormula,
  formatValue,
  parse,
  parseFormat,
  recalculate,
  serialToDateParts,
  type Scalar,
} from "./index";
import { normalizeExpression, renameInExpression, validateName } from "../word/tags";

function evaluate(source: string, variables: Record<string, Scalar> = {}): Scalar {
  const lookup = new Map(Object.entries(variables).map(([key, value]) => [key.toLowerCase(), value]));
  return evaluateFormula(source, {
    resolve: (name) => {
      const value = lookup.get(name.toLowerCase());
      if (value === undefined) throw new CalcError("#NAME?", name);
      return value;
    },
  });
}

function errorOf(source: string, variables: Record<string, Scalar> = {}): string {
  try {
    evaluate(source, variables);
    return "no error";
  } catch (error) {
    return error instanceof CalcError ? error.code : "unknown";
  }
}

describe("arithmetic", () => {
  it("respects operator precedence", () => {
    expect(evaluate("2 + 3 * 4")).toBe(14);
    expect(evaluate("(2 + 3) * 4")).toBe(20);
    expect(evaluate("10 - 2 - 3")).toBe(5);
    expect(evaluate("2 ^ 3 ^ 2")).toBe(64);
  });

  it("binds unary minus tighter than power, like Excel", () => {
    expect(evaluate("-2^2")).toBe(4);
    expect(evaluate("2^-2")).toBe(0.25);
  });

  it("supports postfix percent", () => {
    expect(evaluate("50%")).toBe(0.5);
    expect(evaluate("200 * 10%")).toBe(20);
    expect(evaluate("5%%")).toBeCloseTo(0.0005, 10);
  });

  it("concatenates with ampersand", () => {
    expect(evaluate('"Total: " & 12.5')).toBe("Total: 12.5");
    expect(evaluate('1 & 2')).toBe("12");
  });

  it("compares numbers, text and booleans", () => {
    expect(evaluate("1 < 2")).toBe(true);
    expect(evaluate('"a" = "A"')).toBe(true);
    expect(evaluate("1 < 1")).toBe(false);
    expect(evaluate('"b" > 5')).toBe(true);
    expect(evaluate("TRUE > 1")).toBe(true);
    expect(evaluate("2 <> 2")).toBe(false);
  });

  it("reads numbers written in scientific notation", () => {
    expect(evaluate("1.5e3")).toBe(1500);
    expect(evaluate("2E-2")).toBe(0.02);
  });

  it("accepts natural math symbols as operators", () => {
    expect(evaluate("2 \u00d7 3")).toBe(6);
    expect(evaluate("8 \u00f7 2")).toBe(4);
    expect(evaluate("5 \u2212 2")).toBe(3);
    expect(evaluate("1 \u2264 2")).toBe(true);
    expect(evaluate("2 \u2265 2")).toBe(true);
    expect(evaluate("2 \u2260 3")).toBe(true);
  });

  it("leaves natural symbols inside strings untouched", () => {
    expect(evaluate('"2 \u00d7 3"')).toBe("2 \u00d7 3");
  });
});

describe("functions", () => {
  it("aggregates", () => {
    expect(evaluate("SUM(1, 2, 3)")).toBe(6);
    expect(evaluate("PRODUCT(2, 3, 4)")).toBe(24);
    expect(evaluate("AVERAGE(2, 4, 6)")).toBe(4);
    expect(evaluate("MIN(3, 1, 2)")).toBe(1);
    expect(evaluate("MAX(3, 1, 2)")).toBe(3);
    expect(evaluate("COUNT(1, \"x\", 2)")).toBe(2);
  });

  it("rounds half away from zero", () => {
    expect(evaluate("ROUND(2.5, 0)")).toBe(3);
    expect(evaluate("ROUND(-2.5, 0)")).toBe(-3);
    expect(evaluate("ROUND(1.005, 2)")).toBe(1.01);
    expect(evaluate("ROUND(1234, -2)")).toBe(1200);
    expect(evaluate("ROUNDUP(-2.1, 0)")).toBe(-3);
    expect(evaluate("ROUNDDOWN(-2.9, 0)")).toBe(-2);
  });

  it("follows Excel's MOD sign rule", () => {
    expect(evaluate("MOD(10, 3)")).toBe(1);
    expect(evaluate("MOD(-10, 3)")).toBe(2);
    expect(evaluate("MOD(10, -3)")).toBe(-2);
    expect(errorOf("MOD(1, 0)")).toBe("#DIV/0!");
  });

  it("evaluates IF lazily", () => {
    expect(evaluate("IF(TRUE, 1, 1/0)")).toBe(1);
    expect(evaluate("IF(FALSE, 1/0, 2)")).toBe(2);
    expect(evaluate("IF(1 > 2, 1)")).toBe(false);
    expect(errorOf("IF(TRUE, 1/0, 2)")).toBe("#DIV/0!");
  });

  it("catches errors with IFERROR", () => {
    expect(evaluate("IFERROR(1/0, 7)")).toBe(7);
    expect(evaluate("IFERROR(10/2, 7)")).toBe(5);
    expect(evaluate('IFERROR(unknown_name, "n/a")')).toBe("n/a");
  });

  it("handles text functions", () => {
    expect(evaluate('LEFT("abcdef", 3)')).toBe("abc");
    expect(evaluate('RIGHT("abcdef", 2)')).toBe("ef");
    expect(evaluate('MID("abcdef", 2, 3)')).toBe("bcd");
    expect(evaluate('LEN("hello")')).toBe(5);
    expect(evaluate('UPPER("abc")')).toBe("ABC");
    expect(evaluate('TRIM("  a   b  ")')).toBe("a b");
    expect(evaluate('CONCAT("a", 1, TRUE)')).toBe("a1TRUE");
  });

  it("handles date functions", () => {
    expect(evaluate("DATE(2024, 1, 15)")).toBe(dateToSerial(2024, 1, 15));
    expect(evaluate("YEAR(DATE(2024, 1, 15))")).toBe(2024);
    expect(evaluate("MONTH(DATE(2024, 1, 15))")).toBe(1);
    expect(evaluate("DAY(DATE(2024, 1, 15))")).toBe(15);
    expect(evaluate("DATE(2024, 13, 1)")).toBe(dateToSerial(2025, 1, 1));
  });

  it("rejects wrong argument counts", () => {
    expect(errorOf("ROUND()")).toBe("#VALUE!");
    expect(errorOf("LEN(1, 2)")).toBe("#VALUE!");
  });
});

describe("math and calculus functions", () => {
  it("computes roots and logarithms", () => {
    expect(evaluate("SQRT(9)")).toBe(3);
    expect(evaluate("ROOT(3, 27)")).toBeCloseTo(3, 10);
    expect(evaluate("ROOT(3, -8)")).toBeCloseTo(-2, 10);
    expect(evaluate("LN(1)")).toBe(0);
    expect(evaluate("LOG(100)")).toBeCloseTo(2, 10);
    expect(evaluate("LOG(8, 2)")).toBeCloseTo(3, 10);
    expect(errorOf("ROOT(2, -4)")).toBe("#NUM!");
    expect(errorOf("LN(0)")).toBe("#NUM!");
    expect(errorOf("LOG(8, 1)")).toBe("#DIV/0!");
  });

  it("computes trigonometry in radians", () => {
    expect(evaluate("SIN(0)")).toBeCloseTo(0, 10);
    expect(evaluate("COS(0)")).toBe(1);
    expect(evaluate("TAN(0)")).toBe(0);
    expect(evaluate("ASIN(1)")).toBeCloseTo(Math.PI / 2, 10);
    expect(evaluate("ACOS(0)")).toBeCloseTo(Math.PI / 2, 10);
    expect(evaluate("ATAN(1)")).toBeCloseTo(Math.PI / 4, 10);
    expect(errorOf("ASIN(2)")).toBe("#NUM!");
  });

  it("sums an expression over a range", () => {
    expect(evaluate("SIGMA(i, 1, 4, i)")).toBe(10);
    expect(evaluate("SIGMA(i, 1, 4, i^2)")).toBe(30);
    expect(evaluate("SIGMA(i, 4, 1, i)")).toBe(0);
  });

  it("approximates integrals", () => {
    expect(evaluate("INTEGRAL(x, 0, 1, x^2)")).toBeCloseTo(1 / 3, 6);
    expect(evaluate("INTEGRAL(x, 0, 1, x)")).toBeCloseTo(0.5, 6);
    expect(evaluate("INTEGRAL(x, 1, 0, x)")).toBeCloseTo(-0.5, 6);
  });

  it("approximates derivatives at the current value", () => {
    expect(evaluate("DERIVATIVE(x, x^2)", { x: 3 })).toBeCloseTo(6, 4);
    expect(evaluate("DERIVATIVE(x, SIN(x))", { x: 0 })).toBeCloseTo(1, 4);
    expect(errorOf("DERIVATIVE(x, x^2)")).toBe("#NAME?");
  });
});

describe("errors", () => {
  it("reports known error codes", () => {
    expect(errorOf("1/0")).toBe("#DIV/0!");
    expect(errorOf("nope")).toBe("#NAME?");
    expect(errorOf('"a" + 1')).toBe("#VALUE!");
    expect(errorOf("SQRT(-1)")).toBe("#NUM!");
    expect(errorOf("2 +")).toBe("#ERROR!");
    expect(errorOf('"unterminated')).toBe("#ERROR!");
  });

  it("propagates errors through nested calls", () => {
    expect(errorOf("SUM(1, 1/0)")).toBe("#DIV/0!");
  });

  it("keeps a detail message for the UI", () => {
    try {
      evaluate("missing_name + 1");
    } catch (error) {
      expect((error as CalcError).detail).toBe("missing_name");
    }
  });
});

describe("parsing", () => {
  it("collects referenced names", () => {
    const names = collectNames(parse("a + SUM(b, c) * a"));
    expect(names).toEqual(["a", "b", "c"]);
  });
});

describe("formatting", () => {
  it("formats decimals and thousands", () => {
    expect(formatValue(1234.5678, { ...DEFAULT_FORMAT, decimals: 2 })).toBe("1234.57");
    expect(formatValue(1234.5678, { ...DEFAULT_FORMAT, decimals: 2, thousands: true })).toBe("1,234.57");
    expect(formatValue(-1234, { ...DEFAULT_FORMAT, thousands: true })).toBe("-1,234");
  });

  it("formats general numbers without noise", () => {
    expect(formatValue(0.1 + 0.2, DEFAULT_FORMAT)).toBe("0.3");
    expect(formatValue(3, DEFAULT_FORMAT)).toBe("3");
    expect(formatValue(1 / 3, DEFAULT_FORMAT)).toBe("0.333333333333333");
  });

  it("formats percent, prefix and suffix", () => {
    expect(formatValue(0.125, { ...DEFAULT_FORMAT, percent: true })).toBe("12.50%");
    expect(formatValue(12, { ...DEFAULT_FORMAT, prefix: "$", decimals: 2 })).toBe("$12.00");
    expect(formatValue(3, { ...DEFAULT_FORMAT, suffix: " kg" })).toBe("3 kg");
  });

  it("formats dates", () => {
    const serial = dateToSerial(2024, 3, 9);
    expect(formatValue(serial, { ...DEFAULT_FORMAT, date: "yyyy-mm-dd" })).toBe("2024-03-09");
    expect(formatValue(serial, { ...DEFAULT_FORMAT, date: "d mmm yyyy" })).toBe("9 Mar 2024");
    expect(formatValue(serial, { ...DEFAULT_FORMAT, date: "mmmm d, yyyy" })).toBe("March 9, 2024");
  });

  it("passes text through untouched", () => {
    expect(formatValue("n/a", { ...DEFAULT_FORMAT, prefix: "$" })).toBe("n/a");
    expect(formatValue(true, DEFAULT_FORMAT)).toBe("TRUE");
  });

  it("sanitises stored formats", () => {
    expect(parseFormat(null)).toEqual(DEFAULT_FORMAT);
    expect(parseFormat({ decimals: 99, thousands: "yes" })).toEqual({
      ...DEFAULT_FORMAT,
      decimals: 20,
    });
  });
});

describe("date serials", () => {
  it("round-trips calendar dates", () => {
    const parts = serialToDateParts(dateToSerial(1999, 12, 31));
    expect(parts).toEqual({ year: 1999, month: 12, day: 31 });
  });

  it("matches the Excel epoch", () => {
    expect(dateToSerial(1970, 1, 1)).toBe(25569);
    expect(dateToSerial(1900, 3, 1)).toBe(61);
  });
});

describe("dependency graph", () => {
  it("resolves named calculations in order", () => {
    const report = recalculate(
      [
        { id: "1", name: "gross", expression: "net * 1.2" },
        { id: "2", name: "net", expression: "subtotal - discount" },
        { id: "3", expression: "gross + 1" },
      ],
      new Map([
        ["subtotal", 100],
        ["discount", 10],
      ]),
    );

    expect(report.results.get("2")?.value).toBe(90);
    expect(report.results.get("1")?.value).toBeCloseTo(108);
    expect(report.results.get("3")?.value).toBeCloseTo(109);
  });

  it("detects cycles instead of hanging", () => {
    const report = recalculate(
      [
        { id: "1", name: "a", expression: "b + 1" },
        { id: "2", name: "b", expression: "a + 1" },
        { id: "3", expression: "a" },
      ],
      new Map(),
    );

    expect(report.results.get("1")?.error?.code).toBe("#CYCLE!");
    expect(report.results.get("2")?.error?.code).toBe("#CYCLE!");
    expect(report.cycleIds.sort()).toEqual(["1", "2"]);
  });

  it("blames only the cycle, not the calculations that depend on it", () => {
    const report = recalculate(
      [
        { id: "1", expression: "a + 1" },
        { id: "2", name: "a", expression: "b + 1" },
        { id: "3", name: "b", expression: "a + 1" },
      ],
      new Map(),
    );

    expect(report.cycleIds.sort()).toEqual(["2", "3"]);
    // The dependent value still cannot be computed, but it is not itself a cycle.
    expect(report.results.get("1")?.error?.code).toBe("#CYCLE!");
  });

  it("reports duplicate names", () => {
    const report = recalculate(
      [
        { id: "1", name: "total", expression: "1" },
        { id: "2", name: "TOTAL", expression: "2" },
      ],
      new Map(),
    );
    expect(report.duplicateNames).toContain("TOTAL");
  });

  it("flags unknown names", () => {
    const report = recalculate([{ id: "1", expression: "ghost * 2" }], new Map());
    expect(report.results.get("1")?.error?.code).toBe("#NAME?");
  });
});

describe("variable names", () => {
  it("accepts sensible names", () => {
    expect(validateName("subtotal")).toBeNull();
    expect(validateName("_rate2")).toBeNull();
  });

  it("rejects reserved and malformed names", () => {
    expect(validateName("")).not.toBeNull();
    expect(validateName("2bad")).not.toBeNull();
    expect(validateName("has space")).not.toBeNull();
    expect(validateName("SUM")).not.toBeNull();
    expect(validateName("true")).not.toBeNull();
    expect(validateName("dup", ["dup"])).not.toBeNull();
  });
});

describe("renaming", () => {
  it("rewrites references but not functions or strings", () => {
    const result = renameInExpression('rate * 2 + "rate" + SUM(rate, 1)', "rate", "tax");
    expect(result.replacements).toBe(2);
    expect(result.expression).toBe('tax * 2 + "rate" + SUM(tax, 1)');
  });

  it("is case-insensitive and leaves other names alone", () => {
    const result = renameInExpression("Rate + rate2", "rate", "tax");
    expect(result.expression).toBe("tax + rate2");
  });
});

describe("expression normalisation", () => {
  it("drops a leading equals sign and surrounding space", () => {
    expect(normalizeExpression("= a + 1")).toBe("a + 1");
    expect(normalizeExpression("  =a + 1  ")).toBe("a + 1");
    expect(normalizeExpression("a + 1")).toBe("a + 1");
    expect(normalizeExpression("=")).toBe("");
  });
});
