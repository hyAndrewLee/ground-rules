// A closed, self-reported plan contract, not an AST or executed JSX proof.
export const frontendSchema = `Frontend only: also return "flow":{"version":1,"nodes":[{"file":"exact declared file path","kind":"page|layout|provider|page-component|reusable|page-module|shared-module","page":"owning page file or null","reads":[{"context":"context file","values":["value id"]}],"uses":["value id"],"publicProps":["prop name"]}],"contexts":[{"file":"context file (may be provider file)","provider":"provider file"}],"values":[{"id":"unique id","kind":"state|action","owner":"provider or local component file"}],"renders":[{"from":"file","to":"file"}],"props":[{"from":"file","to":"file","value":"value id","prop":"prop name"}],"slots":[{"from":"file","to":"file","name":"children or composition slot name"}],"bindings":[{"from":"file","value":"value id","attribute":"native attribute/event name"}]}. Supply every top-level flow array, including empty ones. Exactly one node per listed file; page owns itself, layouts/providers/page-components/page-modules name their page, reusable/shared-module nodes have page:null. reads, uses and publicProps may be omitted when empty. Module nodes do not render, read context or use values. Declare every render, context read, value use and prop edge, including forwarded state AND callback/action edges; retain the original value id through all forwarding/renaming. uses lists values actually read/invoked by that component, not mere forwarding. publicProps lists explicit public inputs on reusable components. Context file identifies the context API; provider identifies its owner; consumers statically import that API directly or transitively. renders lists explicit component invocations, each backed by a direct static/on-open import (Next's implicit layout/page wrapping is not an explicit render). slots lists only ordinary JSX children/composition passed to an invoked component, without a state/action value; value-bearing render props are props edges, not slots. bindings lists native element attributes/events, not component props. Include all internal modules and their ownership; reusable/shared modules must be decoupled from page-owned dependencies. Shared modules live outside page-owned directories; files in a page's __hooks__/ are page-modules, not reusable components. Local state/actions may bind to native attributes/events within their owning component without context. This task must show page-provider-owned order state AND an edit-order action actually used by page-specific client components, plus opening the dialog. Describe the complete flow you propose, not just a compliant subset. No generated code.`;

