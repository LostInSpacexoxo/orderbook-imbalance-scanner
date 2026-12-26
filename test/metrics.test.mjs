import test from "node:test";
import assert from "node:assert/strict";
import { analyze, compare } from "../dist/index.js";

const book = {
  venue: "gateio",
  symbol: "BTC",
  instrument: "BTC_USDT",
  market: "spot",
  timestamp: Date.now(),
  bids: [
    ["99", "3"],
    ["98", "1"],
    ["97", "11"],
  ],
  asks: [
    ["101", "1"],
    ["102", "2"],
    ["103", "2"],
  ],
};

test("size, notional, band boundaries, spread and microprice", () => {
  const m = analyze(book, { bandBps: 100, wallMultiple: 3 });
  assert.equal(m.sizeImbalance, "0.5");
  assert.equal(m.bidNotional, "1462");
  assert.equal(m.askNotional, "511");
  assert.equal(m.band.sizeImbalance, "0.5");
  assert.equal(m.band.notionalImbalance, "0.492462311557788945");
  assert.equal(m.microprice, "100.5");
  assert.equal(m.microBps, "50");
  assert.equal(m.spreadBps, "200");
  assert.deepEqual(m.walls, [
    {
      side: "bid",
      price: "97",
      size: "11",
      notional: "1067",
      distanceBps: "300",
    },
  ]);
  assert.equal(
    analyze(book, { wallMultiple: 3, baseline: "mean" }).walls.length,
    0,
  );
  assert.equal(analyze(book, { bandBps: 1 }).band.sizeImbalance, null);
  assert.equal(analyze(book, { levels: 1 }).bidSize, "3");
});
test("invalid books and decimals", () => {
  for (const bids of [
    [],
    [["101", "1"]],
    [["102", "1"]],
    [["NaN", "1"]],
    [["1", "-1"]],
  ])
    assert.throws(() => analyze({ ...book, bids }));
  assert.throws(() => analyze({ ...book, timestamp: 1 }), /stale/);
  const precise = analyze({
    ...book,
    bids: [["0.1", "0.2"]],
    asks: [["0.2", "0.1"]],
  });
  assert.equal(precise.bidNotional, "0.02");
  assert.equal(precise.notionalImbalance, "0");
});
test("median groups by market and symbol, with strict outlier threshold", () => {
  const row = (v, price, symbol = "BTC") => ({
    ...analyze(book),
    venue: v,
    microprice: price,
    symbol,
  });
  const rows = compare(
    [row("okx", "99"), row("kraken", "101"), row("bybit", "110", "ETH")],
    99,
  );
  assert.deepEqual(
    rows.map((x) => [x.crossBps, x.outlier]),
    [
      ["-100", true],
      ["100", true],
      [null, false],
    ],
  );
  assert.equal(
    compare(
      [row("okx", "99"), row("kraken", "101"), row("bybit", "100")],
      100,
    )[0].outlier,
    false,
  );
});
