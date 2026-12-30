import { randomUUID } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { snapshot, validate } from "./depth.js";
import {
  analyze,
  D,
  positive,
  bounded,
  fresh,
  settings,
  type Target,
  type Settings,
} from "./metrics.js";
import * as sdk from "./clients.js";

export const notice =
  "@siebly/hyperliquid-api sets the Siebly referral code SIEBLY and can approve a 0.1% builder fee.";
export const caps = Object.freeze({ order: 100, total: 200, open: 3 });
export class PlanError extends Error {}
export interface PlanOptions extends Settings {
  notional?: string;
  imbalance?: number;
}
export async function plan(target: Target, options: PlanOptions = {}) {
  validate(target);
  const config = settings(options);
  const threshold = bounded(options.imbalance ?? 0.3, 0, 1);
  const budget = positive(options.notional ?? "25");
  if (budget.gt(caps.order)) throw new PlanError("Per-order cap exceeded");
  const book = await snapshot(
    target,
    config.levels,
    true,
    AbortSignal.timeout(8000),
  ).catch(() => null);
  if (!book?.rules) throw new PlanError("Depth or trading rules unavailable");
  const metrics = analyze(book, config);
  const imbalance = new D(
    metrics.band ? (metrics.band.sizeImbalance ?? 0) : metrics.sizeImbalance!,
  );
  if (imbalance.isZero() || imbalance.abs().lt(threshold))
    throw new PlanError("No qualifying imbalance");
  const buy = imbalance.gt(0);
  const side: "buy" | "sell" = buy ? "buy" : "sell";
  const { lot, minQty, minValue, multiplier } = book.rules;
  const quote = positive(buy ? metrics.bestBid : metrics.bestAsk);
  let tick = positive(book.rules.tick);
  if (target.venue === "hyperliquid")
    tick = D.max(tick, new D(10).pow(Math.min(0, quote.e - 4)));
  const ticks = quote.div(tick);
  const price = (buy ? ticks.floor() : ticks.ceil()).times(tick);
  if (price.lte(0)) throw new PlanError("Invalid rounded price");
  // Round in exchange units. A contract may represent a fraction of a base asset.
  const qty = budget.div(price.times(multiplier).times(lot)).floor().times(lot);
  const baseQty = qty.times(multiplier),
    notional = baseQty.times(price);
  if (
    qty.lte(0) ||
    qty.lt(minQty) ||
    notional.lt(minValue) ||
    notional.gt(budget)
  )
    throw new PlanError("No valid size within budget and exchange minimums");
  return {
    mode: "dry-run" as const,
    venue: target.venue,
    symbol: target.symbol,
    market: target.market,
    instrument: book.instrument,
    timestamp: book.timestamp,
    imbalance: imbalance.toFixed(),
    side,
    price: price.toFixed(),
    quantity: qty.toFixed(),
    baseQuantity: baseQty.toFixed(),
    notional: notional.toFixed(),
    postOnly: true,
  };
}
export type Plan = Awaited<ReturnType<typeof plan>>;

