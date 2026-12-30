import { test, after } from "node:test";
import assert from "node:assert/strict";
import { run } from "./run.mjs";

import { fixture, server } from "./mock.mjs";
const mock = await server();
mock.venue = "binance";
after(mock.close);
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
    "watch --exchanges binance --interval-ms 250 --duration-ms 2500",
  );
  delete mock.reply;
  assert.equal(result.code, 0);
  const events = result.out
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.equal(events.length, 2);
  assert.deepEqual(events[0].signals, ["bid-imbalance", "bid-wall@99.97"]);
  assert.ok(calls >= 4 && calls <= 11);
});
test("watch deadline aborts a stalled SDK request", async () => {
  mock.hang = true;
  const result = await run("watch --exchanges binance --duration-ms 120");
  delete mock.hang;
  assert.equal(result.code, 1);
  assert.equal(result.out, "");
});
test("watch reports both sides of cross-venue divergence and excludes stale books", async () => {
  mock.reply = (req) => {
    if (req.path.includes("order_book"))
      return { ...fixture({ venue: "gateio" }, req), update: 1 };
    if (req.path.includes("orderbook"))
      return {
        retCode: 0,
        result: { b: [["109", "1"]], a: [["111", "1"]], ts: Date.now() },
      };
    return fixture(mock, req);
  };
  const args = "--exchanges bybit,binance,gateio --levels 1";
  const { rows, errors } = JSON.parse((await run("scan --json " + args)).out);
  assert.equal(rows.length, 2);
  assert.match(errors[0].error, /stale/);
  const result = await run(
    "watch " + args + " --duration-ms 1200 --interval-ms 200 --imbalance 1",
  );
  delete mock.reply;
  assert.equal(result.code, 0);
  assert.deepEqual(
    result.out
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l).signals),
    [["high-divergence"], ["low-divergence"]],
  );
});
