import type { CalcFormat } from "../engine";
import { computeState, findOrphanedMeta, type DocumentState } from "./compute";
import { planDuplicateNames, type NameChange } from "./dedupe";
import { applyStore, scanDocument } from "./scan";
import {
  readStore,
  removeCalcMeta,
  setCalcMeta,
  writeStore,
  type CalcMeta,
  type Store,
} from "./store";
import {
  calcTitle,
  CALC_TAG,
  parseVariableTag,
  parseVariableTitle,
  normalizeExpression,
  renameInExpression,
  VARIABLE_TAG,
  variableTag,
  variableTitle,
} from "./tags";

export interface RecalcResult extends DocumentState {
  updated: number;
  adopted: number;
}

export interface RepairSummary {
  repairedTags: number;
  adoptedFormulas: number;
  removedMetadata: number;
}

const VARIABLE_ACCENT = "#2B579A";
const CALCULATION_ACCENT = "#2E7D32";
const VARIABLE_HIGHLIGHT = "Turquoise";
const CALCULATION_HIGHLIGHT = "Lime";

let fieldsReset = false;

function applyFieldHighlight(scan: ReturnType<typeof applyStore>, enabled: boolean): number {
  let changed = 0;

  for (const variable of scan.variables) {
    const control = scan.controlsById.get(variable.id);
    if (!control) continue;
    try {
      control.tag = VARIABLE_TAG;
      control.title = variableTitle(variable.name);
      control.appearance = Word.ContentControlAppearance.boundingBox;
      control.color = VARIABLE_ACCENT;
      control.font.highlightColor = enabled
        ? VARIABLE_HIGHLIGHT
        : (null as unknown as string);
      changed += 1;
    } catch {
      // Styling is a visual nicety; never block the actual document action.
    }
  }

  for (const calc of scan.calculations) {
    const control = scan.controlsById.get(calc.id);
    if (!control) continue;
    const locked = control.cannotEdit;
    try {
      if (locked) control.cannotEdit = false;
      control.tag = CALC_TAG;
      control.appearance = Word.ContentControlAppearance.boundingBox;
      control.color = CALCULATION_ACCENT;
      control.font.highlightColor = enabled
        ? CALCULATION_HIGHLIGHT
        : (null as unknown as string);
      changed += 1;
    } catch {
      // Styling is a visual nicety; never block the actual document action.
    } finally {
      if (locked) control.cannotEdit = true;
    }
  }

  return changed;
}

/** Removes the old automatic tags/highlights the first time the pane opens. */
function resetFields(scan: ReturnType<typeof applyStore>): void {
  if (fieldsReset) return;
  fieldsReset = true;
  applyFieldHighlight(scan, false);
}

export async function setFieldHighlight(enabled: boolean): Promise<{ highlighted: number }> {
  return Word.run(async (context) => {
    const scan = await scanDocument(context);
    const highlighted = applyFieldHighlight(scan, enabled);
    await context.sync();
    return { highlighted };
  });
}

/** Writes the names chosen for pasted/duplicated fields back into the document. */
function applyNameChanges(
  scan: ReturnType<typeof applyStore>,
  store: Store,
  changes: readonly NameChange[],
): number {
  const calculations = new Map(scan.calculations.map((calc) => [calc.id, calc]));
  let changed = 0;

  for (const change of changes) {
    const control = scan.controlsById.get(change.id);
    if (change.kind === "variable") {
      if (control) {
        control.tag = VARIABLE_TAG;
        control.title = variableTitle(change.newName);
      }
      changed += 1;
      continue;
    }

    const calc = calculations.get(change.id);
    if (!calc?.expression) continue;
    if (control) {
      control.tag = CALC_TAG;
      control.title = calcTitle(calc.expression);
    }
    setCalcMeta(store, change.id, {
      expression: calc.expression,
      format: calc.format,
      name: change.newName,
    });
    changed += 1;
  }

  return changed;
}

/** Writes text into a control; empty results clear it instead of inserting "". */
function writeText(control: Word.ContentControl, text: string): void {
  if (text === "") control.clear();
  else control.insertText(text, Word.InsertLocation.replace);
}

/**
 * Calculation controls are locked with `cannotEdit`, and Word refuses to write
 * into a locked content control (GeneralException / 0x80004005). Unlock it for
 * the queued write, then lock it again. Callers sync afterwards.
 */
function writeCalculationText(control: Word.ContentControl, text: string): void {
  control.cannotEdit = false;
  writeText(control, text);
  control.cannotEdit = true;
}

