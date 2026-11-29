import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const fallbackId = "3f1c8a4e-5b2d-4c9a-9e7f-2a6b1d0c8e45";

async function main() {
  if (process.platform === "win32") {
    const target = path.join(process.env.LOCALAPPDATA ?? "", "WordCalc", "manifest.xml");
    const key = "HKCU\\SOFTWARE\\Microsoft\\Office\\16.0\\Wef\\Developer";
    try {
      execFileSync("reg", ["delete", key, "/v", fallbackId, "/f"], { stdio: "ignore" });
    } catch {
      // Nothing registered under that id.
    }
    execFileSync("reg", ["add", key, "/v", "RefreshAddins", "/t", "REG_DWORD", "/d", "1", "/f"], {
      stdio: "inherit",
    });
    await rm(path.dirname(target), { recursive: true, force: true });
    console.log("Removed the WordCalc sideload registration.");
    return;
  }

  if (process.platform === "darwin") {
    const target = path.join(
      homedir(),
      "Library/Containers/com.microsoft.Word/Data/Documents/wef/WordCalc.xml",
    );
    await rm(target, { force: true });
    console.log("Removed the WordCalc sideload manifest.");
    return;
  }

  console.log("Nothing to remove on this platform.");
}

await main();
