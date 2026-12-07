import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
} from "@fluentui/react-components";
import { validateName } from "../../word";

interface VariableDialogProps {
  open: boolean;
  mode: "create" | "rename";
  initialName?: string;
  existingNames: string[];
  busy: boolean;
  onDismiss: () => void;
  onSubmit: (name: string, value: string) => void;
}

export function VariableDialog({
  open,
  mode,
  initialName,
  existingNames,
  busy,
  onDismiss,
  onSubmit,
}: VariableDialogProps) {
  const [name, setName] = useState(initialName ?? "");
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initialName ?? "");
    setValue("");
    setTouched(false);
  }, [open, initialName]);

  const nameError = validateName(name, existingNames);
  const showError = touched && nameError !== null;

  const submit = () => {
    setTouched(true);
    if (nameError !== null) return;
    onSubmit(name.trim(), value);
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => (data.open ? undefined : onDismiss())}>
      <DialogSurface className="wc-dialog-surface">
        <DialogBody className="wc-dialog-body">
          <DialogTitle>{mode === "create" ? "New variable" : "Rename variable"}</DialogTitle>
          <form
            className="wc-dialog-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <DialogContent className="wc-dialog-content">
              <div className="wc-editor">
                <Field
                  label="Name"
                  hint="Letters, numbers and underscores. This is the name formulas use."
                  validationMessage={showError ? (nameError as string) : undefined}
                  validationState={showError ? "error" : "none"}
                >
                  <Input
                    autoFocus
                    value={name}
                    placeholder="length"
                    onChange={(_, data) => {
                      setName(data.value);
                      setTouched(true);
                    }}
                    onBlur={() => setTouched(true)}
                  />
                </Field>

                {mode === "create" && (
                  <Field label="Initial value" hint="A number, TRUE/FALSE, or text. You can edit it later.">
                    <Input
                      value={value}
                      placeholder="0"
                      onChange={(_, data) => setValue(data.value)}
                    />
                  </Field>
                )}

                {mode === "rename" && (
                  <p className="wc-hint">
                    References in every calculation are updated automatically.
                  </p>
                )}
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="primary" type="submit" disabled={busy || nameError !== null}>
                {mode === "create" ? "Insert" : "Rename"}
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
