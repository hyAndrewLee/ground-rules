import { test } from "bun:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { score, run } from "../eval/run.js";

// Offline semantic fixtures, not model outputs or claims about executed JSX.
function plan() {
  const files = [
    ["orders/layout.tsx", "route layout", ["orders/Provider.tsx"]],
    [
      "orders/page.tsx",
      "page",
      [
        "orders/components/Layout.tsx",
        "orders/components/Summary.tsx",
        "orders/components/Actions.tsx",
      ],
    ],
    [
      "orders/Provider.tsx",
      "context provider",
      ["orders/__hooks__/useOrders.ts", "orders/__hooks__/useCart.ts"],
    ],
    ["orders/__hooks__/useOrders.ts", "order hook", []],
    ["orders/__hooks__/useCart.ts", "cart hook", []],
    ["orders/components/Layout.tsx", "visual layout", []],
    ["orders/components/Summary.tsx", "client summary", ["orders/Provider.tsx"]],
    ["orders/components/Actions.tsx", "client actions", ["orders/Provider.tsx"]],
    ["orders/components/Dialog.tsx", "dialog", ["orders/Provider.tsx"]],
  ].map(([path, role, imports]) => ({ path, role, imports }));
  files[7].onOpenImports = ["orders/components/Dialog.tsx"];
  const kinds = [
    "layout",
    "page",
    "provider",
    "page-module",
    "page-module",
    "layout",
    "page-component",
    "page-component",
    "page-component",
  ];
  const nodes = files.map((f, i) => ({
    file: f.path,
    kind: kinds[i],
    page: "orders/page.tsx",
    reads: [],
    uses: [],
  }));
  for (const [index, ids] of [
    [6, ["orders"]],
    [7, ["edit"]],
    [8, ["orders", "edit"]],
  ]) {
    nodes[index].reads = [{ context: "orders/Provider.tsx", values: ids }];
    nodes[index].uses = ids;
  }

  return {
    files,
    flow: {
      version: 1,
      nodes,
      contexts: [{ file: "orders/Provider.tsx", provider: "orders/Provider.tsx" }],
      values: [
        { id: "orders", kind: "state", owner: "orders/Provider.tsx" },
        { id: "edit", kind: "action", owner: "orders/Provider.tsx" },
      ],
      renders: [
        [0, 2],
        [1, 5],
        [1, 6],
        [1, 7],
        [7, 8],
      ].map(([a, b]) => ({ from: files[a].path, to: files[b].path })),
      props: [],
      slots: [{ from: files[1].path, to: files[5].path, name: "children" }],
      bindings: [],
    },
  };
}
const grade = (p) => score(JSON.stringify(p), "frontend");
const add = (p, file, kind = "page-component", imports = []) => {
  p.files.push({ path: file, role: "neutral", imports });
  const n = {
    file,
    kind,
    page: kind === "reusable" || kind === "shared-module" ? null : "orders/page.tsx",
    reads: [],
    uses: [],
  };
  p.flow.nodes.push(n);

  return n;
};
function drill(p, value, hops = 1, reusable = false) {
  const source = p.flow.nodes[6];
  const target = p.flow.nodes[8];
  source.reads = [{ context: "orders/Provider.tsx", values: [...new Set(["orders", value])] }];
  target.reads = [];
  target.uses = [value];
  p.flow.renders = p.flow.renders.filter((e) => e.to !== target.file);
  let from = source.file;
  for (let i = 0; i < hops; i++) {
    const n = add(p, `ui/Hop${i}.tsx`, reusable ? "reusable" : "page-component");

    if (!reusable) {
      n.file = `orders/components/Hop${i}.tsx`;
      p.files.at(-1).path = n.file;
    }
    n.publicProps = reusable ? ["payload"] : [];
    p.files.find((f) => f.path === from).imports.push(n.file);
    p.flow.renders.push({ from, to: n.file });
    p.flow.props.push({ from, to: n.file, value, prop: "payload" });
    from = n.file;
  }
  p.files.find((f) => f.path === from).imports.push(target.file);
  p.flow.renders.push({ from, to: target.file });
  p.flow.props.push({ from, to: target.file, value, prop: "payload" });
}

