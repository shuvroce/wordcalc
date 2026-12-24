import { describe, it } from "node:test";
import assert from "node:assert/strict";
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
import { normalizeExpression, renameInExpression, validateName } from "../word/names";

function assertClose(actual: Scalar | undefined, expected: number, digits = 2) {
  assert.equal(typeof actual, "number");
  assert.ok(Math.abs(Number(actual) - expected) < 0.5 * 10 ** -digits, `Expected ${actual} to be close to ${expected}`);
}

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
    assert.equal(evaluate("2 + 3 * 4"), 14);
    assert.equal(evaluate("(2 + 3) * 4"), 20);
    assert.equal(evaluate("10 - 2 - 3"), 5);
    assert.equal(evaluate("2 ^ 3 ^ 2"), 64);
  });

  it("binds unary minus tighter than power, like Excel", () => {
    assert.equal(evaluate("-2^2"), 4);
    assert.equal(evaluate("2^-2"), 0.25);
  });

  it("supports postfix percent", () => {
    assert.equal(evaluate("50%"), 0.5);
    assert.equal(evaluate("200 * 10%"), 20);
    assertClose(evaluate("5%%"), 0.0005, 10);
  });

  it("concatenates with ampersand", () => {
    assert.equal(evaluate('"Total: " & 12.5'), "Total: 12.5");
    assert.equal(evaluate('1 & 2'), "12");
  });

  it("compares numbers, text and booleans", () => {
    assert.equal(evaluate("1 < 2"), true);
    assert.equal(evaluate('"a" = "A"'), true);
    assert.equal(evaluate("1 < 1"), false);
    assert.equal(evaluate('"b" > 5'), true);
    assert.equal(evaluate("TRUE > 1"), true);
    assert.equal(evaluate("2 <> 2"), false);
  });

  it("reads numbers written in scientific notation", () => {
    assert.equal(evaluate("1.5e3"), 1500);
    assert.equal(evaluate("2E-2"), 0.02);
  });

  it("accepts natural math symbols as operators", () => {
    assert.equal(evaluate("2 \u00d7 3"), 6);
    assert.equal(evaluate("8 \u00f7 2"), 4);
    assert.equal(evaluate("5 \u2212 2"), 3);
    assert.equal(evaluate("1 \u2264 2"), true);
    assert.equal(evaluate("2 \u2265 2"), true);
    assert.equal(evaluate("2 \u2260 3"), true);
  });

  it("leaves natural symbols inside strings untouched", () => {
    assert.equal(evaluate('"2 \u00d7 3"'), "2 \u00d7 3");
  });
});

