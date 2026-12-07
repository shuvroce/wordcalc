import { useCallback, useEffect, useRef, useState } from "react";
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
import { asciiMathToExpression, expressionToLatex } from "../equation";
import { FUNCTION_GROUPS, UNGROUPED } from "../functionGroups";

interface MathFieldLike extends HTMLElement {
  value: string;
  placeholder: string;
  getValue(format?: string): string;
  insert(
    text: string,
    options?: { format?: string; selectionMode?: string; focus?: boolean },
  ): boolean;
  mathVirtualKeyboardPolicy?: string;
  smartFence?: boolean;
  smartMode?: boolean;
  inlineShortcuts?: Record<string, unknown>;
  menuItems?: readonly unknown[];
}

const GREEK_SHORTCUT_NAMES = new Set([
  "alpha",
  "beta",
  "chi",
  "delta",
  "epsilon",
  "eta",
  "gamma",
  "iota",
  "kappa",
  "lambda",
  "mu",
  "nu",
  "omega",
  "omicron",
  "phi",
  "pi",
  "psi",
  "rho",
  "sigma",
  "tau",
  "theta",
  "upsilon",
  "varepsilon",
  "varphi",
  "vartheta",
  "xi",
  "zeta",
]);

function withoutGreekShortcuts(shortcuts: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(shortcuts).filter(([key]) => !GREEK_SHORTCUT_NAMES.has(key.toLowerCase())),
  );
}

interface MathFormulaEditorProps {
  value: string;
  names: readonly string[];
  disabled?: boolean;
  onChange: (expression: string) => void;
  onUseTextEditor?: () => void;
}

interface MathTemplate {
  label: string;
  title: string;
  latex: string;
}

const TEMPLATE_GROUPS: { header: string; items: MathTemplate[] }[] = [
  {
    header: "Structure",
    items: [
      {
        label: "\u00bd",
        title: "Fraction",
        latex: "\\frac{\\placeholder{}}{\\placeholder{}}",
      },
      {
        label: "x\u207f",
        title: "Exponent (power)",
        latex: "\\placeholder{}^{\\placeholder{}}",
      },
      {
        label: "\u221a",
        title: "Square root",
        latex: "\\sqrt{\\placeholder{}}",
      },
      {
        label: "\u207f\u221a",
        title: "Nth root",
        latex: "\\sqrt[\\placeholder{}]{\\placeholder{}}",
      },
      {
        label: "|x|",
        title: "Absolute value",
        latex: "\\left|\\placeholder{}\\right|",
      },
      {
        label: "( )",
        title: "Brackets",
        latex: "\\left(\\placeholder{}\\right)",
      },
    ],
  },
  {
    header: "Functions",
    items: [
      { label: "log", title: "Logarithm", latex: "\\log\\left(\\placeholder{}\\right)" },
      { label: "ln", title: "Natural logarithm", latex: "\\ln\\left(\\placeholder{}\\right)" },
      { label: "sin", title: "Sine", latex: "\\sin\\left(\\placeholder{}\\right)" },
      { label: "cos", title: "Cosine", latex: "\\cos\\left(\\placeholder{}\\right)" },
      { label: "tan", title: "Tangent", latex: "\\tan\\left(\\placeholder{}\\right)" },
      {
        label: "sin\u207b\u00b9",
        title: "Inverse sine",
        latex: "\\arcsin\\left(\\placeholder{}\\right)",
      },
      {
        label: "cos\u207b\u00b9",
        title: "Inverse cosine",
        latex: "\\arccos\\left(\\placeholder{}\\right)",
      },
      {
        label: "tan\u207b\u00b9",
        title: "Inverse tangent",
        latex: "\\arctan\\left(\\placeholder{}\\right)",
      },
    ],
  },
  {
    header: "Calculus & sums",
    items: [
      {
        label: "\u03a3 Sum",
        title: "Sigma sum",
        latex: "\\sum_{\\placeholder{}}^{\\placeholder{}}\\left(\\placeholder{}\\right)",
      },
      {
        label: "\u222b Integral",
        title: "Definite integral (dx)",
        latex: "\\int_{\\placeholder{}}^{\\placeholder{}}\\left(\\placeholder{}\\right)\\,d x",
      },
      {
        label: "d/dx",
        title: "Derivative (at the current x)",
        latex: "\\frac{d}{dx}\\left(\\placeholder{}\\right)",
      },
    ],
  },
  {
    header: "Operators",
    items: [
      { label: "\u00d7", title: "Multiply", latex: "\\times" },
      { label: "\u00f7", title: "Divide", latex: "\\div" },
      { label: "+", title: "Add", latex: "+" },
      { label: "\u2212", title: "Subtract", latex: "-" },
      { label: "%", title: "Percent", latex: "\\%" },
      { label: "PI", title: "Pi constant", latex: "\\operatorname{PI}\\left(\\right)" },
    ],
  },
];

