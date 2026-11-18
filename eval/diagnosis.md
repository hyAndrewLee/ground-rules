# Luna diagnosis and follow-up

Current fixture 8 scopes the shared-plan prompt/rubric to JS/TS dunder conventions and makes backend instructions language-neutral. Backend scoring uses declared role/path edges, not `.ts` paths or a Go AST; a focused Go-shaped positive and forbidden-edge negative run through the public scorer offline. Previous raw JSON is unchanged; fixture 8 has no fresh live matrix, and earlier prompts are not comparable to current prompt-adherence measurements.

Historical input: `history/2026-11-17T14-11-27-936Z-e2971040-c8d0-40fe-b009-0e1eae2502ee.json` (fixture 2, rubric 5). `bun test test/eval-regression.test.js` replays the raw responses through the public `score` interface and tests counterfactuals. No historical output or score is edited.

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

Fixture 3 clarifies exact internal paths and complete dependency listing; the first fresh matrix retained rubric 5. Portable rules explain actual common ownership, scoped AGENTS.md precedence and framework-only application without dropping the every-top-level-page provider convention. Default live matrix adds exact Sol alongside Luna and Terra at low thinking. Keep every baseline/rules response and error, and at most one further targeted improvement/matrix if Luna misses 16/16. Different prompts/rules and stochastic sampling preclude causal or universal reliability claims; these are declared architecture plans, not executed generated code.

## First fresh matrix (fixture 3, rubric 5)

`history/2026-11-17T19-10-47-500Z-b72b0af4-db3d-41ac-a4f0-c8695eafa299.json`, clean source `38bb345`:

| Model | Baseline | Rules | Errors baseline/rules |
|---|---|---|---|
| openai-codex/gpt-6-luna | 8/16 | 14/16 | 1/0 |
| openai-codex/gpt-6.1-terra | 11/16 | 15/16 | 0/0 |
| openai-codex/gpt-6.1-sol | 10/16 | 14/16 | 0/0 |

All observed results are retained, including Terra's observed regression from the older 16/16 sample. Luna baseline shared returned an empty files array (schema error). Luna rules backend is now valid 6/6. Luna rules shared still places the helper in a new sibling `features/currency` directory rather than directly in `features` (3/4). One final portable wording clarification rules out inventing a sibling owner.

Three **demonstrated rubric false negatives** motivate rubric 6 before the final matrix:

- Luna frontend declares a page-reachable client view's onOpenImports edge and no eager import, but omits the schema's **optional** loading label. Rubric 5 requires the redundant label and reports lazyOverlay false. Rubric 6 accepts absent loading only with the actual page-owned dynamic edge, still rejects explicit eager loading, static/dynamic overlap, labels without dynamic edges and non-page ownership.
- Terra frontend defines use-orders.ts/use-cart.ts, but descriptions omit the word hook. Rubric 5's name matcher only recognizes camelCase. Rubric 6 also recognizes conventional kebab/snake hook names; plain cart state modules still do not count.
- Sol shared has exactly one helper, but descriptions of its two formatters say they use shared currency conversion. Rubric 5 counts all three descriptions as helper definitions. Rubric 6 excludes the identified formatter owners and tests from helper candidates; duplicate actual helpers and missing consumer imports still fail.

`bun test test/eval-rubric.test.js` exercises these saved responses through public scoring with positive and negative counterfactuals. The scorer is still heuristic, not a source/type checker. Original JSON scores are unchanged; **cross-rubric scores are not comparable**. No rescored historical values are presented as new live observations.

Sol backend's rules plan sends route authorization through a helper directly to a persistence repository; the strict N-tier direction requirement is not waived. That recorded 5/6 is retained, not treated as proof of unsafe executed code. The final matrix remains diagnostic even if any model misses the target.

## Final fresh matrix (fixture 3, rubric 6)

`history/2026-11-17T19-16-38-471Z-86727bac-8d0d-4a1f-9b5a-51a859623815.json`, clean source `89cca25`:

| Model | Baseline | Rules | Errors baseline/rules |
|---|---|---|---|
| openai-codex/gpt-6-luna | 6/16 | 4/16 | 2/2 |
| openai-codex/gpt-6.1-terra | 9/16 | 12/16 | 0/0 |
| openai-codex/gpt-6.1-sol | 11/16 | 14/16 | 0/0 |

