# Order book scanner v0.1.0

## Goal

Ship an ESM library and CLI to compare public spot and linear perpetual depth on ten exchanges and preview a passive order from a fresh signal.

## Decisions

Use the ten specified SDKs for all transport and signing. Normalize contract quantities before decimal analytics. Compare like symbols and markets, exclude stale or invalid books, and emit threshold crossings during bounded polling. Require explicit live intent, environment credentials, exchange rules and durable local reservations before submission. Count unresolved orders conservatively. No cancellation command.

## Acceptance criteria

- Scan reports both imbalances, walls, spread, microprice and cross-venue outliers in table and JSON formats. Watch emits NDJSON.
- Plans round to valid increments, enforce minimums and hard exposure limits, preserve attribution and keep credentials out of output.
- The package installs with scripts disabled and exposes typed imports and CLI help.

## Test plan

Exercise analytics edge cases, CLI validation, watch timing, simulated crashes and risk gates offline. Inspect public and signed requests from every real SDK on loopback with ephemeral credentials. Run typecheck, build, formatting, tests and a temporary tarball install. Verify the opt-in public test refuses to run by default. Production access is excluded during this build.
