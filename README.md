# orderbook-imbalance-scanner

Compare public spot and linear perpetual order books on ten exchanges from Node.js 20+ or a TypeScript ESM app. Scanning needs no keys. Plans default to a preview.

> **Hyperliquid** — `@siebly/hyperliquid-api` sets the Siebly referral code **SIEBLY** and can approve a 0.1% builder fee. The CLI prints this notice for Hyperliquid `--live` orders.

## Install from GitHub

The package is available from GitHub and has not been published to npm. Requires Node.js 20+, npm and Git. The GitHub install compiles TypeScript with the `prepare` script.

```sh
npx -y github:LostInSpacexoxo/orderbook-imbalance-scanner scan --symbols BTC,ETH --exchanges kraken,coinbase
npm install github:LostInSpacexoxo/orderbook-imbalance-scanner
```

Or clone and build:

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

Recorded output from 30 December 2026, using live public market data without API keys. Prices change between runs.

```sh
orderbook-imbalance-scanner exchanges
```

```text
gateio
kucoin
coinbase
hyperliquid
kraken
htx
binance
bybit
okx
bitget
```

```sh
orderbook-imbalance-scanner scan --symbols BTC,ETH --exchanges kraken,coinbase
```

```text
VENUE     INSTRUMENT  MID        SPREAD(bp)  SIZE     NOTIONAL  MICRO                MICRO(bp)  CROSS(bp)  WALLS
kraken    XBTUSD      48610.15   0.0206      -0.2066  -0.2066   48610.1007207207207  -0.0101    0.0047     bid@48608.7,bid@48607,bid@48606.9,bid@48605.5,bid@48604,bid@48603,bid@48602.9,ask@48610.2,ask@48610.9,ask@48612.3,ask@48615.2
coinbase  BTC-USD     48610.055  0.0021      -0.8498  -0.8498   48610.0548425519996  0          -0.0047    bid@48610.05,bid@48610,bid@48608.83,bid@48607.19,bid@48605.19,bid@48605.16,bid@48604.91,ask@48610.06,ask@48611.28,ask@48612.92,ask@48613.86,ask@48613.87,ask@48614.17,ask@48615.48,ask@48615.49,ask@48616.53
kraken    ETHUSD      1573.395   0.0636      -0.1891  -0.1893   1573.39511601856297  0.0007     0.4135     bid@1572.92,bid@1572.89,ask@1573.69,ask@1573.7,ask@1573.96,ask@1574.14
coinbase  ETH-USD     1573.265   0.0636      -0.1504  -0.1506   1573.26500917292828  0.0001     -0.4135    -
```

The JSON command returned 10 rows and no errors:

```sh
orderbook-imbalance-scanner scan --market perp --levels 50 --band-bps 10 --json
```

Extracted first row and the error list from that response:

