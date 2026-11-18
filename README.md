# ground-rules

An opt-in AGENTS.md instruction installer, not a linter or enforcement mechanism. Requires Node 18+. `ground-rules [directory]` inserts or updates marked sections in the target root's `AGENTS.md` and ordinary Markdown sidecars `.ground-rules/client.md` and `.ground-rules/server.md`; defaults to cwd. Root keeps shared guidance and references client conventions for UI/page/routing/context/hook/overlay work, server conventions for API/auth/business/persistence/contract work, both for mixed work, and neither detailed document for unrelated work. Agents should read relevant referenced files when needed; tools do not automatically discover or load these sidecars. `--dry-run` reports changes without writing; `--check` exits 1 when an update is needed, 2 on error. Existing local text stays outside owned blocks, including in sidecars. Pre-existing unowned sidecars, malformed markers, symlink targets, and symlinked `.ground-rules` directories fail closed. Review the generated instructions against your own stack.

Unpublished local preview: `bun pm pack`, then `npx --yes ./ground-rules-0.1.0.tgz /path/to/project` (or install the tarball with your package manager). After publication, `npx ground-rules /path/to/project`, `pnpm dlx ground-rules /path/to/project`, and `bunx ground-rules /path/to/project` would use the package bin; **no package is published yet**. The root AGENTS.md is plain text, never executable.

## Example for critique (illustrative, not runnable)

An illustrative Next App Router frontend and modular monorepo backend might own:

```text
apps/
├── web/app/orders/
│   ├── page.tsx                 # server page renders page-scoped client provider/view
│   ├── OrdersProvider.tsx       # client context composes focused hooks
│   ├── OrdersView.tsx           # visual composition; owns on-open dialog dependency
│   ├── EditOrderDialog.tsx      # accessible page-owned overlay
│   ├── orders.test.tsx          # nearby feature tests
│   └── hooks/
│       ├── useOrders.ts         # focused order actions and state
│       ├── useOrders.test.ts    # hook-owned test
│       └── useCart.ts           # focused cart actions and state
└── api/routes/orders.ts        # composition host mounts orders' public route adapter
packages/
├── orders/
│   ├── index.ts                 # public entry point: selected operations and route adapter
│   ├── contracts.ts             # client-safe serializable DTOs
│   ├── routes.ts                # internal transport adapter: validation/auth → services
│   ├── db.ts                    # owned persistence adapter
│   ├── migrations/              # orders-owned schema changes
│   └── services/
│       ├── createOrder.ts       # cohesive transport-independent operation
│       ├── createOrder.test.ts  # operation-owned test
│       ├── cancelOrder.ts
│       └── getOrder.ts
└── payments/index.ts            # payments' public entry point; no orders deep imports
```

Every top-level Next page, including a static page, gets its own page-scoped client provider boundary; the server page itself remains a server component and never calls useContext. The page-scoped client view owns the `EditOrderDialog` dynamic dependency, requested **on opening**, not via an eagerly mounted hidden dialog or preload; the server page does not handle opening events. `OrdersProvider` composes focused hooks from the page's `hooks/` directory and publishes their values/actions; hooks can call React hooks directly. Within orders, route adapter imports cohesive operations from `services/`, which import db as needed; other packages use only orders' public facade/contracts, never its db or tables. The API host composes routes without absorbing capability business rules. One deployment and database are fine while boundaries stay explicit; extraction after measured scaling need still requires auth, failure and consistency decisions. Tests and private helpers begin beside their owners; if two features really use the same helper, move it to their nearest common ancestor, not a global utils bucket. This trades some extra file boundaries (even for static pages) for consistent page ownership and smaller client bundles; only overlays actually used by a page need exist. Does this separation match your preferred granularity?

## Validation

Development uses Bun 1.2.23 (`bun test` or `bun run test`); `bun test` exercises the actual CLI, tarball, and offline scoring. `bun run eval` runs six paired architecture-plan prompts (three scenarios × baseline/rules) against each of `openai-codex/gpt-6-luna`, `openai-codex/gpt-6.1-terra`, and `openai-codex/gpt-6.1-sol`, requiring an already-authenticated `pi` executable. It writes a new immutable JSON run under `eval/history/`. These probes inject the generated instructions explicitly; they do not test AGENTS.md auto-discovery or generated source behavior. The existing evals do not test the modular-monorepo package-boundary claims or adherence to these new `hooks/` and `services/` directories. The scorer checks declared plans, including dependency direction/cycles, colocated ownership, nearest common ancestor, and declared on-open (not static) imports; role classification uses role/path text heuristics and cannot prove generated code actually lazy-loads. Invalid outputs count toward the expected denominator and appear as errors. Historical scores across rubric versions are not comparable; fixture version 4 changes eval input assembly to inject the installed root plus only the relevant referenced document (client for frontend, server for backend, neither for shared); historical JSON and rubrics remain unchanged. Rubrics 6–7 correct demonstrated timing-label, hook, formatter-owner, shared-helper and independent-contract classification false negatives; they still require page-owned on-open edges, colocation, layer direction and nearest ownership. The last fresh live matrix used rubric 6; the separately labeled rubric-7 artifact is an offline rescore, not another model run. Luna did not reach the 16/16 target. Prompt/rules changes also prevent treating successive samples as controlled causal comparisons. See [evaluation diagnosis and results](eval/diagnosis.md) for retained failures and counterfactuals. Small stochastic samples diagnose planning adherence, not causality. Live model calls are local-only, never CI.
