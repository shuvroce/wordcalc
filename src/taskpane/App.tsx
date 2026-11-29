import { useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Tab,
  TabList,
  Tooltip,
} from "@fluentui/react-components";
import {
  ArrowSyncRegular,
  DismissRegular,
  MoreHorizontalRegular,
} from "@fluentui/react-icons";
import { CalculationDialog } from "./components/CalculationDialog";
import { CalculationList } from "./components/CalculationList";
import { ProblemList } from "./components/ProblemList";
import { VariableDialog } from "./components/VariableDialog";
import { VariableList } from "./components/VariableList";
import type { WordCalcApi } from "./state";
import type { CalculationView } from "../word";

type TabId = "variables" | "calculations" | "problems";

export function App({ api }: { api: WordCalcApi }) {
  const wc = api;
  const [tab, setTab] = useState<TabId>("variables");
  const [flattenOpen, setFlattenOpen] = useState(false);
  const [flattenVariables, setFlattenVariables] = useState(false);
  const [variableDialog, setVariableDialog] = useState<
    { mode: "create" } | { mode: "rename"; id: number; name: string } | null
  >(null);
  const [calcDialog, setCalcDialog] = useState<
    { mode: "create" } | { mode: "edit"; calc: CalculationView } | null
  >(null);

  if (wc.status === "loading") {
    return (
      <div className="wc-loading">
        <Spinner size="small" label="Connecting to Word…" />
      </div>
    );
  }

  if (wc.status === "error") {
    return (
      <div className="wc-body">
        <MessageBar intent="error">
          <MessageBarBody>
            <MessageBarTitle>WordCalc could not start</MessageBarTitle>
            {wc.error ?? "Word did not respond. Close and reopen the task pane."}
          </MessageBarBody>
        </MessageBar>
        <Button onClick={() => void wc.refresh()}>Try again</Button>
      </div>
    );
  }

  const { doc } = wc;
  const existingNames = [
    ...doc.variables.map((variable) => variable.name),
    ...doc.calculations
      .map((calc) => calc.name)
      .filter((name): name is string => typeof name === "string" && name !== ""),
  ];

  return (
    <div className="wc-app">
      <header className="wc-header">
        <div className="wc-brand">
          <span className="wc-brand-name">WordCalc</span>
          <span className="wc-brand-sub">
            {doc.variables.length} variable{doc.variables.length === 1 ? "" : "s"} ·{" "}
            {doc.calculations.length} calculation{doc.calculations.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="wc-header-actions">
          <Tooltip content="Recalculate every field in the document" relationship="description">
            <Button
              size="small"
              appearance="primary"
              icon={<ArrowSyncRegular />}
              onClick={() => void wc.recalc()}
              disabled={wc.busy}
            >
              Update
            </Button>
          </Tooltip>
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button
                size="small"
                appearance="subtle"
                icon={<MoreHorizontalRegular />}
                aria-label="More actions"
              />
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem onClick={() => void wc.refresh()}>Refresh list</MenuItem>
                <MenuItem onClick={() => void wc.repair()}>Repair document</MenuItem>
                <MenuItem onClick={() => setFlattenOpen(true)}>Flatten to plain text…</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        </div>
      </header>

      <TabList
        className="wc-tabs"
        size="small"
        selectedValue={tab}
        onTabSelect={(_, data) => setTab(data.value as TabId)}
      >
        <Tab value="variables">Variables</Tab>
        <Tab value="calculations">Calculations</Tab>
        <Tab value="problems">
          Problems{doc.problems.length > 0 ? ` (${doc.problems.length})` : ""}
        </Tab>
      </TabList>

      <div className="wc-body">
        {wc.notice && (
          <MessageBar intent={wc.notice.intent}>
            <MessageBarBody>{wc.notice.text}</MessageBarBody>
            <MessageBarActions
              containerAction={
                <Button
                  appearance="transparent"
                  icon={<DismissRegular />}
                  aria-label="Dismiss"
                  onClick={wc.dismissNotice}
                />
              }
            />
          </MessageBar>
        )}

        {tab === "variables" && (
          <VariableList
            variables={doc.variables}
            busy={wc.busy}
            onAdd={() => setVariableDialog({ mode: "create" })}
            onReveal={(id) => void wc.reveal(id)}
            onCommitValue={(id, text) => void wc.editVariableValue(id, text)}
            onRename={(id, name) => setVariableDialog({ mode: "rename", id, name })}
            onRemove={(id) => void wc.remove(id)}
          />
        )}

        {tab === "calculations" && (
          <CalculationList
            calculations={doc.calculations}
            busy={wc.busy}
            onAdd={() => setCalcDialog({ mode: "create" })}
            onEdit={(calc) => setCalcDialog({ mode: "edit", calc })}
            onReveal={(id) => void wc.reveal(id)}
            onRemove={(id) => void wc.remove(id)}
          />
        )}

        {tab === "problems" && <ProblemList problems={doc.problems} onReveal={(id) => void wc.reveal(id)} />}
      </div>

      <footer className="wc-footer">
        <Badge size="small" appearance="tint" color={wc.autoRecalc ? "success" : "warning"}>
          {wc.autoRecalc ? "Auto-update on" : "Manual update"}
        </Badge>
        <span>
          {wc.autoRecalc
            ? "Results refresh as you edit."
            : "This Word build has no live events — press Update."}
        </span>
      </footer>

      {variableDialog && (
        <VariableDialog
          open
          mode={variableDialog.mode}
          initialName={variableDialog.mode === "rename" ? variableDialog.name : ""}
          existingNames={
            variableDialog.mode === "rename"
              ? existingNames.filter((name) => name !== variableDialog.name)
              : existingNames
          }
          busy={wc.busy}
          onDismiss={() => setVariableDialog(null)}
          onSubmit={(name, value) => {
            if (variableDialog.mode === "create") {
              void wc.addVariable(name, value);
            } else {
              void wc.changeName(variableDialog.id, name);
            }
            setVariableDialog(null);
          }}
        />
      )}

      {calcDialog && (
        <CalculationDialog
          open
          mode={calcDialog.mode}
          initial={calcDialog.mode === "edit" ? calcDialog.calc : undefined}
          state={doc}
          busy={wc.busy}
          onDismiss={() => setCalcDialog(null)}
          onSubmit={(input) => {
            if (calcDialog.mode === "create") {
              void wc.addCalculation(input);
            } else {
              void wc.editCalculation(calcDialog.calc.id, input);
            }
            setCalcDialog(null);
          }}
        />
      )}

      <Dialog open={flattenOpen} onOpenChange={(_, data) => setFlattenOpen(data.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Flatten to plain text</DialogTitle>
            <DialogContent>
              <p className="wc-hint">
                Every calculation field is replaced with its current value and stops being a field. This
                cannot be undone with Word&apos;s Undo after you close the document, so save a copy first.
              </p>
              <Checkbox
                checked={flattenVariables}
                onChange={(_, data) => setFlattenVariables(data.checked === true)}
                label="Also remove the variable fields"
              />
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setFlattenOpen(false)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                onClick={() => {
                  setFlattenOpen(false);
                  void wc.flatten(flattenVariables);
                }}
              >
                Flatten
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
