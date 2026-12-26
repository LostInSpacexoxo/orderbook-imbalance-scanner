import { execFileSync } from "node:child_process";
if (process.env.IMBALANCE_SCANNER_LIVE_DATA !== "1") {
  console.error(
    "Set IMBALANCE_SCANNER_LIVE_DATA=1 to request public market data.",
  );
  process.exit(2);
}
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc"], {
  stdio: "inherit",
});
const { scan, table, venues } = await import("../dist/index.js");
for (const market of ["spot", "perp"]) {
  const result = await scan({ market, bandBps: 10 });
  console.log(market);
  console.log(table(result));
  if (result.rows.length !== venues.length) process.exitCode = 1;
}
