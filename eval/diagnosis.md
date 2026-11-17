# Luna diagnosis and follow-up

Historical input: `history/2026-11-17T14-11-27-936Z-e2971040-c8d0-40fe-b009-0e1eae2502ee.json` (fixture 2, rubric 5). `node --test test/eval-regression.test.js` replays the raw responses through the public `score` interface and tests counterfactuals. No historical output or score is edited.

## Backend: schema ambiguity, not evidence of unsafe architecture

- Trigger: checkout API with authorization/validation, pricing, persistence and client types, rules injected. Schema asked for concrete files and dependencies but did not explicitly say every internal dependency must be listed.
- Visible symptom: Luna lists four files but references unlisted `src/lib/auth/authorize.ts` and `src/db/client.ts`. Public scorer reproduces invalid, 0/6, `duplicate path or unresolved/unsafe import`.
- Masking condition: one unresolved edge invalidates the whole plan before semantic criteria. The generic error does **not** establish duplicate paths, traversal, unsafe imports or bad layering in this response.
- Smallest counterfactual: add those two referenced leaf modules (authorization helper and DB connection), no existing file/edge changes: 6/6. Adding only one still fails; a DB-to-service back edge still fails direction/cycles.
- Contradictory evidence: visible Luna route → business → persistence edges and independent client types are sensible; Terra's passing response explicitly lists its DB connection. This is incomplete graph serialization under an underspecified output contract, not a demonstrated grader false positive on a complete plan. Clarify the closed-graph schema for **both** conditions, retain strict validation and rubric 5.

## Shared: actual ownership failure

- Trigger: sibling invoice/receipt formatters now share currency conversion, rules injected.
- Visible symptom: Luna puts the helper in `lib/currency.ts`; actual formatter owners are `app/invoices` and `app/receipts`. Public scorer reproduces 3/4; only nearestCommonOwner fails.
- Scoring condition: both import one helper and tests are colocated, but the helper's directory must be the consumers' nearest common owner (`app` here). A generic `lib` label cannot establish ownership.
- Smallest counterfactual: move helper to `app/currency.ts` and update its two imports: 4/4. An unnecessarily broad root-level helper still fails.
- Contradictory evidence: Terra places its shared helper directly in `app` and passes 4/4; Luna satisfies the other three requirements, so this is not wholesale failure. Add a portable, unrelated reports/exports example explaining how to derive ownership from consumers. Do not relax colocation or accept global buckets.

## Follow-up protocol

Fixture 3 clarifies exact internal paths and complete dependency listing; rubric stays 5. Portable rules explain actual common ownership, scoped AGENTS.md precedence and framework-only application without dropping the every-top-level-page provider convention. Default live matrix adds exact Sol alongside Luna and Terra at low thinking. Keep every baseline/rules response and error, and at most one further targeted improvement/matrix if Luna misses 16/16. Different prompts/rules and stochastic sampling preclude causal or universal reliability claims; these are declared architecture plans, not executed generated code.
