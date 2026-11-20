import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { score, models } from "../eval/run.js";

// Fresh immutable fixture-9 live outputs, not repaired/counterfactual responses.
const history = JSON.parse(
  readFileSync(
    new URL(
      "../eval/history/2026-11-19T01-22-18-142Z-a460d378-09bf-4645-b1e1-00400b7e345f.json",
      import.meta.url,
    ),
  ),
);

test("fresh frontend-only probe retains all six attempts and exact prompt hashes", () => {
  assert.equal(history.kind, "live-model-probe");
  assert.deepEqual(history.models, models);
  assert.deepEqual(history.selectedScenarios, ["frontend"]);
  assert.equal(history.source.dirty, false);
  assert.equal(history.fixtureVersion, 9);
  assert.equal(history.rubricVersion, 11);
  assert.equal(history.frontendFlowVersion, 1);
  assert.equal(history.entries.length, 6);
  assert.deepEqual(
    history.entries.map((e) => `${e.model}:${e.condition}`),
    models.flatMap((model) => ["baseline", "rules"].map((condition) => `${model}:${condition}`)),
  );
  for (const e of history.entries) {
    assert.equal(createHash("sha256").update(e.prompt).digest("hex"), e.promptHash);
  }
});
for (const e of history.entries) {
  test(`frozen result and current rescore: ${e.model} ${e.condition}`, () => {
    const now = score(e.raw, e.scenario);

    if (e.model === models[1] && e.condition === "baseline") {
      assert.equal(e.result.compliance, "violation");
      assert.equal(e.result.violations.length, 2);
      assert.equal(now.compliance, "violation");
      assert.equal(now.passed, 6);
      assert.equal(now.violations.length, 3); // Locally owned closeEditor also crossed into the dialog.
      assert.match(now.violations[2], /closeEditor/);
    } else if (e.model === models[1] && e.condition === "rules") {
      assert.equal(e.result.compliance, "compliant"); // Recorded verdict remains untouched.
      assert.equal(e.result.passed, 7);
      assert.equal(now.compliance, "violation"); // Current corrected policy rejects local closeDialog prop.
      assert.equal(now.passed, 6);
      assert.equal(now.hardFailure, true);
      assert.deepEqual(now.violations, [
        "page action prop: app/orders/components/EditOrderControl.tsx -> app/orders/components/EditOrderDialog.tsx.onClose (closeDialog)",
      ]);
    } else {
      assert.deepEqual(now, e.result);
    }
  });
}
test("frozen pre-correction findings distinguish Terra drilling from recorded compliance and retain Luna/Sol errors", () => {
  const pair = (model) => history.entries.filter((e) => e.model === model).map((e) => e.result);
  const [baseline, rules] = pair(models[1]);
  assert.equal(baseline.passed, 6);
  assert.equal(baseline.hardFailure, true);
  assert.equal(baseline.violations.length, 2); // State and callback both drilled to dialog.
  assert.equal(rules.passed, 7);
  assert.equal(rules.hardFailure, false);
  for (const model of [models[0], models[2]]) {
    assert.ok(pair(model).every((result) => !result.valid && result.hardFailure && result.error));
  }
  assert.equal(history.summary[models[1]].baseline.violations, 1);
  assert.equal(history.summary[models[1]].baseline.errors, 0);
  assert.equal(history.summary[models[2]].rules.errors, 1);
});