```json
{
  "rows": [
    {
      "venue": "gateio",
      "symbol": "BTC",
      "market": "perp",
      "instrument": "BTC_USDT",
      "timestamp": 1798626320070,
      "bestBid": "48628.8",
      "bestAsk": "48628.9",
      "mid": "48628.85",
      "spreadBps": "0.0205639245016075848",
      "microprice": "48628.8504122680298",
      "microBps": "0.0000847784863884477604",
      "bidSize": "9.3707",
      "askSize": "8.9626",
      "bidNotional": "455622.61697",
      "askNotional": "435885.18138",
      "sizeImbalance": "0.0222600404728008596",
      "notionalImbalance": "0.0221393863593004879",
      "band": {
        "bps": 10,
        "bidSize": "9.3707",
        "askSize": "8.9626",
        "bidNotional": "455622.61697",
        "askNotional": "435885.18138",
        "sizeImbalance": "0.0222600404728008596",
        "notionalImbalance": "0.0221393863593004879"
      },
      "walls": [
        {
          "side": "bid",
          "price": "48628.8",
          "size": "2.2683",
          "notional": "110304.70704",
          "distanceBps": "0.0102819622508037924"
        },
        {
          "side": "bid",
          "price": "48628.5",
          "size": "0.0389",
          "notional": "1891.64865",
          "distanceBps": "0.0719737357556265468"
        },
        {
          "side": "bid",
          "price": "48628",
          "size": "0.0389",
          "notional": "1891.6292",
          "distanceBps": "0.174793358263664471"
        },
        {
          "side": "bid",
          "price": "48626.5",
          "size": "0.0389",
          "notional": "1891.57085",
          "distanceBps": "0.483252225787778243"
        },
        {
          "side": "bid",
          "price": "48626.1",
          "size": "0.1901",
          "notional": "9243.82161",
          "distanceBps": "0.565507923794208582"
        },
        {
          "side": "bid",
          "price": "48626",
          "size": "0.0389",
          "notional": "1891.5514",
          "distanceBps": "0.586071848295816167"
        },
        {
          "side": "bid",
          "price": "48625.5",
          "size": "0.0389",
          "notional": "1891.53195",
          "distanceBps": "0.688891470803854091"
        },
        {
          "side": "bid",
          "price": "48625.3",
          "size": "1.5",
          "notional": "72937.95",
          "distanceBps": "0.73001931980706926"
        },
        {
          "side": "bid",
          "price": "48625",
          "size": "0.0491",
          "notional": "2387.4875",
          "distanceBps": "0.791711093311892015"
        },
        {
          "side": "bid",
          "price": "48621",
          "size": "0.12",
          "notional": "5834.52",
          "distanceBps": "1.61426807337619541"
        },
        {
          "side": "bid",
          "price": "48620.6",
          "size": "0.041",
          "notional": "1993.4446",
          "distanceBps": "1.69652377138262575"
        },
        {
          "side": "bid",
          "price": "48619.9",
          "size": "0.0103",
          "notional": "500.78497",
          "distanceBps": "1.84047124289387884"
        },
        {
          "side": "bid",
          "price": "48619.8",
          "size": "0.0207",
          "notional": "1006.42986",
          "distanceBps": "1.86103516739548642"
        },
        {
          "side": "bid",
          "price": "48619.7",
          "size": "0.19",
          "notional": "9237.743",
          "distanceBps": "1.88159909189709401"
        },
        {
          "side": "bid",
          "price": "48619.1",
          "size": "0.0407",
          "notional": "1978.79737",
          "distanceBps": "2.00498263890673952"
        },
        {
          "side": "bid",
          "price": "48618.1",
          "size": "0.0411",
          "notional": "1998.20391",
          "distanceBps": "2.21062188392281537"
        },
        {
          "side": "bid",
          "price": "48617.8",
          "size": "0.105",
          "notional": "5104.869",
          "distanceBps": "2.27231365742763812"
        },
        {
          "side": "bid",
          "price": "48617.7",
          "size": "0.0792",
          "notional": "3850.52184",
          "distanceBps": "2.2928775819292457"
        },
        {
          "side": "bid",
          "price": "48617.6",
          "size": "2.4372",
          "notional": "118490.81472",
          "distanceBps": "2.31344150643085329"
        },
        {
          "side": "bid",
          "price": "48617.5",
          "size": "1.9266",
          "notional": "93666.4755",
          "distanceBps": "2.33400543093246087"
        },
        {
          "side": "bid",
          "price": "48617.4",
          "size": "0.1005",
          "notional": "4886.0487",
          "distanceBps": "2.35456935543406846"
        },
        {
          "side": "bid",
          "price": "48616.9",
          "size": "0.0411",
          "notional": "1998.15459",
          "distanceBps": "2.45738897794210638"
        },
        {
          "side": "ask",
          "price": "48628.9",
          "size": "2.2312",
          "notional": "108500.80168",
          "distanceBps": "0.0102819622508037924"
        },
        {
          "side": "ask",
          "price": "48630.1",
          "size": "1.6573",
          "notional": "80594.66473",
          "distanceBps": "0.25704905627009481"
        },
        {
          "side": "ask",
          "price": "48633.1",
          "size": "0.1026",
          "notional": "4989.75606",
          "distanceBps": "0.873966791318322354"
        },
        {
          "side": "ask",
          "price": "48633.2",
          "size": "0.1033",
          "notional": "5023.80956",
          "distanceBps": "0.894530715819929939"
        },
        {
          "side": "ask",
          "price": "48635.1",
          "size": "0.2761",
          "notional": "13428.15111",
          "distanceBps": "1.28524528135047405"
        },
        {
          "side": "ask",
          "price": "48635.9",
          "size": "0.052",
          "notional": "2529.0668",
          "distanceBps": "1.44975667736333473"
        },
        {
          "side": "ask",
          "price": "48636.6",
          "size": "2.2214",
          "notional": "108041.34324",
          "distanceBps": "1.59370414887458782"
        },
        {
          "side": "ask",
          "price": "48639.1",
          "size": "1.6683",
          "notional": "81144.61053",
          "distanceBps": "2.10780226141477744"
        },
        {
          "side": "ask",
          "price": "48639.5",
          "size": "0.1542",
          "notional": "7500.2109",
          "distanceBps": "2.19005795942120778"
        }
      ],
      "medianMicroprice": "48630.8111705045614",
      "crossBps": "-0.40319258291970137",
      "outlier": false
    }
  ],
  "errors": []
}
```

