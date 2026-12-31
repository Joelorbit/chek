# Check

Check asks an Ethiopian bank whether a payment receipt is real, and whether it pays for an order. People decide about real money with it, so when something is unclear the answer is no.

- `src/check` is the engine and knows nothing of Next. `check()` in `index.ts` is behind `POST /api/verify`. `src/app` and `src/ui` are the site.
- One bank is one file in `src/check/banks`. CONTRIBUTING.md says how to add one.
- Before every commit: `npm run typecheck && npm run lint && npm test`. After work on the page, look at `npm run build && npm start` at 390 and 1366 pixels.
- Check connects only to the hosts in `src/check/banks`, over https, and never to an address somebody sent. For the banks that only answer in Ethiopia it goes through the owner's own `relay`. `net/pins.ts` is the only place that may accept an expired certificate.
- A payer controls the note, and sometimes the names. Never decide anything by them.
- No database, no required key, no bot. Projects plug in with `client/check.ts`.
- The name is Check in a sentence, and `check` in code, in the logo and in the address. Texts for sellers say "we".
- The look is a white page with one yellow stage: the banks' own logos, and then the answer. The stage turns green, red or grey, and color means nothing else. Funnel Display and Funnel Sans, Martian Mono only for codes.
- Ask a person only for what the bank cannot do without, and only after they pressed something.
- Keep it short. A comment says why, never what. Texts are plain English for people who sell shoes, not for programmers.
- Do not push to main. Joelorbit is the author of every commit and merges.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, invoke the `skill` tool with `skill: "graphify"` before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
