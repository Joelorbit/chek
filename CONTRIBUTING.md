# Helping

`npm install`, `npm run dev`, and before a pull request: `npm run typecheck && npm run lint && npm test`.

**A bank changed its receipt?** Open an issue with the bank and what chek said. Remove names, phone and account numbers first.

**Adding a bank** takes an entry in `src/chek/banks.json`, a reader in `src/chek/parsers`, its link in `src/chek/input/links.ts`, and tests with invented data. It starts as `"beta": true`. A reader must say no to anything it does not fully understand.

Never put a real receipt, name or account number in the code, a test or an issue.