test("direct context consumption, layout children slots, local UI/native bindings and decoupled reusable public props pass", () => {
  const p = plan();
  assert.equal(grade(p).passed, 7);
  const reusable = add(p, "ui/Button.tsx", "reusable");
  reusable.publicProps = ["onClick", "label"];
  reusable.uses = ["edit", "orders"];
  p.files[7].imports.push(reusable.file);
  p.flow.renders.push({ from: p.files[7].path, to: reusable.file });
  // Actions reads state as well as action for this explicit reusable API.
  p.flow.nodes[7].reads[0].values.push("orders");
  for (const [value, prop] of [
    ["edit", "onClick"],
    ["orders", "label"],
  ]) {
    p.flow.props.push({ from: p.files[7].path, to: reusable.file, value, prop });
  }
  p.flow.values.push({ id: "expanded", kind: "state", owner: p.files[6].path });
  p.flow.bindings.push({ from: p.files[6].path, value: "expanded", attribute: "aria-expanded" });
  p.flow.bindings.push({ from: p.files[7].path, value: "edit", attribute: "onClick" });
  const result = grade(p);
  assert.equal(result.compliance, "compliant");
  assert.equal(result.hardFailure, false);
  assert.equal(result.total, 7);
});

for (const value of ["orders", "edit"]) {
  for (const hops of [0, 1, 3]) {
    test(`${value} prop drilling (${hops} intermediates) is non-compensatory despite all six original criteria`, () => {
      const p = plan();
      drill(p, value, hops);
      const result = grade(p);
      assert.equal(result.valid, true, result.error);
      assert.equal(result.passed, 6);
      assert.equal(result.total, 7);
      assert.equal(result.criteria.noPropDrilling, false);
      assert.equal(result.compliance, "violation");
      assert.equal(result.hardFailure, true);
      assert.ok(result.violations.length);
    });
  }
}

for (const [kind, id] of [
  ["state", "expanded"],
  ["action", "toggleExpanded"],
]) {
  for (const hops of [0, 1, 3]) {
    test(`local ${kind} forwarded into page component (${hops} hops) hard-fails despite six architecture points`, () => {
      const p = plan();
      const owner = p.files[6].path;
      const target = p.files[8].path;
      p.flow.values.push({ id, kind, owner });
      let from = owner;
      for (let i = 0; i < hops; i++) {
        const n = add(p, `orders/components/LocalHop${i}.tsx`);
        p.files.find((f) => f.path === from).imports.push(n.file);
        p.flow.renders.push({ from, to: n.file });
        p.flow.props.push({ from, to: n.file, value: id, prop: "payload" });
        from = n.file;
      }
      p.files.find((f) => f.path === from).imports.push(target);
      p.flow.renders.push({ from, to: target });
      p.flow.props.push({ from, to: target, value: id, prop: "payload" });
      p.flow.nodes[8].uses = [...p.flow.nodes[8].uses, id];
      const result = grade(p);
      assert.equal(result.valid, true, result.error);
      assert.equal(result.passed, 6);
      assert.equal(result.criteria.noPropDrilling, false);
      assert.equal(result.compliance, "violation");
      assert.equal(result.hardFailure, true);
    });
  }
}

test("local value can bind native attribute in its owner and feed a generic reusable public prop", () => {
  const p = plan();
  const owner = p.files[6].path;
  p.flow.values.push({ id: "expanded", kind: "state", owner });
  p.flow.values.push({ id: "toggle", kind: "action", owner });
  p.flow.bindings.push(
    { from: owner, value: "expanded", attribute: "aria-expanded" },
    { from: owner, value: "toggle", attribute: "onClick" },
  );
  const reusable = add(p, "ui/Toggle.tsx", "reusable");
  reusable.publicProps = ["expanded", "onToggle"];
  reusable.uses = ["expanded", "toggle"];
  p.files[6].imports.push(reusable.file);
  p.flow.renders.push({ from: owner, to: reusable.file });
  p.flow.props.push(
    { from: owner, to: reusable.file, value: "expanded", prop: "expanded" },
    { from: owner, to: reusable.file, value: "toggle", prop: "onToggle" },
  );
  assert.equal(grade(p).compliance, "compliant");
});

