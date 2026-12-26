export { RestClient as Gate } from "gateio-api";
export { SpotClient as KuSpot, FuturesClient as KuPerp } from "kucoin-api";
export { CBAdvancedTradeClient as Coinbase } from "coinbase-api";
export { RestClient as Hyper } from "@siebly/hyperliquid-api";
export {
  SpotClient as KrakenSpot,
  DerivativesClient as KrakenPerp,
} from "@siebly/kraken-api";
export {
  SpotClient as HtxSpot,
  FuturesClient as HtxPerp,
} from "@siebly/htx-api";
export { MainClient as BinanceSpot, USDMClient as BinancePerp } from "binance";
export { RestClientV5 as Bybit } from "bybit-api";
export { RestClient as Okx } from "okx-api";
export { RestClientV2 as Bitget } from "bitget-api";

export function network(signal = AbortSignal.timeout(8000)) {
  return { timeout: 8000, signal, maxRedirects: 0 };
}
