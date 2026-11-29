import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { FluentProvider, SSRProvider, webLightTheme } from "@fluentui/react-components";
import { App } from "./App";
import { useDemoCalc } from "./demo";

function DemoPane() {
  return <App api={useDemoCalc()} />;
}

describe("task pane", () => {
  it("renders the demo document without throwing", () => {
    const html = renderToString(
      <SSRProvider>
        <FluentProvider theme={webLightTheme}>
          <DemoPane />
        </FluentProvider>
      </SSRProvider>,
    );

    expect(html).toContain("WordCalc");
    expect(html).toContain("subtotal");
    expect(html).toContain("Variables");
    expect(html).toContain("Preview mode");
  });
});
