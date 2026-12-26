import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fixture, server } from "./mock.mjs";
const mock = await server();
mock.venue = "binance";
after(mock.close);
async function run(args, env = {}) {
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
test("help, exchanges and usage errors", async () => {
  assert.match((await run("--help")).out, /--live/);
  assert.equal((await run("exchanges")).out.trim().split("\n").length, 10);
  for (const args of [
    "bad",
    "scan --live",
    "scan --levels 0",
    "scan --levels 2 --levels 1",
    "watch --duration-ms NaN",
    "plan --exchange unknown",
    "plan --live=false",
    "scan --symbols BTC/USD",
  ])
    assert.equal((await run(args)).code, 2, args);
});
test("real CLI scan renders a table and JSON, invalid books exit 1", async () => {
  const args = "scan --exchanges binance --band-bps 20";
  const result = await run(args);
  assert.equal(result.code, 0);
  assert.match(result.out, /bid@99.97/);
  assert.equal(
    JSON.parse((await run(args + " --json")).out).rows[0].band.bidSize,
    "11",
  );
  mock.reply = () => ({ bids: [], asks: [] });
  assert.equal((await run(args)).code, 1);
  delete mock.reply;
});
test("watch emits bounded NDJSON on crossings only, rearming after reset", async () => {
  let calls = 0;
  mock.reply = (req) => {
    const b = fixture(mock, req);
    if (++calls === 3) b.bids[0][1] = "1";
    return b;
  };
  const result = await run(
    "watch --exchanges binance --interval-ms 75 --duration-ms 600",
  );
  delete mock.reply;
  assert.equal(result.code, 0);
  const events = result.out
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.equal(events.length, 2);
  assert.deepEqual(events[0].signals, ["bid-imbalance", "bid-wall@99.97"]);
  assert.ok(calls >= 4 && calls <= 9);
});
