import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, "..");
const srcDir = path.join(backendRoot, "src");
const testsDir = path.join(backendRoot, "tests");
const outDir = path.join(backendRoot, ".tmp-tests");

function walkTsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      results.push(full);
    }
  }
  return results;
}

fs.rmSync(outDir, { recursive: true, force: true });

await esbuild.build({
  entryPoints: walkTsFiles(srcDir),
  outdir: outDir,
  outbase: srcDir,
  format: "cjs",
  platform: "node",
  target: "node20",
  logLevel: "silent",
});

const testFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith(".test.mjs"))
  .sort()
  .map((name) => path.join(testsDir, name));

if (testFiles.length === 0) {
  console.error("No *.test.mjs files found under backend/tests/");
  process.exit(1);
}

const run = spawnSync(process.execPath, ["--test", ...testFiles], {
  cwd: backendRoot,
  stdio: "inherit",
});

process.exit(run.status ?? 1);
