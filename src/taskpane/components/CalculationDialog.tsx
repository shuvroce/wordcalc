import { useEffect, useMemo, useState } from "react";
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
  Select,
  Textarea,
} from "@fluentui/react-components";
import { DEFAULT_FORMAT, DATE_PATTERNS, type CalcFormat } from "../../engine";
import type { CalculationView, DocumentState } from "../../word";
import { validateName } from "../../word";
import { previewExpression } from "../expression";
import type { CalculationInput } from "../state";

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

  useEffect(() => {
    if (!open) return;
    setExpression(initial?.expression ?? "");
    setName(initial?.name ?? "");
    setFormat(initial?.format ?? { ...DEFAULT_FORMAT });
    setTouched(false);
  }, [open, initial]);

  const takenNames = useMemo(() => {
    const fromVariables = state.variables.map((variable) => variable.name);
    const fromCalculations = state.calculations
      .filter((calc) => calc.id !== initial?.id && calc.name)
      .map((calc) => calc.name as string);
    return [...fromVariables, ...fromCalculations];
  }, [state, initial]);

  const nameError = name.trim() === "" ? null : validateName(name, takenNames);
  const preview = expression.trim() === "" ? null : previewExpression(expression, format, state);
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
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{mode === "create" ? "New calculation" : "Edit calculation"}</DialogTitle>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <DialogContent>
              <div className="wc-editor">
              <Field
                label="Formula"
                hint="Use variable names, numbers, operators and functions. Example: ROUND(subtotal * 1.2, 2)"
              >
                <Textarea
                  autoFocus
                  className="wc-expression"
                  value={expression}
                  placeholder="subtotal * tax_rate"
                  resize="vertical"
                  onChange={(_, data) => {
                    setExpression(data.value);
                    setTouched(true);
                  }}
                />
              </Field>

              {state.variables.length > 0 && (
                <div className="wc-suggestions">
                  {state.variables.slice(0, 12).map((variable) => (
                    <button
                      key={variable.id}
                      type="button"
                      className="wc-chip"
                      onClick={() => setExpression((previous) => `${previous}${previous === "" ? "" : " "}${variable.name}`)}
                    >
                      {variable.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="wc-preview">
                <span className="wc-meta">Result</span>
                <span
                  className={`wc-preview-value${preview && !preview.ok ? " wc-preview-value--error" : ""}`}
                >
                  {preview ? preview.text : "—"}
                </span>
              </div>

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
                <Field label="Decimals" hint="Empty means General.">
                  <Input
                    type="number"
                    min={0}
                    max={20}
                    value={format.decimals === null ? "" : String(format.decimals)}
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

                <Field label="Date format">
                  <Select
                    value={format.date ?? ""}
                    onChange={(_, data) => update({ date: data.value === "" ? null : data.value })}
                  >
                    <option value="">None</option>
                    {DATE_PATTERNS.map((pattern) => (
                      <option key={pattern} value={pattern}>
                        {pattern}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Prefix" className="wc-format-grid--full">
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
            </div>
          </DialogContent>
          <DialogActions>
            <Button type="button" appearance="secondary" onClick={onDismiss}>
              Cancel
            </Button>
            <Button appearance="primary" type="submit" disabled={!canSubmit}>
              {mode === "create" ? "Insert" : "Save"}
            </Button>
          </DialogActions>
          </form>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
