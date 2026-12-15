import { generalNumber, numbersOnly, toBoolean, toNumber, toText } from "./coerce";
import { dateToSerial, serialToDateParts, todaySerial } from "./dates";
import { CalcError } from "./errors";
import type { Scalar } from "./types";

export interface FunctionInfo {
  name: string;
  minArgs: number;
  maxArgs: number;
  signature: string;
  description: string;
  /** Handled directly by the evaluator so arguments can be evaluated lazily. */
  lazy?: boolean;
  call?: (args: Scalar[]) => Scalar;
}

function roundTo(value: number, digits: number, mode: "half" | "up" | "down"): number {
  if (!Number.isFinite(value)) return value;
  const exponent = Math.max(-300, Math.min(300, Math.trunc(digits)));
  const factor = Math.pow(10, exponent);
  if (!Number.isFinite(factor) || factor === 0) return value;

  // toPrecision removes binary-float noise such as 1.005 * 100 = 100.49999999999999
  const scaled = Number((value * factor).toPrecision(15));
  const sign = scaled < 0 ? -1 : 1;
  const magnitude = Math.abs(scaled);

  let rounded: number;
  if (mode === "half") rounded = Math.round(magnitude);
  else if (mode === "up") rounded = Math.ceil(magnitude);
  else rounded = Math.floor(magnitude);

  const result = (sign * rounded) / factor;
  return Object.is(result, -0) ? 0 : result;
}

function power(base: number, exponent: number): number {
  if (base === 0 && exponent < 0) throw new CalcError("#DIV/0!");
  if (base < 0 && !Number.isInteger(exponent)) throw new CalcError("#NUM!", "negative base with fractional exponent");
  const result = Math.pow(base, exponent);
  if (!Number.isFinite(result)) throw new CalcError("#NUM!");
  return result;
}

function textArg(args: Scalar[], index: number): string {
  return toText(args[index]);
}

