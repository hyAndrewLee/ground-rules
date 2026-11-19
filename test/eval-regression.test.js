import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { score } from "../eval/run.js";

// Saved model responses are persisted public evaluation inputs, not source snapshots.
const history = JSON.parse(
  readFileSync(
    new URL(
      "../eval/history/2026-11-17T14-11-27-936Z-e2971040-c8d0-40fe-b009-0e1eae2502ee.json",
      import.meta.url,
    ),
  ),
);
const entry = (model, scenario) =>
  history.entries.find(
    (e) => e.model.endsWith(model) && e.scenario === scenario && e.condition === "rules",
  );
const grade = (plan, scenario) => score(JSON.stringify(plan), scenario);

test("reproduce Luna unresolved internal modules, with a closed-graph counterfactual", () => {
  const luna = entry("luna", "backend");
  assert.deepEqual(score(luna.raw, "backend"), luna.result);
  const plan = JSON.parse(luna.raw);
  plan.files.push({ path: "src/lib/auth/authorize.ts", role: "Authorization helper", imports: [] });
  assert.equal(grade(plan, "backend").valid, false); // DB client is still missing.
  plan.files.push({ path: "src/db/client.ts", role: "Database connection", imports: [] });
  assert.equal(grade(plan, "backend").passed, 6);
  plan.files.at(-1).imports.push("src/services/checkout.ts");
  assert.equal(grade(plan, "backend").criteria.dependencyDirectionAndAcyclic, false);
  const terra = entry("terra", "backend");
  assert.deepEqual(score(terra.raw, "backend"), terra.result);
  assert.equal(terra.result.passed, 6);
});

test("reproduce Luna global helper ownership, with a nearest-owner counterfactual", () => {
  const luna = entry("luna", "shared");
  assert.equal(luna.result.passed, 3); // Immutable old-rubric observation.
  const plan = JSON.parse(luna.raw);
  const move = (path) =>
    path === "lib/currency.ts"
      ? "app/__utils__/currency.ts"
      : path.replace(/\/(format(?:Invoice|Receipt)\.test\.ts)$/, "/__tests__/$1");
  for (const file of plan.files) {
    file.path = move(file.path);
    file.imports = file.imports.map(move);
  }
  assert.equal(grade(plan, "shared").passed, 4);
  // Same imports but an unnecessarily broad root-level owner still fails.
  for (const file of plan.files) {
    file.path = file.path.replace(/^app\/__utils__\/currency.ts$/, "currency.ts");
    file.imports = file.imports.map((path) =>
      path.replace(/^app\/__utils__\/currency.ts$/, "currency.ts"),
    );
  }
  assert.equal(grade(plan, "shared").criteria.nearestCommonOwner, false);
  const terra = entry("terra", "shared");
  assert.equal(terra.result.passed, 4); // Immutable old-rubric observation.
  const current = JSON.parse(terra.raw);
  for (const file of current.files) {
    file.path = file.path
      .replace(/\/([^/]+\.test\.ts)$/, "/__tests__/$1")
      .replace("app/currency-conversion.ts", "app/__utils__/currency-conversion.ts");
    file.imports = file.imports.map((p) =>
      p.replace("app/currency-conversion.ts", "app/__utils__/currency-conversion.ts"),
    );
  }
  assert.equal(grade(current, "shared").passed, 4);
});
