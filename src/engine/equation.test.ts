import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { asciiMathToExpression } from "./equation";

describe("asciiMathToExpression", () => {
  it("keeps ordinary expressions", () => {
    assert.equal(asciiMathToExpression("x^2"), "x^2");
    assert.equal(asciiMathToExpression("sqrt(x+1)"), "sqrt(x+1)");
    assert.equal(asciiMathToExpression("50%"), "50%");
    assert.equal(asciiMathToExpression("1.5e3"), "1.5e3");
  });

  it("rebuilds multi-letter names split into individual letters", () => {
    assert.equal(asciiMathToExpression("(s u b t o t a l)/(m o n t h s)"),
      "(subtotal)/(months)",
    );
    assert.equal(asciiMathToExpression("R O U N D(s u b t o t a l * 1.2,2)"),
      "ROUND(subtotal * 1.2,2)",
    );
  });

  it("maps natural symbols back to operators", () => {
    assert.equal(asciiMathToExpression("a\u2260b"), "a<>b");
    assert.equal(asciiMathToExpression("a -: c"), "a / c");
    assert.equal(asciiMathToExpression("2 \u00d7 3"), "2 * 3");
  });

  it("turns subscripts into part of the name", () => {
    assert.equal(asciiMathToExpression("x_(12)"), "x_12");
    assert.equal(asciiMathToExpression("t a x_(r a t e)"), "tax_rate");
  });

  it("adds multiplication implied by layout", () => {
    assert.equal(asciiMathToExpression("(x+1)(x-1)"), "(x+1)*(x-1)");
    assert.equal(asciiMathToExpression("2x"), "2*x");
    assert.equal(asciiMathToExpression("2__a2b(x) + 2x + 2e3"), "2__a2b*(x) + 2*x + 2e3");
    assert.equal(asciiMathToExpression("2(x+1)"), "2*(x+1)");
    assert.equal(asciiMathToExpression("(pi)r^2"), "(pi)*r^2");
    assert.equal(asciiMathToExpression("2pi"), "2*pi");
    assert.equal(asciiMathToExpression("a(b+c)"), "a*(b+c)");
  });

  it("keeps Greek-letter names as typed", () => {
    assert.equal(asciiMathToExpression("pi"), "pi");
    assert.equal(asciiMathToExpression("p i"), "pi");
    assert.equal(asciiMathToExpression("mu"), "mu");
    assert.equal(asciiMathToExpression("m u"), "mu");
  });

  it("treats known function names as calls", () => {
    assert.equal(asciiMathToExpression("ROUND(x,2)"), "ROUND(x,2)");
    assert.equal(asciiMathToExpression("CONCAT(a,b)"), "CONCAT(a,b)");
  });

  it("does not rewrite text inside string literals", () => {
    assert.equal(asciiMathToExpression('"2x pi ROUND(a)"'), '"2x pi ROUND(a)"');
  });

  it("maps roots, logs, trigonometry and absolute values", () => {
    assert.equal(asciiMathToExpression("root(3)(x)"), "ROOT(3, x)");
    assert.equal(asciiMathToExpression("|x+1|"), "ABS(x+1)");
    assert.equal(asciiMathToExpression("log _2(x)"), "LOG(x, 2)");
    assert.equal(asciiMathToExpression("ln (x)"), "ln(x)");
    assert.equal(asciiMathToExpression("arcsin (x)"), "ASIN(x)");
    assert.equal(asciiMathToExpression("sin ^(-1)(x)"), "ASIN(x)");
  });

  it("maps sums, integrals and derivatives", () => {
    assert.equal(asciiMathToExpression(" sum  _(i=1)^n i^2"), "SIGMA(i, 1, n, i^2)");
    assert.equal(asciiMathToExpression(" sum  _(i=1)^4i^2"), "SIGMA(i, 1, 4, i^2)");
    assert.equal(asciiMathToExpression(" int  _0^1x^2 d x"), "INTEGRAL(x, 0, 1, x^2)");
    assert.equal(asciiMathToExpression(" int  _0^1(x^2) d x"), "INTEGRAL(x, 0, 1, x^2)");
    assert.equal(asciiMathToExpression("(d)/(d x)(x^2)"), "DERIVATIVE(x, x^2)");
  });
});
