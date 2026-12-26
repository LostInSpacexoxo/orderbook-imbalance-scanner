import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const cwd = mkdtempSync(join(tmpdir(), "scanner-package-"));
const npm = (args, dir) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: dir,
    encoding: "utf8",
    timeout: 120000,
  });
try {
  const [{ filename }] = JSON.parse(
    npm(["pack", "--json", "--pack-destination", cwd], process.cwd()),
  );
  writeFileSync(join(cwd, "package.json"), '{"private":true}');
  npm(
    ["install", "--ignore-scripts", "--no-audit", "--no-fund", "./" + filename],
    cwd,
  );
  const help = execFileSync(
    join(cwd, "node_modules", ".bin", "orderbook-imbalance-scanner"),
    ["--help"],
    { cwd, encoding: "utf8", timeout: 10000 },
  );
  assert.match(help, /orderbook-imbalance-scanner 0\.1\.0/);
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import {scan,plan,watch,venues} from "orderbook-imbalance-scanner"; if (venues.length!==10||![scan,plan,watch].every(v=>typeof v==='function'))process.exit(1)`,
    ],
    { cwd, timeout: 10000 },
  );
  console.log(
    filename + " installed with scripts disabled. CLI and ESM import passed.",
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
