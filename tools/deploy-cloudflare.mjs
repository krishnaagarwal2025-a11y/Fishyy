import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { parseEnv } from "node:util";
import "./cloud-assets.mjs";

const dryRun = process.argv.includes("--dry-run");
const withTinyFish = process.argv.includes("--with-tinyfish");
const args = ["node_modules/wrangler/bin/wrangler.js", "deploy"];
let secretDirectory;
try {
  if (dryRun) {
    args.push("--dry-run", "--outdir", ".wrangler/fishyy-build");
  } else {
    try {
      await writeFile(
        ".fishyy-access",
        randomBytes(24).toString("base64url") + "\n",
        { flag: "wx", mode: 0o600 },
      );
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const FISHYY_ACCESS_CODE = (
      await readFile(".fishyy-access", "utf8")
    ).trim();
    if (!/^[A-Za-z0-9_-]{32,}$/.test(FISHYY_ACCESS_CODE))
      throw new Error("Invalid workspace access code in .fishyy-access");
    await mkdir(".wrangler", { recursive: true });
    secretDirectory = await mkdtemp(".wrangler/fishyy-secrets-");
    const secrets = join(secretDirectory, "secrets.json");
    const bindings = { FISHYY_ACCESS_CODE };
    if (withTinyFish) {
      const { TINYFISH_API_KEY } = parseEnv(await readFile(".env", "utf8"));
      if (!TINYFISH_API_KEY) throw new Error("TINYFISH_API_KEY is missing from .env");
      bindings.TINYFISH_API_KEY = TINYFISH_API_KEY;
    }
    await writeFile(
      secrets,
      JSON.stringify(bindings),
      { mode: 0o600 },
    );
    args.push("--secrets-file", secrets);
  }
  const child = spawn(process.execPath, args, { stdio: "inherit" });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
} finally {
  if (secretDirectory) {
    await rm(join(secretDirectory, "secrets.json"), { force: true });
    const { rmdir } = await import("node:fs/promises");
    await rmdir(secretDirectory);
  }
}
