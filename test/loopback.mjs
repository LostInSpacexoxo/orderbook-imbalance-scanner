// Redirect the SDK's completed, signed request at the Axios transport boundary.
import { createRequire } from "node:module";
import axios from "axios";
import { Socket } from "node:net";
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (options.host !== "127.0.0.1")
    throw Error("offline test blocked external connection");
  return connect.apply(this, args);
};
for (const client of new Set([
  axios,
  createRequire(import.meta.url)("axios"),
])) {
  const http = client.getAdapter("http");
  client.defaults.adapter = (config) => {
    const url = new URL(config.url, config.baseURL);
    return http({
      ...config,
      baseURL: undefined,
      url:
        "http://127.0.0.1:" + process.env.MOCK_PORT + url.pathname + url.search,
      proxy: false,
      headers: config.headers,
    });
  };
}
