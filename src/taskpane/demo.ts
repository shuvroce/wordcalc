import { useCallback, useMemo, useState } from "react";
import { DEFAULT_FORMAT, type CalcFormat } from "../engine";
import { computeState, type DocumentState } from "../word/compute";
import { renameInExpression } from "../word/tags";
import type { ScanResult } from "../word/scan";
import { parseVariableText } from "../word/values";
import type { CalculationInput, Notice, WordCalcApi } from "./state";

interface DemoVariable {
  id: number;
  name: string;
  text: string;
}

interface DemoCalc {
  id: number;
  expression: string;
  name?: string;
  format: CalcFormat;
}

interface DemoData {
  variables: DemoVariable[];
  calculations: DemoCalc[];
  texts: Map<number, string>;
}

const DEMO_VARIABLES: DemoVariable[] = [
  { id: 1, name: "subtotal", text: "1,250.00" },
  { id: 2, name: "tax_rate", text: "0.2" },
  { id: 3, name: "client", text: "Acme Ltd" },
  { id: 4, name: "months", text: "12" },
];

const DEMO_CALCS: DemoCalc[] = [
  {
    id: 101,
    expression: "subtotal * tax_rate",
    name: "tax",
    format: { ...DEFAULT_FORMAT, decimals: 2, thousands: true, prefix: "$" },
  },
  {
    id: 102,
    expression: "subtotal + tax",
    name: "total",
    format: { ...DEFAULT_FORMAT, decimals: 2, thousands: true, prefix: "$" },
  },
  {
    id: 103,
    expression: '"Invoice for " & client',
    format: { ...DEFAULT_FORMAT },
  },
  {
    id: 104,
    expression: "TODAY()",
    format: { ...DEFAULT_FORMAT, date: "d mmm yyyy" },
  },
  {
    id: 105,
    expression: "total / months",
    name: "monthly",
    format: { ...DEFAULT_FORMAT, decimals: 2, prefix: "$" },
  },
  {
    id: 106,
    expression: "mystery_value * 2",
    format: { ...DEFAULT_FORMAT },
  },
];

function initialState(): DemoData {
  return {
    variables: DEMO_VARIABLES.map((variable) => ({ ...variable })),
    calculations: DEMO_CALCS.map((calc) => ({ ...calc, format: { ...calc.format } })),
    texts: new Map(),
  };
}

function toScan(data: DemoData): ScanResult {
  return {
    variables: data.variables.map((variable) => ({
      id: variable.id,
      name: variable.name,
      tag: `wc1:v:${variable.name}`,
      title: `WordCalc variable: ${variable.name}`,
      text: variable.text,
      value: parseVariableText(variable.text),
      needsTagRepair: false,
    })),
    calculations: data.calculations.map((calc) => ({
      id: calc.id,
      tag: "wc1:c",
      title: `=${calc.expression}`,
      text: data.texts.get(calc.id) ?? "",
      expression: calc.expression,
      name: calc.name,
      format: calc.format,
      hasMeta: true,
    })),
    controlsById: new Map(),
  };
}

function applyResults(data: DemoData): DemoData {
  const { state } = computeState(toScan(data));
  const texts = new Map<number, string>();
  for (const calc of state.calculations) texts.set(calc.id, calc.display);
  return { ...data, texts };
}

function viewState(data: DemoData): DocumentState {
  const { state } = computeState(toScan(data));
  return state;
}

export function useDemoCalc(): WordCalcApi {
  const [data, setData] = useState<DemoData>(() => applyResults(initialState()));
  const [notice, setNotice] = useState<Notice | undefined>({
    intent: "info",
    text: "Preview mode — no document is connected. Open WordCalc inside Word for the real thing.",
  });

  const state = useMemo(() => viewState(data), [data]);

  const update = useCallback((mutate: (draft: DemoData) => DemoData) => {
    setData((previous) => applyResults(mutate(previous)));
  }, []);

  const recalc = useCallback(async () => {
    update((previous) => ({ ...previous }));
    setNotice({ intent: "success", text: "Everything is already up to date." });
  }, [update]);

  return {
    status: "ready",
    error: undefined,
    doc: state,
    busy: false,
    autoRecalc: true,
    highlightOn: false,
    notice,
    dismissNotice: () => setNotice(undefined),
    refresh: async () => undefined,
    recalc,
    addVariable: async (name, value) => {
      update((previous) => ({
        ...previous,
        variables: [
          ...previous.variables,
          { id: Date.now(), name, text: value },
        ],
      }));
      setNotice({ intent: "success", text: `Variable "${name}" added.` });
    },
    addCalculation: async (input: CalculationInput) => {
      update((previous) => ({
        ...previous,
        calculations: [
          ...previous.calculations,
          { id: Date.now(), expression: input.expression, name: input.name, format: input.format },
        ],
      }));
      setNotice({ intent: "success", text: "Calculation added." });
    },
    editCalculation: async (id, input) => {
      update((previous) => ({
        ...previous,
        calculations: previous.calculations.map((calc) =>
          calc.id === id
            ? { id, expression: input.expression, name: input.name, format: input.format }
            : calc,
        ),
      }));
      setNotice({ intent: "success", text: "Calculation updated." });
    },
    editVariableValue: async (id, text) => {
      update((previous) => ({
        ...previous,
        variables: previous.variables.map((variable) =>
          variable.id === id ? { ...variable, text } : variable,
        ),
      }));
      setNotice({ intent: "success", text: "Value updated." });
    },
    changeName: async (id, name) => {
      update((previous) => {
        const target = previous.variables.find((variable) => variable.id === id);
        if (!target) return previous;
        return {
          ...previous,
          variables: previous.variables.map((variable) =>
            variable.id === id ? { ...variable, name } : variable,
          ),
          calculations: previous.calculations.map((calc) => ({
            ...calc,
            expression: renameInExpression(calc.expression, target.name, name).expression,
          })),
        };
      });
      setNotice({ intent: "success", text: `Renamed to "${name}".` });
    },
    remove: async (id) => {
      update((previous) => ({
        ...previous,
        variables: previous.variables.filter((variable) => variable.id !== id),
        calculations: previous.calculations.filter((calc) => calc.id !== id),
        texts: new Map([...previous.texts].filter(([key]) => key !== id)),
      }));
      setNotice({ intent: "success", text: "Field removed." });
    },
    reveal: async () => {
      setNotice({ intent: "info", text: "In Word this scrolls to the field." });
    },
    repair: async () => {
      setNotice({ intent: "success", text: "Nothing needed repairing." });
    },
    flatten: async () => {
      setNotice({ intent: "success", text: "In Word this would replace fields with plain text." });
    },
    toggleHighlight: async () => {
      setNotice({ intent: "info", text: "Highlighting is only available inside Word." });
    },
  };
}
