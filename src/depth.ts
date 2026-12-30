import * as sdk from "./clients.js";
import {
  D,
  fresh,
  positive,
  settings,
  venues,
  bounded,
  type Target,
  type Level,
  type Book,
  type Settings,
} from "./metrics.js";

export interface Rules {
  tick: string;
  lot: string;
  minQty: string;
  minValue: string;
  multiplier: string;
}
type Snapshot = Book & { rules?: Rules };
function step(n: unknown) {
  if (!/^[0-9]+$/.test(String(n))) throw Error("missing precision");
  return new D(10).pow(-bounded(Number(n), 0, 24, true)).toFixed();
}
function rules(
  tick: unknown,
  lot: unknown,
  min: unknown,
  value: unknown,
): Omit<Rules, "multiplier"> {
  const minimum = (n: unknown) =>
    n === 0 || (typeof n === "string" && /^0+(\.0+)?$/.test(n))
      ? "0"
      : positive(n).toFixed();
  return {
    tick: positive(tick).toFixed(),
    lot: positive(lot).toFixed(),
    minQty: minimum(min),
    minValue: minimum(value),
  };
}
function time(value: unknown) {
  if (typeof value === "string" && value.includes("T"))
    return Date.parse(value);
  let t = Number(value);
  // Futures feeds can use nanoseconds or seconds rather than milliseconds.
  while (t > 1e14 && Number.isFinite(t)) t /= 1000;
  return Math.floor(t < 1e11 ? t * 1000 : t);
}
function levels(
  rows: unknown[],
  multiplier: string,
  n: number,
  direction?: -1 | 1,
): Level[] {
  const parsed = (direction ? rows : rows.slice(0, n)).map((row): Level => {
    const fields = row as Record<string, unknown>;
    const [price, size] = Array.isArray(row)
      ? row
      : [
          fields.price ?? fields.px ?? fields.p,
          fields.size ?? fields.sz ?? fields.s,
        ];
    return [
      positive(price).toFixed(),
      positive(size).times(multiplier).toFixed(),
    ];
  });
  // Kraken Futures returns bids from lowest to highest price.
  if (direction)
    return parsed.sort((a, b) => direction * new D(a[0]).cmp(b[0])).slice(0, n);
  return parsed;
}
export function validate(t: Target) {
  if (
    !venues.includes(t.venue) ||
    !["spot", "perp"].includes(t.market) ||
    !/^[A-Z0-9]{1,15}$/.test(t.symbol)
  )
    throw Error("invalid target");
}
export async function snapshot(
  t: Target,
  n: number,
  withRules: boolean,
  signal: AbortSignal,
): Promise<Snapshot> {
  validate(t);
  const started = Date.now(),
    net = sdk.network(signal);
  const perp = t.market === "perp",
    base = t.symbol,
    xbt = base === "BTC" ? "XBT" : base;
  const symbol = base + "USDT";
  function book(
    instrument: string,
    data: { bids: unknown[]; asks: unknown[] },
    ts: unknown,
    r?: Omit<Rules, "multiplier">,
    multiplier = "1",
  ): Snapshot {
    return {
      symbol: t.symbol,
      venue: t.venue,
      market: t.market,
      instrument,
      timestamp: time(ts),
      bids: levels(
        data.bids,
        multiplier,
        n,
        t.venue === "kraken" && perp ? -1 : undefined,
      ),
      asks: levels(
        data.asks,
        multiplier,
        n,
        t.venue === "kraken" && perp ? 1 : undefined,
      ),
      rules: r ? { ...r, multiplier } : undefined,
    };
  }
  switch (t.venue) {
    case "gateio": {
      const c = new sdk.Gate({}, net);
      const id = base + "_USDT";
      if (perp) {
        const p = { contract: id, settle: "usdt" } as const;
        const [b, i] = await Promise.all([
          c.getFuturesOrderBook({ ...p, limit: n }),
          c.getFuturesContract(p),
        ]);
        if (i.type !== "direct" || i.name !== id)
          throw Error("invalid contract");
        return book(
          id,
          b,
          b.update,
          withRules
            ? rules(i.order_price_round, 1, i.order_size_min, 0)
            : undefined,
          positive(i.quanto_multiplier).toFixed(),
        );
      }
      const p = { currency_pair: id };
      const b = await c.getSpotOrderBook({ ...p, limit: n });
      const i = withRules ? await c.getSpotCurrencyPair(p) : null;
      return book(
        id,
        b,
        b.update,
        i
          ? rules(
              step(i.precision),
              step(i.amount_precision),
              i.min_base_amount,
              i.min_quote_amount,
            )
          : undefined,
      );
    }
    case "kucoin": {
      if (perp) {
        const p = { symbol: xbt + "USDTM" };
        const c = new sdk.KuPerp({}, net);
        const [b, i] = await Promise.all([
          c.getPartOrderBookLevel2Depth100(p),
          c.getSymbol(p),
        ]);
        if (i.data.symbol !== p.symbol || i.data.isInverse)
          throw Error("invalid contract");
        return book(
          p.symbol,
          b.data,
          b.data.ts,
          withRules
            ? rules(i.data.tickSize, i.data.lotSize, i.data.lotSize, 0)
            : undefined,
          positive(i.data.multiplier).toFixed(),
        );
      }
      const p = { symbol: base + "-USDT" };
      const c = new sdk.KuSpot({}, net);
      const b = (await c.getOrderBookLevel100(p)).data;
      const i = withRules ? (await c.getSymbol(p)).data : null;
      return book(
        p.symbol,
        b,
        b.time,
        i
          ? rules(i.priceIncrement, i.baseIncrement, i.baseMinSize, i.minFunds)
          : undefined,
      );
    }
    case "coinbase": {
      const c = new sdk.Coinbase({}, net);
      if (perp) {
        // Coinbase Derivatives Exchange lists perpetual-style futures.
        const { products } = await c.getPublicProducts({
          product_type: "FUTURE",
          limit: 1000,
        });
        const p = products
          .filter((item) => {
            const f = item.future_product_details;
            return (
              item.product_type === "FUTURE" &&
              item.product_id.endsWith("-CDE") &&
              !item.is_disabled &&
              !item.view_only &&
              f?.contract_root_unit === base &&
              !f.non_crypto &&
              Boolean(f.perpetual_details) &&
              / Perp$/.test(item.display_name ?? "") &&
              ["USD", "USDC"].includes(item.quote_currency_id)
            );
          })
          .sort((a, b) => a.product_id.localeCompare(b.product_id))[0];
        if (!p) throw Error("invalid contract");
        const { pricebook: b } = await c.getPublicProductBook({
          product_id: p.product_id,
          limit: n,
        });
        if (b.product_id !== p.product_id) throw Error("unexpected product");
        if (withRules && (p.trading_disabled || p.cancel_only))
          throw Error("trading unavailable");
        return book(
          p.product_id,
          b,
          b.time,
          withRules
            ? rules(
                p.price_increment,
                p.base_increment,
                p.base_min_size,
                p.quote_min_size,
              )
            : undefined,
          positive(p.future_product_details!.contract_size).toFixed(),
        );
      }
      const product_id = base + "-USD";
      const { pricebook: b } = await c.getPublicProductBook({
        product_id,
        limit: n,
      });
      const i = withRules ? await c.getPublicProduct({ product_id }) : null;
      if (b.product_id !== product_id) throw Error("unexpected product");
      return book(
        product_id,
        b,
        b.time,
        i
          ? rules(
              i.price_increment,
              i.base_increment,
              i.base_min_size,
              i.quote_min_size,
            )
          : undefined,
      );
    }
    case "hyperliquid": {
      const c = new sdk.Hyper({}, net);
      const coin = perp
        ? base
        : ({ BTC: "UBTC", ETH: "UETH" }[base] ?? base) + "/USDC";
      const asset = await c.resolveAsset(coin);
      if (asset.kind !== t.market) throw Error("unexpected asset");
      const b = await c.getOrderBook({ coin });
      const data = { bids: b.levels[0], asks: b.levels[1] };
      if (!withRules) return book(coin, data, b.time);
      const lot = step(asset.szDecimals);
      // Decimal place ceiling. The five-significant-figure limit also depends on price.
      const tick = step((perp ? 6 : 8) - asset.szDecimals!);
      return book(coin, data, b.time, rules(tick, lot, lot, 10));
    }
    case "kraken": {
      if (perp) {
        const c = new sdk.KrakenPerp({}, net);
        const id = "PF_" + xbt + "USD";
        const [b, info] = await Promise.all([
          c.getOrderbook({ symbol: id }),
          c.getInstruments(),
        ]);
        const i = info.instruments.find((i) => i.symbol === id)!;
        const lot = withRules ? step(i.contractValueTradePrecision) : undefined;
        return book(
          id,
          b.orderBook,
          b.serverTime,
          withRules ? rules(i.tickSize, lot, lot, 0) : undefined,
          positive(i.contractSize).toFixed(),
        );
      }
      const c = new sdk.KrakenSpot({}, net);
      const pair = xbt + "USD";
      const b = Object.values(
        (await c.getOrderBook({ pair, count: n })).result,
      )[0];
      const i = withRules
        ? Object.values((await c.getAssetPairs({ pair })).result)[0]
        : null;
      return book(
        pair,
        b,
        started,
        i
          ? rules(i.tick_size, step(i.lot_decimals), i.ordermin, i.costmin)
          : undefined,
      );
    }
    case "htx": {
      if (perp) {
        const c = new sdk.HtxPerp({}, net);
        const contract_code = base + "-USDT";
        const [b, info] = await Promise.all([
          c.getLinearSwapMarketDepth({ contract_code, type: "step0" }),
          c.getLinearSwapContractInfo({ contract_code }),
        ]);
        const i = info.data.find((i) => i.contract_code === contract_code)!;
        return book(
          contract_code,
          b.tick,
          b.tick.ts,
          withRules ? rules(i.price_tick, 1, 1, 0) : undefined,
          positive(i.contract_size).toFixed(),
        );
      }
      const c = new sdk.HtxSpot({}, net),
        id = symbol.toLowerCase();
      const b = (await c.getMarketDepth({ symbol: id, type: "step0" })).tick;
      const i = withRules
        ? (await c.getMarketSymbolsSettings({ symbols: id })).data.find(
            (i) => i.symbol === id,
          )
        : null;
      return book(
        id,
        b,
        b.ts,
        i ? rules(step(i.pp), step(i.ap), step(i.ap), i.minov) : undefined,
      );
    }
    case "binance": {
      const c = perp
        ? new sdk.BinancePerp({}, net)
        : new sdk.BinanceSpot({}, net);
      const b = await c.getOrderBook({ symbol, limit: 100 });
      let r;
      if (withRules) {
        const i = (await c.getExchangeInfo()).symbols.find(
          (i) => i.symbol === symbol,
        )!;
        const filters = i.filters as unknown as Record<string, string>[];
        const f = (type: string) => filters.find((i) => i.filterType === type);
        const lot = f("LOT_SIZE")!,
          min = f("NOTIONAL") ?? f("MIN_NOTIONAL")!;
        r = rules(
          f("PRICE_FILTER")!.tickSize,
          lot.stepSize,
          lot.minQty,
          min.minNotional ?? min.notional,
        );
      }
      return book(symbol, b, "E" in b ? b.E : started, r);
    }
    case "bybit": {
      const c = new sdk.Bybit({}, net),
        category = perp ? "linear" : "spot";
      const b = (await c.getOrderbook({ category, symbol, limit: n })).result;
      const i = withRules
        ? (await c.getInstrumentsInfo({ category, symbol })).result.list.find(
            (i) => i.symbol === symbol,
          )
        : null;
      const lot = i?.lotSizeFilter;
      return book(
        symbol,
        { asks: b.a, bids: b.b },
        b.ts,
        i && lot
          ? rules(
              i.priceFilter.tickSize,
              "qtyStep" in lot ? lot.qtyStep : lot.basePrecision,
              lot.minOrderQty,
              "minOrderAmt" in lot ? lot.minOrderAmt : lot.minNotionalValue,
            )
          : undefined,
      );
    }
    case "okx": {
      const c = new sdk.Okx({}, net);
      const instId = base + "-USDT" + (perp ? "-SWAP" : "");
      const [b] = await c.getOrderBook({ instId, sz: String(n) });
      const i =
        perp || withRules
          ? (
              await c.getInstruments({
                instId,
                instType: perp ? "SWAP" : "SPOT",
              })
            ).find((i) => i.instId === instId)
          : null;
      if (perp && (!i || i.ctType !== "linear" || i.ctValCcy !== base))
        throw Error("invalid contract");
      return book(
        instId,
        b,
        b.ts,
        withRules && i ? rules(i.tickSz, i.lotSz, i.minSz, 0) : undefined,
        perp
          ? positive(i!.ctVal)
              .times(positive(i!.ctMult || 1))
              .toFixed()
          : "1",
      );
    }
    case "bitget": {
      const c = new sdk.Bitget({}, net);
      if (perp) {
        const p = { symbol, productType: "USDT-FUTURES" } as const;
        const b = (
          await c.getFuturesMergeDepth({
            ...p,
            precision: "scale0",
            limit: "max",
          })
        ).data;
        const i = withRules
          ? (await c.getFuturesContractConfig(p)).data.find(
              (i) => i.symbol === symbol,
            )
          : null;
        return book(
          symbol,
          b,
          b.ts,
          i
            ? rules(
                positive(i.priceEndStep).times(step(i.pricePlace)),
                i.sizeMultiplier,
                i.minTradeNum,
                i.minTradeUSDT,
              )
            : undefined,
        );
      }
      const b = (
        await c.getSpotOrderBookDepth({
          symbol,
          type: "step0",
          limit: String(n),
        })
      ).data;
      const i = withRules
        ? (await c.getSpotSymbolInfo({ symbol })).data.find(
            (i) => i.symbol === symbol,
          )
        : null;
      return book(
        symbol,
        b,
        b.ts,
        i
          ? rules(
              step(i.pricePrecision),
              step(i.quantityPrecision),
              i.minTradeAmount,
              i.minTradeUSDT,
            )
          : undefined,
      );
    }
  }
}
export async function readBook(
  target: Target,
  options: Settings = {},
): Promise<Book> {
  const { levels } = settings(options);
  validate(target);
  try {
    const result = await snapshot(
      target,
      levels,
      false,
      AbortSignal.timeout(8000),
    );
    fresh(result.timestamp, settings(options).maxAgeMs);
    return result;
  } catch {
    throw Error("depth or instrument unavailable");
  }
}
