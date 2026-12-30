import { test, after } from "node:test";
import assert from "node:assert/strict";
import { server } from "./mock.mjs";
import { venues, readBook, plan } from "../dist/index.js";
import { snapshot } from "../dist/depth.js";
const mock = await server();
after(mock.close);
for (const venue of venues)
  for (const market of ["spot", "perp"])
    test(venue + " " + market + " public L2 and increments", async () => {
      const target = { venue, market, symbol: "BTC" };
      Object.assign(mock, target);
      mock.requests.length = 0;
      const b = await readBook(target, { levels: 2 });
      assert.equal(b.bids.length, 2);
      const contracts =
        market === "perp" &&
        ["gateio", "kucoin", "coinbase", "okx", "htx", "kraken"].includes(
          venue,
        );
      assert.deepEqual(b.bids[0], ["99.97", contracts ? "0.1" : "10"]);
      assert.deepEqual(b.asks[0], ["100.13", contracts ? "0.01" : "1"]);
      assert.ok(Math.abs(Date.now() - b.timestamp) < 5000);
      const r = (await snapshot(target, 5, true, AbortSignal.timeout(2000)))
        .rules;
      assert.equal(r.multiplier, contracts ? "0.01" : "1");
      assert.ok(mock.requests.length >= 2);
      for (const req of mock.requests) {
        assert.ok(
          req.method === "GET" ||
            (venue === "hyperliquid" && req.path === "/info"),
        );
        assert.doesNotMatch(
          JSON.stringify(req.headers),
          /api-key|signature|authorization/i,
        );
      }
    });
test("public contract depth needs a multiplier but no order increments", async () => {
  const target = { venue: "gateio", market: "perp", symbol: "BTC" };
  const contract = {
    name: "BTC_USDT",
    type: "direct",
    quanto_multiplier: "0.001",
  };
  mock.reply = (req) =>
    req.path.includes("contracts")
      ? contract
      : {
          update: Date.now(),
          bids: [{ p: "100", s: 2 }],
          asks: [{ p: "101", s: 1 }],
        };
  assert.equal((await readBook(target)).bids[0][1], "0.002");
  delete contract.quanto_multiplier;
  await assert.rejects(readBook(target), /unavailable/);
  delete mock.reply;
});
test("Coinbase perpetual plans use contract units and exclude dated futures", async () => {
  const target = { venue: "coinbase", market: "perp", symbol: "BTC" };
  Object.assign(mock, target);
  const p = await plan(target);
  assert.equal(p.instrument, "BIP-20DEC30-CDE");
  assert.equal(p.quantity, "25");
  assert.equal(p.baseQuantity, "0.25");
  mock.reply = () => ({ products: [] });
  await assert.rejects(readBook(target), /unavailable/);
  delete mock.reply;
});
