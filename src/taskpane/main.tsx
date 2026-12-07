import { useEffect, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import {
  Button,
  FluentProvider,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  webDarkTheme,
  webLightTheme,
} from "@fluentui/react-components";
import { App } from "./App";
import { useDemoCalc } from "./demo";
import { useWordCalc, type WordCalcApi } from "./state";
import "./styles.css";

type ThemeMode = "light" | "dark";

const THEME_KEY = "wordcalc.theme";

function loadThemeMode(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage can be unavailable in private or embedded contexts.
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

const initialThemeMode = loadThemeMode();
document.documentElement.dataset.theme = initialThemeMode;
document.documentElement.style.colorScheme = initialThemeMode;

function useThemeMode() {
  const [mode, setMode] = useState<ThemeMode>(initialThemeMode);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.colorScheme = mode;
    try {
      window.localStorage.setItem(THEME_KEY, mode);
    } catch {
      // Persisting the preference is optional.
    }
  }, [mode]);

  return [mode, setMode] as const;
}

function ThemedApp({ api }: { api: WordCalcApi }) {
  const [mode, setMode] = useThemeMode();

  return (
    <FluentProvider theme={mode === "dark" ? webDarkTheme : webLightTheme}>
      <App
        api={api}
        theme={mode}
        onToggleTheme={() => setMode((current) => (current === "dark" ? "light" : "dark"))}
      />
    </FluentProvider>
  );
}

function ThemedShell({ children }: { children: ReactElement }) {
  const [mode] = useThemeMode();
  return (
    <FluentProvider theme={mode === "dark" ? webDarkTheme : webLightTheme}>
      {children}
    </FluentProvider>
  );
}

function ConnectedPane() {
  return <ThemedApp api={useWordCalc()} />;
}

function DemoPane() {
  return <ThemedApp api={useDemoCalc()} />;
}

function BootError({ detail }: { detail?: string }) {
  return (
    <div className="wc-body">
      <MessageBar intent="error">
        <MessageBarBody>
          <MessageBarTitle>WordCalc could not start</MessageBarTitle>
          {detail ?? "Word did not respond. Close and reopen the task pane."}
        </MessageBarBody>
      </MessageBar>
      <Button onClick={() => window.location.reload()}>Reload the pane</Button>
    </div>
  );
}

const container = document.getElementById("root");
if (!container) throw new Error("Task pane root element is missing.");

const root = createRoot(container);
let mounted = false;

function mount(element: ReactElement) {
  if (mounted) return;
  mounted = true;
  root.render(element);
}

const wantsDemo = new URLSearchParams(window.location.search).has("demo");

if (wantsDemo) {
  // `?demo=1` previews the pane in a plain browser, which is handy when the
  // development machine does not have Word installed.
  mount(<DemoPane />);
} else if (typeof Office === "undefined") {
  mount(
    <ThemedShell>
      <BootError detail="The Office library did not load. Check the connection, then reload the pane." />
    </ThemedShell>,
  );
} else {
  Office.onReady((info) => {
    if (info.host === Office.HostType.Word) mount(<ConnectedPane />);
    else {
      mount(
        <ThemedShell>
          <BootError detail="WordCalc only runs in Microsoft Word." />
        </ThemedShell>,
      );
    }
  });

  window.setTimeout(() => {
    mount(
      <ThemedShell>
        <BootError detail="Word did not respond. Close and reopen the task pane." />
      </ThemedShell>,
    );
  }, 10000);
}
