import { copyFile, mkdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = path.join(root, "manifest.dev.xml");

async function main() {
  const xml = await readFile(manifest, "utf8");
  const id = /<Id>([^<]+)<\/Id>/.exec(xml)?.[1];
  if (!id) throw new Error("Could not read the add-in id from manifest.dev.xml");

  if (process.platform === "win32") {
    const target = path.join(process.env.LOCALAPPDATA ?? "", "WordCalc", "manifest.xml");
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(manifest, target);

    const key = "HKCU\\SOFTWARE\\Microsoft\\Office\\16.0\\Wef\\Developer";
    execFileSync("reg", ["add", key, "/v", id, "/t", "REG_SZ", "/d", target, "/f"], {
      stdio: "inherit",
    });
    execFileSync("reg", ["add", key, "/v", "RefreshAddins", "/t", "REG_DWORD", "/d", "1", "/f"], {
      stdio: "inherit",
    });

    console.log(`Sideloaded WordCalc from ${target}`);
    console.log("Restart Word to pick it up.");
    return;
  }

  if (process.platform === "darwin") {
    const wef = path.join(
      homedir(),
      "Library/Containers/com.microsoft.Word/Data/Documents/wef",
    );
    await mkdir(wef, { recursive: true });
    const target = path.join(wef, "WordCalc.xml");
    await copyFile(manifest, target);
    console.log(`Sideloaded WordCalc to ${target}`);
    console.log("Restart Word to pick it up.");
    return;
  }

  console.log("Sideloading needs Word on Windows or macOS.");
  console.log("Run `npm run dev` on the machine that has Word, or build and install the package there.");
}

await main();