describe("functions", () => {
  it("aggregates", () => {
    assert.equal(evaluate("SUM(1, 2, 3)"), 6);
    assert.equal(evaluate("PRODUCT(2, 3, 4)"), 24);
    assert.equal(evaluate("AVERAGE(2, 4, 6)"), 4);
    assert.equal(evaluate("MIN(3, 1, 2)"), 1);
    assert.equal(evaluate("MAX(3, 1, 2)"), 3);
    assert.equal(evaluate("COUNT(1, \"x\", 2)"), 2);
  });

  it("rounds half away from zero", () => {
    assert.equal(evaluate("ROUND(2.5, 0)"), 3);
    assert.equal(evaluate("ROUND(-2.5, 0)"), -3);
    assert.equal(evaluate("ROUND(1.005, 2)"), 1.01);
    assert.equal(evaluate("ROUND(1234, -2)"), 1200);
    assert.equal(evaluate("ROUNDUP(-2.1, 0)"), -3);
    assert.equal(evaluate("ROUNDDOWN(-2.9, 0)"), -2);
  });

  it("follows Excel's MOD sign rule", () => {
    assert.equal(evaluate("MOD(10, 3)"), 1);
    assert.equal(evaluate("MOD(-10, 3)"), 2);
    assert.equal(evaluate("MOD(10, -3)"), -2);
    assert.equal(errorOf("MOD(1, 0)"), "#DIV/0!");
  });

  it("evaluates IF lazily", () => {
    assert.equal(evaluate("IF(TRUE, 1, 1/0)"), 1);
    assert.equal(evaluate("IF(FALSE, 1/0, 2)"), 2);
    assert.equal(evaluate("IF(1 > 2, 1)"), false);
    assert.equal(errorOf("IF(TRUE, 1/0, 2)"), "#DIV/0!");
  });

  it("checks IFS pairs in order and evaluates only the selected value", () => {
    assert.equal(evaluate("ifs(2 > 3, 1/0, 2 > 1, 7, TRUE, 8, 1/0, 9)"), 7);
    assert.equal(evaluate("IFS(FALSE, 2, TRUE, 3)"), 3);
    assert.equal(errorOf("IFS(FALSE, 1)"), "#N/A");
    assert.equal(errorOf("IFS(TRUE, 1, FALSE)"), "#VALUE!");
    assert.equal(errorOf("IFS(1/0, 1, TRUE, 2)"), "#DIV/0!");
  });

  it("catches errors with IFERROR", () => {
    assert.equal(evaluate("IFERROR(1/0, 7)"), 7);
    assert.equal(evaluate("IFERROR(10/2, 7)"), 5);
    assert.equal(evaluate('IFERROR(unknown_name, "n/a")'), "n/a");
  });

  it("handles text functions", () => {
    assert.equal(evaluate('LEFT("abcdef", 3)'), "abc");
    assert.equal(evaluate('RIGHT("abcdef", 2)'), "ef");
    assert.equal(evaluate('MID("abcdef", 2, 3)'), "bcd");
    assert.equal(evaluate('LEN("hello")'), 5);
    assert.equal(evaluate('UPPER("abc")'), "ABC");
    assert.equal(evaluate('TRIM("  a   b  ")'), "a b");
    assert.equal(evaluate('CONCAT("a", 1, TRUE)'), "a1TRUE");
  });

  it("handles date functions", () => {
    assert.equal(evaluate("DATE(2024, 1, 15)"), dateToSerial(2024, 1, 15));
    assert.equal(evaluate("YEAR(DATE(2024, 1, 15))"), 2024);
    assert.equal(evaluate("MONTH(DATE(2024, 1, 15))"), 1);
    assert.equal(evaluate("DAY(DATE(2024, 1, 15))"), 15);
    assert.equal(evaluate("DATE(2024, 13, 1)"), dateToSerial(2025, 1, 1));
  });

  it("rejects wrong argument counts", () => {
    assert.equal(errorOf("ROUND()"), "#VALUE!");
    assert.equal(errorOf("LEN(1, 2)"), "#VALUE!");
  });
});

describe("math and calculus functions", () => {
  it("computes roots and logarithms", () => {
    assert.equal(evaluate("SQRT(9)"), 3);
    assertClose(evaluate("ROOT(3, 27)"), 3, 10);
    assertClose(evaluate("ROOT(3, -8)"), -2, 10);
    assert.equal(evaluate("exp(1)"), Math.E);
    assert.equal(evaluate("EXP(0)"), 1);
    assert.equal(evaluate("EXP(LN(2))"), 2);
    assert.equal(errorOf("EXP(1000)"), "#NUM!");
    assert.equal(evaluate("LN(1)"), 0);
    assertClose(evaluate("LOG(100)"), 2, 10);
    assertClose(evaluate("LOG(8, 2)"), 3, 10);
    assert.equal(errorOf("ROOT(2, -4)"), "#NUM!");
    assert.equal(errorOf("LN(0)"), "#NUM!");
    assert.equal(errorOf("LOG(8, 1)"), "#DIV/0!");
  });

  it("computes trigonometry in radians", () => {
    assertClose(evaluate("SIN(0)"), 0, 10);
    assert.equal(evaluate("COS(0)"), 1);
    assert.equal(evaluate("TAN(0)"), 0);
    assertClose(evaluate("ASIN(1)"), Math.PI / 2, 10);
    assertClose(evaluate("ACOS(0)"), Math.PI / 2, 10);
    assertClose(evaluate("ATAN(1)"), Math.PI / 4, 10);
    assert.equal(errorOf("ASIN(2)"), "#NUM!");
  });

  it("sums an expression over a range", () => {
    assert.equal(evaluate("SIGMA(i, 1, 4, i)"), 10);
    assert.equal(evaluate("SIGMA(i, 1, 4, i^2)"), 30);
    assert.equal(evaluate("SIGMA(i, 4, 1, i)"), 0);
  });

  it("approximates integrals", () => {
    assertClose(evaluate("INTEGRAL(x, 0, 1, x^2)"), 1 / 3, 6);
    assertClose(evaluate("INTEGRAL(x, 0, 1, x)"), 0.5, 6);
    assertClose(evaluate("INTEGRAL(x, 1, 0, x)"), -0.5, 6);
  });

  it("approximates derivatives at the current value", () => {
    assertClose(evaluate("DERIVATIVE(x, x^2)", { x: 3 }), 6, 4);
    assertClose(evaluate("DERIVATIVE(x, SIN(x))", { x: 0 }), 1, 4);
    assert.equal(errorOf("DERIVATIVE(x, x^2)"), "#NAME?");
  });
});