const DEFINITIONS: FunctionInfo[] = [
  {
    name: "SUM",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "SUM(number1, [number2], ...)",
    description: "Adds its arguments.",
    call: (args) => args.reduce<number>((total, arg) => total + toNumber(arg, "SUM argument"), 0),
  },
  {
    name: "PRODUCT",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "PRODUCT(number1, [number2], ...)",
    description: "Multiplies its arguments.",
    call: (args) => args.reduce<number>((total, arg) => total * toNumber(arg, "PRODUCT argument"), 1),
  },
  {
    name: "AVERAGE",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "AVERAGE(number1, [number2], ...)",
    description: "Returns the arithmetic mean of its arguments.",
    call: (args) => {
      const values = args.map((arg) => toNumber(arg, "AVERAGE argument"));
      return values.reduce((a, b) => a + b, 0) / values.length;
    },
  },
  {
    name: "MIN",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "MIN(number1, [number2], ...)",
    description: "Returns the smallest number.",
    call: (args) => {
      const values = args.map((arg) => toNumber(arg, "MIN argument"));
      return Math.min(...values);
    },
  },
  {
    name: "MAX",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "MAX(number1, [number2], ...)",
    description: "Returns the largest number.",
    call: (args) => {
      const values = args.map((arg) => toNumber(arg, "MAX argument"));
      return Math.max(...values);
    },
  },
  {
    name: "COUNT",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "COUNT(value1, [value2], ...)",
    description: "Counts arguments that are numbers.",
    call: (args) => numbersOnly(args).length,
  },
  {
    name: "ROUND",
    minArgs: 1,
    maxArgs: 2,
    signature: "ROUND(number, [digits])",
    description: "Rounds half away from zero.",
    call: (args) =>
      roundTo(toNumber(args[0]), args.length > 1 ? toNumber(args[1]) : 0, "half"),
  },
  {
    name: "ROUNDUP",
    minArgs: 1,
    maxArgs: 2,
    signature: "ROUNDUP(number, [digits])",
    description: "Rounds away from zero.",
    call: (args) =>
      roundTo(toNumber(args[0]), args.length > 1 ? toNumber(args[1]) : 0, "up"),
  },
  {
    name: "ROUNDDOWN",
    minArgs: 1,
    maxArgs: 2,
    signature: "ROUNDDOWN(number, [digits])",
    description: "Rounds toward zero.",
    call: (args) =>
      roundTo(toNumber(args[0]), args.length > 1 ? toNumber(args[1]) : 0, "down"),
  },
  {
    name: "INT",
    minArgs: 1,
    maxArgs: 1,
    signature: "INT(number)",
    description: "Rounds down to the nearest integer.",
    call: (args) => Math.floor(toNumber(args[0])),
  },
  {
    name: "MOD",
    minArgs: 2,
    maxArgs: 2,
    signature: "MOD(number, divisor)",
    description: "Returns the remainder; the sign follows the divisor.",
    call: (args) => {
      const divisor = toNumber(args[1]);
      if (divisor === 0) throw new CalcError("#DIV/0!");
      const value = toNumber(args[0]);
      return value - divisor * Math.floor(value / divisor);
    },
  },
  {
    name: "ABS",
    minArgs: 1,
    maxArgs: 1,
    signature: "ABS(number)",
    description: "Returns the absolute value.",
    call: (args) => Math.abs(toNumber(args[0])),
  },
  {
    name: "SQRT",
    minArgs: 1,
    maxArgs: 1,
    signature: "SQRT(number)",
    description: "Returns the positive square root.",
    call: (args) => {
      const value = toNumber(args[0]);
      if (value < 0) throw new CalcError("#NUM!");
      return Math.sqrt(value);
    },
  },
  {
    name: "POWER",
    minArgs: 2,
    maxArgs: 2,
    signature: "POWER(base, exponent)",
    description: "Raises a number to a power.",
    call: (args) => power(toNumber(args[0]), toNumber(args[1])),
  },
  {
    name: "ROOT",
    minArgs: 2,
    maxArgs: 2,
    signature: "ROOT(index, number)",
    description: "Returns the nth root of a number.",
    call: (args) => {
      const index = toNumber(args[0]);
      const value = toNumber(args[1]);
      if (index <= 0) throw new CalcError("#NUM!", "root index must be positive");
      if (value < 0) {
        if (!Number.isInteger(index) || index % 2 === 0) throw new CalcError("#NUM!");
        return -Math.pow(-value, 1 / index);
      }
      const result = Math.pow(value, 1 / index);
      if (!Number.isFinite(result)) throw new CalcError("#NUM!");
      return result;
    },
  },
  {
    name: "EXP",
    minArgs: 1,
    maxArgs: 1,
    signature: "EXP(number)",
    description: "Returns e raised to the given power.",
    call: (args) => {
      const result = Math.exp(toNumber(args[0]));
      if (!Number.isFinite(result)) throw new CalcError("#NUM!");
      return result;
    },
  },
  {
    name: "LN",
    minArgs: 1,
    maxArgs: 1,
    signature: "LN(number)",
    description: "Returns the natural logarithm.",
    call: (args) => {
      const value = toNumber(args[0]);
      if (value <= 0) throw new CalcError("#NUM!");
      return Math.log(value);
    },
  },
  {
    name: "LOG",
    minArgs: 1,
    maxArgs: 2,
    signature: "LOG(number, [base])",
    description: "Returns the logarithm; base 10 when omitted.",
    call: (args) => {
      const value = toNumber(args[0]);
      if (value <= 0) throw new CalcError("#NUM!");
      const base = args.length > 1 ? toNumber(args[1]) : 10;
      if (base <= 0) throw new CalcError("#NUM!");
      if (base === 1) throw new CalcError("#DIV/0!");
      return Math.log(value) / Math.log(base);
    },
  },
  {
    name: "SIN",
    minArgs: 1,
    maxArgs: 1,
    signature: "SIN(number)",
    description: "Returns the sine of an angle in radians.",
    call: (args) => Math.sin(toNumber(args[0])),
  },
  {
    name: "COS",
    minArgs: 1,
    maxArgs: 1,
    signature: "COS(number)",
    description: "Returns the cosine of an angle in radians.",
    call: (args) => Math.cos(toNumber(args[0])),
  },
  {
    name: "TAN",
    minArgs: 1,
    maxArgs: 1,
    signature: "TAN(number)",
    description: "Returns the tangent of an angle in radians.",
    call: (args) => Math.tan(toNumber(args[0])),
  },
  {
    name: "ASIN",
    minArgs: 1,
    maxArgs: 1,
    signature: "ASIN(number)",
    description: "Returns the inverse sine in radians.",
    call: (args) => {
      const value = toNumber(args[0]);
      if (value < -1 || value > 1) throw new CalcError("#NUM!");
      return Math.asin(value);
    },
  },
  {
    name: "ACOS",
    minArgs: 1,
    maxArgs: 1,
    signature: "ACOS(number)",
    description: "Returns the inverse cosine in radians.",
    call: (args) => {
      const value = toNumber(args[0]);
      if (value < -1 || value > 1) throw new CalcError("#NUM!");
      return Math.acos(value);
    },
  },
  {
    name: "ATAN",
    minArgs: 1,
    maxArgs: 1,
    signature: "ATAN(number)",
    description: "Returns the inverse tangent in radians.",
    call: (args) => Math.atan(toNumber(args[0])),
  },
  {
    name: "SIGMA",
    minArgs: 4,
    maxArgs: 4,
    signature: "SIGMA(variable, start, end, expression)",
    description: "Adds an expression as a variable runs over a range.",
    lazy: true,
  },
  {
    name: "INTEGRAL",
    minArgs: 4,
    maxArgs: 4,
    signature: "INTEGRAL(variable, lower, upper, expression)",
    description: "Approximates a definite integral numerically.",
    lazy: true,
  },
  {
    name: "DERIVATIVE",
    minArgs: 2,
    maxArgs: 2,
    signature: "DERIVATIVE(variable, expression)",
    description: "Approximates the derivative at the variable's current value.",
    lazy: true,
  },
  {
    name: "IF",
    minArgs: 2,
    maxArgs: 3,
    signature: "IF(test, then, [otherwise])",
    description: "Returns one value or another depending on a condition.",
    lazy: true,
  },
  {
    name: "IFS",
    minArgs: 2,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "IFS(test1, value1, [test2, value2], ...)",
    description: "Returns the first value whose test is TRUE. Use TRUE as the last test for a default.",
    lazy: true,
  },
  {
    name: "AND",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "AND(logical1, [logical2], ...)",
    description: "TRUE when every argument is TRUE.",
    call: (args) => args.every((arg, index) => toBoolean(arg, `AND argument ${index + 1}`)),
  },
  {
    name: "OR",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "OR(logical1, [logical2], ...)",
    description: "TRUE when any argument is TRUE.",
    call: (args) => args.some((arg, index) => toBoolean(arg, `OR argument ${index + 1}`)),
  },
  {
    name: "NOT",
    minArgs: 1,
    maxArgs: 1,
    signature: "NOT(logical)",
    description: "Reverses TRUE and FALSE.",
    call: (args) => !toBoolean(args[0]),
  },
  {
    name: "IFERROR",
    minArgs: 2,
    maxArgs: 2,
    signature: "IFERROR(value, fallback)",
    description: "Returns the fallback when the value is an error.",
    lazy: true,
  },
  {
    name: "CONCAT",
    minArgs: 1,
    maxArgs: Number.POSITIVE_INFINITY,
    signature: "CONCAT(text1, [text2], ...)",
    description: "Joins values into one piece of text.",
    call: (args) => args.map((arg) => toText(arg)).join(""),
  },
  {
    name: "LEFT",
    minArgs: 1,
    maxArgs: 2,
    signature: "LEFT(text, [characters])",
    description: "Returns the first characters of a text.",
    call: (args) => {
      const text = textArg(args, 0);
      const count = args.length > 1 ? toNumber(args[1]) : 1;
      if (count < 0) throw new CalcError("#VALUE!");
      return text.slice(0, Math.trunc(count));
    },
  },
  {
    name: "RIGHT",
    minArgs: 1,
    maxArgs: 2,
    signature: "RIGHT(text, [characters])",
    description: "Returns the last characters of a text.",
    call: (args) => {
      const text = textArg(args, 0);
      const count = args.length > 1 ? toNumber(args[1]) : 1;
      if (count < 0) throw new CalcError("#VALUE!");
      const n = Math.trunc(count);
      return n === 0 ? "" : text.slice(-n);
    },
  },
  {
    name: "MID",
    minArgs: 3,
    maxArgs: 3,
    signature: "MID(text, start, characters)",
    description: "Returns characters from the middle of a text.",
    call: (args) => {
      const text = textArg(args, 0);
      const start = toNumber(args[1]);
      const count = toNumber(args[2]);
      if (start < 1 || count < 0) throw new CalcError("#VALUE!");
      return text.slice(Math.trunc(start) - 1, Math.trunc(start) - 1 + Math.trunc(count));
    },
  },
  {
    name: "LEN",
    minArgs: 1,
    maxArgs: 1,
    signature: "LEN(text)",
    description: "Returns the number of characters.",
    call: (args) => textArg(args, 0).length,
  },
  {
    name: "UPPER",
    minArgs: 1,
    maxArgs: 1,
    signature: "UPPER(text)",
    description: "Converts text to upper case.",
    call: (args) => textArg(args, 0).toUpperCase(),
  },
  {
    name: "LOWER",
    minArgs: 1,
    maxArgs: 1,
    signature: "LOWER(text)",
    description: "Converts text to lower case.",
    call: (args) => textArg(args, 0).toLowerCase(),
  },
  {
    name: "TRIM",
    minArgs: 1,
    maxArgs: 1,
    signature: "TRIM(text)",
    description: "Removes leading, trailing and repeated spaces.",
    call: (args) => textArg(args, 0).replace(/ +/g, " ").trim(),
  },
  {
    name: "TODAY",
    minArgs: 0,
    maxArgs: 0,
    signature: "TODAY()",
    description: "Today's date as a date serial number.",
    call: () => todaySerial(),
  },
  {
    name: "DATE",
    minArgs: 3,
    maxArgs: 3,
    signature: "DATE(year, month, day)",
    description: "Builds a date serial number.",
    call: (args) => {
      let year = Math.trunc(toNumber(args[0]));
      const month = Math.trunc(toNumber(args[1]));
      const day = Math.trunc(toNumber(args[2]));
      if (year < 0 || year > 9999) throw new CalcError("#NUM!");
      if (year < 1900) year += 1900;
      return dateToSerial(year, month, day);
    },
  },
  {
    name: "YEAR",
    minArgs: 1,
    maxArgs: 1,
    signature: "YEAR(date)",
    description: "Returns the year of a date serial number.",
    call: (args) => serialToDateParts(requireSerial(toNumber(args[0]))).year,
  },
  {
    name: "MONTH",
    minArgs: 1,
    maxArgs: 1,
    signature: "MONTH(date)",
    description: "Returns the month (1-12) of a date serial number.",
    call: (args) => serialToDateParts(requireSerial(toNumber(args[0]))).month,
  },
  {
    name: "DAY",
    minArgs: 1,
    maxArgs: 1,
    signature: "DAY(date)",
    description: "Returns the day of the month of a date serial number.",
    call: (args) => serialToDateParts(requireSerial(toNumber(args[0]))).day,
  },
  {
    name: "PI",
    minArgs: 0,
    maxArgs: 0,
    signature: "PI()",
    description: "Returns the constant pi.",
    call: () => Math.PI,
  },
  {
    name: "TEXT",
    minArgs: 1,
    maxArgs: 2,
    signature: "TEXT(value, [decimals])",
    description: "Formats a number as text.",
    call: (args) => {
      const value = toNumber(args[0]);
      const decimals = args.length > 1 ? Math.trunc(toNumber(args[1])) : 0;
      return value.toFixed(Math.max(0, Math.min(20, decimals)));
    },
  },
];

function requireSerial(value: number): number {
  if (value < 0) throw new CalcError("#NUM!");
  return value;
}

export const FUNCTIONS: Record<string, FunctionInfo> = Object.fromEntries(
  DEFINITIONS.map((definition) => [definition.name, definition]),
);

export const FUNCTION_NAMES: string[] = DEFINITIONS.map((definition) => definition.name);

export function getFunction(name: string): FunctionInfo | undefined {
  return FUNCTIONS[name.toUpperCase()];
}

export function callFunction(name: string, args: Scalar[]): Scalar {
  const info = getFunction(name);
  if (!info) throw new CalcError("#NAME?", `Unknown function ${name.toUpperCase()}`);
  if (!info.call) throw new CalcError("#ERROR!", `${info.name} is handled by the evaluator`);
  if (args.length < info.minArgs || args.length > info.maxArgs) {
    throw new CalcError("#VALUE!", `${info.name} expects ${info.signature}`);
  }
  return info.call(args);
}

export { generalNumber };
