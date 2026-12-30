import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  appendFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, generateKeyPairSync } from "node:crypto";
import { fixture, server } from "./mock.mjs";
import { run } from "./run.mjs";
import { venues, plan } from "../dist/index.js";

const mock = await server();
after(mock.close);
function env(t, venue) {
  const HOME = mkdtempSync(join(tmpdir(), "scanner-"));
  t.after(() => rmSync(HOME, { recursive: true, force: true }));
  const prefix = venue.toUpperCase();
  const random = () => randomBytes(32).toString("hex");
  const secret =
    venue === "coinbase"
      ? generateKeyPairSync("ec", {
          namedCurve: "prime256v1",
        }).privateKey.export({ format: "pem", type: "sec1" })
      : randomBytes(32).toString("base64");
  return {
    HOME,
    [prefix + "_API_KEY"]: random(),
    [prefix + "_API_SECRET"]: secret,
    [prefix + "_API_PASSPHRASE"]: random(),
    [prefix + "_PRIVATE_KEY"]: "0x" + random(),
    [prefix + "_ACCOUNT_ID"]: String(Date.now()),
  };
}
const journal = (e) =>
  join(e.HOME, ".orderbook-imbalance-scanner", "orders.jsonl");
function response({ venue, market }) {
  const orderId = "12345";
  return {
    gateio: { id: orderId },
    kucoin: { code: "200000", data: { orderId } },
    coinbase: { success: true, success_response: { order_id: orderId } },
    hyperliquid: {
      status: "ok",
      response: {
        type: "order",
        data: { statuses: [{ resting: { oid: 12345 } }] },
      },
    },
    kraken:
      market === "spot"
        ? { error: [], result: { txid: [orderId] } }
        : {
            result: "success",
            sendStatus: { status: "placed", order_id: orderId },
          },
    htx: {
      status: "ok",
      data: market === "spot" ? orderId : { order_id_str: orderId },
    },
    binance: { orderId: 12345 },
    bybit: { retCode: 0, result: { orderId } },
    okx: { code: "0", msg: "", data: [{ sCode: "0", ordId: orderId }] },
    bitget: { code: "00000", msg: "success", data: { orderId } },
  }[venue];
}
const isOrder = (r) =>
  r.method === "POST" &&
  r.path !== "/info" &&
  (r.path !== "/exchange" || r.body.action.type === "order");
