import { test, after } from "node:test";
import assert from "node:assert/strict";
import { server } from "./mock.mjs";
import { venues, readBook } from "../dist/index.js";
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
        ["gateio", "kucoin", "okx", "htx", "kraken"].includes(venue);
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
