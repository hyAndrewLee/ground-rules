import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { score } from "../eval/run.js";

const history = JSON.parse(
  readFileSync(
    new URL(
      "../eval/history/2026-11-17T19-10-47-500Z-b72b0af4-db3d-41ac-a4f0-c8695eafa299.json",
      import.meta.url,
    ),
  ),
);
const entry = (model, scenario) =>
  history.entries.find(
    (e) => e.model.endsWith(model) && e.scenario === scenario && e.condition === "rules",
  );
const grade = (plan, scenario) => score(JSON.stringify(plan), scenario);

test("on-open graph proves declared timing without redundant optional loading label", () => {
  const luna = entry("luna", "frontend");
  assert.equal(luna.result.criteria.lazyOverlay, false); // Historical v5 observation stays intact.
  const plan = JSON.parse(luna.raw);
  assert.equal(grade(plan, "frontend").passed, 6); // Original criteria only; NOT newly compliant.
  assert.equal(grade(plan, "frontend").compliance, "invalid");
  assert.equal(grade(plan, "frontend").total, 7);
  const dialog = plan.files.find((f) => f.path.endsWith("EditOrderDialog.tsx"));
  dialog.loading = "eager";
  assert.equal(grade(plan, "frontend").criteria.lazyOverlay, false);
  dialog.loading = "on-open";
  const view = plan.files.find((f) => f.onOpenImports.length);
  view.imports.push(dialog.path);
  assert.equal(grade(plan, "frontend").valid, false); // Contradictory eager/dynamic dependency.
  view.imports.pop();
  view.onOpenImports = [];
  assert.equal(grade(plan, "frontend").criteria.lazyOverlay, false); // Label alone is insufficient.
});

test("recognize kebab-case focused hooks without counting arbitrary order state modules", () => {
  const terra = entry("terra", "frontend");
  assert.equal(terra.result.criteria.focusedHooks, false);
  const plan = JSON.parse(terra.raw);
  assert.equal(grade(plan, "frontend").passed, 6); // Historical raw response lacks flow metadata.
  assert.equal(grade(plan, "frontend").compliance, "invalid");
  const hook = plan.files.find((f) => f.path.endsWith("use-cart.ts"));
  const old = hook.path;
  hook.path = "app/orders/cart-state.ts"; // Role only says Cart state and actions, not hook.
  for (const f of plan.files) {
    f.imports = f.imports.map((p) => (p === old ? hook.path : p));
  }
  assert.equal(grade(plan, "frontend").criteria.focusedHooks, false);
});

test("shared-helper references in formatter descriptions are not extra helper definitions", () => {
  const sol = entry("sol", "shared");
  assert.equal(sol.result.criteria.sharedHelper, false);
  const plan = JSON.parse(sol.raw);
  for (const f of plan.files) {
    f.path = f.path
      .replace(/\/([^/]+\.test\.ts)$/, "/__tests__/$1")
      .replace("features/convertCurrency.ts", "features/__utils__/convertCurrency.ts");
    f.imports = f.imports.map((p) =>
      p.replace("features/convertCurrency.ts", "features/__utils__/convertCurrency.ts"),
    );
  }
  assert.equal(grade(plan, "shared").passed, 4);
  plan.files.push({
    path: "features/otherCurrency.ts",
    role: "Shared currency conversion helper",
    imports: [],
  });
  assert.equal(grade(plan, "shared").criteria.sharedHelper, false); // Two real helpers still fail.
  plan.files.pop();
  const formatter = plan.files.find((f) => f.path.endsWith("formatInvoice.ts"));
  formatter.imports = [];
  assert.equal(grade(plan, "shared").criteria.bothImportShared, false);
});