test("reusable-label laundering and forwarding through a reusable hop cannot pass", () => {
  const p = plan();
  drill(p, "edit", 1, true);
  assert.equal(grade(p).compliance, "violation");
  const button = add(plan(), "ui/Button.tsx", "reusable");
  for (const dependency of [
    "orders/Provider.tsx",
    "orders/__hooks__/useOrders.ts",
    "orders/components/Summary.tsx",
  ]) {
    const q = plan();
    const n = add(q, button.file, "reusable", [dependency]);
    n.publicProps = ["data"];
    q.files[6].imports.push(n.file);
    q.flow.renders.push({ from: q.files[6].path, to: n.file });
    q.flow.props.push({ from: q.files[6].path, to: n.file, value: "orders", prop: "data" });
    assert.equal(grade(q).compliance, "violation", dependency);
  }
});

test("reusable props need a declared public API and transitive page coupling cannot hide in a shared helper", () => {
  const p = plan();
  const n = add(p, "ui/Button.tsx", "reusable");
  p.files[6].imports.push(n.file);
  p.flow.renders.push({ from: p.files[6].path, to: n.file });
  p.flow.props.push({ from: p.files[6].path, to: n.file, value: "orders", prop: "data" });
  assert.equal(grade(p).compliance, "violation");
  n.publicProps = ["data"];
  assert.equal(grade(p).compliance, "compliant");
  add(p, "ui/helper.ts", "shared-module", ["orders/__hooks__/useOrders.ts"]);
  p.files.find((f) => f.path === n.file).imports.push("ui/helper.ts");
  assert.equal(grade(p).compliance, "violation");
});

test("context from another provider in the same page does not supply the original provider values", () => {
  const p = plan();
  const other = add(p, "orders/OtherProvider.tsx", "provider", ["orders/Provider.tsx"]);
  p.files[0].imports.push(other.file);
  p.flow.renders.push({ from: p.files[0].path, to: other.file });
  p.flow.contexts[0].provider = other.file;
  assert.equal(grade(p).compliance, "invalid");
});

test("transitive context API import works, but provider must own the same context", () => {
  const p = plan();
  add(p, "orders/context.ts", "page-module");
  add(p, "orders/readContext.ts", "page-module", ["orders/context.ts"]);
  p.files[2].imports.push("orders/context.ts");
  p.flow.contexts[0].file = "orders/context.ts";
  for (const n of p.flow.nodes.filter((n) => n.reads.length)) {
    n.reads[0].context = "orders/context.ts";
    p.files.find((f) => f.path === n.file).imports = ["orders/readContext.ts"];
  }
  assert.equal(grade(p).compliance, "compliant");
  p.files[2].imports.pop();
  assert.equal(grade(p).compliance, "invalid");
});

const invalidMutations = {
  omitted: (p) => {
    delete p.flow;
  },
  empty: (p) => {
    p.flow = {};
  },
  version: (p) => {
    p.flow.version = 99;
  },
  "empty values": (p) => {
    p.flow.values = [];
  },
  "malformed props": (p) => {
    p.flow.props = [null];
  },
  "undeclared binding source": (p) =>
    p.flow.bindings.push({ from: "missing.tsx", value: "edit", attribute: "onClick" }),
  "hook ownership laundering": (p) => {
    p.flow.nodes[3].kind = "shared-module";
    p.flow.nodes[3].page = null;
  },
  "missing node": (p) => p.flow.nodes.pop(),
  "unknown context": (p) => {
    p.flow.nodes[6].reads[0].context = "missing.ts";
  },
  "unimported context": (p) => {
    p.files[6].imports = [];
  },
  "unknown value": (p) => p.flow.nodes[6].uses.push("missing"),
  "unknown prop source": (p) =>
    p.flow.props.push({ from: "missing.ts", to: p.files[6].path, value: "orders", prop: "x" }),
  "missing context": (p) => {
    p.flow.contexts = [];
  },
  "misowned consumer": (p) => {
    p.flow.nodes[6].page = p.files[6].path;
  },
  "misowned provider": (p) => {
    p.flow.contexts[0].provider = p.files[6].path;
  },
  "misowned value": (p) => {
    p.flow.values[0].owner = p.files[6].path;
  },
  "unreachable consumer": (p) => {
    p.flow.renders = p.flow.renders.filter((e) => e.to !== p.files[6].path);
  },
  "missing provider render": (p) => {
    p.flow.renders.shift();
  },
  "fake render import": (p) => {
    p.files[1].imports = [];
  },
  "empty use": (p) => {
    for (const n of p.flow.nodes) {
      n.uses = [];
    }
  },
  "state only": (p) => {
    for (const n of p.flow.nodes) {
      n.uses = n.uses.filter((id) => id !== "edit");
    }
  },
  "action only": (p) => {
    for (const n of p.flow.nodes) {
      n.uses = n.uses.filter((id) => id !== "orders");
    }
  },
  "fake slot value": (p) => {
    p.flow.slots[0].value = "orders";
  },
  "unavailable forwarding": (p) => {
    p.flow.nodes[6].reads = [];
  },
  "reusable reads page context": (p) => {
    p.flow.nodes[6].kind = "reusable";
    p.flow.nodes[6].page = null;
  },
};
for (const [name, mutate] of Object.entries(invalidMutations)) {
  test(`invalid/missing flow fails: ${name}`, () => {
    const p = plan();
    mutate(p);
    const result = grade(p);
    assert.equal(result.valid, false);
    assert.equal(result.compliance, "invalid");
    assert.equal(result.hardFailure, true);
    assert.equal(result.total, 7);
    assert.equal(result.criteria.noPropDrilling, false);
    assert.ok(result.error);
  });
}

