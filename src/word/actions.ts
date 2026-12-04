import type { CalcFormat } from "../engine";
import { computeState, findOrphanedMeta, type DocumentState } from "./compute";
import { applyStore, scanDocument } from "./scan";
import {
  readStore,
  removeCalcMeta,
  setCalcMeta,
  writeStore,
  type CalcMeta,
} from "./store";
import {
  calcTitle,
  CALC_TAG,
  parseVariableTag,
  parseVariableTitle,
  normalizeExpression,
  renameInExpression,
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
    return computeState(scan).state;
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
    const computed = computeState(scan);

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

    if (adopted > 0) writeStore(context, store);
    await context.sync();

    return { ...computed.state, updated, adopted };
  });
}

export async function insertVariable(name: string, value: string): Promise<number> {
  return Word.run(async (context) => {
    const control = (await caretRange(context)).insertContentControl();
    control.tag = variableTag(name);
    control.title = variableTitle(name);
    control.cannotEdit = false;
    control.appearance = Word.ContentControlAppearance.boundingBox;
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
    control.appearance = Word.ContentControlAppearance.boundingBox;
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

    control.tag = variableTag(newName);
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
        control.tag = variableTag(variable.name);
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

