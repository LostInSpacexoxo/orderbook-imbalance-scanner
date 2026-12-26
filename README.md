# orderbook-imbalance-scanner

Compare public spot and linear perpetual order books on ten exchanges from Node.js 20+ or a TypeScript ESM app. Scanning needs no keys. Plans default to a preview.

> **Hyperliquid** — `@siebly/hyperliquid-api` sets the Siebly referral code and can approve a 0.1% builder fee.

## Install

For the npm release, run the CLI with npx or add the library to a project.

```sh
npx orderbook-imbalance-scanner@0.1.0 scan
npm install orderbook-imbalance-scanner@0.1.0
```

To install from GitHub, build the checkout first.

```sh
git clone https://github.com/LostInSpacexoxo/orderbook-imbalance-scanner.git
cd orderbook-imbalance-scanner
npm ci --ignore-scripts
npm run build
npm install --global --ignore-scripts .
orderbook-imbalance-scanner --help
```

## CLI

```sh
orderbook-imbalance-scanner exchanges
orderbook-imbalance-scanner scan --symbols BTC,ETH --exchanges kraken,coinbase
orderbook-imbalance-scanner scan --market perp --levels 50 --band-bps 10 --json
orderbook-imbalance-scanner watch --interval-ms 2000 --duration-ms 30000 --imbalance 0.4 --wall-multiple 4 --divergence-bps 8
orderbook-imbalance-scanner plan --exchange binance --symbols BTC --notional 25
```

Scan defaults to BTC spot, all venues and up to 20 levels per side. Use `--levels 1` through `--levels 100`. A venue may return fewer levels. JSON includes each venue's results and errors. The table rounds ratios and basis points to four decimal places.

Actual output from `scan --exchanges binance --band-bps 20` with the SDK connected to a loopback fixture. The prices are synthetic.

```text
VENUE    INSTRUMENT  MID     SPREAD(bp)  SIZE  NOTIONAL  BAND SIZE  BAND VALUE  MICRO                MICRO(bp)  CROSS(bp)  WALLS
binance  BTCUSDT     100.05  15.992      0.6   0.5992    0.6923     0.6918      100.115454545454545  6.5422     -          bid@99.97
```

- **SIZE and NOTIONAL** use (bid depth − ask depth) / (bid depth + ask depth), with base size or price × size. The optional band includes levels within the specified basis points of mid among the top N. Zero combined depth produces `null`.
- **WALLS** lists prices where size exceeds five times that side's median by default. Use `--baseline mean` or change `--wall-multiple`. JSON includes side, size, notional and absolute distance from mid.
- **MICRO** weights each best price by the opposite side's best size. Spread and microprice offset use mid as the denominator. **CROSS** measures signed distance from the median microprice for that symbol and market. A dash means no peer. An exclamation mark flags a distance above the threshold, default 10 bp.
- **Freshness** excludes empty, locked, crossed, invalid and stale books. The default `--max-age-ms` is 10000. Binance and Kraken spot lack a snapshot timestamp, so age uses request start there. This cannot detect an old cached response. Requests have an eight-second timeout.

Watch polls for 60 seconds by default, once per second, without overlapping scans. It writes one NDJSON record per venue and symbol with newly active signals, including those active on the first observation. Imbalance uses absolute size imbalance (default 0.3) inside the band if supplied. Walls rearm by side and price, divergence and imbalance by direction. Missing data does not rearm signals. Ctrl+C stops polling. Exit codes are 0 for success, 1 for an operational failure or no usable books, and 2 for invalid arguments.

## Order plans

Plan follows a qualifying imbalance on a fresh book. Bid pressure selects a post-only buy at the best bid rounded down to tick. Ask pressure selects a sell at the best ask rounded up. Quantity rounds down to the lot within the quote budget and must meet minimum size and value. `quantity` is in exchange units and `baseQuantity` includes the multiplier. Hyperliquid uses SDK asset precision, a five-significant-figure limit for fractional prices and a 10 quote-unit minimum. A plan may fail if one lot exceeds the cap.

**Only adding `--live` to a plan can place an order.** The CLI reads credentials from the environment only for that mode. Use the uppercase venue name as the prefix for `<VENUE>_API_KEY` and `<VENUE>_API_SECRET`. Coinbase uses an Advanced Trade key name and PEM private key. KuCoin, OKX and Bitget also need `<VENUE>_API_PASSPHRASE`. HTX spot needs `HTX_ACCOUNT_ID`. Hyperliquid uses only `HYPERLIQUID_PRIVATE_KEY`. Disable request tracing. Check account permissions, margin and position mode before live use.