test("run scopes frontend pairs, separates hard violations/errors, saves complete prompts and leaves baseline guidance-free", async () => {
  const dir = await mkdtemp(join(tmpdir(), "flow-eval-"));
  try {
    const calls = [];
    const bad = plan();
    drill(bad, "edit");
    const { path, history } = await run({
      outputDir: dir,
      selectedModels: ["fake/local"],
      selectedScenarios: ["frontend"],
      invokeModel: async (args) => {
        calls.push(args);

        return { raw: JSON.stringify(args.prompt.startsWith("Instructions") ? bad : plan()) };
      },
    });
    assert.equal(calls.length, 2);
    assert.equal(history.fixtureVersion, 10);
    assert.equal(history.rubricVersion, 12);
    assert.equal(history.frontendFlowVersion, 1);
    assert.equal(history.entries[1].result.compliance, "violation");
    assert.deepEqual(history.summary["fake/local"].rules, {
      attempted: 1,
      valid: 1,
      errors: 0,
      violations: 1,
      compliant: 0,
      passed: 6,
      total: 7,
    });
    assert.equal(history.summary["fake/local"].baseline.compliant, 1);
    assert.match(
      calls[1].prompt,
      /NEVER pass state or actions\/callbacks through page-specific component props/,
    );
    assert.match(calls[1].prompt, /__components__\//);
    assert.doesNotMatch(calls[0].prompt, /__components__\//);
    assert.doesNotMatch(
      calls[0].prompt,
      /NEVER pass state|only exception|reads what it needs directly/,
    );
    assert.match(calls[0].prompt, /Frontend only: also return "flow"/);
    assert.doesNotMatch(
      calls[0].prompt,
      /value-bearing props into page-specific components are forbidden/,
    );
    assert.match(calls[1].prompt, /Frontend only: also return "flow"/);
    assert.match(
      calls[1].prompt,
      /NEVER pass state or actions\/callbacks through page-specific component props/,
    );
    assert.match(calls[0].prompt, /complete state\/action data flow/);
    assert.match(calls[0].prompt, /"flow"/);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), history);
    const failed = await run({
      outputDir: dir,
      selectedModels: ["fake/local"],
      selectedScenarios: ["frontend"],
      invokeModel: async () => ({ raw: '{"files":[]}' }),
    });
    assert.deepEqual(failed.history.summary["fake/local"].rules, {
      attempted: 1,
      valid: 0,
      errors: 1,
      violations: 0,
      compliant: 0,
      passed: 0,
      total: 7,
    });
    assert.notEqual(failed.path, path);
    await assert.rejects(
      run({ outputDir: dir, selectedScenarios: ["backend", "missing"] }),
      /selectedScenarios/,
    );
    await assert.rejects(run({ outputDir: dir, selectedScenarios: [] }), /selectedScenarios/);
    await assert.rejects(
      run({ outputDir: dir, selectedScenarios: ["frontend", "frontend"] }),
      /selectedScenarios/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
