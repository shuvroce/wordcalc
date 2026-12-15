import { toBoolean, toNumber, toText } from "./coerce";
import { CalcError, toCalcError } from "./errors";
import { callFunction } from "./functions";
import { parse, type BinaryOperator, type Node } from "./parser";
import type { Scalar } from "./types";

export interface EvalContext {
  /** Looks up a variable or a named calculation. Throws `#NAME?` when absent. */
  resolve: (name: string) => Scalar;
  /** Overridable clock, used by tests and by `TODAY()`. */
  now?: Date;
}

function typeRank(value: Scalar): number {
  if (typeof value === "number") return 0;
  if (typeof value === "string") return 1;
  return 2;
}

/**
 * Excel's comparison rules: numbers sort before text, text before booleans,
 * and text compares case-insensitively.
 */
export function compareValues(left: Scalar, right: Scalar): number {
  if (typeof left !== typeof right) return typeRank(left) - typeRank(right);
  if (typeof left === "string" && typeof right === "string") {
    const a = left.toLowerCase();
    const b = right.toLowerCase();
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof left === "boolean" && typeof right === "boolean") {
    return (left ? 1 : 0) - (right ? 1 : 0);
  }
  return (left as number) - (right as number);
}

function bindVariable(context: EvalContext, variable: string, value: Scalar): EvalContext {
  const target = variable.toUpperCase();
  return {
    ...context,
    resolve: (name) => (name.toUpperCase() === target ? value : context.resolve(name)),
  };
}

function requireVariable(node: Node, functionName: string): string {
  if (node.kind !== "name") {
    throw new CalcError("#VALUE!", `${functionName} needs a variable name first`);
  }
  return node.name;
}

function applyBinary(operator: BinaryOperator, left: Scalar, right: Scalar): Scalar {
  switch (operator) {
    case "+":
      return toNumber(left, "left operand") + toNumber(right, "right operand");
    case "-":
      return toNumber(left, "left operand") - toNumber(right, "right operand");
    case "*":
      return toNumber(left, "left operand") * toNumber(right, "right operand");
    case "/": {
      const divisor = toNumber(right, "divisor");
      if (divisor === 0) throw new CalcError("#DIV/0!");
      return toNumber(left, "dividend") / divisor;
    }
    case "^": {
      const base = toNumber(left, "base");
      const exponent = toNumber(right, "exponent");
      if (base === 0 && exponent < 0) throw new CalcError("#DIV/0!");
      if (base < 0 && !Number.isInteger(exponent)) throw new CalcError("#NUM!");
      const result = Math.pow(base, exponent);
      if (!Number.isFinite(result)) throw new CalcError("#NUM!");
      return result;
    }
    case "&":
      return toText(left) + toText(right);
    case "=":
      return compareValues(left, right) === 0;
    case "<>":
      return compareValues(left, right) !== 0;
    case "<":
      return compareValues(left, right) < 0;
    case ">":
      return compareValues(left, right) > 0;
    case "<=":
      return compareValues(left, right) <= 0;
    case ">=":
      return compareValues(left, right) >= 0;
    default:
      throw new CalcError("#ERROR!", `Unsupported operator ${operator}`);
  }
}

export function evaluate(node: Node, context: EvalContext): Scalar {
  switch (node.kind) {
    case "number":
    case "string":
    case "boolean":
      return node.value;

    case "name": {
      const value = context.resolve(node.name);
      if (value === undefined || value === null) {
        throw new CalcError("#NAME?", node.name);
      }
      return value;
    }

    case "unary": {
      const value = toNumber(evaluate(node.operand, context));
      return node.operator === "-" ? -value : value;
    }

    case "percent":
      return toNumber(evaluate(node.operand, context)) / 100;

    case "binary":
      return applyBinary(node.operator, evaluate(node.left, context), evaluate(node.right, context));

    case "call":
      return evaluateCall(node, context);

    default:
      throw new CalcError("#ERROR!", "Unsupported expression");
  }
}