describe("errors", () => {
  it("reports known error codes", () => {
    assert.equal(errorOf("1/0"), "#DIV/0!");
    assert.equal(errorOf("nope"), "#NAME?");
    assert.equal(errorOf('"a" + 1'), "#VALUE!");
    assert.equal(errorOf("SQRT(-1)"), "#NUM!");
    assert.equal(errorOf("2 +"), "#ERROR!");
    assert.equal(errorOf('"unterminated'), "#ERROR!");
  });

  it("propagates errors through nested calls", () => {
    assert.equal(errorOf("SUM(1, 1/0)"), "#DIV/0!");
  });

  it("keeps a detail message for the UI", () => {
    try {
      evaluate("missing_name + 1");
    } catch (error) {
      assert.equal((error as CalcError).detail, "missing_name");
    }
  });
});

describe("parsing", () => {
  it("collects referenced names", () => {
    const names = collectNames(parse("a + SUM(b, c) * a"));
    assert.deepEqual(names, ["a", "b", "c"]);
  });
});

describe("formatting", () => {
  it("formats decimals and thousands", () => {
    assert.equal(formatValue(1234.5678, { ...DEFAULT_FORMAT, decimals: 2 }), "1234.57");
    assert.equal(formatValue(1234.5678, { ...DEFAULT_FORMAT, decimals: 2, thousands: true }), "1,234.57");
    assert.equal(formatValue(-1234, { ...DEFAULT_FORMAT, thousands: true }), "-1,234");
  });

  it("formats general numbers without noise", () => {
    assert.equal(formatValue(0.1 + 0.2, DEFAULT_FORMAT), "0.3");
    assert.equal(formatValue(3, DEFAULT_FORMAT), "3");
    assert.equal(formatValue(1 / 3, parseFormat({ decimals: null })), "0.333333333333333");
  });

  it("defaults to two places and trims fractional zeros only", () => {
    assert.equal(formatValue(1 / 3, DEFAULT_FORMAT), "0.33");
    assert.equal(formatValue(100.1, parseFormat({ decimals: 4 })), "100.1");
    assert.equal(formatValue(100.001, DEFAULT_FORMAT), "100");
    assert.equal(formatValue(-0.001, DEFAULT_FORMAT), "0");
    assert.equal(formatValue(120, parseFormat({ decimals: 0 })), "120");
  });

  it("formats percent, prefix and suffix", () => {
    assert.equal(formatValue(0.125, { ...DEFAULT_FORMAT, percent: true }), "12.5%");
    assert.equal(formatValue(12, { ...DEFAULT_FORMAT, prefix: "$", decimals: 2 }), "$12");
    assert.equal(formatValue(3, { ...DEFAULT_FORMAT, suffix: " kg" }), "3 kg");
  });

  it("formats dates", () => {
    const serial = dateToSerial(2024, 3, 9);
    assert.equal(formatValue(serial, { ...DEFAULT_FORMAT, date: "yyyy-mm-dd" }), "2024-03-09");
    assert.equal(formatValue(serial, { ...DEFAULT_FORMAT, date: "d mmm yyyy" }), "9 Mar 2024");
    assert.equal(formatValue(serial, { ...DEFAULT_FORMAT, date: "mmmm d, yyyy" }), "March 9, 2024");
  });

  it("passes text through untouched", () => {
    assert.equal(formatValue("n/a", { ...DEFAULT_FORMAT, prefix: "$" }), "n/a");
    assert.equal(formatValue(true, DEFAULT_FORMAT), "TRUE");
  });

  it("sanitises stored formats", () => {
    assert.deepEqual(parseFormat(null), DEFAULT_FORMAT);
    assert.deepEqual(parseFormat({ decimals: 99, thousands: "yes" }), {
      ...DEFAULT_FORMAT,
      decimals: 20,
    });
  });
});