/**
 * Content controls inserted into headers, footers or text boxes are not part of
 * the document body collection, so WordCalc would never see them again. Detect
 * that case, remove the stray control, and explain it.
 */
async function assertInBody(
  context: Word.RequestContext,
  control: Word.ContentControl,
): Promise<void> {
  const check = context.document.body.contentControls.getByIdOrNullObject(control.id);
  check.load("id");
  await context.sync();
  if (!check.isNullObject) return;

  control.delete(false);
  await context.sync();
  throw new Error(
    "WordCalc fields can only be placed in the document body — not in headers, footers or text boxes.",
  );
}

/**
 * Returns a collapsed range at the cursor. When text is selected, the field is
 * inserted after it instead of wrapping (and then clearing) the selection.
 */
async function caretRange(context: Word.RequestContext): Promise<Word.Range> {
  const selection = context.document.getSelection();
  selection.load("text");
  await context.sync();
  return selection.text === "" ? selection : selection.getRange(Word.RangeLocation.end);
}

async function requireControl(
  context: Word.RequestContext,
  id: number,
): Promise<Word.ContentControl> {
  const control = context.document.body.contentControls.getByIdOrNullObject(id);
  control.load("id");
  await context.sync();
  if (control.isNullObject) {
    throw new Error("That field is no longer in the document body.");
  }
  return control;
}

export async function getDocumentState(): Promise<DocumentState> {
  return Word.run(async (context) => {
    const store = await readStore(context);
    const scan = applyStore(await scanDocument(context), store);
    const renamed = applyNameChanges(scan, store, planDuplicateNames(scan));
    const state = computeState(scan).state;
    if (renamed > 0) {
      writeStore(context, store);
      await context.sync();
    }
    return state;
  });
}

/**
 * Re-evaluates everything and writes changed values back into the document.
 * This is the single "update" entry point used by the ribbon and the pane.
 */
export async function recalculateDocument(): Promise<RecalcResult> {
  return Word.run(async (context) => {
    const store = await readStore(context);
    const scan = applyStore(await scanDocument(context), store);
    const renamed = applyNameChanges(scan, store, planDuplicateNames(scan));
    const computed = computeState(scan);
    resetFields(scan);

    let adopted = 0;
    for (const calc of scan.calculations) {
      if (!calc.hasMeta && calc.expression) {
        const meta: CalcMeta = {
          expression: calc.expression,
          format: calc.format,
        };
        if (calc.name) meta.name = calc.name;
        setCalcMeta(store, calc.id, meta);
        if (calc.tag !== CALC_TAG) {
          const control = scan.controlsById.get(calc.id);
          if (control) control.tag = CALC_TAG;
        }
        adopted += 1;
      }
    }

    let updated = 0;
    for (const calc of computed.state.calculations) {
      if (calc.display === calc.text) continue;
      const control = scan.controlsById.get(calc.id);
      if (!control) continue;
      writeCalculationText(control, calc.display);
      updated += 1;
    }

    if (adopted > 0 || renamed > 0) writeStore(context, store);
    await context.sync();

    return { ...computed.state, updated, adopted };
  });
}

export async function insertVariable(name: string, value: string): Promise<number> {
  return Word.run(async (context) => {
    const control = (await caretRange(context)).insertContentControl();
    control.tag = variableTag();
    control.title = variableTitle(name);
    control.cannotEdit = false;
    writeText(control, value);
    await context.sync();
    await assertInBody(context, control);
    return control.id;
  });
}

export async function insertCalculation(input: {
  expression: string;
  name?: string;
  format: CalcFormat;
}): Promise<number> {
  return Word.run(async (context) => {
    const expression = normalizeExpression(input.expression);
    const control = (await caretRange(context)).insertContentControl();
    control.tag = CALC_TAG;
    control.title = calcTitle(expression);
    writeCalculationText(control, "");
    await context.sync();
    await assertInBody(context, control);

    const store = await readStore(context);
    const meta: CalcMeta = { expression, format: input.format };
    if (input.name) meta.name = input.name;
    setCalcMeta(store, control.id, meta);
    writeStore(context, store);
    await context.sync();

    return control.id;
  });
}

export async function updateCalculation(
  id: number,
  input: { expression: string; name?: string; format: CalcFormat },
): Promise<void> {
  return Word.run(async (context) => {
    const expression = normalizeExpression(input.expression);
    const control = await requireControl(context, id);
    control.title = calcTitle(expression);

    const store = await readStore(context);
    const meta: CalcMeta = { expression, format: input.format };
    if (input.name) meta.name = input.name;
    setCalcMeta(store, id, meta);
    writeStore(context, store);
    await context.sync();
  });
}

