# Endpoint status

`/status`, `/status.json` and `/api/health` say whether each bank's receipt endpoint answers. They never verify a receipt.

The server asks each bank with a known-fake reference and compares the answer with the expected error shape in `src/lib/manifest/endpoints.ts`. It does this at most every 15 minutes, and only when somebody reads the status. Results stay in memory; `public/status.json` is shown until the first probe finishes.

| State | Meaning |
| --- | --- |
| live | the last probe answered as expected |
| degraded | the last probe failed, the one before did not |
| down | two or more probes in a row failed |
| not-checked | the bank only answers Ethiopian networks |
| in-development | chek cannot read this bank yet |

| Variable | Effect |
| --- | --- |
| `CHEK_CHECK_GEO=1` | also probe Telebirr and M-Pesa (server with an Ethiopian IP) |
| `CHEK_STATUS_PROBE=off` | never probe |
| `CHEK_STATUS_DATA_URL` | read `status.json` and `status-history.json` from this https address |

From a terminal: `npm run health-check -- --dry-run`.
