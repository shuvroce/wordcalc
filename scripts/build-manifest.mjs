import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(await readFile(path.join(root, "app.config.json"), "utf8"));
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));

const dev = process.argv.includes("--dev");
const baseUrl = dev
  ? config.devUrl
  : `https://${config.githubOwner}.github.io/${config.githubRepo}`;
const origin = new URL(baseUrl).origin;

const template = await readFile(path.join(root, "manifest.template.xml"), "utf8");
const xml = template
  .replaceAll("__BASE_URL__", baseUrl.replace(/\/$/, ""))
  .replaceAll("__ORIGIN__", origin)
  .replaceAll("__OWNER__", config.githubOwner)
  .replaceAll("__REPO__", config.githubRepo)
  .replace(/<Version>[^<]+<\/Version>/, `<Version>${pkg.version}.0</Version>`);

const output = path.join(root, dev ? "manifest.dev.xml" : "manifest.xml");
await writeFile(output, xml, "utf8");

console.log(`Wrote ${path.relative(root, output)} -> ${baseUrl}`);
