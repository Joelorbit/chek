# Helping

`npm install`, `npm run dev`, and before a pull request: `npm run typecheck && npm run lint && npm test`.

**A bank changed its receipt?** Open an issue with the bank and what Check said. Remove names, phone and account numbers first.

**A new bank** is one file:

1. Write `src/check/banks/yourbank.ts`. `zemen.ts` is a good one to copy, and `bank.ts` explains every field.
2. Add it to the list in `src/check/banks/index.ts`, with `beta: true`.
3. Put the icon of the bank's own app at `public/banks/yourbank.webp`, 160 by 160 pixels, and its name in the README.
4. If it only answers in Ethiopia, set `ethiopiaOnly: true` and add its host to both files in `relay`.
5. Add a made-up receipt in the bank's real layout to `tests/samples.ts`. The tests then try it cut off, forged, failed and swapped with another bank's.

Keep code short. A comment says why, never what.