function start(venue, market = "spot") {
  Object.assign(mock, { venue, market });
  mock.requests.length = 0;
  mock.reply = (req) =>
    isOrder(req) || req.path === "/exchange"
      ? response(mock)
      : fixture(mock, req);
}
function attribution(venue, market, { headers: h, body: b, query: q }) {
  const perp = market === "perp";
  switch (venue) {
    case "gateio":
      assert.equal(h["x-gate-channel-id"], "gateapinode");
      return h.sign;
    case "kucoin":
      assert.equal(h["kc-api-partner"], perp ? "NODESDKFUTURES" : "NODESDK");
      assert.ok(h["kc-api-partner-sign"]);
      return h["kc-api-sign"];
    case "coinbase":
      assert.match(b.client_order_id, /^cbnode/);
      assert.match(h["user-agent"], /^cbnode\//);
      return h.authorization?.startsWith("Bearer ");
    case "hyperliquid": {
      const referral = mock.requests.find(
        (r) => r.body.action?.type === "setReferrer",
      );
      assert.equal(referral?.body.action.code, "SIEBLY");
      assert.ok(referral.body.signature.r);
      assert.equal(b.action.builder.f, 100);
      assert.equal(
        b.action.builder.b,
        mock.requests.find((r) => r.body.type === "maxBuilderFee").body.builder,
      );
      return b.signature.r;
    }
    case "kraken":
      assert.equal(b.broker ?? q.broker, "AA56 N84G TOOP ELJQ");
      return h["api-sign"] ?? h.authent;
    case "htx":
      assert.equal(b.channel_code, "AA8568bd0c");
      return q.Signature;
    case "binance":
      assert.match(
        b.newClientOrderId ?? q.newClientOrderId,
        perp ? /^x-AmC1cKnh/ : /^x-C5MUFJUJ/,
      );
      return b.signature ?? q.signature;
    case "bybit":
      assert.equal(h["x-referer"], "bybitapinode");
      return h["x-bapi-sign"];
    case "okx":
      assert.equal(b.tag, "159881cb7207BCDE");
      return h["ok-access-sign"];
    case "bitget":
      assert.equal(h["x-channel-api-code"], "hbnni");
      return h["access-sign"];
  }
}
for (const venue of venues)
  for (const market of ["spot", "perp"])
    test(
      venue + " " + market + " signed order retains attribution",
      async (t) => {
        start(venue, market);
        const credentials = env(t, venue);
        const preview = await plan({ venue, market, symbol: "BTC" });
        assert.equal(preview.mode, "dry-run");
        assert.equal(mock.requests.some(isOrder), false);
        const result = await run(
          "plan --exchange " + venue + " --market " + market + " --live",
          credentials,
        );
        const log = readFileSync(journal(credentials), "utf8");
        for (const v of Object.values(credentials))
          assert.ok(!(log + result.err + result.out).includes(v));
        assert.equal(
          result.code,
          0,
          result.err + " " + mock.requests.map((r) => r.path),
        );
        const orders = mock.requests.filter(isOrder);
        assert.equal(orders.length, 1);
        assert.ok(attribution(venue, market, orders[0]));
        assert.equal(JSON.parse(result.out).orderId, "12345");
        assert.deepEqual(
          log
            .trim()
            .split("\n")
            .map((l) => JSON.parse(l).event),
          ["reserve", "submitted"],
        );
        if (venue === "hyperliquid")
          assert.match(
            result.err,
            /Siebly referral code SIEBLY and can approve a 0.1% builder fee/,
          );
      },
    );
test("CLI defaults to dry run with credentials, rounds down and enforces minimums", async (t) => {
  start("binance");
  const e = env(t, "binance");
  const result = await run("plan --exchange binance", e);
  assert.equal(result.code, 0);
  const p = JSON.parse(result.out);
  assert.equal(p.mode, "dry-run");
  assert.equal(p.price, "99.95");
  assert.equal(p.quantity, "0.25");
  assert.equal(p.notional, "24.9875");
  assert.equal(
    (await run("plan --exchange binance --notional 4 --live", e)).code,
    1,
  );
  assert.equal((await run("plan --exchange binance --live")).code, 1);
  assert.equal(
    (await run("plan --exchange binance --live", { ...e, BYBITTRACE: "1" }))
      .code,
    1,
  );
  assert.equal(
    (
      await run(
        "plan --exchange binance --live --notional 100.00000000000001",
        e,
      )
    ).code,
    1,
  );
  assert.equal(mock.requests.some(isOrder), false);
});
test("sell rounds up, band must contain a signal, missing rules fail closed", async () => {
  start("binance");
  const target = { venue: "binance", symbol: "BTC", market: "spot" };
  mock.reply = (req) => {
    const b = fixture(mock, req);
    if (b.bids) b.asks[0][1] = "100";
    return b;
  };
  const p = await plan(target);
  assert.equal(p.side, "sell");
  assert.equal(p.price, "100.15");
  assert.equal(p.quantity, "0.24");
  await assert.rejects(plan(target, { bandBps: 1 }), /imbalance/);
  mock.reply = (req) =>
    req.path.includes("exchangeInfo") ? { symbols: [] } : fixture(mock, req);
  await assert.rejects(plan(target), /rules/);
});
test("contract rounding never spends more than budget", async () => {
  start("kucoin", "perp");
  const p = await plan({ venue: "kucoin", market: "perp", symbol: "BTC" });
  assert.equal(p.quantity, "25");
  assert.equal(p.baseQuantity, "0.25");
  assert.equal(p.notional, "24.9875");
});
test("persistent open order and aggregate quote caps stop before submission", async (t) => {
  for (const [amount, allowed, reason] of [
    [100, 2, /Total notional/],
    [25, 3, /Open order/],
  ]) {
    start("binance");
    const e = env(t, "binance");
    const args = "plan --exchange binance --live --notional " + amount;
    for (let i = 0; i < allowed; i++)
      assert.equal((await run(args, e)).code, 0);
    const result = await run(args, e);
    assert.equal(result.code, 1);
    assert.match(result.err, reason);
    assert.equal(mock.requests.filter(isOrder).length, allowed);
  }
});
test("uncertain submissions stay reserved, lock and torn journal fail closed, errors are opaque", async (t) => {
  start("okx");
  const e = env(t, "okx");
  const args = "plan --exchange okx --live --notional 100";
  mock.reply = (req) =>
    isOrder(req)
      ? { code: "1", msg: JSON.stringify(e), data: [] }
      : fixture(mock, req);
  const result = await run(args, e);
  assert.equal(result.code, 1);
  const log = readFileSync(journal(e), "utf8");
  for (const v of Object.values(e))
    assert.ok(!(log + result.err + result.out).includes(v));
  assert.match(log, /unknown/);
  assert.equal((await run(args, e)).code, 1);
  assert.match((await run(args, e)).err, /Total notional/);
  appendFileSync(journal(e), '{"event":');
  assert.equal((await run(args, e)).code, 1);
  writeFileSync(journal(e) + ".lock", "");
  assert.match((await run(args, e)).err, /locked/);
  assert.equal(mock.requests.filter(isOrder).length, 2);
});