function credentials({ venue, market }: Target) {
  if (
    Object.keys(process.env).some(
      (k) =>
        /^(?:GATE|CB|BYBIT|KUCOIN|KRAKEN|HTX|BITGET)TRACE$|^NODE_DEBUG/.test(
          k,
        ) && process.env[k],
    )
  )
    throw new PlanError("Disable request tracing before live use");
  const required = (key: string) => {
    const value = process.env[venue.toUpperCase() + "_" + key];
    if (!value?.trim()) throw new PlanError("Missing live credentials");
    return value;
  };
  if (venue === "hyperliquid") return { privateKey: required("PRIVATE_KEY") };
  const apiKey = required("API_KEY"),
    apiSecret = required("API_SECRET");
  const pass = ["kucoin", "okx", "bitget"].includes(venue)
    ? required("API_PASSPHRASE")
    : undefined;
  const account =
    venue === "htx" && market === "spot" ? required("ACCOUNT_ID") : undefined;
  return { apiKey, apiSecret, pass, account };
}
function exactNumber(value: string) {
  const n = Number(value);
  if (!Number.isFinite(n) || !new D(n).eq(value)) throw Error();
  return n;
}
async function submit(p: Plan, auth: ReturnType<typeof credentials>) {
  const { apiKey, apiSecret, pass } = auth;
  const keys = { apiKey, apiSecret };
  const net = sdk.network();
  const { side, price, quantity: size, instrument: symbol } = p;
  const perp = p.market === "perp",
    buy = side === "buy";
  const direction = buy ? "BUY" : "SELL";
  switch (p.venue) {
    case "gateio": {
      const c = new sdk.Gate(keys, net);
      return perp
        ? (
            await c.submitFuturesOrder({
              settle: "usdt",
              contract: symbol,
              size: exactNumber(size) * (buy ? 1 : -1),
              price,
              tif: "poc",
            })
          ).id
        : (
            await c.submitSpotOrder({
              currency_pair: symbol,
              side,
              price,
              amount: size,
              time_in_force: "poc",
              type: "limit",
            })
          ).id;
    }
    case "kucoin": {
      const key = { ...keys, apiPassphrase: pass };
      const order = {
        symbol,
        side,
        price,
        clientOid: randomUUID(),
        type: "limit",
        postOnly: true,
      } as const;
      const response = perp
        ? await new sdk.KuPerp(key, net).submitOrder({
            ...order,
            size: exactNumber(size),
            leverage: 1,
          })
        : await new sdk.KuSpot(key, net).submitHFOrder({ ...order, size });
      return response.data.orderId;
    }
    case "coinbase": {
      const r = await new sdk.Coinbase(keys, net).submitOrder({
        product_id: symbol,
        side: direction,
        order_configuration: {
          limit_limit_gtc: {
            base_size: size,
            limit_price: price,
            post_only: true,
          },
        },
      });
      if (r.success) return r.success_response?.order_id;
      break;
    }
    case "hyperliquid": {
      const r = await new sdk.Hyper(
        { privateKey: auth.privateKey },
        net,
      ).submitLimitOrder({ side, symbol, size, price, postOnly: true });
      if (r.status === "ok") {
        const status = r.response.data.statuses[0];
        if ("resting" in status) return status.resting.oid;
        if ("filled" in status) return status.filled.oid;
      }
      break;
    }
    case "kraken": {
      if (perp) {
        const { sendStatus } = await new sdk.KrakenPerp(keys, net).submitOrder({
          symbol,
          side,
          size: exactNumber(size),
          orderType: "post",
          limitPrice: exactNumber(price),
        });
        if (["placed", "filled", "partiallyFilled"].includes(sendStatus.status))
          return sendStatus.order_id;
        break;
      }
      return (
        await new sdk.KrakenSpot(keys, net).submitOrder({
          pair: symbol,
          type: side,
          volume: size,
          price,
          ordertype: "limit",
          oflags: "post",
        })
      ).result.txid[0];
    }
    case "htx": {
      if (perp)
        return (
          await new sdk.HtxPerp(keys, net).submitLinearSwapIsolatedOrder({
            contract_code: symbol,
            direction: side,
            offset: "open",
            volume: exactNumber(size),
            price,
            order_price_type: "post_only",
            lever_rate: 1,
          })
        ).data.order_id_str;
      return (
        await new sdk.HtxSpot(keys, net).submitOrder({
          "account-id": auth.account!,
          symbol,
          type: buy ? "buy-limit-maker" : "sell-limit-maker",
          amount: size,
          price,
        })
      ).data;
    }
    case "binance": {
      const key = { api_key: apiKey, api_secret: apiSecret };
      return perp
        ? (
            await new sdk.BinancePerp(key, net).submitNewOrder({
              symbol,
              side: direction,
              type: "LIMIT",
              timeInForce: "GTX",
              quantity: exactNumber(size),
              price: exactNumber(price),
            })
          ).orderId
        : (
            await new sdk.BinanceSpot(key, net).submitNewOrder({
              symbol,
              side: direction,
              type: "LIMIT_MAKER",
              quantity: size,
              price,
            })
          ).orderId;
    }
    case "bybit": {
      const r = await new sdk.Bybit(
        { key: apiKey, secret: apiSecret },
        net,
      ).submitOrder({
        category: perp ? "linear" : "spot",
        symbol,
        side: buy ? "Buy" : "Sell",
        orderType: "Limit",
        timeInForce: "PostOnly",
        qty: size,
        price,
      });
      if (r.retCode === 0) return r.result.orderId;
      break;
    }
    case "okx": {
      const [r] = await new sdk.Okx(
        { ...keys, apiPass: pass },
        net,
      ).submitOrder({
        instId: symbol,
        tdMode: perp ? "isolated" : "cash",
        side,
        ordType: "post_only",
        sz: size,
        px: price,
      });
      if (r.sCode === "0") return r.ordId;
      break;
    }
    case "bitget": {
      const c = new sdk.Bitget({ ...keys, apiPass: pass }, net);
      const order = {
        symbol,
        side,
        price,
        size,
        orderType: "limit",
        force: "post_only",
      } as const;
      const r = perp
        ? await c.futuresSubmitOrder({
            ...order,
            productType: "USDT-FUTURES",
            marginCoin: "USDT",
            marginMode: "isolated",
          })
        : await c.spotSubmitOrder(order);
      return r.data.orderId;
    }
  }
  throw Error();
}