function latexName(name: string): string {
  return name.replace(/_/g, "\\_");
}

export function MathFormulaEditor({
  value,
  names,
  disabled,
  onChange,
  onUseTextEditor,
}: MathFormulaEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<MathFieldLike | null>(null);
  const lastEmitted = useRef(value);
  const onChangeRef = useRef(onChange);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    void (async () => {
      try {
        await import("mathlive");
        const constructor = customElements.get("math-field") as unknown as
          | { fontsDirectory: string | null; soundsDirectory: string | null }
          | undefined;
        if (constructor) {
          constructor.fontsDirectory = `${import.meta.env.BASE_URL}fonts`;
          constructor.soundsDirectory = null;
        }
        await customElements.whenDefined("math-field");

        const host = hostRef.current;
        if (disposed || !host) return;

        const field = document.createElement("math-field") as MathFieldLike;
        field.className = "wc-math-field";
        field.setAttribute("aria-label", "Formula equation");
        field.mathVirtualKeyboardPolicy = "manual";
        field.smartFence = true;
        field.smartMode = true;
        field.value = expressionToLatex(lastEmitted.current);

        const handleInput = () => {
          const next = asciiMathToExpression(field.getValue("ascii-math"));
          if (next === lastEmitted.current) return;
          lastEmitted.current = next;
          onChangeRef.current(next);
        };

        field.addEventListener("input", handleInput);
        host.appendChild(field);
        const shortcuts = field.inlineShortcuts;
        if (shortcuts) field.inlineShortcuts = withoutGreekShortcuts(shortcuts);
        try {
          field.menuItems = [];
        } catch {
          // The menu toggle is also hidden with CSS if this isn't ready yet.
        }
        fieldRef.current = field;
        setStatus("ready");
        if (!disabled) field.focus();

        cleanup = () => {
          field.removeEventListener("input", handleInput);
          field.remove();
          if (fieldRef.current === field) fieldRef.current = null;
        };
      } catch (error) {
        console.error("[wordcalc] Failed to load the equation editor", error);
        if (!disposed) setStatus("error");
      }
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, []);

  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    const field = fieldRef.current;
    if (field) field.value = expressionToLatex(value);
  }, [value]);

  const insert = useCallback((latex: string) => {
    fieldRef.current?.insert(latex, {
      format: "latex",
      selectionMode: "placeholder",
      focus: true,
    });
  }, []);

  return (
    <div className={`wc-math-editor${disabled ? " wc-math-editor--disabled" : ""}`}>
      <div ref={hostRef} className="wc-math-host" />

      {status === "loading" && <p className="wc-hint">Loading equation editor…</p>}
      {status === "error" && (
        <div className="wc-math-error">
          <p className="wc-hint">The equation editor could not load here.</p>
          {onUseTextEditor && (
            <Button size="small" appearance="secondary" onClick={onUseTextEditor}>
              Use the text editor
            </Button>
          )}
        </div>
      )}

      <div className="wc-math-toolbar">
        {TEMPLATE_GROUPS.map((group) => (
          <div className="wc-palette-group" key={group.header}>
            <span className="wc-palette-label">{group.header}</span>
            <div className="wc-math-grid">
              {group.items.map((item) => (
                <Button
                  key={item.title}
                  size="small"
                  appearance="subtle"
                  className="wc-math-tool"
                  title={item.title}
                  aria-label={item.title}
                  disabled={disabled || status !== "ready"}
                  onClick={() => insert(item.latex)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>
        ))}

        {names.length > 0 && (
          <div className="wc-palette-group">
            <span className="wc-palette-label">Variables</span>
            <div className="wc-suggestions">
              {names.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="wc-chip"
                  disabled={disabled || status !== "ready"}
                  onClick={() => insert(`\\mathrm{${latexName(name)}}`)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="wc-palette-group">
          <span className="wc-palette-label">Function library</span>
          <div className="wc-palette-row">
            <Menu>
              <MenuTrigger disableButtonEnhancement>
                <Button
                  size="small"
                  appearance="secondary"
                  disabled={disabled || status !== "ready"}
                >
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
                            onClick={() =>
                              insert(`\\operatorname{${name}}\\left(\\right)`)
                            }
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
                          onClick={() => insert(`\\operatorname{${name}}\\left(\\right)`)}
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
    </div>
  );
}
