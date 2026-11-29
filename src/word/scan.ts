import { DEFAULT_FORMAT, type CalcFormat, type Scalar } from "../engine";
import { getCalcMeta, type Store } from "./store";
import {
  CALC_TAG,
  isCalcTag,
  parseCalcTitle,
  parseVariableTag,
  parseVariableTitle,
  VARIABLE_TAG_PREFIX,
} from "./tags";
import { parseVariableText } from "./values";

export interface VariableField {
  id: number;
  name: string;
  tag: string;
  title: string;
  text: string;
  value: Scalar;
  /** True when the tag was rebuilt from the title rather than found intact. */
  needsTagRepair: boolean;
}

export interface CalcField {
  id: number;
  tag: string;
  title: string;
  text: string;
  expression: string | null;
  name?: string;
  format: CalcFormat;
  /** False when the expression had to be recovered from the title. */
  hasMeta: boolean;
}

export interface ScanResult {
  variables: VariableField[];
  calculations: CalcField[];
  /** Proxies kept for callers that need to write in the same batch. */
  controlsById: Map<number, Word.ContentControl>;
}

/**
 * Reads every content control in the document body and classifies the ones
 * WordCalc owns. Content controls in headers, footers and text boxes are not
 * part of the body collection and are deliberately out of scope.
 */
export async function scanDocument(context: Word.RequestContext): Promise<ScanResult> {
  const collection = context.document.body.contentControls;
  collection.load("items/id,items/tag,items/title,items/text");
  await context.sync();

  const variables: VariableField[] = [];
  const calculations: CalcField[] = [];
  const controlsById = new Map<number, Word.ContentControl>();

  for (const control of collection.items) {
    const tag = control.tag ?? "";
    const title = control.title ?? "";
    // Word may include trailing paragraph marks in a control's text; the values
    // we store never end with a newline, so trim them for stable comparisons.
    const text = (control.text ?? "").replace(/[\r\n\u000b\u000c]+$/g, "");

    const taggedName = parseVariableTag(tag);
    const titledName = parseVariableTitle(title);

    if (taggedName !== null || (tag === "" && titledName !== null)) {
      const name = taggedName ?? titledName ?? "";
      if (name === "") continue;
      controlsById.set(control.id, control);
      variables.push({
        id: control.id,
        name,
        tag,
        title,
        text,
        value: parseVariableText(text),
        needsTagRepair: taggedName === null,
      });
      continue;
    }

    const looksLikeCalc =
      isCalcTag(tag) || (tag === "" && parseCalcTitle(title) !== null);

    if (looksLikeCalc) {
      controlsById.set(control.id, control);
      calculations.push({
        id: control.id,
        tag,
        title,
        text,
        expression: null,
        format: { ...DEFAULT_FORMAT },
        hasMeta: false,
      });
    }
  }

  return { variables, calculations, controlsById };
}

/** Attaches stored metadata (or the title fallback) to scanned calculations. */
export function applyStore(scan: ScanResult, store: Store): ScanResult {
  const calculations = scan.calculations.map((calc) => {
    const meta = getCalcMeta(store, calc.id);
    if (meta) {
      return {
        ...calc,
        expression: meta.expression,
        name: meta.name,
        format: meta.format,
        hasMeta: true,
      };
    }

    const fromTitle = parseCalcTitle(calc.title);
    return {
      ...calc,
      expression: fromTitle,
      format: { ...DEFAULT_FORMAT },
      hasMeta: false,
    };
  });

  return { ...scan, calculations };
}

export function variableNames(scan: ScanResult): string[] {
  return scan.variables.map((variable) => variable.name);
}

export function isWordCalcControl(tag: string): boolean {
  return tag.startsWith(VARIABLE_TAG_PREFIX) || tag === CALC_TAG;
}
