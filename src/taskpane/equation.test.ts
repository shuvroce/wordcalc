import { describe, expect, it } from "vitest";
import { asciiMathToExpression, expressionToLatex } from "./equation";

describe("asciiMathToExpression", () => {
  it("keeps ordinary expressions", () => {
    expect(asciiMathToExpression("x^2")).toBe("x^2");
    expect(asciiMathToExpression("sqrt(x+1)")).toBe("sqrt(x+1)");
    expect(asciiMathToExpression("50%")).toBe("50%");
    expect(asciiMathToExpression("1.5e3")).toBe("1.5e3");
  });

  it("rebuilds multi-letter names split by MathLive", () => {
    expect(asciiMathToExpression("(s u b t o t a l)/(m o n t h s)")).toBe(
      "(subtotal)/(months)",
    );
    expect(asciiMathToExpression("R O U N D(s u b t o t a l * 1.2,2)")).toBe(
      "ROUND(subtotal * 1.2,2)",
    );
  });

  it("maps natural symbols back to operators", () => {
    expect(asciiMathToExpression("a\u2260b")).toBe("a<>b");
    expect(asciiMathToExpression("a -: c")).toBe("a / c");
    expect(asciiMathToExpression("2 \u00d7 3")).toBe("2 * 3");
  });

  it("turns subscripts into part of the name", () => {
    expect(asciiMathToExpression("x_(12)")).toBe("x_12");
    expect(asciiMathToExpression("t a x_(r a t e)")).toBe("tax_rate");
  });

  it("adds multiplication implied by layout", () => {
    expect(asciiMathToExpression("(x+1)(x-1)")).toBe("(x+1)*(x-1)");
    expect(asciiMathToExpression("2x")).toBe("2*x");
    expect(asciiMathToExpression("2(x+1)")).toBe("2*(x+1)");
    expect(asciiMathToExpression("(pi)r^2")).toBe("(pi)*r^2");
    expect(asciiMathToExpression("2pi")).toBe("2*pi");
    expect(asciiMathToExpression("a(b+c)")).toBe("a*(b+c)");
  });

  it("keeps Greek-letter names as typed", () => {
    expect(asciiMathToExpression("pi")).toBe("pi");
    expect(asciiMathToExpression("p i")).toBe("pi");
    expect(asciiMathToExpression("mu")).toBe("mu");
    expect(asciiMathToExpression("m u")).toBe("mu");
  });

  it("treats known function names as calls", () => {
    expect(asciiMathToExpression("ROUND(x,2)")).toBe("ROUND(x,2)");
    expect(asciiMathToExpression("CONCAT(a,b)")).toBe("CONCAT(a,b)");
  });

  it("does not rewrite text inside string literals", () => {
    expect(asciiMathToExpression('"2x pi ROUND(a)"')).toBe('"2x pi ROUND(a)"');
  });

  it("maps roots, logs, trigonometry and absolute values", () => {
    expect(asciiMathToExpression("root(3)(x)")).toBe("ROOT(3, x)");
    expect(asciiMathToExpression("|x+1|")).toBe("ABS(x+1)");
    expect(asciiMathToExpression("log _2(x)")).toBe("LOG(x, 2)");
    expect(asciiMathToExpression("ln (x)")).toBe("ln(x)");
    expect(asciiMathToExpression("arcsin (x)")).toBe("ASIN(x)");
    expect(asciiMathToExpression("sin ^(-1)(x)")).toBe("ASIN(x)");
  });

  it("maps sums, integrals and derivatives", () => {
    expect(asciiMathToExpression(" sum  _(i=1)^n i^2")).toBe("SIGMA(i, 1, n, i^2)");
    expect(asciiMathToExpression(" sum  _(i=1)^4i^2")).toBe("SIGMA(i, 1, 4, i^2)");
    expect(asciiMathToExpression(" int  _0^1x^2 d x")).toBe("INTEGRAL(x, 0, 1, x^2)");
    expect(asciiMathToExpression(" int  _0^1(x^2) d x")).toBe("INTEGRAL(x, 0, 1, x^2)");
    expect(asciiMathToExpression("(d)/(d x)(x^2)")).toBe("DERIVATIVE(x, x^2)");
  });
});