Hard limits are **100 quote units per order, 200 total and three outstanding reservations**. The CLI locks and syncs `~/.orderbook-imbalance-scanner/orders.jsonl` before signing. It records submission or uncertainty without raw SDK responses. All reservations count, even after a timeout, restart or fill. This is a conservative limit per local journal across venues. It cannot see trades made elsewhere. There is no automatic retry, cancellation or release. A leftover lock or damaged journal blocks live use. Stop all instances and reconcile every reservation with the exchange before recovering a journal or archiving a fully settled one.

## Library

```ts
import { scan, table, plan } from "orderbook-imbalance-scanner";

const result = await scan({ symbols: ["BTC"], market: "perp", bandBps: 10 });
console.log(table(result));
const preview = await plan(
  { venue: "kraken", symbol: "BTC", market: "spot" },
  { notional: "25" },
);
```

- `readBook(target, settings?)` returns timestamped base-unit price/size pairs. `analyze(book, settings?)` computes per-book metrics. `compare(metrics, thresholdBps?)` adds median and outlier fields.
- `scan(options?)` returns `{ rows, errors }`. `table(result)` renders it. `watch(options?, abortSignal?)` is an async generator with `intervalMs` and `durationMs`.
- `plan(target, options?)` only previews. `caps` and `venues` expose the limits and venue names.

Prices, sizes and analytics are decimal strings. Decimal arithmetic uses 100 significant digits internally and reports ratios and microprices to 18 significant digits. Numeric fields already parsed by an SDK are limited to the precision received.

## Markets and SDKs

The Siebly SDKs make signing, types and reconnects easy to use. Typed methods describe the different depth payloads, authenticated clients handle signatures and default attribution, and the WebSocket clients provide reconnect handling for streaming integrations. This scanner polls public REST snapshots through the SDK clients.

| Venue       | BTC spot / linear perpetual | SDK                                                                              | Source                                                |
| ----------- | --------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------- |
| gateio      | BTC_USDT / BTC_USDT         | [gateio-api](https://www.npmjs.com/package/gateio-api)                           | [GitHub](https://github.com/sieblyio/gateio-api)      |
| kucoin      | BTC-USDT / XBTUSDTM         | [kucoin-api](https://www.npmjs.com/package/kucoin-api)                           | [GitHub](https://github.com/sieblyio/kucoin-api)      |
| coinbase    | BTC-USD / BTC-PERP-INTX     | [coinbase-api](https://www.npmjs.com/package/coinbase-api)                       | [GitHub](https://github.com/sieblyio/coinbase-api)    |
| hyperliquid | UBTC/USDC / BTC             | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [GitHub](https://github.com/sieblyio/hyperliquid-api) |
| kraken      | XBTUSD / PF_XBTUSD          | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api)           | [GitHub](https://github.com/sieblyio/kraken-api)      |
| htx         | btcusdt / BTC-USDT          | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api)                 | [GitHub](https://github.com/sieblyio/htx-api)         |
| binance     | BTCUSDT / BTCUSDT           | [binance](https://www.npmjs.com/package/binance)                                 | [GitHub](https://github.com/sieblyio/binance)         |
| bybit       | BTCUSDT / BTCUSDT           | [bybit-api](https://www.npmjs.com/package/bybit-api)                             | [GitHub](https://github.com/sieblyio/bybit-api)       |
| okx         | BTC-USDT / BTC-USDT-SWAP    | [okx-api](https://www.npmjs.com/package/okx-api)                                 | [GitHub](https://github.com/sieblyio/okx-api)         |
| bitget      | BTCUSDT / BTCUSDT           | [bitget-api](https://www.npmjs.com/package/bitget-api)                           | [GitHub](https://github.com/sieblyio/bitget-api)      |

Gate.io, KuCoin, Kraken, HTX and OKX perpetual sizes use instrument metadata to convert contracts. Comparisons and limits treat USD, USDT and USDC at par. Hyperliquid spot maps BTC and ETH to UBTC and UETH. Quote and wrapped-asset price differences can affect divergence. Listings, regional access and account eligibility vary.

## Verify from a checkout

```sh
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

The offline suite routes SDK requests to loopback with ephemeral test credentials. To separately request public BTC spot and perpetual books on all ten venues, run `IMBALANCE_SCANNER_LIVE_DATA=1 npm run test:live`. It prints both tables and fails on missing data. Without the opt-in it exits 2. This check never submits orders.
