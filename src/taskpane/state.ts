import { useCallback, useEffect, useRef, useState } from "react";
import type { CalcFormat } from "../engine";
import {
  attachAutoRecalc,
  deleteControl,
  detachAutoRecalc,
  flattenDocument,
  getDocumentState,
  insertCalculation,
  insertVariable,
  recalculateDocument,
  renameVariable,
  repairDocument,
  selectControl,
  setFieldHighlight,
  setVariableValue,
  updateCalculation,
  type DocumentState,
  type RecalcResult,
} from "../word";

export const EMPTY_DOC: DocumentState = {
  variables: [],
  calculations: [],
  problems: [],
};

export type Status = "loading" | "ready" | "error";

export interface Notice {
  intent: "success" | "warning" | "error" | "info";
  text: string;
}

export interface CalculationInput {
  expression: string;
  name?: string;
  format: CalcFormat;
}

function toState(result: RecalcResult): DocumentState {
  return {
    variables: result.variables,
    calculations: result.calculations,
    problems: result.problems,
  };
}

function messageOf(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const candidate = error as { debugInfo?: { message?: string }; message?: string };
    if (candidate.debugInfo?.message) return candidate.debugInfo.message;
    if (candidate.message) return candidate.message;
  }
  return String(error);
}

export function useWordCalc() {
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | undefined>();
  const [doc, setDoc] = useState<DocumentState>(EMPTY_DOC);
  const [busy, setBusy] = useState(false);
  const [autoRecalc, setAutoRecalc] = useState(false);
  const [highlightOn, setHighlightOn] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>();

  const mountedRef = useRef(true);
  /**
   * Word work is serialised: a blur commit followed by a click on Delete would
   * otherwise race, and one of the two actions would be silently dropped.
   */
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const result = queueRef.current.then(task, task);
    queueRef.current = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }, []);

  const applyResult = useCallback((result: RecalcResult) => {
    if (!mountedRef.current) return;
    setDoc(toState(result));
  }, []);

  const refresh = useCallback(
    () =>
      enqueue(async () => {
        try {
          const next = await getDocumentState();
          if (!mountedRef.current) return;
          setDoc(next);
          setStatus("ready");
          setError(undefined);
        } catch (caught) {
          if (!mountedRef.current) return;
          setStatus("error");
          setError(messageOf(caught));
        }
      }),
    [enqueue],
  );

  const recalc = useCallback(
    (options?: { silent?: boolean }) =>
      enqueue(async () => {
        if (!options?.silent) setBusy(true);
        try {
          const result = await recalculateDocument();
          applyResult(result);
          if (!options?.silent) {
            setNotice(
              result.problems.length > 0
                ? {
                    intent: "warning",
                    text: `Updated ${result.updated} field${result.updated === 1 ? "" : "s"}. ${result.problems.length} problem${result.problems.length === 1 ? "" : "s"} need attention.`,
                  }
                : {
                    intent: "success",
                    text:
                      result.updated === 0
                        ? "Everything is already up to date."
                        : `Updated ${result.updated} field${result.updated === 1 ? "" : "s"}.`,
                  },
            );
          }
        } catch (caught) {
          if (!options?.silent) {
            setNotice({ intent: "error", text: messageOf(caught) });
          }
        } finally {
          if (!options?.silent) setBusy(false);
        }
      }),
    [applyResult, enqueue],
  );

  useEffect(() => {
    mountedRef.current = true;

    void (async () => {
      try {
        const initial = await getDocumentState();
        if (!mountedRef.current) return;
        setDoc(initial);
        setStatus("ready");

        let supported = false;
        try {
          supported = await attachAutoRecalc(() => {
            void recalc({ silent: true });
          });
        } catch {
          // Live events are a convenience; the Update button still works.
          supported = false;
        }
        if (mountedRef.current) setAutoRecalc(supported);

        // Refresh stale values as soon as the pane opens.
        await recalc({ silent: true });
      } catch (caught) {
        if (!mountedRef.current) return;
        setStatus("error");
        setError(messageOf(caught));
      }
    })();

    return () => {
      mountedRef.current = false;
      void detachAutoRecalc();
    };
  }, [recalc]);

  const mutate = useCallback(
    (action: () => Promise<unknown>, success: (value: unknown) => Notice) =>
      enqueue(async () => {
        setBusy(true);
        try {
          const value = await action();
          const result = await recalculateDocument();
          applyResult(result);
          setNotice(success(value));
        } catch (caught) {
          setNotice({ intent: "error", text: messageOf(caught) });
        } finally {
          setBusy(false);
        }
      }),
    [applyResult, enqueue],
  );

  const addVariable = useCallback(
    (name: string, value: string) =>
      mutate(
        () => insertVariable(name, value),
        () => ({ intent: "success", text: `Variable "${name}" inserted at the cursor.` }),
      ),
    [mutate],
  );

  const addCalculation = useCallback(
    (input: CalculationInput) =>
      mutate(
        () => insertCalculation(input),
        () => ({ intent: "success", text: "Calculation inserted at the cursor." }),
      ),
    [mutate],
  );

  const editCalculation = useCallback(
    (id: number, input: CalculationInput) =>
      mutate(
        () => updateCalculation(id, input),
        () => ({ intent: "success", text: "Calculation updated." }),
      ),
    [mutate],
  );

  const editVariableValue = useCallback(
    (id: number, text: string) =>
      mutate(
        () => setVariableValue(id, text),
        () => ({ intent: "success", text: "Value updated." }),
      ),
    [mutate],
  );

  const changeName = useCallback(
    (id: number, name: string) =>
      mutate(
        () => renameVariable(id, name),
        (value) => {
          const replacements = (value as { replacements: number }).replacements;
          return {
            intent: "success",
            text:
              replacements > 0
                ? `Renamed to "${name}" and updated ${replacements} reference${replacements === 1 ? "" : "s"}.`
                : `Renamed to "${name}".`,
          };
        },
      ),
    [mutate],
  );

  const remove = useCallback(
    (id: number) =>
      mutate(
        () => deleteControl(id),
        () => ({ intent: "success", text: "Field removed from the document." }),
      ),
    [mutate],
  );

  const reveal = useCallback(async (id: number) => {
    try {
      await selectControl(id);
    } catch (caught) {
      setNotice({ intent: "error", text: messageOf(caught) });
    }
  }, []);

  const repair = useCallback(
    () =>
      mutate(
        () => repairDocument(),
        (value) => {
          const summary = value as {
            repairedTags: number;
            adoptedFormulas: number;
            removedMetadata: number;
          };
          const parts = [
            summary.repairedTags > 0 ? `${summary.repairedTags} tag(s) rebuilt` : "",
            summary.adoptedFormulas > 0 ? `${summary.adoptedFormulas} formula(s) recovered` : "",
            summary.removedMetadata > 0
              ? `${summary.removedMetadata} stale entr${summary.removedMetadata === 1 ? "y" : "ies"} removed`
              : "",
          ].filter(Boolean);
          return {
            intent: "success",
            text: parts.length > 0 ? `Repair finished: ${parts.join(", ")}.` : "Nothing needed repairing.",
          };
        },
      ),
    [mutate],
  );

  const flatten = useCallback(
    (removeVariables: boolean) =>
      mutate(
        () => flattenDocument(removeVariables),
        (value) => ({
          intent: "success",
          text: `Replaced ${(value as { flattened: number }).flattened} field(s) with plain text.`,
        }),
      ),
    [mutate],
  );

  const toggleHighlight = useCallback(
    () =>
      enqueue(async () => {
        setBusy(true);
        try {
          const enabled = !highlightOn;
          const result = await setFieldHighlight(enabled);
          setHighlightOn(enabled);
          setNotice({
            intent: "success",
            text: enabled
              ? result.highlighted === 0
                ? "There are no WordCalc fields to highlight."
                : `Highlighted ${result.highlighted} field${result.highlighted === 1 ? "" : "s"}.`
              : "Field highlights cleared.",
          });
        } catch (caught) {
          setNotice({ intent: "error", text: messageOf(caught) });
        } finally {
          setBusy(false);
        }
      }),
    [enqueue, highlightOn],
  );

  return {
    status,
    error,
    doc,
    busy,
    autoRecalc,
    highlightOn,
    notice,
    dismissNotice: () => setNotice(undefined),
    refresh,
    recalc,
    addVariable,
    addCalculation,
    editCalculation,
    editVariableValue,
    changeName,
    remove,
    reveal,
    repair,
    flatten,
    toggleHighlight,
  };
}

export type WordCalcApi = ReturnType<typeof useWordCalc>;
