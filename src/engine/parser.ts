import { CalcError } from "./errors";
import { tokenize, type Token } from "./tokenizer";

export type BinaryOperator =
  | "+"
  | "-"
  | "*"
  | "/"
  | "^"
  | "&"
  | "="
  | "<>"
  | "<"
  | ">"
  | "<="
  | ">=";

export type UnaryOperator = "+" | "-";

export type Node =
  | { kind: "number"; value: number; start: number; end: number }
  | { kind: "string"; value: string; start: number; end: number }
  | { kind: "boolean"; value: boolean; start: number; end: number }
  | { kind: "name"; name: string; start: number; end: number }
  | { kind: "unary"; operator: UnaryOperator; operand: Node; start: number; end: number }
  | { kind: "percent"; operand: Node; start: number; end: number }
  | {
      kind: "binary";
      operator: BinaryOperator;
      left: Node;
      right: Node;
      start: number;
      end: number;
    }
  | { kind: "call"; name: string; args: Node[]; start: number; end: number };

const COMPARISON_OPERATORS = new Set(["=", "<>", "<", ">", "<=", ">="]);

class Parser {
  private readonly tokens: Token[];
  private index = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.index];
  }

  private next(): Token {
    const token = this.tokens[this.index];
    if (token.kind !== "eof") this.index += 1;
    return token;
  }

  private expect(kind: Token["kind"], description: string): Token {
    const token = this.peek();
    if (token.kind !== kind) {
      throw new CalcError("#ERROR!", `Expected ${description} at position ${token.start + 1}`);
    }
    return this.next();
  }

  parse(): Node {
    const node = this.parseComparison();
    const token = this.peek();
    if (token.kind !== "eof") {
      throw new CalcError("#ERROR!", `Unexpected "${token.value}" at position ${token.start + 1}`);
    }
    return node;
  }

  private parseComparison(): Node {
    let left = this.parseConcat();
    while (this.peek().kind === "operator" && COMPARISON_OPERATORS.has(this.peek().value)) {
      const operator = this.next().value as BinaryOperator;
      const right = this.parseConcat();
      left = { kind: "binary", operator, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private parseConcat(): Node {
    let left = this.parseAdditive();
    while (this.peek().kind === "operator" && this.peek().value === "&") {
      this.next();
      const right = this.parseAdditive();
      left = { kind: "binary", operator: "&", left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private parseAdditive(): Node {
    let left = this.parseMultiplicative();
    while (this.peek().kind === "operator" && (this.peek().value === "+" || this.peek().value === "-")) {
      const operator = this.next().value as BinaryOperator;
      const right = this.parseMultiplicative();
      left = { kind: "binary", operator, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private parseMultiplicative(): Node {
    let left = this.parsePower();
    while (this.peek().kind === "operator" && (this.peek().value === "*" || this.peek().value === "/")) {
      const operator = this.next().value as BinaryOperator;
      const right = this.parsePower();
      left = { kind: "binary", operator, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private parsePower(): Node {
    let left = this.parseUnary();
    while (this.peek().kind === "operator" && this.peek().value === "^") {
      this.next();
      const right = this.parseUnary();
      left = { kind: "binary", operator: "^", left, right, start: left.start, end: right.end };
    }
    return left;
  }

  private parseUnary(): Node {
    const token = this.peek();
    if (token.kind === "operator" && (token.value === "-" || token.value === "+")) {
      this.next();
      const operand = this.parseUnary();
      return {
        kind: "unary",
        operator: token.value,
        operand,
        start: token.start,
        end: operand.end,
      };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Node {
    let node = this.parsePrimary();
    while (this.peek().kind === "operator" && this.peek().value === "%") {
      const token = this.next();
      node = { kind: "percent", operand: node, start: node.start, end: token.end };
    }
    return node;
  }

  private parsePrimary(): Node {
    const token = this.peek();

    if (token.kind === "number") {
      this.next();
      return { kind: "number", value: token.number as number, start: token.start, end: token.end };
    }

    if (token.kind === "string") {
      this.next();
      return { kind: "string", value: token.value, start: token.start, end: token.end };
    }

    if (token.kind === "lparen") {
      this.next();
      const inner = this.parseComparison();
      this.expect("rparen", '")"');
      return inner;
    }

    if (token.kind === "identifier") {
      this.next();
      const upper = token.value.toUpperCase();

      if (upper === "TRUE" || upper === "FALSE") {
        return {
          kind: "boolean",
          value: upper === "TRUE",
          start: token.start,
          end: token.end,
        };
      }

      if (this.peek().kind === "lparen") {
        this.next();
        const args: Node[] = [];
        if (this.peek().kind !== "rparen") {
          for (;;) {
            args.push(this.parseComparison());
            if (this.peek().kind === "comma") {
              this.next();
              continue;
            }
            break;
          }
        }
        const close = this.expect("rparen", '")"');
        return {
          kind: "call",
          name: token.value,
          args,
          start: token.start,
          end: close.end,
        };
      }

      return { kind: "name", name: token.value, start: token.start, end: token.end };
    }

    throw new CalcError(
      "#ERROR!",
      token.kind === "eof"
        ? "Unexpected end of formula"
        : `Unexpected "${token.value}" at position ${token.start + 1}`,
    );
  }
}

export function parse(source: string): Node {
  const trimmed = source.trim();
  if (trimmed === "") {
    throw new CalcError("#ERROR!", "Formula is empty");
  }
  return new Parser(tokenize(trimmed)).parse();
}

/** Collects every name referenced by a formula, in first-seen order. */
export function collectNames(node: Node, into: string[] = []): string[] {
  switch (node.kind) {
    case "name":
      if (!into.includes(node.name)) into.push(node.name);
      break;
    case "unary":
    case "percent":
      collectNames(node.operand, into);
      break;
    case "binary":
      collectNames(node.left, into);
      collectNames(node.right, into);
      break;
    case "call":
      for (const arg of node.args) collectNames(arg, into);
      break;
    default:
      break;
  }
  return into;
}

/** Collects every function called by a formula, uppercased. */
export function collectFunctions(node: Node, into: string[] = []): string[] {
  switch (node.kind) {
    case "unary":
    case "percent":
      collectFunctions(node.operand, into);
      break;
    case "binary":
      collectFunctions(node.left, into);
      collectFunctions(node.right, into);
      break;
    case "call":
      into.push(node.name.toUpperCase());
      for (const arg of node.args) collectFunctions(arg, into);
      break;
    default:
      break;
  }
  return into;
}
