import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createZip } from "./zip.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const version = pkg.version;

const releaseDir = path.join(root, "release");
const stageDir = path.join(releaseDir, `WordCalc-${version}`);

const files = [
  { source: "manifest.xml", executable: false },
  { source: "installer/install-windows.ps1", executable: false },
  { source: "installer/uninstall-windows.ps1", executable: false },
  { source: "installer/install-mac.command", executable: true },
  { source: "installer/uninstall-mac.command", executable: true },
  { source: "installer/README.md", executable: false },
];

await rm(stageDir, { recursive: true, force: true });
await mkdir(stageDir, { recursive: true });

const entries = [];
for (const file of files) {
  const data = await readFile(path.join(root, file.source));
  const name = path.basename(file.source);
  await writeFile(path.join(stageDir, name), data, {
    mode: file.executable ? 0o755 : 0o644,
  });
  entries.push({ name, data, executable: file.executable });
}

const zipPath = path.join(releaseDir, `WordCalc-${version}.zip`);
await writeFile(zipPath, createZip(entries));

console.log(`Packaged ${entries.length} files`);
console.log(`  ${path.relative(root, stageDir)}/`);
console.log(`  ${path.relative(root, zipPath)}`);
