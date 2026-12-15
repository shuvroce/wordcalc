/**
 * Error values understood by the calculation engine.
 *
 * These mirror the codes Excel shows in a cell. They are surfaced verbatim in
 * the document and in the task pane, so the strings must not be translated.
 */
export type ErrorCode =
  | "#NAME?"
  | "#N/A"
  | "#REF!"
  | "#VALUE!"
  | "#DIV/0!"
  | "#NUM!"
  | "#CYCLE!"
  | "#ERROR!";

export class CalcError extends Error {
  readonly code: ErrorCode;
  readonly detail: string | undefined;

  constructor(code: ErrorCode, detail?: string) {
    super(detail ? `${code} ${detail}` : code);
    this.name = "CalcError";
    this.code = code;
    this.detail = detail;
  }

  /** Short form written into the document. */
  get display(): string {
    return this.code;
  }
}

export function isCalcError(value: unknown): value is CalcError {
  return value instanceof CalcError;
}

export function toCalcError(value: unknown): CalcError {
  if (value instanceof CalcError) return value;
  if (value instanceof Error) return new CalcError("#ERROR!", value.message);
  return new CalcError("#ERROR!", String(value));
}