describe("date serials", () => {
  it("round-trips calendar dates", () => {
    const parts = serialToDateParts(dateToSerial(1999, 12, 31));
    assert.deepEqual(parts, { year: 1999, month: 12, day: 31 });
  });

  it("matches the Excel epoch", () => {
    assert.equal(dateToSerial(1970, 1, 1), 25569);
    assert.equal(dateToSerial(1900, 3, 1), 61);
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

    assert.equal(report.results.get("2")?.value, 90);
    assertClose(report.results.get("1")?.value, 108);
    assertClose(report.results.get("3")?.value, 109);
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

    assert.equal(report.results.get("1")?.error?.code, "#CYCLE!");
    assert.equal(report.results.get("2")?.error?.code, "#CYCLE!");
    assert.deepEqual(report.cycleIds.sort(), ["1", "2"]);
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

    assert.deepEqual(report.cycleIds.sort(), ["2", "3"]);
    // The dependent value still cannot be computed, but it is not itself a cycle.
    assert.equal(report.results.get("1")?.error?.code, "#CYCLE!");
  });

  it("reports duplicate names", () => {
    const report = recalculate(
      [
        { id: "1", name: "total", expression: "1" },
        { id: "2", name: "TOTAL", expression: "2" },
      ],
      new Map(),
    );
    assert.ok(report.duplicateNames.includes("TOTAL"));
  });

  it("flags unknown names", () => {
    const report = recalculate([{ id: "1", expression: "ghost * 2" }], new Map());
    assert.equal(report.results.get("1")?.error?.code, "#NAME?");
  });
});

describe("variable names", () => {
  it("accepts sensible names", () => {
    assert.equal(validateName("subtotal"), null);
    assert.equal(validateName("_rate2"), null);
  });

  it("rejects reserved and malformed names", () => {
    assert.notEqual(validateName(""), null);
    assert.notEqual(validateName("2bad"), null);
    assert.notEqual(validateName("has space"), null);
    assert.notEqual(validateName("SUM"), null);
    assert.notEqual(validateName("true"), null);
    assert.notEqual(validateName("dup", ["dup"]), null);
  });
});

describe("renaming", () => {
  it("rewrites references but not functions or strings", () => {
    const result = renameInExpression('rate * 2 + "rate" + SUM(rate, 1)', "rate", "tax");
    assert.equal(result.replacements, 2);
    assert.equal(result.expression, 'tax * 2 + "rate" + SUM(tax, 1)');
  });

  it("is case-insensitive and leaves other names alone", () => {
    const result = renameInExpression("Rate + rate2", "rate", "tax");
    assert.equal(result.expression, "tax + rate2");
  });
});

describe("expression normalisation", () => {
  it("drops a leading equals sign and surrounding space", () => {
    assert.equal(normalizeExpression("= a + 1"), "a + 1");
    assert.equal(normalizeExpression("  =a + 1  "), "a + 1");
    assert.equal(normalizeExpression("a + 1"), "a + 1");
    assert.equal(normalizeExpression("="), "");
  });
});

describe("number-prefixed copy names", () => {
  it("parses a copy as one reference alongside numeric literals", () => {
    assert.equal(evaluate("2__p + 10__P + 2e3 + 2.5", {"2__P": 4, "10__p": 5}), 2011.5);
    assert.equal(validateName("2__unit"), null);
    assert.equal(validateName("10___cost"), null);
    for (const name of ["2unit", "2__3__cost", "2__", "2", "2.5__x", "2e3"]) {
      assert.notEqual(validateName(name), null);
    }
    assert.notEqual(validateName("2__Price", ["2__price"]), null);
  });

  it("renames only exact references outside quoted strings", () => {
    assert.deepEqual(renameInExpression('2__X + 12__x & "2__x"', "2__x", "3__qty"), {
      expression: '3__qty + 12__x & "2__x"', replacements: 1,
    });
  });
});
