# ground-rules

An opt-in **AGENTS.md instruction installer**, not a linter or enforcement mechanism. It adds shared guidance to a project's root `AGENTS.md` and separate client/server Markdown rules for agents to consult when relevant. Review the generated instructions against your stack. Requires Node 18+; this repo uses Bun 1.2.23 for development.

## Quickstart (local checkout; unpublished)

**This package is not published.** From this checkout, with Bun installed:

```sh
bun bin/ground-rules.js --dry-run /path/to/project
bun bin/ground-rules.js /path/to/project
bun bin/ground-rules.js --check /path/to/project
bun bin/ground-rules.js --client-only /path/to/project
bun bin/ground-rules.js --server-only /path/to/project
bun bin/ground-rules.js --client-only --check /path/to/project
bun bin/ground-rules.js --server-only --dry-run /path/to/project
```

The target defaults to the current directory. Omit selection flags to install both sidecars; `--client-only` and `--server-only` are mutually exclusive and select only that sidecar and its root pointer. Switching modes updates the root and selected sidecar but retains any previously installed unselected sidecar (and its content), even though the root no longer references it. `--dry-run` reports changes without writing; `--check` exits 1 if an update is needed, 2 on error. The root `AGENTS.md` is plain text, never executable. For a local package preview, run `bun pm pack`; the actual packed CLI is exercised by the test suite. After publication, registry runners such as `bunx`, `npx` and `pnpm dlx` could use the package bin; they do **not** install this unpublished repo today.

## What gets installed

| Target file | When to read it |
|---|---|
| `AGENTS.md` (project root) | Shared guidance and pointers to the relevant sidecars. |
| `.ground-rules/client.md` | UI, pages, routing, context, hooks and overlays. |
| `.ground-rules/server.md` | API, auth, business logic, persistence and contracts. |

With both installed, read client rules for client work, server rules for server work, **both** for mixed work, and neither detailed sidecar for unrelated work. Tools do not automatically discover or load referenced sidecars; agents must read them when needed. The installer updates marked blocks and preserves text outside them, including in sidecars. Selected pre-existing unowned sidecars, malformed markers, symlink targets and a symlinked `.ground-rules` directory fail closed; unselected sidecars are not inspected. The authoritative wording lives in [shared](templates/rules.md), [client](templates/client.md) and [server](templates/server.md) templates.

## Project conventions first

Before editing code, the installed root guidance asks agents to inspect applicable AGENTS.md instructions, relevant manifests and tool configuration, and a few nearby examples in the affected subsystem. Apply Ground Rules using the project's native patterns; surface a concrete conflict with local conventions or higher-priority scoped requirements rather than silently restructuring. The examples below illustrate principles, not a migration plan.

The CLI only preserves existing instructions and upserts guidance documents. It does not inspect project source/configuration, infer compatibility, or guarantee an agent will follow the guidance; tests of emitted documents do not prove compatibility with real projects.

## Rules at a glance

- **Client:** a standalone route layout wraps a page-scoped provider once; the page separately invokes a normal visual layout and composes its children in reading order. Page-specific children read shared state/actions from context or a focused hook, not through props (even for locally owned callbacks). Private UI state stays local; genuinely decoupled reusable public props, ordinary `children` and native same-component bindings remain valid. A page-owned child loads its overlay only on opening.
- **Backend:** group operations, public contracts and owned persistence by capability. Keep cross-capability access behind public APIs, acyclic transport → business → persistence dependencies, and native language/package/test conventions. Make an operation a short chain of named atomic tasks, stopping on failure and retaining the original cause; where needed, one transaction spans the operation, not each task.
- **Ownership:** colocate tests and nontrivial helpers with their nearest owner; promote helpers to the nearest common owner only on actual reuse. Avoid empty scaffolding and global catch-all buckets.

### Frontend example (illustrative Next App Router, not a runnable app)

```text
apps/web/app/orders/
├── layout.tsx                    # automatic route shell; provider once
├── page.tsx                      # ordered visual composition
├── OrdersProvider.tsx            # composes focused hooks
├── __components__/
│   ├── OrdersLayout.tsx          # normal visual container
│   ├── OrderSummary.tsx
│   ├── CustomerDetails.tsx
│   ├── DeliveryOptions.tsx
│   ├── PaymentDetails.tsx
│   ├── OrderActions.tsx           # owns on-open dialog dependency
│   ├── EditOrderDialog.tsx        # page-owned overlay
│   ├── __tests__/                 # component-owned tests, when needed
│   └── __utils__/                 # private nontrivial helpers, when needed
├── __tests__/orders.test.tsx      # page-owned test
└── __hooks__/
    ├── useOrders.ts
    ├── useCart.ts
    └── __tests__/useOrders.test.ts
```

Each Next page directory, even a static one, has its own `layout.tsx` beside `page.tsx`, in addition to the required root layout. Next automatically wraps the page output in the route layout: **the page never imports or invokes that layout**. Layouts persist across segment navigation; do not assume a remount per render. Keep route layout and page server components unless client behavior requires otherwise. The provider composes focused `__hooks__/` hooks; hooks may use React hooks directly. Put page-owned visual children in `__components__/`, without mandatory per-component folders or barrels. No inline page layout or fragment substitute.

**`orders/layout.tsx` — automatic route layout (own file)**

```tsx
import OrdersProvider from './OrdersProvider';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <OrdersProvider>{children}</OrdersProvider>;
}
```