The 30-second `watch` command above emitted 133 NDJSON events. Its first event was:

```json
{
  "signals": [
    "bid-wall@48655.1",
    "bid-wall@48650.4",
    "bid-wall@48650.3",
    "bid-wall@48650.1",
    "bid-wall@48648.1",
    "bid-wall@48647.7",
    "bid-wall@48646.5",
    "bid-wall@48644.3",
    "bid-wall@48644",
    "ask-wall@48655.2",
    "ask-wall@48660.4"
  ],
  "venue": "gateio",
  "symbol": "BTC",
  "market": "spot",
  "instrument": "BTC_USDT",
  "timestamp": 1798626318894,
  "bestBid": "48655.1",
  "bestAsk": "48655.2",
  "mid": "48655.15",
  "spreadBps": "0.0205528089010104788",
  "microprice": "48655.1163635472327",
  "microBps": "-0.00691323585834028142",
  "bidSize": "0.226308",
  "askSize": "0.346345",
  "bidNotional": "11009.6044511",
  "askNotional": "16852.4351289",
  "sizeImbalance": "-0.209615596181282557",
  "notionalImbalance": "-0.209705777677313887",
  "walls": [
    {
      "side": "bid",
      "price": "48655.1",
      "size": "0.013352",
      "notional": "649.6428952",
      "distanceBps": "0.0102764044505052394"
    },
    {
      "side": "bid",
      "price": "48650.4",
      "size": "0.041757",
      "notional": "2031.4947528",
      "distanceBps": "0.976258422797997745"
    },
    {
      "side": "bid",
      "price": "48650.3",
      "size": "0.015425",
      "notional": "750.4308775",
      "distanceBps": "0.996811231699008224"
    },
    {
      "side": "bid",
      "price": "48650.1",
      "size": "0.064301",
      "notional": "3128.2500801",
      "distanceBps": "1.03791684950102918"
    },
    {
      "side": "bid",
      "price": "48648.1",
      "size": "0.010285",
      "notional": "500.3457085",
      "distanceBps": "1.44897302752123876"
    },
    {
      "side": "bid",
      "price": "48647.7",
      "size": "0.019682",
      "notional": "957.4840314",
      "distanceBps": "1.53118426312528067"
    },
    {
      "side": "bid",
      "price": "48646.5",
      "size": "0.010347",
      "notional": "503.3453355",
      "distanceBps": "1.77781796993740642"
    },
    {
      "side": "bid",
      "price": "48644.3",
      "size": "0.020554",
      "notional": "999.8349422",
      "distanceBps": "2.22997976575963696"
    },
    {
      "side": "bid",
      "price": "48644",
      "size": "0.019682",
      "notional": "957.411208",
      "distanceBps": "2.29163819246266839"
    },
    {
      "side": "ask",
      "price": "48655.2",
      "size": "0.068244",
      "notional": "3320.4254688",
      "distanceBps": "0.0102764044505052394"
    },
    {
      "side": "ask",
      "price": "48660.4",
      "size": "0.084784",
      "notional": "4125.6233536",
      "distanceBps": "1.07902246730305014"
    }
  ],
  "medianMicroprice": "48637.56987383107785",
  "crossBps": "3.60760000174177089",
  "outlier": false
}
```

