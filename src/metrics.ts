import { Decimal } from "decimal.js";

export const venues = [
  "gateio",
  "kucoin",
  "coinbase",
  "hyperliquid",
  "kraken",
  "htx",
  "binance",
  "bybit",
  "okx",
  "bitget",
] as const;
export type Venue = (typeof venues)[number];
export type Market = "spot" | "perp";
export type Level = [price: string, size: string];
export interface Target {
  venue: Venue;
  symbol: string;
  market: Market;
}
export interface Book extends Target {
  instrument: string;
  timestamp: number;
  bids: Level[];
  asks: Level[];
}
export interface Settings {
  levels?: number;
  bandBps?: number;
  wallMultiple?: number;
  baseline?: "mean" | "median";
  maxAgeMs?: number;
  divergenceBps?: number;
}

export const D = Decimal.clone({ precision: 100 });
export function positive(value: unknown) {
  if (D.isDecimal(value)) return positive(value.toString());
  if (typeof value !== "string" && typeof value !== "number")
    throw Error("missing decimal");
  if (
    typeof value === "string" &&
    !/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)
  )
    throw Error("invalid decimal");
  const d = new D(value);
  if (!d.isFinite() || d.lte(0) || Math.abs(d.e) > 40 || d.sd() > 40)
    throw Error("invalid decimal");
  return d;
}
export function bounded(n: number, min: number, max: number, integer = false) {
  if (
    !Number.isFinite(n) ||
    n < min ||
    n > max ||
    (integer && !Number.isSafeInteger(n))
  )
    throw Error("option out of range");
  return n;
}
export function settings(s: Settings) {
  const {
    levels = 20,
    bandBps,
    wallMultiple = 5,
    baseline = "median",
    maxAgeMs = 10000,
    divergenceBps = 10,
  } = s;
  bounded(levels, 1, 100, true);
  if (bandBps !== undefined) bounded(bandBps, 0, 10000);
  bounded(wallMultiple, 1, 1e6);
  bounded(maxAgeMs, 1, 300000, true);
  bounded(divergenceBps, 0, 100000);
  if (baseline !== "median" && baseline !== "mean")
    throw Error("invalid wall baseline");
  return { levels, bandBps, wallMultiple, baseline, maxAgeMs, divergenceBps };
}
function median(values: Decimal[]) {
  const sorted = [...values].sort((a, b) => a.cmp(b));
  return sorted[Math.floor(values.length / 2)]
    .plus(sorted[Math.floor((values.length - 1) / 2)])
    .div(2);
}
const fmt = (n: Decimal) => n.toSignificantDigits(18).toFixed();
const bps = (price: Decimal, mid: Decimal) =>
  price.minus(mid).times(10000).div(mid);
type Point = { price: Decimal; size: Decimal; notional: Decimal };
function side(levels: Level[], direction: number, n: number) {
  if (!levels.length) throw Error("empty side");
  return levels
    .map(([p, q]) => {
      const price = positive(p),
        size = positive(q);
      return { price, size, notional: price.times(size) };
    })
    .sort((a, b) => direction * a.price.cmp(b.price))
    .slice(0, n);
}
function totals(bids: Point[], asks: Point[]) {
  const sum = (rows: Point[], field: "size" | "notional") =>
    rows.reduce((v, r) => v.plus(r[field]), new D(0));
  const ratio = (b: Decimal, a: Decimal) =>
    b.plus(a).isZero() ? null : fmt(b.minus(a).div(b.plus(a)));
  const b = sum(bids, "size"),
    a = sum(asks, "size"),
    bn = sum(bids, "notional"),
    an = sum(asks, "notional");
  return {
    bidSize: b.toFixed(),
    askSize: a.toFixed(),
    bidNotional: bn.toFixed(),
    askNotional: an.toFixed(),
    sizeImbalance: ratio(b, a),
    notionalImbalance: ratio(bn, an),
  };
}
export function fresh(timestamp: number, maxAgeMs: number) {
  const age = Date.now() - timestamp;
  if (!Number.isFinite(age) || age > maxAgeMs || age < -2000)
    throw Error("stale or invalid timestamp");
}
export function analyze(book: Book, options: Settings = {}) {
  const { levels, bandBps, wallMultiple, baseline, maxAgeMs } =
    settings(options);
  const { venue, symbol, market, instrument, timestamp } = book;
  fresh(timestamp, maxAgeMs);
  const bids = side(book.bids, -1, levels),
    asks = side(book.asks, 1, levels);
  const b = bids[0],
    a = asks[0];
  if (b.price.gte(a.price)) throw Error("crossed or locked book");
  const mid = b.price.plus(a.price).div(2);
  const micro = b.price
    .times(a.size)
    .plus(a.price.times(b.size))
    .div(a.size.plus(b.size));
  function walls(rows: Point[], side: "bid" | "ask") {
    const sizes = rows.map((r) => r.size);
    const base =
      baseline === "median" ? median(sizes) : D.sum(...sizes).div(rows.length);
    return rows
      .filter((r) => r.size.gt(base.times(wallMultiple)))
      .map((r) => ({
        side,
        price: r.price.toFixed(),
        size: r.size.toFixed(),
        notional: r.notional.toFixed(),
        distanceBps: fmt(bps(r.price, mid).abs()),
      }));
  }
  const within = (r: Point) => bps(r.price, mid).abs().lte(bandBps!);
  return {
    venue,
    symbol,
    market,
    instrument,
    timestamp,
    bestBid: b.price.toFixed(),
    bestAsk: a.price.toFixed(),
    mid: mid.toFixed(),
    spreadBps: fmt(a.price.minus(b.price).times(10000).div(mid)),
    microprice: fmt(micro),
    microBps: fmt(bps(micro, mid)),
    ...totals(bids, asks),
    band:
      bandBps === undefined
        ? undefined
        : { bps: bandBps, ...totals(bids.filter(within), asks.filter(within)) },
    walls: [...walls(bids, "bid"), ...walls(asks, "ask")],
  };
}
export type Metrics = ReturnType<typeof analyze>;
export function compare(rows: Metrics[], threshold = 10) {
  bounded(threshold, 0, 100000);
  return rows.map((row) => {
    const peers = rows.filter(
      (p) => p.symbol === row.symbol && p.market === row.market,
    );
    const reference =
      peers.length < 2
        ? null
        : median(peers.map((p) => positive(p.microprice)));
    const delta = reference && bps(positive(row.microprice), reference);
    return {
      ...row,
      medianMicroprice: reference?.toFixed() ?? null,
      crossBps: delta && fmt(delta),
      outlier: !!delta?.abs().gt(threshold),
    };
  });
}
