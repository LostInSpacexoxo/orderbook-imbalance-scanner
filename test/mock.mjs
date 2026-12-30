import "./loopback.mjs";
import { createServer } from "node:http";
import { once } from "node:events";
export async function server() {
  const requests = [];
  const state = { requests, venue: "", market: "spot" };
  const http = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url, "http://127.0.0.1");
    const body = raw.startsWith("{")
      ? JSON.parse(raw)
      : Object.fromEntries(new URLSearchParams(raw));
    const request = {
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      method: req.method,
      headers: req.headers,
      body,
    };
    requests.push(request);
    const data = state.reply ? state.reply(request) : fixture(state, request);
    if (state.hang) return;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(data));
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  process.env.MOCK_PORT = String(http.address().port);
  return Object.assign(state, { close: () => http.close() });
}
export function fixture({ venue, market }, { path, body }) {
  const perp = market === "perp";
  const symbol = "BTCUSDT",
    ts = Date.now(),
    iso = new Date(ts).toISOString();
  const bids = [
      ["99.97", "10"],
      ["99.9", "1"],
      ["99.8", "1"],
    ],
    asks = [
      ["100.13", "1"],
      ["100.2", "1"],
      ["100.3", "1"],
    ];
  const book = { bids, asks, ts };
  const map = (keys) => (rows) =>
    rows.map(([p, s]) => ({ [keys[0]]: p, [keys[1]]: s }));
  const info = {
    tickSize: "0.05",
    minQty: "0.01",
    stepSize: "0.01",
    minNotional: "5",
  };
  switch (venue) {
    case "gateio": {
      if (path.includes("currency_pairs"))
        return {
          id: "BTC_USDT",
          precision: 2,
          amount_precision: 2,
          min_base_amount: "0.01",
          min_quote_amount: "5",
        };
      if (path.includes("contracts"))
        return {
          name: "BTC_USDT",
          type: "direct",
          order_price_round: "0.05",
          order_size_min: 1,
          quanto_multiplier: "0.01",
        };
      const level = map(["p", "s"]);
      return {
        update: ts,
        ...(perp ? { bids: level(bids), asks: level(asks) } : book),
      };
    }
    case "kucoin":
      return {
        code: "200000",
        data: path.includes("contracts")
          ? { symbol: "XBTUSDTM", multiplier: 0.01, tickSize: 0.05, lotSize: 1 }
          : path.includes("symbols")
            ? {
                symbol: "BTC-USDT",
                priceIncrement: "0.05",
                baseIncrement: "0.01",
                baseMinSize: "0.01",
                minFunds: "5",
              }
            : { ...book, time: ts, ts: ts * 1e6 },
      };
    case "coinbase": {
      const level = map(["price", "size"]);
      if (perp && path.endsWith("/market/products")) {
        const future = (product_id, display_name, contract_code) => ({
          product_id,
          product_type: "FUTURE",
          display_name,
          quote_currency_id: "USD",
          price_increment: "0.05",
          base_increment: "1",
          base_min_size: "1",
          quote_min_size: "0",
          future_product_details: {
            contract_code,
            contract_size: "0.01",
            contract_root_unit: "BTC",
            non_crypto: false,
            perpetual_details: {},
          },
        });
        return {
          products: [
            future("BIT-29JAN27-CDE", "BTC Futures", "BIT"),
            future("BIP-20DEC30-CDE", "BTC Perp", "BIP"),
          ],
        };
      }
      const product_id = perp ? "BIP-20DEC30-CDE" : "BTC-USD";
      return path.includes("product_book")
        ? {
            pricebook: {
              bids: level(bids),
              asks: level(asks),
              time: iso,
              product_id,
            },
          }
        : {
            product_id,
            price_increment: "0.05",
            base_increment: "0.01",
            base_min_size: "0.01",
            quote_min_size: "5",
          };
    }
    case "hyperliquid": {
      const level = map(["px", "sz"]);
      return {
        allPerpMetas: [{ universe: [{ name: "BTC", szDecimals: 3 }] }],
        spotMeta: {
          tokens: [
            { index: 0, name: "USDC", szDecimals: 8 },
            { index: 1, name: "UBTC", szDecimals: 3 },
          ],
          universe: [{ name: "@1", index: 1, tokens: [1, 0] }],
        },
        perpDexs: [null],
        l2Book: {
          coin: body.coin,
          time: ts,
          levels: [level(bids), level(asks)],
        },
        userRole: { role: "user" },
        maxBuilderFee: 100,
      }[body.type];
    }
    case "kraken":
      return perp
        ? {
            result: "success",
            serverTime: iso,
            // Kraken Futures lists bids in ascending price order.
            orderBook: {
              ...book,
              bids: [["1", "100"], ...book.bids.map((x) => [...x]).reverse()],
            },
            instruments: [
              {
                symbol: "PF_XBTUSD",
                contractSize: 0.01,
                tickSize: 0.05,
                contractValueTradePrecision: 0,
              },
            ],
          }
        : {
            error: [],
            result: {
              XXBTZUSD: path.includes("AssetPairs")
                ? {
                    tick_size: "0.05",
                    lot_decimals: 2,
                    ordermin: "0.01",
                    costmin: "5",
                  }
                : book,
            },
          };
    case "htx":
      return {
        status: "ok",
        ts,
        tick: book,
        data: [
          perp
            ? {
                contract_code: "BTC-USDT",
                contract_size: 0.01,
                price_tick: 0.05,
              }
            : { symbol: "btcusdt", pp: 2, ap: 2, minov: "5" },
        ],
      };
    case "binance":
      return path.includes("exchangeInfo")
        ? {
            symbols: [
              {
                symbol,
                filters: ["PRICE_FILTER", "LOT_SIZE", "NOTIONAL"].map(
                  (filterType) => ({ ...info, filterType }),
                ),
              },
            ],
          }
        : { ...book, E: ts };
    case "bybit":
      return {
        retCode: 0,
        retMsg: "OK",
        result: {
          b: bids,
          a: asks,
          ts,
          list: [
            {
              symbol,
              priceFilter: info,
              lotSizeFilter: {
                minOrderQty: "0.01",
                basePrecision: "0.01",
                minOrderAmt: "5",
                qtyStep: "0.01",
                minNotionalValue: "5",
              },
            },
          ],
        },
      };
    case "okx":
      return {
        code: "0",
        msg: "",
        data: [
          path.includes("instruments")
            ? {
                instId: perp ? "BTC-USDT-SWAP" : "BTC-USDT",
                ctType: "linear",
                ctValCcy: "BTC",
                ctVal: "0.005",
                ctMult: "2",
                tickSz: "0.05",
                lotSz: perp ? "1" : "0.01",
                minSz: perp ? "1" : "0.01",
              }
            : book,
        ],
      };
    case "bitget":
      return {
        code: "00000",
        msg: "success",
        data: /symbols|contracts/.test(path)
          ? [
              {
                symbol,
                pricePrecision: "2",
                quantityPrecision: "2",
                minTradeAmount: "0.01",
                minTradeUSDT: "5",
                minTradeNum: "0.01",
                priceEndStep: "5",
                pricePlace: "2",
                sizeMultiplier: "0.01",
              },
            ]
          : book,
      };
    default:
      throw Error("unknown fixture");
  }
}