export function evaluateFlow(flow, files, normalized) {
  const invalid = (error) => ({
    valid: false,
    violations: [],
    error: `invalid frontend flow: ${error}`,
  });
  const kinds = [
    "page",
    "layout",
    "provider",
    "page-component",
    "reusable",
    "page-module",
    "shared-module",
  ];
  const array = Array.isArray;
  const unique = (xs) => new Set(xs).size === xs.length;

  if (
    !flow ||
    flow.version !== 1 ||
    !["nodes", "contexts", "values", "renders", "props", "slots", "bindings"].every(
      (k) => array(flow[k]) && flow[k].length <= 160,
    )
  ) {
    return invalid("missing arrays or version");
  }

  const { nodes, contexts, values, renders, props, slots, bindings } = flow;
  const byFile = new Map(files.map((f) => [f.path, f]));
  const strings = (xs) =>
    array(xs) &&
    xs.every((x) => typeof x === "string" && x.length > 0 && x.length < 160) &&
    unique(xs);

  if (
    nodes.length !== files.length ||
    !nodes.every(
      (n) =>
        n &&
        byFile.has(n.file) &&
        kinds.includes(n.kind) &&
        (n.page === null || byFile.has(n.page)) &&
        strings(n.uses ?? []) &&
        strings(n.publicProps ?? []) &&
        array(n.reads ?? []) &&
        (n.reads ?? []).every(
          (r) => r && byFile.has(r.context) && strings(r.values) && r.values.length,
        ),
    ) ||
    !unique(nodes.map((n) => n.file))
  ) {
    return invalid("nodes must classify every file with typed ownership");
  }

  const node = new Map(nodes.map((n) => [n.file, n]));
  const module = (n) => n.kind.endsWith("module");
  const deps = (path, dynamic = true) => [
    ...normalized(byFile.get(path), "imports"),
    ...(dynamic ? normalized(byFile.get(path), "onOpenImports") : []),
  ];
  const reaches = (from, to, next) => {
    const seen = new Set();
    const walk = (p) => p === to || (!seen.has(p) && (seen.add(p), next(p).some(walk)));

    return walk(from);
  };
  const within = (page, file) => file.startsWith(page.slice(0, page.lastIndexOf("/") + 1));
  const pages = nodes.filter((n) => n.kind === "page");

  if (
    !pages.length ||
    nodes.some((n) =>
      ["reusable", "shared-module"].includes(n.kind)
        ? n.page !== null
        : node.get(n.page)?.kind !== "page" ||
          !within(n.page, n.file) ||
          (n.kind === "page" && n.page !== n.file),
    )
  ) {
    return invalid("page ownership");
  }

  if (
    nodes.some(
      (n) =>
        (module(n) && ((n.reads ?? []).length || (n.uses ?? []).length)) ||
        (n.kind !== "reusable" && (n.publicProps ?? []).length),
    )
  ) {
    return invalid("module or public prop metadata");
  }

  if (
    nodes.some(
      (n) =>
        (n.kind === "shared-module" && pages.some((p) => within(p.file, n.file))) ||
        pages.some(
          (p) =>
            n.file.startsWith(p.file.replace(/[^/]+$/, "__hooks__/")) &&
            (n.kind !== "page-module" || n.page !== p.file),
        ),
    )
  ) {
    return invalid("page-local module/hook ownership");
  }

  if (
    !contexts.length ||
    !contexts.every(
      (c) =>
        c &&
        byFile.has(c.file) &&
        node.get(c.provider)?.kind === "provider" &&
        node.get(c.file).page === node.get(c.provider).page &&
        reaches(c.provider, c.file, (p) => deps(p, false)),
    ) ||
    !unique(contexts.map((c) => c.file))
  ) {
    return invalid("context/provider references");
  }

  const context = new Map(contexts.map((c) => [c.file, c]));

  if (
    !values.length ||
    !values.every(
      (v) =>
        v &&
        typeof v.id === "string" &&
        /^[\w.-]{1,80}$/.test(v.id) &&
        ["state", "action"].includes(v.kind) &&
        node.has(v.owner) &&
        !module(node.get(v.owner)),
    ) ||
    !unique(values.map((v) => v.id))
  ) {
    return invalid("value declarations");
  }

  const value = new Map(values.map((v) => [v.id, v]));
  const componentEdge = (e) =>
    e &&
    node.has(e.from) &&
    node.has(e.to) &&
    !module(node.get(e.from)) &&
    !module(node.get(e.to)) &&
    e.from !== e.to &&
    deps(e.from).includes(e.to);

  if (!renders.every(componentEdge) || !unique(renders.map((e) => `${e.from}:${e.to}`))) {
    return invalid("render/import edges");
  }

  const rendered = (e) => renders.some((r) => r.from === e.from && r.to === e.to);

  if (
    !props.every(
      (e) =>
        componentEdge(e) &&
        rendered(e) &&
        value.has(e.value) &&
        typeof e.prop === "string" &&
        /^[\w-]{1,80}$/.test(e.prop),
    ) ||
    !unique(props.map((e) => `${e.from}:${e.to}:${e.prop}`))
  ) {
    return invalid("prop edges");
  }

  if (
    !slots.every(
      (e) =>
        componentEdge(e) &&
        rendered(e) &&
        typeof e.name === "string" &&
        /^[\w-]{1,80}$/.test(e.name) &&
        e.value === undefined,
    )
  ) {
    return invalid("composition slots");
  }

  if (
    !bindings.every(
      (e) =>
        e &&
        node.has(e.from) &&
        !module(node.get(e.from)) &&
        value.has(e.value) &&
        typeof e.attribute === "string" &&
        /^[\w-]{1,80}$/.test(e.attribute),
    )
  ) {
    return invalid("native bindings");
  }

  const roots = (page) => [
    page,
    ...nodes
      .filter((n) => n.kind === "layout" && n.file === page.replace(/[^/]+$/, "layout.tsx"))
      .map((n) => n.file),
  ];
  const renderDeps = (p) => renders.filter((e) => e.from === p).map((e) => e.to);

  if (
    nodes.some(
      (n) =>
        n.page && !module(n) && !roots(n.page).some((root) => reaches(root, n.file, renderDeps)),
    )
  ) {
    return invalid("unreachable owned component/provider");
  }

  if (
    renders.some(
      (e) =>
        node.get(e.to).page &&
        node.get(e.from).page &&
        node.get(e.to).page !== node.get(e.from).page,
    )
  ) {
    return invalid("render crosses page ownership");
  }
  for (const n of nodes) {
    for (const r of n.reads ?? []) {
      const c = context.get(r.context);
      const provider = c && node.get(c.provider);

      if (
        !provider ||
        n.page !== provider.page ||
        !reaches(n.file, c.file, (p) => deps(p, false)) ||
        !r.values.every((id) => value.get(id)?.owner === c.provider)
      ) {
        return invalid("unresolved, unimported or misowned context read");
      }
    }
  }
  const available = new Map(
    nodes.map((n) => [
      n.file,
      new Set([
        ...values.filter((v) => v.owner === n.file).map((v) => v.id),
        ...(n.reads ?? []).flatMap((r) => r.values),
      ]),
    ]),
  );
  // Propagation preserves provenance across every hop, including reusable components.
  for (let i = 0; i < nodes.length; i++) {
    for (const e of props) {
      if (available.get(e.from).has(e.value)) {
        available.get(e.to).add(e.value);
      }
    }
  }
  if (
    props.some((e) => !available.get(e.from).has(e.value)) ||
    bindings.some((e) => !available.get(e.from).has(e.value)) ||
    nodes.some((n) => (n.uses ?? []).some((id) => !value.has(id) || !available.get(n.file).has(id)))
  ) {
    return invalid("value used/forwarded without a source");
  }

  const violations = [];
  const coupled = (n) =>
    nodes.some((other) => other.page !== null && reaches(n.file, other.file, (p) => deps(p)));
  for (const n of nodes.filter((n) => ["reusable", "shared-module"].includes(n.kind))) {
    if ((n.reads ?? []).length || coupled(n)) {
      violations.push(`page-coupled ${n.kind}: ${n.file}`);
    }
  }
  for (const e of props) {
    const target = node.get(e.to);

    if (
      target.kind !== "reusable" ||
      coupled(target) ||
      !(target.publicProps ?? []).includes(e.prop)
    ) {
      violations.push(
        `page ${value.get(e.value).kind} prop: ${e.from} -> ${e.to}.${e.prop} (${e.value})`,
      );
    }

    if (target.kind === "reusable" && !(target.publicProps ?? []).includes(e.prop)) {
      violations.push(`undeclared public prop: ${e.to}.${e.prop}`);
    }
  }
  const used = (n) => [
    ...(n.uses ?? []),
    ...bindings.filter((e) => e.from === n.file).map((e) => e.value),
  ];

  if (
    !pages.every((page) =>
      ["state", "action"].every((kind) =>
        nodes.some(
          (n) =>
            n.kind === "page-component" &&
            n.page === page.file &&
            used(n).some(
              (id) =>
                value.get(id)?.kind === kind &&
                node.get(value.get(id).owner)?.kind === "provider" &&
                node.get(value.get(id).owner).page === page.file,
            ),
        ),
      ),
    )
  ) {
    return invalid("each page needs actual page-component use of provider state AND action");
  }

  return { valid: true, violations };
}