export async function setVariableValue(id: number, text: string): Promise<void> {
  return Word.run(async (context) => {
    const control = await requireControl(context, id);
    writeText(control, text);
    await context.sync();
  });
}

export async function renameVariable(
  id: number,
  newName: string,
): Promise<{ replacements: number }> {
  return Word.run(async (context) => {
    const control = await requireControl(context, id);
    control.load("tag,title");
    await context.sync();

    const oldName = parseVariableTag(control.tag ?? "") ?? parseVariableTitle(control.title ?? "");
    if (!oldName) throw new Error("That field is not a WordCalc variable.");

    control.tag = variableTag();
    control.title = variableTitle(newName);

    const store = await readStore(context);
    const scan = applyStore(await scanDocument(context), store);

    let replacements = 0;
    for (const calc of scan.calculations) {
      if (!calc.expression) continue;
      const result = renameInExpression(calc.expression, oldName, newName);
      if (result.replacements === 0) continue;

      replacements += result.replacements;
      const control = scan.controlsById.get(calc.id);
      if (control) control.title = calcTitle(result.expression);

      // Keep the stored copy in step; adopt controls that were running on the
      // title fallback so a later rename can find them too.
      const meta: CalcMeta = {
        expression: result.expression,
        format: calc.format,
      };
      if (calc.name) meta.name = calc.name;
      setCalcMeta(store, calc.id, meta);
    }

    writeStore(context, store);
    await context.sync();
    return { replacements };
  });
}

export async function deleteControl(id: number): Promise<void> {
  return Word.run(async (context) => {
    const control = context.document.body.contentControls.getByIdOrNullObject(id);
    control.load("id");
    await context.sync();
    if (control.isNullObject) return;

    control.delete(false);

    const store = await readStore(context);
    removeCalcMeta(store, id);
    writeStore(context, store);
    await context.sync();
  });
}

export async function selectControl(id: number): Promise<void> {
  return Word.run(async (context) => {
    const control = await requireControl(context, id);
    control.select();
    await context.sync();
  });
}

/** Replaces calculation fields with their current text, optionally removing variables too. */
export async function flattenDocument(removeVariables: boolean): Promise<{ flattened: number }> {
  return Word.run(async (context) => {
    const store = await readStore(context);
    const scan = applyStore(await scanDocument(context), store);

    let flattened = 0;
    for (const calc of scan.calculations) {
      const control = scan.controlsById.get(calc.id);
      if (!control) continue;
      control.delete(true);
      removeCalcMeta(store, calc.id);
      flattened += 1;
    }

    if (removeVariables) {
      for (const variable of scan.variables) {
        const control = scan.controlsById.get(variable.id);
        if (!control) continue;
        control.delete(true);
        flattened += 1;
      }
    }

    writeStore(context, store);
    await context.sync();
    return { flattened };
  });
}

/**
 * Restores links that Word drops when a document is copied or when settings are
 * lost: rebuilds tags from titles, adopts formulas from titles, and clears
 * metadata for controls that no longer exist.
 */
export async function repairDocument(): Promise<RepairSummary> {
  return Word.run(async (context) => {
    const store = await readStore(context);
    const scan = await scanDocument(context);

    let repairedTags = 0;
    for (const variable of scan.variables) {
      const control = scan.controlsById.get(variable.id);
      if (!control) continue;
      if (variable.needsTagRepair || variable.title !== variableTitle(variable.name)) {
        control.tag = variableTag();
        control.title = variableTitle(variable.name);
        repairedTags += 1;
      }
    }

    const applied = applyStore(scan, store);
    let adoptedFormulas = 0;
    for (const calc of applied.calculations) {
      const control = scan.controlsById.get(calc.id);
      if (!control) continue;

      // A copied field can keep its title but lose the tag; rebuild either one.
      if (calc.tag !== CALC_TAG) control.tag = CALC_TAG;
      if (!calc.hasMeta && calc.expression) {
        control.title = calcTitle(calc.expression);
        const meta: CalcMeta = { expression: calc.expression, format: calc.format };
        if (calc.name) meta.name = calc.name;
        setCalcMeta(store, calc.id, meta);
        adoptedFormulas += 1;
      } else if (calc.expression && calc.title !== calcTitle(calc.expression)) {
        control.title = calcTitle(calc.expression);
      }
    }

    let removedMetadata = 0;
    for (const id of findOrphanedMeta(scan, store)) {
      removeCalcMeta(store, Number(id));
      removedMetadata += 1;
    }

    writeStore(context, store);
    await context.sync();

    return { repairedTags, adoptedFormulas, removedMetadata };
  });
}