**`orders/__components__/OrdersLayout.tsx` — normal visual layout (own file)**

```tsx
export default function OrdersLayout({ children }: { children: React.ReactNode }) {
  return <main className="flex gap-4">{children}</main>;
}
```

**`orders/page.tsx` — ordered child composition (own file)**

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

`OrdersLayout` owns outer direction, gap, alignment and responsiveness; each child owns its internal styling. JSX and semantic DOM order follow top-down/left-to-right reading order, not CSS `order` tricks. `OrderActions` owns the dynamic `EditOrderDialog` dependency, requested **only on opening**, not an eagerly mounted hidden dialog or preload. Page-specific children obtain shared values/actions directly from context or a context-consuming hook; do not pass provider-owned **or local** state/actions/callbacks through page-specific props, including via a supposedly reusable hop. Normal layout `children` and native bindings within the same component remain fine. Only genuinely decoupled reusable components may accept explicit public value props. See [client conventions](templates/client.md) for the complete rules.

### Backend example (capabilities, not a prescribed language layout)

A **TypeScript** monorepo could map the boundaries like this:

```text
apps/api/routes/orders.ts              # host mounts public route adapter
packages/orders/
├── index.ts                            # public operations and route adapter
├── contracts.ts                        # client-safe serializable DTOs
├── routes.ts                           # validation/auth → services
├── db.ts                               # owned persistence adapter
├── migrations/                         # owned schema changes
└── services/
    ├── createOrder/
    │   ├── createOrder.ts              # transport-independent operation
    │   ├── __tests__/createOrder.test.ts
    │   └── __utils__/calculateOrderTotal.ts # private nontrivial helper
    ├── cancelOrder/cancelOrder.ts
    └── getOrder/getOrder.ts
packages/payments/index.ts              # public entry; no orders DB deep import
```

The host composes routes without absorbing business rules. The route adapter calls cohesive services; services own their database access. Other capabilities consume only orders' public API/contracts, never its internal tables. One deployment and database are fine with explicit boundaries; extraction later requires deliberate auth, failure and consistency decisions. In this JS/TS mapping, tests belong in their owner's `__tests__/`, private nontrivial helpers in `__utils__/`; a reused helper moves to the nearest common owner's `__utils__/` (e.g. `features/__utils__/currency.ts` for reports and exports). No empty directories are required.

An operation reads as a short sequence of cohesive, independently testable tasks, not a large mutable body:

```text
createOrder(orderId):
  within one operation-level transaction when needed:
    context = loadOrderContext(orderId)
    checkBusinessRules(context)
    totals = calculateOrderTotals(context)
    return persistOrder(context, totals)
  on failure: stop; roll back if opened; report createOrder + failed step,
    retaining the original cause
```

Parsing/authorization belongs in the transport adapter; business invariants belong in `checkBusinessRules`. Later steps do not run on failure. Preserve native cancellation/results/exceptions and domain errors; add safe diagnostic context once at a useful boundary without secrets or repeated logging. Atomic steps are **not** separate transactions and require no chaining library, per-step package or interface.

The same boundaries in **Go** might use native packages and colocated tests instead:

```text
cmd/api/main.go                   # transport/composition entry
internal/orders/
├── orders.go                     # exported capability API and contract types
├── create_order.go               # cohesive use case
├── cancel_order.go
├── http.go                       # validation/auth → use cases
├── repository.go                 # owned persistence
├── migrations/                  # owned schema
└── create_order_test.go         # test beside implementation
internal/payments/               # separate capability; no orders-internal DB access
```

Go package visibility and `*_test.go` replace TypeScript barrels and dunder directories; separate files need not be separate packages or `go.mod` modules. Other languages use their own build/test conventions while keeping capability ownership and dependency direction. Bun is installer tooling, not a target-service requirement. See [server conventions](templates/server.md).

## Development and evaluation

- `bun run lint` checks Oxc braces/declarations and syntax-local spacing/order; `bun run format:check` checks formatting, and `bun run format` applies it to shipped JS and the style checker.
- `bun test` (or `bun run test`) checks installer behavior, the actual packed CLI and offline scorer contracts. `bun pm pack --dry-run` previews package contents.
- `bun run eval` makes **live, local-only** calls through an already-authenticated `pi` executable: three scenarios × baseline/rules for each configured model. It writes immutable JSON to `eval/history/`; do not run it for ordinary validation. Prompts explicitly inject the installed guidance (not AGENTS auto-discovery). Invalid responses remain errors in the denominator.
- The current frontend fixture **10** / rubric **12** has seven criteria; `noPropDrilling` is a hard-failure gate, so 6/7 may still fail. The flow grader checks **self-reported plan semantics**, not real JSX or runtime behavior. The suite validates installer/scorer contracts, **not model effectiveness**; backend/shared checks also score declared plans rather than executed architecture.
- A saved live frontend probe used fixture **9** / rubric **11**, before the local-callback correction and `__components__/` rename. Its recorded Terra rules verdict was compliant, but the stricter current deterministic rescore rejects its local callback passed to a page-specific child. Luna/Sol had schema/JSON errors. No model universally passed the latest rule; there are no new samples after the correction and no comparable cross-version scores. See [frontend flow schema and probe](eval/frontend-flow.md) and [evaluation diagnosis/history](eval/diagnosis.md) for limits, verdicts and historical details. Small stochastic samples cannot establish causality or universal compliance.
