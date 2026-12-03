import type { ReactElement } from "react";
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
import { useWordCalc } from "./state";
import "./styles.css";

function preferredTheme() {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? webDarkTheme : webLightTheme;
}

function ConnectedPane() {
  return <App api={useWordCalc()} />;
}

function DemoPane() {
  return <App api={useDemoCalc()} />;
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
  root.render(
    <FluentProvider theme={preferredTheme()} applyStylesToPortals={false}>
      {element}
    </FluentProvider>,
  );
}

const wantsDemo = new URLSearchParams(window.location.search).has("demo");

if (wantsDemo) {
  // `?demo=1` previews the pane in a plain browser, which is handy when the
  // development machine does not have Word installed.
  mount(<DemoPane />);
} else if (typeof Office === "undefined") {
  mount(
    <BootError detail="The Office library did not load. Check the connection, then reload the pane." />,
  );
} else {
  Office.onReady((info) => {
    if (info.host === Office.HostType.Word) mount(<ConnectedPane />);
    else mount(<BootError detail="WordCalc only runs in Microsoft Word." />);
  });

  window.setTimeout(() => {
    mount(<BootError detail="Word did not respond. Close and reopen the task pane." />);
  }, 10000);
}
