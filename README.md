# ground-rules

An opt-in AGENTS.md instruction installer, not a linter or enforcement mechanism. Requires Node 18+. `ground-rules [directory]` inserts or updates marked sections in the target root's `AGENTS.md` and ordinary Markdown sidecars `.ground-rules/client.md` and `.ground-rules/server.md`; defaults to cwd. Root keeps shared guidance and references client conventions for UI/page/routing/context/hook/overlay work, server conventions for API/auth/business/persistence/contract work, both for mixed work, and neither detailed document for unrelated work. Agents should read relevant referenced files when needed; tools do not automatically discover or load these sidecars. `--dry-run` reports changes without writing; `--check` exits 1 when an update is needed, 2 on error. Existing local text stays outside owned blocks, including in sidecars. Pre-existing unowned sidecars, malformed markers, symlink targets, and symlinked `.ground-rules` directories fail closed. Review the generated instructions against your own stack.

Unpublished local preview: `bun pm pack`, then `npx --yes ./ground-rules-0.1.0.tgz /path/to/project` (or install the tarball with your package manager). After publication, `npx ground-rules /path/to/project`, `pnpm dlx ground-rules /path/to/project`, and `bunx ground-rules /path/to/project` would use the package bin; **no package is published yet**. The root AGENTS.md is plain text, never executable.

## Example for critique (illustrative, not runnable)

An illustrative Next App Router frontend and **TypeScript** modular-monorepo backend might own (the backend paths are one mapping, not a universal contract):

```text
apps/
├── web/app/orders/
│   ├── layout.tsx               # automatic server route shell wraps provider once
│   ├── page.tsx                 # server page explicitly wraps ordered children in visual layout
│   ├── OrdersProvider.tsx       # client context composes focused hooks
│   ├── __components__/          # page-owned visual components
│   │   ├── OrdersLayout.tsx     # presentational outer main/arrangement
│   │   ├── OrderSummary.tsx     # focused visual child
│   │   ├── CustomerDetails.tsx  # focused visual child
│   │   ├── DeliveryOptions.tsx  # focused visual child
│   │   ├── PaymentDetails.tsx   # focused visual child
│   │   ├── OrderActions.tsx     # client child owns on-open dialog dependency
│   │   └── EditOrderDialog.tsx  # accessible page-owned overlay
│   ├── __tests__/
│   │   └── orders.test.tsx      # page-owned test
│   └── __hooks__/
│       ├── useOrders.ts         # focused order actions and state
│       ├── useCart.ts           # focused cart actions and state
│       └── __tests__/
│           └── useOrders.test.ts # hook-owned test
└── api/routes/orders.ts        # composition host mounts orders' public route adapter
packages/
├── orders/
│   ├── index.ts                 # public entry point: selected operations and route adapter
│   ├── contracts.ts             # client-safe serializable DTOs
│   ├── routes.ts                # internal transport adapter: validation/auth → services
│   ├── db.ts                    # owned persistence adapter
│   ├── migrations/              # orders-owned schema changes
│   └── services/
│       ├── createOrder/
│       │   ├── createOrder.ts   # transport-independent operation
│       │   ├── __tests__/
│       │   │   └── createOrder.test.ts
│       │   └── __utils__/
│       │       └── calculateOrderTotal.ts # private nontrivial helper
│       ├── cancelOrder/
│       │   └── cancelOrder.ts
│       └── getOrder/
│           └── getOrder.ts
└── payments/index.ts            # payments' public entry point; no orders deep imports
```

Every Next App Router page directory, including static pages, has its own `layout.tsx` beside `page.tsx`; the required root layout still exists. Next automatically uses the route layout as a server shell/provider boundary, passing the page output as its children. Each layout is defined in its own standalone file, separate from the page; a normal visual layout belongs in the page-owned `__components__/` directory or colocated as the framework permits. The page explicitly invokes the separate visual `OrdersLayout` component; it never imports or invokes Next's route layout. These illustrative snippets are separate files, not multiple default exports in one file (not a runnable app):

**`orders/layout.tsx` (Next route layout; reserved colocated route file)**

```tsx
import OrdersProvider from './OrdersProvider';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <OrdersProvider>{children}</OrdersProvider>;
}
```

**`orders/__components__/OrdersLayout.tsx` (page-owned visual layout in its own file)**