Luna's target was **not met**. Its baseline backend includes prose before JSON (`invalid JSON`), baseline shared and rules backend return empty files arrays, and rules frontend omits the required imports array on its DB module (three `invalid plan schema or unsafe path` errors; no unsafe path is actually demonstrated). Rules shared passes 4/4. All 18 attempted calls and raw responses remain recorded, including regressions. No transport/authentication/time-out errors occurred in these two new matrices; the five total errors are output-format/schema failures. No third matrix or further rule improvement was attempted.

Final inspection exposed two more grader false negatives, fixed as **rubric 7**, with no further rule change or live calls:

- Terra shared places the helper first and describes its invoice/receipt formatter consumers. The owner matcher mistakes that prose for each formatter definition. Prefer each actual formatter path over incidental consumer descriptions; preserve colocation, both-consumer imports and exact common-directory checks.
- Sol's independent contract says it has no server or database dependencies. The classifier sees database first and calls the contract a DB module. Recognize the client-contract classification before incidental persistence wording, while continuing to reject actual imports into server/service/DB modules. Sol still fails the strict dependency-direction criterion.

`bun test test/eval-final-regression.test.js` tests these recorded positive cases and negative misplaced-helper/missing-import/server-contract cases. All earlier regressions remain tested too.

### Separately labeled offline rescore, not a third live matrix

`history/2026-11-17T19-21-56-781Z-d37561af-d477-4aad-a4c9-1b4ad916912d-rescore.json` (`kind: offline-rescore`, rubric 7) preserves the source-history hash, every raw response, original results and new results from the public scorer at clean revision `82a0438`:

| Model | Baseline | Rules | Errors baseline/rules |
|---|---|---|---|
| openai-codex/gpt-6-luna | 6/16 | 4/16 | 2/2 |
| openai-codex/gpt-6.1-terra | 9/16 | 16/16 | 0/0 |
| openai-codex/gpt-6.1-sol | 11/16 | 15/16 | 0/0 |

This is a deterministic replay of **all**, not selected, responses from the final matrix. Original live histories/scores are untouched. Do not compare across rubrics as model improvements. Remaining role inference is heuristic; plans cannot prove provider wrapping, import execution timing, accessibility, security or runtime correctness. The public scorer can reproduce each result with `score(entry.raw, entry.scenario)`; invocation failures, if present, must remain failures rather than being rescored.

## Validation and delivery state

- `npm test`: 15 passing tests, including actual CLI updates/refusals, preserved unrelated bytes, an extracted real tarball invocation, offline failure histories and semantic scorer counterfactuals. `npm pack --dry-run --json`: four intended package files only; no histories, credentials or temporary artifacts. `git diff --check` passes.
- Feature branch `fm/ground-rules-build` was pushed ordinarily to the approved private origin after each commit. Existing non-conventional commits were preserved unchanged. Draft PR: https://github.com/hyAndrewLee/ground-rules/pull/1 . No merge or npm publication.
- no-mistakes was inspected before editing: previous run `01M7MX1927PYHMVMFV648T920F` is terminal failed and branch_sync is user_owned. No active pipeline owned these edits.
- Installed no-mistakes v1.84.0 help supports per-run `--model` and `--effort`, but requires effective Pi-only agent selection. A preflight submission using `--model openai-codex/gpt-6.1-terra --effort high` returns **`resolve Pi profile: Pi run profile requires agent: pi without non-Pi fallbacks`** (exit 2), before launching any agent. Claude was not retried.
- [Documented repo config](https://kunchenguid.github.io/no-mistakes/reference/repo-config/#agent) reads agent selection only from trusted default-branch `.no-mistakes.yaml` unless that trusted branch already enables allow_repo_commands. Remote main is still empty seed `1af7fd0577ed927cd508826cc6a864beb524573b`, with neither setting. [Per-run Pi profiles](https://kunchenguid.github.io/no-mistakes/reference/global-config/#per-run-pi-profiles) explicitly cannot authorize an agent: pi present only on a submitted feature branch. Repo-scoped agent_config is ignored. Therefore no supported effective project-only Pi selection can be established within this task's permissions.
- **Blocked, not validated or merge-ready:** parent/operator must authorize establishing trusted project policy `agent: pi` on the default branch through an approved path, or another explicitly permitted supported operator configuration. No global config, daemon, account, credentials, main branch or trusted safeguards were changed. No reviews, Test/Document/Lint gates or CI were silently skipped. The repository also has no CI workflow or trusted no_ci declaration; that is an additional readiness question, not permission to infer green from zero checks. PR stays draft; parent owns final review and merge.