function evaluateCall(node: Extract<Node, { kind: "call" }>, context: EvalContext): Scalar {
  const name = node.name.toUpperCase();

  // IF, IFS and IFERROR must not evaluate the branch they do not take, otherwise an
  // error in the unused branch would leak into the result.
  if (name === "IF") {
    if (node.args.length < 2 || node.args.length > 3) {
      throw new CalcError("#VALUE!", "IF expects IF(test, then, [otherwise])");
    }
    const condition = toBoolean(evaluate(node.args[0], context), "IF condition");
    if (condition) return evaluate(node.args[1], context);
    return node.args.length === 3 ? evaluate(node.args[2], context) : false;
  }

  if (name === "IFS") {
    if (!node.args.length || node.args.length % 2 !== 0) {
      throw new CalcError("#VALUE!", "IFS expects pairs of tests and values");
    }
    for (let i = 0; i < node.args.length; i += 2) {
      if (toBoolean(evaluate(node.args[i], context), "IFS condition")) {
        return evaluate(node.args[i + 1], context);
      }
    }
    throw new CalcError("#N/A", "No IFS condition was true");
  }

  if (name === "IFERROR") {
    if (node.args.length !== 2) {
      throw new CalcError("#VALUE!", "IFERROR expects IFERROR(value, fallback)");
    }
    try {
      return evaluate(node.args[0], context);
    } catch (error) {
      if (error instanceof CalcError) return evaluate(node.args[1], context);
      throw toCalcError(error);
    }
  }

  if (name === "SIGMA") {
    if (node.args.length !== 4) {
      throw new CalcError("#VALUE!", "SIGMA expects SIGMA(variable, start, end, expression)");
    }
    const variable = requireVariable(node.args[0], "SIGMA");
    const start = Math.trunc(toNumber(evaluate(node.args[1], context), "SIGMA start"));
    const end = Math.trunc(toNumber(evaluate(node.args[2], context), "SIGMA end"));
    if (end >= start && end - start > 100000) {
      throw new CalcError("#NUM!", "SIGMA range is too large");
    }
    let total = 0;
    for (let index = start; index <= end; index += 1) {
      total += toNumber(evaluate(node.args[3], bindVariable(context, variable, index)));
    }
    if (!Number.isFinite(total)) throw new CalcError("#NUM!");
    return total;
  }

  if (name === "INTEGRAL") {
    if (node.args.length !== 4) {
      throw new CalcError(
        "#VALUE!",
        "INTEGRAL expects INTEGRAL(variable, lower, upper, expression)",
      );
    }
    const variable = requireVariable(node.args[0], "INTEGRAL");
    const lower = toNumber(evaluate(node.args[1], context), "INTEGRAL lower");
    const upper = toNumber(evaluate(node.args[2], context), "INTEGRAL upper");
    if (lower === upper) return 0;
    const direction = upper < lower ? -1 : 1;
    const from = Math.min(lower, upper);
    const to = Math.max(lower, upper);
    const steps = 1000;
    const step = (to - from) / steps;
    const integrand = (value: number) =>
      toNumber(evaluate(node.args[3], bindVariable(context, variable, value)));
    let total = integrand(from) + integrand(to);
    for (let index = 1; index < steps; index += 1) {
      total += integrand(from + index * step) * (index % 2 === 0 ? 2 : 4);
    }
    const result = direction * (step / 3) * total;
    if (!Number.isFinite(result)) throw new CalcError("#NUM!");
    return result;
  }

  if (name === "DERIVATIVE") {
    if (node.args.length !== 2) {
      throw new CalcError("#VALUE!", "DERIVATIVE expects DERIVATIVE(variable, expression)");
    }
    const variable = requireVariable(node.args[0], "DERIVATIVE");
    const current = toNumber(context.resolve(variable), "DERIVATIVE point");
    const step = Math.cbrt(Number.EPSILON) * Math.max(1, Math.abs(current));
    const sample = (value: number) =>
      toNumber(evaluate(node.args[1], bindVariable(context, variable, value)));
    const result =
      (sample(current - 2 * step) -
        8 * sample(current - step) +
        8 * sample(current + step) -
        sample(current + 2 * step)) /
      (12 * step);
    if (!Number.isFinite(result)) throw new CalcError("#NUM!");
    return result;
  }

  const args = node.args.map((arg) => evaluate(arg, context));
  return callFunction(name, args);
}

/** Parses and evaluates a single formula. */
export function evaluateFormula(source: string, context: EvalContext): Scalar {
  return evaluate(parse(source), context);
}