describe("expressionToLatex", () => {
  it("renders fractions and powers", () => {
    expect(expressionToLatex("subtotal / months")).toBe(
      "\\frac{\\mathrm{subtotal}}{\\mathrm{months}}",
    );
    expect(expressionToLatex("x ^ 2")).toBe("\\mathrm{x}^{2}");
  });

  it("renders calls and strings", () => {
    expect(expressionToLatex("ROUND(subtotal * 1.2, 2)")).toBe(
      "\\operatorname{ROUND}\\left(\\mathrm{subtotal} \\times 1.2, 2\\right)",
    );
    expect(expressionToLatex('IF(a > 1, "big", "small")')).toBe(
      "\\operatorname{IF}\\left(\\mathrm{a} > 1, \\text{big}, \\text{small}\\right)",
    );
  });

  it("keeps grouping that would otherwise change the result", () => {
    expect(expressionToLatex("(a + b) * c")).toBe(
      "\\left(\\mathrm{a} + \\mathrm{b}\\right) \\times \\mathrm{c}",
    );
    expect(expressionToLatex("a - (b - c)")).toBe(
      "\\mathrm{a} - \\left(\\mathrm{b} - \\mathrm{c}\\right)",
    );
    expect(expressionToLatex("-2 ^ 2")).toBe("\\left(-2\\right)^{2}");
  });

  it("renders percent, concatenation and comparisons", () => {
    expect(expressionToLatex("50%")).toBe("50\\%");
    expect(expressionToLatex("a & b")).toBe(
      "\\operatorname{CONCAT}\\left(\\mathrm{a}, \\mathrm{b}\\right)",
    );
    expect(expressionToLatex("a >= b")).toBe("\\mathrm{a} \\ge \\mathrm{b}");
  });

  it("renders mathematical functions naturally", () => {
    expect(expressionToLatex("SQRT(x)")).toBe("\\sqrt{\\mathrm{x}}");
    expect(expressionToLatex("ROOT(3, x)")).toBe("\\sqrt[3]{\\mathrm{x}}");
    expect(expressionToLatex("ABS(x)")).toBe("\\left|\\mathrm{x}\\right|");
    expect(expressionToLatex("POWER(x, 2)")).toBe("\\mathrm{x}^{2}");
    expect(expressionToLatex("LN(x)")).toBe("\\ln\\left(\\mathrm{x}\\right)");
    expect(expressionToLatex("LOG(x, 2)")).toBe("\\log_{2}\\left(\\mathrm{x}\\right)");
    expect(expressionToLatex("SIN(x)")).toBe("\\sin\\left(\\mathrm{x}\\right)");
    expect(expressionToLatex("ASIN(x)")).toBe("\\arcsin\\left(\\mathrm{x}\\right)");
  });

  it("renders sums, integrals and derivatives naturally", () => {
    expect(expressionToLatex("SIGMA(i, 1, n, i^2)")).toBe(
      "\\sum_{\\mathrm{i}=1}^{\\mathrm{n}}\\left(\\mathrm{i}^{2}\\right)",
    );
    expect(expressionToLatex("INTEGRAL(x, 0, 1, x^2)")).toBe(
      "\\int_{0}^{1}\\left(\\mathrm{x}^{2}\\right)\\,d\\mathrm{x}",
    );
    expect(expressionToLatex("DERIVATIVE(x, x^2)")).toBe(
      "\\frac{d}{d\\mathrm{x}}\\left(\\mathrm{x}^{2}\\right)",
    );
  });

  it("falls back to text for malformed input", () => {
    expect(expressionToLatex("1 +")).toBe("\\text{1 +}");
  });
});