```tsx
export default function OrdersLayout({ children }: { children: React.ReactNode }) {
  return <main className="flex gap-4">{children}</main>;
}
```

**`orders/page.tsx` (page in its own file)**

```tsx
import OrdersLayout from './__components__/OrdersLayout';
import OrderSummary from './__components__/OrderSummary';
import CustomerDetails from './__components__/CustomerDetails';
import DeliveryOptions from './__components__/DeliveryOptions';
import PaymentDetails from './__components__/PaymentDetails';
import OrderActions from './__components__/OrderActions';

export default function OrdersPage() {
  return (
    <OrdersLayout>
      <OrderSummary />
      <CustomerDetails />
      <DeliveryOptions />
      <PaymentDetails />
      <OrderActions />
    </OrdersLayout>
  );
}
```

**NEVER pass state or actions/callbacks through page-specific component props, whether provider-owned or component-local.** Each page-specific client child reads shared page state/actions directly from page context or a focused context-consuming hook; private UI state stays local unless genuinely shared. The only value-bearing prop exception is a genuinely reusable, decoupled component with explicit public props and no page-context, page-hook or other page-specific dependencies; a reusable label or hop cannot launder forwarding into page-specific children. Normal `children`/composition slots (including `OrdersLayout` above) and native element attributes/events bound in the same component, including local UI bindings, are not prop drilling. Keep provider-once, direct ordered composition, component ownership and lazy overlays unchanged.

The route layout persists across navigation within its segment; do not assume it remounts on every render. Keep the route layout, visual layout and page server components unless client-only behavior genuinely requires otherwise. None calls useContext or handles clicks; the page does not duplicate the provider.

The page imports its visual layout and children from `./__components__/`; `OrderActions` loads `./EditOrderDialog` relative to that directory only when opened. Component-owned tests and nontrivial private helpers belong in `__components__/__tests__/` and `__components__/__utils__/` when needed, without empty scaffolding or mandatory per-component folders/barrels. The visual layout owns the outer arrangement (direction, gap, alignment, responsiveness); the page owns the ordered composition of its visual children, while each child owns its internal styling. JSX child and semantic DOM order follow the visual top-down/left-to-right reading order; do not scramble it with CSS `order`. The focused client `OrderActions` child owns the `EditOrderDialog` dynamic dependency, requested **only on opening**, not via an eagerly mounted hidden dialog or preload. `OrdersProvider` composes focused hooks from the page's `__hooks__/` directory and publishes their values/actions; hooks can call React hooks directly. In the TypeScript orders example, the route adapter imports cohesive operations from `services/`, which import db as needed; other packages use only orders' public facade/contracts, never its db or tables. The API host composes routes without absorbing capability business rules. One deployment and database are fine while boundaries stay explicit; extraction after measured scaling need still requires auth, failure and consistency decisions. For this JS/TS layout, tests live in the nearest owner's `__tests__/`, including each operation's own tests; nontrivial private helpers live in its `__utils__/`. Do not create empty helper directories. Only on actual reuse, promote a helper into the nearest common owner's `__utils__/` (for example, `features/__utils__/currency.ts` for reports and exports), not a global bucket. This trades some extra file boundaries (even for static pages) for consistent page ownership and smaller client bundles; only overlays actually used by a page need exist. Does this separation match your preferred granularity?

A service operation should read as a short sequence of named, cohesive tasks rather than hide business work inside a large body or mutable pipeline. Language-neutral pseudocode (illustrative, not executable):

```text
createOrder(orderId):
  within one operation-level transaction when needed:
    context = loadOrderContext(orderId)
    checkBusinessRules(context)
    totals = calculateOrderTotals(context)
    return persistOrder(context, totals)
  on failure at any step: stop; roll back the transaction if opened;
    report createOrder + failed step while retaining the original cause
```

The transport adapter handles parsing and authorization; `checkBusinessRules` enforces business invariants. Each call takes explicit inputs, has a meaningful responsibility and can be tested independently. Later steps do not run after failure; preserve domain errors and native cancellation/results/exceptions with the original cause rather than substituting a generic error. Add diagnostic context once at a useful boundary, without secrets or repeated logging. Single-responsibility steps are **not** separate transactions. No chaining library, per-step package or interface is required; a Go capability package can own the functions together.

An alternative **Go backend** mapping of the same boundaries (illustrative, not runnable) could be:

