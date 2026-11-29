import { Button, Tooltip } from "@fluentui/react-components";
import {
  AddRegular,
  ArrowRightRegular,
  DeleteRegular,
  EditRegular,
} from "@fluentui/react-icons";
import type { CalcFormat } from "../../engine";
import type { CalculationView } from "../../word";

interface CalculationListProps {
  calculations: CalculationView[];
  busy: boolean;
  onAdd: () => void;
  onEdit: (calc: CalculationView) => void;
  onReveal: (id: number) => void;
  onRemove: (id: number) => void;
}

export function CalculationList({
  calculations,
  busy,
  onAdd,
  onEdit,
  onReveal,
  onRemove,
}: CalculationListProps) {
  return (
    <>
      <div className="wc-section-head">
        <span className="wc-hint">Calculations can use variables and other named calculations.</span>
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

      {calculations.length === 0 ? (
        <div className="wc-empty">
          No calculations yet.
          <br />
          Add one like <code>subtotal * 1.2</code>.
        </div>
      ) : (
        <div className="wc-list">
          {calculations.map((calc) => (
            <div
              key={calc.id}
              className={`wc-card${calc.error ? " wc-card--error" : ""}`}
            >
              <div className="wc-card-top">
                <span className="wc-formula" title={calc.expression ?? ""}>
                  {calc.expression ? `= ${calc.expression}` : "No formula stored"}
                </span>
                <div className="wc-card-actions">
                  <Tooltip content="Go to field" relationship="label">
                    <Button
                      size="small"
                      appearance="subtle"
                      icon={<ArrowRightRegular />}
                      onClick={() => onReveal(calc.id)}
                      aria-label="Go to field"
                    />
                  </Tooltip>
                  <Tooltip content="Edit" relationship="label">
                    <Button
                      size="small"
                      appearance="subtle"
                      icon={<EditRegular />}
                      onClick={() => onEdit(calc)}
                      aria-label="Edit"
                    />
                  </Tooltip>
                  <Tooltip content="Delete" relationship="label">
                    <Button
                      size="small"
                      appearance="subtle"
                      icon={<DeleteRegular />}
                      onClick={() => onRemove(calc.id)}
                      aria-label="Delete"
                    />
                  </Tooltip>
                </div>
              </div>

              <span className={`wc-result${calc.error ? " wc-result--error" : ""}`}>
                {calc.error ? calc.error.code : calc.display}
              </span>

              <span className="wc-meta">
                {calc.name ? `Name: ${calc.name} · ` : ""}
                {describeFormat(calc.format)}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function describeFormat(format: CalcFormat): string {
  const parts: string[] = [];
  if (format.date) parts.push(format.date);
  else {
    parts.push(format.decimals === null ? "General" : `${format.decimals} decimal${format.decimals === 1 ? "" : "s"}`);
    if (format.thousands) parts.push("thousands");
    if (format.percent) parts.push("percent");
  }
  if (format.prefix) parts.push(`prefix "${format.prefix}"`);
  if (format.suffix) parts.push(`suffix "${format.suffix}"`);
  return parts.join(" · ");
}
