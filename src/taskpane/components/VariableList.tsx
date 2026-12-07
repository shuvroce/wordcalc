import { useEffect, useState } from "react";
import { Button, Input, Tooltip } from "@fluentui/react-components";
import {
  AddRegular,
  ArrowRightRegular,
  DeleteRegular,
  EditRegular,
  NumberSymbolRegular,
} from "@fluentui/react-icons";
import type { VariableView } from "../../word";

interface VariableListProps {
  variables: VariableView[];
  busy: boolean;
  onAdd: () => void;
  onReveal: (id: number) => void;
  onCommitValue: (id: number, text: string) => void;
  onRename: (id: number, name: string) => void;
  onRemove: (id: number) => void;
}

export function VariableList({
  variables,
  busy,
  onAdd,
  onReveal,
  onCommitValue,
  onRename,
  onRemove,
}: VariableListProps) {
  return (
    <>
      <div className="wc-section-head">
        <span className="wc-hint">Put the cursor in the document, then add a variable.</span>
        <Button
          size="small"
          appearance="primary"
          icon={<AddRegular />}
          onClick={onAdd}
          disabled={busy}
        >
          New
        </Button>
      </div>

      {variables.length === 0 ? (
        <div className="wc-empty">
          <span className="wc-empty-icon" aria-hidden>
            <NumberSymbolRegular />
          </span>
          <strong>No variables yet</strong>
          <span>Add a named value, then reference it from any calculation.</span>
        </div>
      ) : (
        <div className="wc-list">
          {variables.map((variable) => (
            <VariableRow
              key={variable.id}
              variable={variable}
              onReveal={onReveal}
              onCommitValue={onCommitValue}
              onRename={onRename}
              onRemove={onRemove}
            />
          ))}
        </div>
      )}
    </>
  );
}

function VariableRow({
  variable,
  onReveal,
  onCommitValue,
  onRename,
  onRemove,
}: {
  variable: VariableView;
  onReveal: (id: number) => void;
  onCommitValue: (id: number, text: string) => void;
  onRename: (id: number, name: string) => void;
  onRemove: (id: number) => void;
}) {
  const [draft, setDraft] = useState(variable.text);

  useEffect(() => {
    setDraft(variable.text);
  }, [variable.text, variable.id]);

  const commit = () => {
    if (draft !== variable.text) onCommitValue(variable.id, draft);
  };

  const kind =
    typeof variable.value === "number"
      ? "number"
      : typeof variable.value === "boolean"
        ? "true/false"
        : "text";

  return (
    <div className="wc-card wc-card--variable">
      <div className="wc-card-top">
        <span className="wc-card-name" title={variable.name}>
          {variable.name}
        </span>
        <div className="wc-card-actions">
          <Tooltip content="Go to field" relationship="label">
            <Button
              size="small"
              appearance="subtle"
              icon={<ArrowRightRegular />}
              onClick={() => onReveal(variable.id)}
              aria-label="Go to field"
            />
          </Tooltip>
          <Tooltip content="Rename" relationship="label">
            <Button
              size="small"
              appearance="subtle"
              icon={<EditRegular />}
              onClick={() => onRename(variable.id, variable.name)}
              aria-label="Rename"
            />
          </Tooltip>
          <Tooltip content="Delete" relationship="label">
            <Button
              size="small"
              appearance="subtle"
              icon={<DeleteRegular />}
              onClick={() => onRemove(variable.id)}
              aria-label="Delete"
            />
          </Tooltip>
        </div>
      </div>

      <div className="wc-value-row">
        <Input
          size="small"
          value={draft}
          placeholder="Value"
          onChange={(_, data) => setDraft(data.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              // Blur commits once; committing here as well would queue a
              // duplicate write before React re-renders with the new value.
              (event.target as HTMLInputElement).blur();
            }
            if (event.key === "Escape") setDraft(variable.text);
          }}
        />
        <span className="wc-meta">{kind}</span>
      </div>
    </div>
  );
}