function append(path: string, event: object) {
  const fd = openSync(path, "a", 0o600);
  try {
    writeFileSync(fd, JSON.stringify(event) + "\n");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
// A missing acknowledgement never releases a reservation. The lock also
// protects concurrent CLI processes until the result has been persisted.
function reserve(path: string, p: Plan) {
  const raw = readFileSync(path, "utf8");
  if (raw && !raw.endsWith("\n")) throw Error();
  const reservations = new Set<string>();
  let total = new D(0);
  for (const line of raw.split("\n").slice(0, -1)) {
    const e = JSON.parse(line);
    if (typeof e.id !== "string" || !e.id) throw Error();
    if (e.event === "reserve" && !reservations.has(e.id)) {
      const n = positive(e.notional);
      if (
        !n.eq(positive(e.price).times(positive(e.baseQuantity))) ||
        n.gt(caps.order)
      )
        throw Error();
      total = total.plus(n);
      reservations.add(e.id);
    } else if (
      !reservations.has(e.id) ||
      !["submitted", "unknown"].includes(e.event)
    )
      throw Error();
  }
  if (reservations.size >= caps.open)
    throw new PlanError("Open order cap exceeded");
  if (total.plus(p.notional).gt(caps.total))
    throw new PlanError("Total notional cap exceeded");
  const id = randomUUID();
  append(path, { ...p, mode: "live", event: "reserve", id });
  return id;
}

export async function runPlan(
  target: Target,
  options: PlanOptions,
  live = false,
) {
  if (live !== true) return plan(target, options);
  const auth = credentials(target);
  const p = await plan(target, options);
  const dir = join(homedir(), ".orderbook-imbalance-scanner"),
    path = join(dir, "orders.jsonl"),
    lock = path + ".lock";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    closeSync(openSync(lock, "wx", 0o600));
  } catch {
    throw new PlanError("Live journal locked or inaccessible");
  }
  try {
    const fd = openSync(path, "a", 0o600);
    closeSync(fd);
    const id = reserve(path, p);
    if (process.platform !== "win32") {
      const directory = openSync(dir, "r");
      try {
        fsyncSync(directory);
      } finally {
        closeSync(directory);
      }
    }
    try {
      fresh(p.timestamp, Math.min(options.maxAgeMs ?? 10000, 10000));
      const result = await submit(p, auth);
      if (
        !result ||
        (typeof result !== "string" && !Number.isSafeInteger(result))
      )
        throw Error();
      const orderId = String(result);
      if (
        !/^[a-zA-Z0-9_-]{1,100}$/.test(orderId) ||
        Object.values(auth).some((v) => v && orderId.includes(v))
      )
        throw Error();
      append(path, { event: "submitted", id, orderId });
      return { ...p, mode: "live", id, orderId };
    } catch {
      append(path, { event: "unknown", id });
      throw new PlanError("Submission unconfirmed. Reconcile before retrying");
    }
  } finally {
    unlinkSync(lock);
  }
}
