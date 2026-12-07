import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Textarea,
} from "@fluentui/react-components";
import { DEFAULT_FORMAT, type CalcFormat } from "../../engine";
import type { CalculationView, DocumentState } from "../../word";
import { validateName } from "../../word";
import { previewExpression } from "../expression";
import { prettyExpression } from "../formula";
import type { CalculationInput } from "../state";
import { FormulaPalette } from "./FormulaPalette";
import { MathFormulaEditor } from "./MathFormulaEditor";

interface CalculationDialogProps {
  open: boolean;
  mode: "create" | "edit";
  initial?: CalculationView;
  state: DocumentState;
  busy: boolean;
  onDismiss: () => void;
  onSubmit: (input: CalculationInput) => void;
}

export function CalculationDialog({
  open,
  mode,
  initial,
  state,
  busy,
  onDismiss,
  onSubmit,
}: CalculationDialogProps) {
  const [expression, setExpression] = useState(initial?.expression ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [format, setFormat] = useState<CalcFormat>(initial?.format ?? { ...DEFAULT_FORMAT });
  const [touched, setTouched] = useState(false);
  const [editorMode, setEditorMode] = useState<"math" | "text">("math");

  const expressionRef = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setExpression(initial?.expression ?? "");
    setName(initial?.name ?? "");
    setFormat(initial?.format ?? { ...DEFAULT_FORMAT });
    setTouched(false);
    setEditorMode("math");
  }, [open, initial]);

  useEffect(() => {
    if (pendingCaret.current === null) return;
    const textarea = expressionRef.current;
    if (!textarea) return;
    const caret = pendingCaret.current;
    pendingCaret.current = null;
    textarea.focus();
    textarea.setSelectionRange(caret, caret);
  }, [expression]);

  const insertAtCaret = (text: string, caretOffset?: number) => {
    const textarea = expressionRef.current;
    const start = textarea?.selectionStart ?? expression.length;
    const end = textarea?.selectionEnd ?? expression.length;
    const next = expression.slice(0, start) + text + expression.slice(end);
    pendingCaret.current = start + (caretOffset ?? text.length);
    setExpression(next);
    setTouched(true);
  };

  const takenNames = useMemo(() => {
    const fromVariables = state.variables.map((variable) => variable.name);
    const fromCalculations = state.calculations
      .filter((calc) => calc.id !== initial?.id && calc.name)
      .map((calc) => calc.name as string);
    return [...fromVariables, ...fromCalculations];
  }, [state, initial]);

  const insertableNames = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    const add = (candidate: string | undefined) => {
      if (!candidate) return;
      const key = candidate.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      names.push(candidate);
    };
    for (const variable of state.variables) add(variable.name);
    for (const calc of state.calculations) {
      if (calc.id === initial?.id) continue;
      add(calc.name);
    }
    return names;
  }, [state, initial]);

  const nameError = name.trim() === "" ? null : validateName(name, takenNames);
  const preview = expression.trim() === "" ? null : previewExpression(expression, format, state);
  const natural = expression.trim() === "" ? null : prettyExpression(expression);
  const canSubmit = expression.trim() !== "" && nameError === null && !busy;

  const submit = () => {
    setTouched(true);
    if (!canSubmit) return;
    onSubmit({
      expression: expression.trim(),
      name: name.trim() === "" ? undefined : name.trim(),
      format,
    });
  };

  const update = (patch: Partial<CalcFormat>) => setFormat((previous) => ({ ...previous, ...patch }));

  return (
    <Dialog open={open} onOpenChange={(_, data) => (data.open ? undefined : onDismiss())}>
      <DialogSurface className="wc-dialog-surface">
        <DialogBody className="wc-dialog-body">
          <DialogTitle>{mode === "create" ? "New calculation" : "Edit calculation"}</DialogTitle>
          <form
            className="wc-dialog-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <DialogContent className="wc-dialog-content">
              <div className="wc-editor">
              <div className="wc-editor-mode">
                <span className="wc-meta">
                  {editorMode === "math" ? "Equation editor" : "Text formula"}
                </span>
                <Button
                  size="small"
                  appearance="transparent"
                  type="button"
                  onClick={() =>
                    setEditorMode((current) => (current === "math" ? "text" : "math"))
                  }
                >
                  {editorMode === "math" ? "Edit as text" : "Use equation editor"}
                </Button>
              </div>

              <div className="wc-preview">
                <span className="wc-meta">Result</span>
                <span
                  className={`wc-preview-value${preview && !preview.ok ? " wc-preview-value--error" : ""}`}
                >
                  {preview ? preview.text : "—"}
                </span>
              </div>

              <Field
                label="Formula"
                hint={
                  editorMode === "math"
                    ? "Type math naturally or use the buttons: ½ fraction, xⁿ power, √ root, Σ sum, ∫ integral, d/dx derivative. Typing / also builds a fraction."
                    : "Click variables, operators and functions to build it — or type. Example: subtotal × 1.2"
                }
              >
                {editorMode === "math" ? (
                  <MathFormulaEditor
                    value={expression}
                    names={insertableNames}
                    disabled={busy}
                    onChange={(next) => {
                      setExpression(next);
                      setTouched(true);
                    }}
                    onUseTextEditor={() => setEditorMode("text")}
                  />
                ) : (
                  <Textarea
                    autoFocus
                    ref={expressionRef}
                    className="wc-expression"
                    value={expression}
                    // placeholder="length × width"
                    resize="vertical"
                    spellCheck={false}
                    onChange={(_, data) => {
                      setExpression(data.value);
                      setTouched(true);
                    }}
                  />
                )}
              </Field>

              {editorMode === "text" && (
                <>
                  <FormulaPalette
                    names={insertableNames}
                    disabled={busy}
                    onInsert={insertAtCaret}
                  />

                  {natural && (
                    <div className="wc-formula-preview" aria-label="Formula preview">
                      {natural}
                    </div>
                  )}
                </>
              )}

              <Field
                label="Name (optional)"
                hint="Name this result so other calculations can use it."
                validationMessage={touched && nameError ? nameError : undefined}
                validationState={touched && nameError ? "error" : "none"}
              >
                <Input
                  value={name}
                  placeholder="total"
                  onChange={(_, data) => {
                    setName(data.value);
                    setTouched(true);
                  }}
                />
              </Field>

              <div className="wc-format-grid">
                <Field label="Decimals">
                  <Input
                    type="number"
                    min={0}
                    max={20}
                    value={format.decimals === null ? "0" : String(format.decimals)}
                    onChange={(_, data) =>
                      update({
                        decimals:
                          data.value === ""
                            ? null
                            : Math.max(0, Math.min(20, Math.trunc(Number(data.value)))),
                      })
                    }
                  />
                </Field>

                <Field label="Prefix">
                  <Input
                    value={format.prefix}
                    placeholder="e.g. $"
                    onChange={(_, data) => update({ prefix: data.value })}
                  />
                </Field>

                <Field label="Suffix">
                  <Input
                    value={format.suffix}
                    placeholder="e.g. kg"
                    onChange={(_, data) => update({ suffix: data.value })}
                  />
                </Field>
              </div>
              <div className="wc-format-flags">
                <Checkbox
                  checked={format.thousands}
                  label="Thousands separator"
                  onChange={(_, data) => update({ thousands: data.checked === true })}
                />
                <Checkbox
                  checked={format.percent}
                  label="Show as percent"
                  onChange={(_, data) => update({ percent: data.checked === true })}
                />
              </div>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="primary" type="submit" disabled={!canSubmit}>
              {mode === "create" ? "Insert" : "Save"}
            </Button>
            <Button type="button" appearance="secondary" onClick={onDismiss}>
              Cancel
            </Button>
          </DialogActions>
          </form>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
