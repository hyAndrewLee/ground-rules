# ground-rules

An opt-in AGENTS.md instruction installer, not a linter or enforcement mechanism. Requires Node 18+. `ground-rules [directory]` inserts or updates only its marked section in the target root's `AGENTS.md`; defaults to cwd. `--dry-run` reports changes without writing; `--check` exits 1 when an update is needed, 2 on error. Existing local text stays outside the owned block. Malformed markers and symlink targets fail closed. Review the generated instructions against your own stack.

Unpublished local preview: `npm pack`, then `npx --yes ./ground-rules-0.1.0.tgz /path/to/project` (or install the tarball with your package manager). After publication, `npx ground-rules /path/to/project`, `pnpm dlx ground-rules /path/to/project`, and `bunx ground-rules /path/to/project` would use the package bin; **no package is published yet**. The root AGENTS.md is plain text, never executable.

## Example for critique (illustrative, not runnable)

An orders feature on Next App Router might own:

```
app/orders/page.tsx                 # server page; renders <OrdersProvider><OrdersView /></OrdersProvider>
app/orders/OrdersProvider.tsx       # client context; composes useOrders and useCart
app/orders/useOrders.ts             # focused order actions and state
app/orders/useCart.ts               # focused cart actions and state
app/orders/OrdersView.tsx           # visual composition: header, list, footer, edit button
app/orders/EditOrderDialog.tsx      # accessible dialog with focus return and Escape close
app/orders/orders.test.tsx          # nearby feature tests
app/api/orders/route.ts             # validate/authenticate requests, call service
server/orders/service.ts            # pricing and order business rules
server/orders/db.ts                 # persistence adapter
contracts/order.ts                  # client-safe request/response types, no server imports
```

The page remains a server component; its client provider is a separate boundary. The client page view imports `EditOrderDialog` dynamically **on opening**, not via an eagerly mounted hidden dialog or preload. `OrdersProvider` composes focused hooks and publishes their values/actions; hooks can call React hooks directly. Route imports service, service imports db; the contract is client-safe and separate. Tests and private helpers begin beside their owners; if two features really use the same helper, move it to their nearest common ancestor, not a global utils bucket. This trades some extra file boundaries for ownership and smaller client bundles; for a simple static page, a provider or dialog is unnecessary. Does this separation match your preferred granularity?

## Validation

`npm test` exercises the actual CLI, tarball, and offline scoring. `npm run eval` runs six paired architecture-plan prompts (three scenarios × baseline/rules) against each of `openai-codex/gpt-6-luna` and `openai-codex/gpt-6.1-terra`, requiring an already-authenticated `pi` executable. It writes a new immutable JSON run under `eval/history/`. These probes inject the generated instructions explicitly; they do not test AGENTS.md auto-discovery or generated source behavior. Small stochastic samples diagnose planning adherence, not causality. Live model calls are local-only, never CI.
