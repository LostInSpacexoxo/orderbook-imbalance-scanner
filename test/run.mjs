import { spawn } from "node:child_process";
import { once } from "node:events";
export async function run(args, env = {}) {
  const child = spawn(
    process.execPath,
    ["--import", "./test/loopback.mjs", "dist/cli.js", ...args.split(" ")],
    { env: { MOCK_PORT: process.env.MOCK_PORT, ...env }, timeout: 5000 },
  );
  let out = "",
    err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  const [code] = await once(child, "close");
  return { out, err, code };
}