```text
cmd/api/main.go                   # transport/composition entry point
internal/orders/
├── orders.go                     # exported capability API and serializable contract types
├── create_order.go              # cohesive create use case
├── cancel_order.go              # cohesive cancel use case
├── http.go                      # transport adapter: validation/auth → use cases
├── repository.go                # owned persistence adapter
├── migrations/                  # owned schema changes
└── create_order_test.go         # test beside implementation
internal/payments/               # separate capability; no orders-internal DB access
```

Go's package visibility and colocated `*_test.go` files replace TypeScript barrels and dunder test/helper directories; separate files need not become separate packages or `go.mod` modules. Other backends likewise use their native package, test and build conventions while preserving capability ownership, public contracts, acyclic dependencies and adapter → business → persistence direction. Bun is tooling for this installer, not a requirement for target Go services.

## Validation

Development uses Bun 1.2.23 (`bun test` or `bun run test`); `bun test` exercises the actual CLI, tarball, and offline scoring. `bun run eval` runs six paired architecture-plan prompts (three scenarios × baseline/rules) against each of `openai-codex/gpt-6-luna`, `openai-codex/gpt-6.1-terra`, and `openai-codex/gpt-6.1-sol`, requiring an already-authenticated `pi` executable. It writes a new immutable JSON run under `eval/history/`. These probes inject the generated instructions explicitly; they do not test AGENTS.md auto-discovery or generated source behavior. Installer and packed-CLI tests check the emitted instructions, not runtime service behavior. Existing live evals do not test atomic service steps or failure flow. Existing live evals do not test modular-monorepo boundaries or final operation-owned service and page-hook layout; the offline shared-plan scenario is specifically JS/TS and checks formatter `__tests__/` and nearest-common-owner `__utils__/` only. The scorer checks declared plans, including dependency direction/cycles, colocated ownership, nearest common ancestor, and declared on-open (not static) imports; role classification uses role/path text heuristics and cannot prove generated code actually lazy-loads. Invalid outputs count toward the expected denominator and appear as errors. Historical scores across rubric versions are not comparable; fixture version 4 changes eval input assembly to inject the installed root plus only the relevant referenced document (client for frontend, server for backend, neither for shared); historical JSON and rubrics remain unchanged. Rubrics 6–7 correct demonstrated timing-label, hook, formatter-owner, shared-helper and independent-contract classification false negatives; they still require page-owned on-open edges, colocation, layer direction and nearest ownership. Fixture 6 includes final dunder ownership guidance; rubric 9 requires formatter tests in their owner's `__tests__/` and the shared helper in the nearest common owner's `__utils__/`. Fixture 7 asks for a page-directory layout/provider and rubric 10 accepts a same-directory layout importing the provider, with a reachable page-owned client child declaring an on-open overlay edge. Fixture 8 makes backend guidance language-neutral and explicitly scopes the shared scenario to JS/TS; earlier samples are not comparable as prompt-adherence measurements. Those historical runs do not assess actual JSX, layout persistence or runtime lazy loading; the separately labeled rubric-7 artifact is an offline rescore, not another model run. Luna did not reach the 16/16 target. Prompt/rules changes also prevent treating successive samples as controlled causal comparisons. See [evaluation diagnosis and results](eval/diagnosis.md) for retained failures and counterfactuals. Small stochastic samples diagnose planning adherence, not causality. Live model calls are local-only, never CI.

Frontend fixture **10**, rubric **12**, flow schema **1** retain the seven-criterion contract and correct local-value drilling and the `__components__/` convention; fixture **9** / rubric **11** originally added a closed typed state/action-flow contract tied to declared imports, renders and provider ownership. `noPropDrilling` is non-compensatory: **6/7 can be a hard failure**; missing metadata is invalid with denominator 7. Summaries separate violations from errors. Reusable public props, normal layout `children`, native bindings and local UI state remain valid. Backend/shared contracts and checks are unchanged. This is self-reported plan semantics, not executed JSX proof; text-contract tests prove guidance emission only. Historical frontend responses lacking flow metadata remain historical, not newly compliant, and cross-version comparisons are not valid. The frozen fixture-9/rubric-11 run predates both corrections: Terra rules was recorded compliant then but its locally owned `closeDialog` prop hard-fails rubric 12 on deterministic rescore; Luna/Sol errors remain. No new model samples were run for this follow-up. See [frontend flow schema, verdicts, limitations and reproducible frontend-only probe](eval/frontend-flow.md).
