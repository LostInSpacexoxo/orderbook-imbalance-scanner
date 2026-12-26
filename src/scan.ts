import { setTimeout as delay } from "node:timers/promises";
import {
  analyze,
  compare,
  settings,
  venues,
  bounded,
  D,
  type Market,
  type Settings,
  type Venue,
} from "./metrics.js";
import { snapshot, validate } from "./depth.js";

export interface ScanOptions extends Settings {
  exchanges?: readonly Venue[];
  symbols?: readonly string[];
  market?: Market;
}
export async function scan(
  options: ScanOptions = {},
  signal = AbortSignal.timeout(8000),
) {
  const config = settings(options);
  const { exchanges = venues, symbols = ["BTC"], market = "spot" } = options;
  bounded(exchanges.length, 1, venues.length, true);
  bounded(symbols.length, 1, 20, true);
  const targets = [...new Set(symbols)].flatMap((symbol) =>
    [...new Set(exchanges)].map((venue) => ({ venue, symbol, market })),
  );
  targets.forEach(validate);
  const books = await Promise.all(
    targets.map((t) =>
      snapshot(t, config.levels, false, signal).catch(() => null),
    ),
  );
  const errors: {
    venue: Venue;
    symbol: string;
    market: Market;
    error: string;
  }[] = [];
  const metrics = books.flatMap((book, i) => {
    if (book) {
      try {
        return [analyze(book, config)];
      } catch (e) {
        const reason = e instanceof Error ? e.message : "";
        const error = [
          "empty side",
          "crossed or locked book",
          "stale or invalid timestamp",
        ].includes(reason)
          ? reason
          : "invalid depth";
        errors.push({ ...targets[i], error });
      }
    } else
      errors.push({ ...targets[i], error: "depth or instrument unavailable" });
    return [];
  });
  return { rows: compare(metrics, config.divergenceBps), errors };
}
export type ScanResult = Awaited<ReturnType<typeof scan>>;
type Row = ScanResult["rows"][number];
export function table({ rows, errors }: ScanResult) {
  const band = rows.some((r) => r.band);
  const short = (n: string | null) =>
    n === null ? "-" : new D(n).toDecimalPlaces(4).toFixed();
  const data = [
    [
      "VENUE",
      "INSTRUMENT",
      "MID",
      "SPREAD(bp)",
      "SIZE",
      "NOTIONAL",
      ...(band ? ["BAND SIZE", "BAND VALUE"] : []),
      "MICRO",
      "MICRO(bp)",
      "CROSS(bp)",
      "WALLS",
    ],
    ...rows.map((r) => [
      r.venue,
      r.instrument,
      r.mid,
      short(r.spreadBps),
      short(r.sizeImbalance),
      short(r.notionalImbalance),
      ...(band
        ? [short(r.band!.sizeImbalance), short(r.band!.notionalImbalance)]
        : []),
      r.microprice,
      short(r.microBps),
      short(r.crossBps) + (r.outlier ? "!" : ""),
      r.walls.map((w) => w.side + "@" + w.price).join(",") || "-",
    ]),
  ];
  const widths = data[0].map((_, i) =>
    Math.max(...data.map((row) => row[i].length)),
  );
  return [
    ...data.map((row) =>
      row
        .map((v, i) => v.padEnd(widths[i]))
        .join("  ")
        .trimEnd(),
    ),
    ...errors.map((e) => [e.venue, e.symbol, e.market, e.error].join("  ")),
  ].join("\n");
}
export interface WatchOptions extends ScanOptions {
  intervalMs?: number;
  durationMs?: number;
  imbalance?: number;
}
function triggers(row: Row, threshold: number) {
  const result: string[] = [];
  const imbalance = new D(
    row.band ? (row.band.sizeImbalance ?? 0) : row.sizeImbalance!,
  );
  if (!imbalance.isZero() && imbalance.abs().gte(threshold))
    result.push(imbalance.gt(0) ? "bid-imbalance" : "ask-imbalance");
  for (const w of row.walls) result.push(w.side + "-wall@" + w.price);
  if (row.outlier)
    result.push(
      new D(row.crossBps!).gt(0) ? "high-divergence" : "low-divergence",
    );
  return result;
}
export async function* watch(
  options: WatchOptions = {},
  stop = new AbortController().signal,
) {
  const { intervalMs = 1000, durationMs = 60000, imbalance = 0.3 } = options;
  bounded(intervalMs, 50, 3600000, true);
  bounded(durationMs, 1, 86400000, true);
  bounded(imbalance, 0, 1);
  const end = performance.now() + durationMs;
  const active = new Map<string, Set<string>>();
  let usable = false;
  while (!stop.aborted && performance.now() < end) {
    const start = performance.now();
    const controller = new AbortController();
    const abort = () => controller.abort();
    stop.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(abort, Math.min(8000, end - start));
    let result: ScanResult;
    try {
      result = await scan(options, controller.signal);
    } finally {
      clearTimeout(timeout);
      stop.removeEventListener("abort", abort);
    }
    if (stop.aborted || performance.now() >= end) break;
    for (const row of result.rows) {
      usable = true;
      const key = row.venue + ":" + row.symbol;
      const current = triggers(row, imbalance);
      const signals = current.filter((t) => !active.get(key)?.has(t));
      active.set(key, new Set(current));
      if (signals.length) yield { signals, ...row };
    }
    const wait = Math.min(start + intervalMs, end) - performance.now();
    if (wait > 0)
      await delay(wait, undefined, { signal: stop }).catch(() => {});
  }
  if (!usable && !stop.aborted) throw Error("no usable books before deadline");
}