The default plan requires an absolute imbalance of at least 0.3. At the time of recording, it printed this to stderr and exited with status 1:

```sh
orderbook-imbalance-scanner plan --exchange binance --symbols BTC --notional 25
```

```text
No qualifying imbalance
```

Lower the threshold to preview any nonzero imbalance. This is still a dry run:

```sh
orderbook-imbalance-scanner plan --exchange binance --symbols BTC --notional 25 --imbalance 0
```

```json
{
  "mode": "dry-run",
  "venue": "binance",
  "symbol": "BTC",
  "market": "spot",
  "instrument": "BTCUSDT",
  "timestamp": 1798626319361,
  "imbalance": "0.0202089292996571023",
  "side": "buy",
  "price": "48653.11",
  "quantity": "0.00051",
  "baseQuantity": "0.00051",
  "notional": "24.8130861",
  "postOnly": true
}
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

This project uses the Siebly SDKs because they make signing, types and reconnects easy to use. Typed methods describe the different depth payloads, authenticated clients handle signatures and default attribution, and the WebSocket clients provide reconnect handling for streaming integrations. This scanner polls public REST snapshots through the SDK clients.

| Venue       | BTC spot / linear perpetual | SDK                                                                              | Source                                                |
| ----------- | --------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------- |
| gateio      | BTC_USDT / BTC_USDT         | [gateio-api](https://www.npmjs.com/package/gateio-api)                           | [GitHub](https://github.com/sieblyio/gateio-api)      |
| kucoin      | BTC-USDT / XBTUSDTM         | [kucoin-api](https://www.npmjs.com/package/kucoin-api)                           | [GitHub](https://github.com/sieblyio/kucoin-api)      |
| coinbase    | BTC-USD / BIP-20DEC30-CDE   | [coinbase-api](https://www.npmjs.com/package/coinbase-api)                       | [GitHub](https://github.com/sieblyio/coinbase-api)    |
| hyperliquid | UBTC/USDC / BTC             | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [GitHub](https://github.com/sieblyio/hyperliquid-api) |
| kraken      | XBTUSD / PF_XBTUSD          | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api)           | [GitHub](https://github.com/sieblyio/kraken-api)      |
| htx         | btcusdt / BTC-USDT          | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api)                 | [GitHub](https://github.com/sieblyio/htx-api)         |
| binance     | BTCUSDT / BTCUSDT           | [binance](https://www.npmjs.com/package/binance)                                 | [GitHub](https://github.com/sieblyio/binance)         |
| bybit       | BTCUSDT / BTCUSDT           | [bybit-api](https://www.npmjs.com/package/bybit-api)                             | [GitHub](https://github.com/sieblyio/bybit-api)       |
| okx         | BTC-USDT / BTC-USDT-SWAP    | [okx-api](https://www.npmjs.com/package/okx-api)                                 | [GitHub](https://github.com/sieblyio/okx-api)         |
| bitget      | BTCUSDT / BTCUSDT           | [bitget-api](https://www.npmjs.com/package/bitget-api)                           | [GitHub](https://github.com/sieblyio/bitget-api)      |

Coinbase uses the perpetual-style futures listed by Coinbase Derivatives Exchange (CDE), discovered from its public product list. These trade in whole contracts: one BTC contract is 0.01 BTC, so a Coinbase BTC perpetual plan fails when one contract exceeds the 100 quote-unit cap. Dated futures are excluded.

Gate.io, KuCoin, Coinbase, Kraken, HTX and OKX perpetual sizes use instrument metadata to convert contracts. Comparisons and limits treat USD, USDT and USDC at par. Hyperliquid spot maps BTC and ETH to UBTC and UETH. Quote and wrapped-asset price differences can affect divergence. Listings, regional access and account eligibility vary.

## Verify from a checkout

```sh
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

The offline suite routes SDK requests to loopback with ephemeral test credentials. To separately request public BTC spot and perpetual books on all ten venues, run `IMBALANCE_SCANNER_LIVE_DATA=1 npm run test:live`. It prints both tables and fails on missing data. Without the opt-in it exits 2. This check never submits orders.
