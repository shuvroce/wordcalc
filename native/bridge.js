import { asciiMathToExpression } from "../src/engine/equation";
import { computeState } from "../src/word/compute";
import { parseVariableText } from "../src/word/values";
import { isIdentifier } from "../src/engine/tokenizer";
import { MAX_NAME_LENGTH, validateName, normalizeExpression, renameInExpression } from "../src/word/names";
import { planDuplicateNames } from "../src/word/dedupe";
import { FUNCTION_GROUPS, UNGROUPED } from "../src/engine/functionGroups";
import { parse, FUNCTIONS, parseFormat } from "../src/engine";

export function run(input) {
  const { fields, edit, previous, preview, catalog } = JSON.parse(input);
  if (catalog) {
    const functions = [];
    for (const group of [...FUNCTION_GROUPS, {header:"Other", names:UNGROUPED}]) {
      for (const name of group.names) {
        const {signature, description, minArgs} = FUNCTIONS[name];
        functions.push({group:group.header, name, signature, description, minArgs});
      }
    }
    return JSON.stringify({functions});
  }
  let tree, normalized, offset = 0;
  if (edit) {
    edit.name = edit.name.trim();
    if (!edit.calc || edit.name) {
      const error = validateName(edit.name, fields.filter(f => f.id !== edit.id).map(f => f.name));
      if (error) return JSON.stringify({error});
    }
    if (edit.calc) {
      const raw = edit.expression;
      edit.expression = normalizeExpression(raw);
      if (edit.visual && edit.expression && !edit.expression.includes("□")) {
        let natural = false;
        try {
          const expression = parse(edit.expression);
          natural = /\b(?:arcsin|arctan|arccos|log\s*_[\w]+)\s*\(|\b(?:sin|cos|tan)\s*\^\s*\(-1\)/i.test(edit.expression)
            || (expression.kind === "call" && !FUNCTIONS[expression.name.toUpperCase()])
            || fields.some(f => f.name && f.name.length <= MAX_NAME_LENGTH && isIdentifier(f.name)
              && new RegExp("\\b" + f.name + "\\s*\\(", "i").test(edit.expression));
        } catch { natural = true; }
        if (natural) {
          const converted = asciiMathToExpression(edit.expression);
          try {
            parse(converted);
            if (converted !== edit.expression) normalized = edit.expression = converted;
          } catch { /* Preserve an incomplete expression so Problems can explain it. */ }
        }
      }
      if (preview && edit.expression) {
        offset = raw.indexOf(edit.expression, raw.trim().startsWith("=") ? raw.indexOf("=")+1 : 0);
        if (normalized) offset = 0;
        try { tree = parse(edit.expression.replace(/□/g, "_")); } catch { /* incomplete input */ }
      }
      if (!edit.expression) return JSON.stringify({error: "Enter a formula."});
    }
    Object.assign(fields.find(f => f.id === edit.id), edit);
    if (previous && previous !== edit.name && edit.name) {
      for (const f of fields) {
        if (f.calc && f.expression) {
          const renamed = renameInExpression(f.expression, previous, edit.name);
          f.expression = renamed.expression;
        }
      }
    }
  }
  const variables = fields.filter(f => !f.calc);
  const calculations = fields.filter(f => f.calc);
  for (const f of variables) f.value = parseVariableText(f.text);
  for (const f of calculations) {
    f.expression = f.expression || null;
    f.format = parseFormat(f.format);
    if (!f.name) delete f.name;
  }
  const scan = {variables, calculations};
  // Resolve pasted fields after saved originals, even when pasted above them.
  // Keep document order for the editor, results and problem list.
  const originalsFirst = list => list.some(f => f.pendingCopy)
    ? list.filter(f => !f.pendingCopy).concat(list.filter(f => f.pendingCopy)) : list;
  planDuplicateNames({variables: originalsFirst(variables), calculations: originalsFirst(calculations)});
  const state = computeState(scan);
  const byId = new Map(fields.map(f => [f.id, f]));
  for (const result of state.calculations) byId.get(result.id).display = result.display;
  return JSON.stringify({fields, tree, normalized, offset, problems:state.problems});
}
