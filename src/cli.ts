#!/usr/bin/env node
import { PlanError, notice, runPlan } from "./plan.js";
import { parseArgs } from "node:util";
import {
  venues,
  type Market,
  type Venue,
  settings,
  bounded,
} from "./metrics.js";
import { scan, table, watch } from "./scan.js";
import { validate } from "./depth.js";

const help = `orderbook-imbalance-scanner 0.1.0
  scan       Read public books once (table or --json)
  watch      Emit NDJSON on new signals (--interval-ms 1000 --duration-ms 60000)
  plan       Preview one post-only order (--exchange NAME --notional 25)
             --live requires environment credentials and reserves exposure
  exchanges  List supported exchange names

Options
  --symbols BTC,ETH        Base assets (default BTC, one for plan)
  --exchanges NAME,NAME    Default all for scan/watch
  --market spot|perp       Default spot
  --levels 20              Top levels per side (1-100)
  --band-bps BPS           Also measure depth within this distance of mid
  --max-age-ms 10000       Exclude stale books
  --wall-multiple 5        Size must exceed this multiple
  --baseline median|mean   Wall baseline per side (default median)
  --divergence-bps 10      Flag cross-venue outliers
  --imbalance 0.3          Absolute size threshold for watch/plan
  --help                   Show this help`;
function parse(args: string[]) {
  const [command, ...rest] = args;
  if (!["scan", "watch", "plan"].includes(command)) throw Error();
  const names = [
    "symbols",
    "market",
    "levels",
    "band-bps",
    "max-age-ms",
    "wall-multiple",
    "baseline",
    "divergence-bps",
    ...(command === "plan"
      ? ["exchange", "notional", "imbalance"]
      : ["exchanges"]),
    ...(command === "watch" ? ["interval-ms", "duration-ms", "imbalance"] : []),
  ];
  const { values: flags, tokens } = parseArgs({
    args: rest,
    tokens: true,
    options: {
      ...Object.fromEntries(names.map((k) => [k, { type: "string" }])),
      ...(command === "plan" ? { live: { type: "boolean" } } : {}),
      ...(command === "scan" ? { json: { type: "boolean" } } : {}),
    },
  });
  const values: Record<string, unknown> = flags;
  if (tokens.length !== Object.keys(values).length) throw Error();
  const number = (key: string, fallback: number) => {
    const v = values[key];
    if (v === undefined) return fallback;
    if (typeof v !== "string" || !/^\d+(\.\d+)?$/.test(v)) throw Error();
    return Number(v);
  };
  const symbols = String(values.symbols ?? "BTC")
    .toUpperCase()
    .split(",");
  const exchanges = (
    command === "plan"
      ? [values.exchange]
      : String(values.exchanges ?? venues.join(",")).split(",")
  ) as Venue[];
  const market = (values.market ?? "spot") as Market;
  bounded(symbols.length, 1, command === "plan" ? 1 : 20, true);
  bounded(exchanges.length, 1, venues.length, true);
  for (const symbol of symbols)
    for (const venue of exchanges) validate({ symbol, venue, market });
  const config = settings({
    levels: number("levels", 20),
    bandBps:
      values["band-bps"] === undefined ? undefined : number("band-bps", 0),
    maxAgeMs: number("max-age-ms", 10000),
    wallMultiple: number("wall-multiple", 5),
    baseline: (values.baseline ?? "median") as "mean" | "median",
    divergenceBps: number("divergence-bps", 10),
  });
  const options = {
    ...config,
    symbols,
    exchanges,
    market,
    intervalMs: bounded(number("interval-ms", 1000), 50, 3600000, true),
    durationMs: bounded(number("duration-ms", 60000), 1, 86400000, true),
    imbalance: bounded(number("imbalance", 0.3), 0, 1),
  };
  const notional = String(values.notional ?? "25");
  if (!/^\d{1,12}(\.\d{1,18})?$/.test(notional) || Number(notional) <= 0)
    throw Error();
  return {
    command,
    options,
    json: values.json === true,
    live: values.live === true,
    notional,
  };
}
async function main(args: string[]) {
  if (!args.length || args.includes("--help")) {
    console.log(help);
    return 0;
  }
  if (args.length === 1 && args[0] === "exchanges") {
    console.log(venues.join("\n"));
    return 0;
  }
  let parsed;
  try {
    parsed = parse(args);
  } catch {
    console.error("Invalid arguments. See --help.");
    return 2;
  }
  const { command, options, json } = parsed;
  if (command === "scan") {
    const result = await scan(options);
    console.log(json ? JSON.stringify(result) : table(result));
    return result.rows.length ? 0 : 1;
  }
  if (command === "watch") {
    const controller = new AbortController();
    const abort = () => controller.abort();
    process.once("SIGINT", abort);
    process.once("SIGTERM", abort);
    try {
      for await (const event of watch(options, controller.signal))
        console.log(JSON.stringify(event));
    } finally {
      process.off("SIGINT", abort);
      process.off("SIGTERM", abort);
    }
    return 0;
  }
  const target = {
    symbol: options.symbols[0],
    venue: options.exchanges[0],
    market: options.market,
  };
  if (target.venue === "hyperliquid" && parsed.live) console.error(notice);
  const result = await runPlan(
    target,
    { ...options, notional: parsed.notional },
    parsed.live,
  );
  console.log(JSON.stringify(result));
  return 0;
}
process.exitCode = await main(process.argv.slice(2)).catch((e) => {
  console.error(
    e instanceof PlanError ? e.message : "Operation failed or no usable depth.",
  );
  return 1;
});
