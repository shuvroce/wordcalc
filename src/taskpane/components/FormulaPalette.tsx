import type { MouseEvent as ReactMouseEvent } from "react";
import {
  Button,
  Menu,
  MenuGroup,
  MenuGroupHeader,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
} from "@fluentui/react-components";
import { getFunction } from "../../engine";
import { functionScaffold } from "../formula";
import { FUNCTION_GROUPS, UNGROUPED } from "../functionGroups";

interface FormulaPaletteProps {
  /** Variable and named-calculation references that can be inserted. */
  names: readonly string[];
  disabled?: boolean;
  /** Inserts text at the caret; a caret offset places the cursor inside it. */
  onInsert: (text: string, caretOffset?: number) => void;
}

const OPERATORS: { label: string; text: string; hint: string }[] = [
  { label: "+", text: " + ", hint: "Add" },
  { label: "\u2212", text: " - ", hint: "Subtract" },
  { label: "\u00d7", text: " * ", hint: "Multiply" },
  { label: "\u00f7", text: " / ", hint: "Divide" },
  { label: "^", text: " ^ ", hint: "Raise to a power" },
  { label: "%", text: "%", hint: "Percent" },
  { label: "(", text: "(", hint: "Open bracket" },
  { label: ")", text: ")", hint: "Close bracket" },
  { label: "&", text: " & ", hint: "Join text" },
];

function insertFunction(name: string, onInsert: FormulaPaletteProps["onInsert"]) {
  const scaffold = functionScaffold(name);
  onInsert(scaffold.text, scaffold.caretOffset);
}

export function FormulaPalette({ names, disabled, onInsert }: FormulaPaletteProps) {
  const keepFocus = (event: ReactMouseEvent) => event.preventDefault();

  return (
    <div className="wc-palette">
      <div className="wc-palette-group">
        <span className="wc-palette-label">Operators</span>
        <div className="wc-palette-row">
          {OPERATORS.map((operator) => (
            <Button
              key={operator.label}
              size="small"
              appearance="subtle"
              className="wc-op-button"
              title={operator.hint}
              aria-label={operator.hint}
              disabled={disabled}
              onMouseDown={keepFocus}
              onClick={() => onInsert(operator.text)}
            >
              {operator.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="wc-palette-group">
        <span className="wc-palette-label">Values</span>
        <div className="wc-palette-row">
          <Button
            className="wc-op-button"
            size="small"
            appearance="subtle"
            disabled={disabled}
            onMouseDown={keepFocus}
            onClick={() => onInsert(" TRUE ")}
          >
            TRUE
          </Button>
          <Button
            className="wc-op-button"
            size="small"
            appearance="subtle"
            disabled={disabled}
            onMouseDown={keepFocus}
            onClick={() => onInsert(" FALSE ")}
          >
            FALSE
          </Button>
        </div>
      </div>

      {names.length > 0 && (
        <div className="wc-palette-group">
          <span className="wc-palette-label">Variables</span>
          <div className="wc-suggestions">
            {names.map((name) => (
              <button
                key={name}
                type="button"
                className="wc-chip"
                disabled={disabled}
                onMouseDown={keepFocus}
                onClick={() => onInsert(name)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      

      <div className="wc-palette-group">
        <span className="wc-palette-label">Function Library</span>
        <div className="wc-palette-row">
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button size="small" appearance="secondary" disabled={disabled}>
                Insert function…
              </Button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList className="wc-function-list">
                {FUNCTION_GROUPS.map((group) => (
                  <MenuGroup key={group.header}>
                    <MenuGroupHeader>{group.header}</MenuGroupHeader>
                    {group.names
                      .filter((name) => getFunction(name))
                      .map((name) => (
                        <MenuItem
                          key={name}
                          secondaryContent={getFunction(name)?.signature}
                          onClick={() => insertFunction(name, onInsert)}
                        >
                          {name}
                        </MenuItem>
                      ))}
                  </MenuGroup>
                ))}
                {UNGROUPED.length > 0 && (
                  <MenuGroup>
                    <MenuGroupHeader>Other</MenuGroupHeader>
                    {UNGROUPED.map((name) => (
                      <MenuItem
                        key={name}
                        secondaryContent={getFunction(name)?.signature}
                        onClick={() => insertFunction(name, onInsert)}
                      >
                        {name}
                      </MenuItem>
                    ))}
                  </MenuGroup>
                )}
              </MenuList>
            </MenuPopover>
          </Menu>
        </div>
      </div>
    </div>
  );
}
