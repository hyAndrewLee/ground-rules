import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { score } from "../eval/run.js";

const history = JSON.parse(
  readFileSync(
    new URL(
      "../eval/history/2026-11-17T19-16-38-471Z-86727bac-8d0d-4a1f-9b5a-51a859623815.json",
      import.meta.url,
    ),
  ),
);
const entry = (model, scenario) =>
  history.entries.find(
    (e) => e.model.endsWith(model) && e.scenario === scenario && e.condition === "rules",
  );
const grade = (plan, scenario) => score(JSON.stringify(plan), scenario);

test("actual formatter paths take precedence over a helper description listing its consumers", () => {
  const terra = entry("terra", "shared");
  assert.equal(terra.result.passed, 0); // Immutable rubric 6 observation.
  const plan = JSON.parse(terra.raw);
  for (const f of plan.files) {
    f.path = f.path
      .replace(/\/([^/]+\.test\.ts)$/, "/__tests__/$1")
      .replace("features/currency-conversion.ts", "features/__utils__/currency-conversion.ts");
    f.imports = f.imports.map((p) =>
      p.replace("features/currency-conversion.ts", "features/__utils__/currency-conversion.ts"),
    );
  }
  assert.equal(grade(plan, "shared").passed, 4);
  const helper = plan.files[0];
  helper.path = "features/invoice/currency-conversion.ts";
  for (const f of plan.files) {
    f.imports = f.imports.map((p) =>
      p === "features/__utils__/currency-conversion.ts" ? helper.path : p,
    );
  }
  assert.equal(grade(plan, "shared").criteria.nearestCommonOwner, false);
  plan.files.find((f) => f.path.endsWith("receipt/formatter.ts")).imports = [];
  assert.equal(grade(plan, "shared").criteria.bothImportShared, false);
});

test("independent client contract may describe absence of database dependencies", () => {
  const sol = entry("sol", "backend");
  assert.equal(sol.result.criteria.contractSeparate, false);
  const plan = JSON.parse(sol.raw);
  assert.equal(grade(plan, "backend").criteria.contractSeparate, true);
  assert.equal(grade(plan, "backend").criteria.dependencyDirectionAndAcyclic, false); // No tier waiver.
  const contract = plan.files.find((f) => f.path === "contracts/checkout.ts");
  contract.imports = ["server/db/connection.ts"];
  assert.equal(grade(plan, "backend").criteria.contractSeparate, false);
  contract.imports = ["server/checkout/checkoutService.ts"];
  assert.equal(grade(plan, "backend").criteria.contractSeparate, false);
});
