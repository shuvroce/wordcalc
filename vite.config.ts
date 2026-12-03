import { fileURLToPath } from "node:url";
import type { ServerOptions } from "node:https";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import appConfig from "./app.config.json";

const entry = (name: string) => fileURLToPath(new URL(name, import.meta.url));

/**
 * Local development needs a certificate Word trusts, which
 * `office-addin-dev-certs` installs. A plain `vite build` works without it.
 */
async function loadDevCertificate(): Promise<ServerOptions | undefined> {
  if (process.platform === "linux") {
    // Word does not run on Linux, so there is nothing to trust the certificate.
    // The dev server still starts on http so the pane can be previewed.
    console.warn(
      "[wordcalc] Running on Linux: serving over http. Use ?demo=1 to preview the pane in a browser.",
    );
    return undefined;
  }

  try {
    const module = (await import("office-addin-dev-certs")) as unknown as {
      getHttpsServerOptions?: () => Promise<ServerOptions>;
      default?: { getHttpsServerOptions?: () => Promise<ServerOptions> };
    };
    const getOptions = module.getHttpsServerOptions ?? module.default?.getHttpsServerOptions;
    return getOptions ? await getOptions() : undefined;
  } catch {
    return undefined;
  }
}

const isBuildCommand = process.argv.includes("build");
const https = process.env.VITEST || isBuildCommand ? undefined : await loadDevCertificate();

export default defineConfig(({ mode }) => ({
  base: mode === "production" ? `/${appConfig.githubRepo}/` : "/",
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    https,
    cors: true,
  },
  preview: {
    port: 3000,
    strictPort: true,
    https,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        landing: entry("index.html"),
        taskpane: entry("taskpane.html"),
        commands: entry("commands.html"),
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));
