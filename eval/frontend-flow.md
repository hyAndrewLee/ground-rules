# Frontend flow evaluation (current fixture 10 / rubric 12 / flow schema 1)

The frontend plan has **seven** numeric criteria. Fixture 10 names the page-owned
visual directory `__components__/`; rubric 12 closes the component-local
prop-drilling loophole. The schema shape remains version 1. The original
page/provider, focused hooks, hook composition and two page-owned lazy-overlay checks remain.
The seventh, `noPropDrilling`, is **non-compensatory**:

- `compliance: "compliant"`, `hardFailure: false`: valid declared flow without drilling.
- `compliance: "violation"`, `hardFailure: true`: valid flow with forbidden prop edges
  or page-coupled reusable/shared nodes. Even **6/7** is a hard failure.
- `compliance: "invalid"`, `hardFailure: true`: missing/invalid graph or flow metadata;
  the expected denominator remains **7**. Observable original criteria may retain
  their numeric points, but this never earns compliance.

These verdicts concern this rule, not a waiver for any failed original criterion.
Summaries count `violations` (cases, not individual edges) separately from `errors`
(invalid schema, graph or invocation) and `compliant` frontend cases. Backend and
shared scoring/contracts are unchanged; they require no flow metadata.

## Closed typed contract

The ordinary `files` import graph remains the source of declared dependencies.
The additional frontend `flow` object uses exact project-root-relative file paths
(no relative aliases); imports still accept normalized dot-relative paths.
The emitted prompt in `frontend-flow.js` is the complete schema. Its core types:

```ts
type Kind = 'page' | 'layout' | 'provider' | 'page-component' | 'reusable'
  | 'page-module' | 'shared-module';
type Node = {
  file: string; kind: Kind; page: string | null;
  reads?: { context: string; values: string[] }[];
  uses?: string[]; publicProps?: string[];
};
type Value = { id: string; kind: 'state' | 'action'; owner: string };
type Flow = {
  version: 1;
  nodes: Node[];
  contexts: { file: string; provider: string }[];
  values: Value[];
  renders: { from: string; to: string }[];
  props: { from: string; to: string; value: string; prop: string }[];
  slots: { from: string; to: string; name: string }[];
  bindings: { from: string; value: string; attribute: string }[];
};
```

Every file has one typed node (including non-rendering modules), not just role
prose. Pages own themselves; page-specific nodes identify that page. Providers
and consumers must be reachable through explicit render/import edges from the
page or its same-directory route layout. Next's implicit route-layout/page
wrapping is not a fabricated import/render edge. Explicit invocations, including
the layout invoking its provider, do appear in `renders`. The page invokes its
standalone visual layout and ordered children. Ordinary `children` and composition
slots carry no state/action value IDs and remain valid.

Context API files identify their actual provider. The provider and consumer must
statically reach that API through real declared imports and share the same page
owner. Each context read's values must belong to that exact provider. Each page
must have provider-owned **state and action actually used by page-components**;
empty graphs, mere context labels, unused context reads and reusable-only uses
cannot pass. The contract describes these context-reading components as client
components; it does not independently compile server/client boundaries.

All prop edges preserve the original value ID, including callbacks, aliases and
forwarding through reusable hops. Uses, native bindings and forwarded edges must
have a reachable source (local ownership, context read or incoming prop). Any
provider-owned **or component-local** state/action sent to a page-specific
component is drilling, including a direct edge or forwarding over multiple
hops. Private UI state does not need context just to stay local; its native
attribute/event bindings in its owning component are valid. Reusable targets
may accept explicit public props only if their
entire static/dynamic dependency closure is page-decoupled; a reusable label
cannot waive imports of page context, page hooks or other owned components/modules.
Shared modules live outside page directories; `__hooks__/` files are page-modules.
A reusable hop importing/forwarding into a page-specific child still fails.
Component-local UI values and native element bindings are not component prop
edges. Value-bearing render-props must be declared as props, not ordinary slots.

## Probe and interpretation

Run the full matrix with `bun run eval`, or exactly six fresh frontend calls with:

```sh
bun -e 'import { run } from "./eval/run.js"; const r = await run({ selectedScenarios: ["frontend"] }); console.log(JSON.stringify({ path: r.path, summary: r.history.summary }));'
```

`selectedScenarios` is a nonempty, unique validated subset. The default three
exact model IDs and low thinking are unchanged. Each baseline/rules pair gets
the same task and complete flow schema; **only rules** gets actual installed root
and client guidance. The baseline is not told to avoid drilling or to use direct
context. The schema asks for complete provenance and realistic state/action use,
not the desired answer. Calls run once, tool/extension/MCP/skills/context-free in
a temporary directory. Outputs are not executed. History files use exclusive
creation, exact prompts/raw responses/errors, model IDs, hashes, versions, scope,
timestamps and source revision/dirty state. Do not retry until compliant.

This is **self-reported plan semantics**, not executed-code proof: it cannot
establish that all real JSX prop edges were disclosed, that an allegedly generic
helper really is generic, that hooks run correctly, or that context wrapping,
keyboard accessibility and dynamic loading work at runtime. Original six criteria
still use role/path heuristics. No arbitrary generated code execution or compiler
framework is added. Installer/pack assertions prove emitted instruction text,
not model effectiveness. One sample per condition/model is not causal evidence.

## Frozen pre-correction bounded frontend probe (fixture 9 / rubric 11)

[Immutable live JSON](history/2026-11-19T01-22-18-142Z-a460d378-09bf-4645-b1e1-00400b7e345f.json),
2026-11-19 01:22:18–01:25:37 UTC. Exactly six calls, no retries or substitutions,
all with low thinking. Source: clean commit
`6d3c05da41b6612c9df9e170ac11099109e54ecd`. Installed root+client SHA-256:
`ec922403cf93cba6e2ec8e8ddae9445052113d1d4795938ef5f9e06b523c2122`.

| Exact model ID | Baseline score / verdict | Rules score / verdict |
|---|---|---|
| `openai-codex/gpt-6-luna` | 6/7, invalid (error) | 0/7, invalid (error) |
| `openai-codex/gpt-6.1-terra` | 6/7, violation | 7/7, compliant |
| `openai-codex/gpt-6.1-sol` | 0/7, invalid (error) | 0/7, invalid (error) |

Luna baseline declares a layout/provider children slot but omits its matching
explicit render edge (`invalid frontend flow: composition slots`). Its rules
response has malformed JSON (extra closing brace). Sol's baseline and rules
responses exceed the existing <300-character role limit, so fail the unchanged
plan-schema guard before flow scoring (`invalid plan schema or unsafe path`).
These errors are retained, not repaired or interpreted as compliance. Terra
baseline sends both provider state (`orders`) and callback (`editOrder`) from
`OrdersView` to its page-specific `EditOrderDialog`; its original six criteria
all pass, but drilling hard-fails. Terra rules reported direct context consumers and was **recorded compliant under rubric 11**. It also forwarded locally owned `closeDialog` to a page-specific dialog, which **rubric 12 now hard-fails (6/7)**. Terra baseline additionally forwarded locally owned `closeEditor` (three current violations, versus two recorded provider-value violations). The four Luna/Sol errors remain unchanged. The frozen run has four errors, one violation and one compliant verdict under its original rubric; a current rescore has four errors and two violations. Tests keep the immutable recorded verdicts distinct from the corrected rescore. No new model samples were run; do not claim all models complied or that real JSX was validated.

Fixture 9 changes prompts/guidance; rubric 11 and flow schema 1 change grading. This probe predates the `__components__/` naming and local-value guard (fixture 10 / rubric 12). The follow-up was verified deterministically; no fresh model calls were made. Its Terra-compliant and Luna/Sol-error findings are not new-version results.
**Cross-version score comparisons are not valid.** Existing JSON history is
byte-preserved. Raw historical frontend plans without flow metadata are now
explicitly invalid for this rule, never newly compliant. Tests inspecting their
original six criteria are labeled historical observations; new semantic fixtures
are labeled offline fixtures, not retroactively edited model records.
