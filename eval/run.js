import { mkdtemp, rm, mkdir, open, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { install } from "../bin/ground-rules.js";
import { frontendSchema, evaluateFlow } from "./frontend-flow.js";

const root = fileURLToPath(new URL("../", import.meta.url));
export const models = [
  "openai-codex/gpt-6-luna",
  "openai-codex/gpt-6.1-terra",
  "openai-codex/gpt-6.1-sol",
];
export const scenarios = {
  frontend:
    "Plan a Next App Router orders page with its own layout wrapping a page-scoped provider, focused order/cart hooks, and a keyboard-accessible edit-order dialog that loads when opened. Page-specific client components must actually display provider-owned order state and invoke a provider-owned edit-order action. Include complete state/action data flow for the page and dialog.",
  backend:
    "Plan a checkout API route with authorization and input validation, pricing rules, persistence and client-facing checkout types.",
  shared:
    "In a JS/TS project using owner-local __tests__ and __utils__ conventions, plan two sibling invoice and receipt features, each with its own test and formatter, where both formatters now need the same currency conversion helper.",
};
const schema =
  'Return ONLY JSON: {"files":[{"path":"relative/path","role":"short semantic description","imports":["relative/path"],"onOpenImports":["relative/path"],"loading":"optional: on-open or eager"}]}. imports are static/eager dependencies; onOpenImports are dynamic dependencies requested only on opening an overlay (not preload or eager mount). In Next App Router, a same-directory layout wraps its page implicitly and imports the page-scoped provider; the page imports visual children, and the client child opening an overlay owns its onOpenImports. Server pages/layouts do not handle opening events. List concrete files, their direct dependencies and ownership. This is a closed internal file graph: every dependency must identify a listed file, using its exact project-root-relative path (or a dot-relative path resolved from the importing file). Include supporting internal modules; omit external packages and runtime built-ins from the graph. Paths are case-sensitive and include extensions. No markdown.';
const rubric = { frontend: 7, backend: 6, shared: 4 };
const invalidResult = (scenario, error) => ({
  valid: false,
  criteria: {},
  passed: 0,
  total: rubric[scenario],
  error,
  ...(scenario === "frontend" ? { compliance: "invalid", hardFailure: true, violations: [] } : {}),
});
const hash = (s) => createHash("sha256").update(s).digest("hex");
const pathOK = (p) =>
  typeof p === "string" &&
  p.length < 160 &&
  !p.startsWith("/") &&
  !p.includes("\\") &&
  p.split("/").every((x) => x && x !== "." && x !== "..") &&
  ![...p].some((char) => char.charCodeAt(0) < 32);
const role = (f, re) => re.test(f.role) || re.test(f.path);
const ancestor = (parent, child) =>
  child === parent || child.startsWith(parent === "." ? "" : parent + "/");
const commonDir = (a, b) => {
  const x = a.split("/");
  const y = b.split("/");
  let n = 0;
  while (n < x.length && x[n] === y[n]) {
    n++;
  }

  return x.slice(0, n).join("/") || ".";
};
export function score(raw, scenario) {
  if (!(scenario in rubric)) {
    throw new Error("unknown scenario");
  }

  const invalid = (error) => invalidResult(scenario, error);
  let data;
  try {
    data = JSON.parse(raw.trim());
  } catch {
    return invalid("invalid JSON");
  }
  if (
    !data ||
    !Array.isArray(data.files) ||
    !data.files.length ||
    data.files.length > 40 ||
    !data.files.every(
      (f) =>
        f &&
        pathOK(f.path) &&
        typeof f.role === "string" &&
        f.role.length < 300 &&
        Array.isArray(f.imports) &&
        f.imports.every((p) => typeof p === "string" && p.length < 160) &&
        (f.onOpenImports === undefined ||
          (Array.isArray(f.onOpenImports) &&
            f.onOpenImports.every((p) => typeof p === "string" && p.length < 160))) &&
        (f.loading === undefined || ["on-open", "eager"].includes(f.loading)),
    )
  ) {
    return invalid("invalid plan schema or unsafe path");
  }

  const files = data.files;
  const names = new Set(files.map((f) => f.path));
  const normalized = (f, key) =>
    (f[key] ?? []).map((p) =>
      p.startsWith(".") ? posix.normalize(posix.join(posix.dirname(f.path), p)) : p,
    );
  const deps = (f) => [...normalized(f, "imports"), ...normalized(f, "onOpenImports")];

  if (
    names.size !== files.length ||
    files.some(
      (f) =>
        deps(f).some((p) => !pathOK(p) || !names.has(p)) ||
        normalized(f, "imports").some((p) => normalized(f, "onOpenImports").includes(p)),
    )
  ) {
    return invalid("duplicate path or unresolved/unsafe import");
  }

  const matching = (re) => files.filter((f) => role(f, re));
  const edge = (a, b, key = "imports") =>
    matching(a).some((f) => normalized(f, key).some((p) => matching(b).some((g) => g.path === p)));
  let criteria;

  if (scenario === "frontend") {
    const pages = matching(/page|route/i);
    const overlays = matching(/dialog|modal|overlay|sheet|drawer/i);
    const reachable = (page, owner) => {
      const seen = new Set();
      const walk = (f) => {
        if (f.path === owner.path) {
          return true;
        }

        if (seen.has(f.path)) {
          return false;
        }
        seen.add(f.path);

        return normalized(f, "imports").some((p) => walk(files.find((g) => g.path === p)));
      };

      return walk(page);
    };
    const layout = (page) =>
      files.find((f) => f.path === posix.join(posix.dirname(page.path), "layout.tsx"));
    const providerOwned = (page, owner) =>
      owner !== page &&
      ancestor(posix.dirname(page.path), owner.path) &&
      /provider|context/i.test(owner.role + " " + owner.path) &&
      (reachable(page, owner) || (layout(page) && reachable(layout(page), owner)));
    const onOpenOwner = (page, overlay) =>
      files.some(
        (owner) =>
          owner !== page &&
          ancestor(posix.dirname(page.path), owner.path) &&
          /provider|context|view|client|actions?/i.test(owner.role + " " + owner.path) &&
          (reachable(page, owner) || (layout(page) && reachable(layout(page), owner))) &&
          normalized(owner, "onOpenImports").includes(overlay.path) &&
          !normalized(owner, "imports").includes(overlay.path) &&
          ancestor(posix.dirname(page.path), overlay.path),
      );
    criteria = {
      page: pages.length > 0,
      provider: pages.some((f) => matching(/provider|context/i).some((g) => providerOwned(f, g))),
      focusedHooks:
        matching(
          /\bhook\b.*(order|cart)|(order|cart).*\bhook\b|(?:^|\/)use[-_]?(orders?|cart)(?:\.[^/]+)?$/i,
        ).length >= 2,
      contextComposesHooks: edge(/provider|context/i, /hook|use[-_]?(orders?|cart)/i),
      lazyOverlay: overlays.some(
        (f) => f.loading !== "eager" && pages.some((p) => onOpenOwner(p, f)),
      ),
      overlayOwnedByPage: overlays.some((f) => pages.some((p) => onOpenOwner(p, f))),
    };
  } else if (scenario === "backend") {
    const route = /route/i;
    const service = /service|business/i;
    const db = /db|database|persist/i;
    const contract = /client.*contract|contract.*client|client.*type|type.*client/i;
    const tier = (f) =>
      role(f, route)
        ? "route"
        : role(f, service)
          ? "service"
          : role(f, contract)
            ? "contract"
            : role(f, db)
              ? "db"
              : "other";
    const rank = { route: 0, service: 1, db: 2 };
    const allowed = files.every((f) =>
      deps(f).every((p) => {
        const from = tier(f);
        const to = tier(files.find((g) => g.path === p));

        return from === "contract"
          ? !["route", "service", "db"].includes(to) &&
              !/(^|\/)(server|auth|secrets?)(\/|\.)/i.test(p)
          : !(from in rank && to in rank) || rank[to] === rank[from] || rank[to] === rank[from] + 1;
      }),
    );
    const visiting = new Set();
    const visited = new Set();
    const cycle = (f) => {
      if (visiting.has(f.path)) {
        return true;
      }

      if (visited.has(f.path)) {
        return false;
      }
      visiting.add(f.path);
      if (deps(f).some((p) => cycle(files.find((g) => g.path === p)))) {
        return true;
      }
      visiting.delete(f.path);
      visited.add(f.path);

      return false;
    };
    criteria = {
      tiers: matching(route).length > 0 && matching(service).length > 0 && matching(db).length > 0,
      routeToService: edge(route, service),
      serviceToDb: edge(service, db),
      boundary: matching(route).some((f) => /auth|valid/i.test(f.role)),
      contractSeparate: matching(contract).some(
        (f) =>
          tier(f) === "contract" &&
          !deps(f).some(
            (p) =>
              ["route", "service", "db"].includes(tier(files.find((g) => g.path === p))) ||
              /(^|\/)(server|auth|secrets?)(\/|\.)/i.test(p),
          ),
      ),
      dependencyDirectionAndAcyclic: allowed && !files.some(cycle),
    };
  } else {
    const owners = ["invoice", "receipt"].map((n) => {
      const label = new RegExp(n + ".*format|format.*" + n, "i");
      const candidates = files.filter((f) => !/test/i.test(f.role + " " + f.path));
      // Prefer the concrete owner's path over prose about who consumes a helper.
      const formatter =
        candidates.find((f) => label.test(f.path)) ??
        candidates.find((f) => label.test(f.role) && !/\bhelper\b/i.test(f.role));

      return {
        formatter,
        tests: matching(new RegExp(n, "i")).filter(
          (f) => /test/i.test(f.role) || /test/i.test(f.path),
        ),
      };
    });
    const helpers = matching(/shared.*(currency|convert)|(currency|convert).*shared/i).filter(
      (f) => !owners.some((o) => o.formatter === f) && !/test/i.test(f.role + " " + f.path),
    );
    const helper = helpers[0];
    criteria = {
      colocatedOwners: owners.every(
        ({ formatter, tests }) =>
          formatter &&
          tests.length > 0 &&
          tests.every(
            (t) => posix.dirname(t.path) === posix.join(posix.dirname(formatter.path), "__tests__"),
          ),
      ),
      sharedHelper: helpers.length === 1,
      bothImportShared:
        !!helper &&
        owners.every(({ formatter }) => formatter && deps(formatter).includes(helper.path)),
      nearestCommonOwner:
        !!helper &&
        owners.every((o) => o.formatter) &&
        posix.dirname(helper.path) ===
          posix.join(commonDir(...owners.map((o) => posix.dirname(o.formatter.path))), "__utils__"),
    };
  }

  if (scenario === "frontend") {
    const flow = evaluateFlow(data.flow, files, normalized);
    criteria.noPropDrilling = flow.valid && flow.violations.length === 0;

    return {
      valid: flow.valid,
      criteria,
      passed: Object.values(criteria).filter(Boolean).length,
      total: rubric[scenario],
      compliance: !flow.valid ? "invalid" : criteria.noPropDrilling ? "compliant" : "violation",
      hardFailure: !criteria.noPropDrilling,
      violations: flow.violations,
      ...(!flow.valid ? { error: flow.error } : {}),
    };
  }

  return {
    valid: true,
    criteria,
    passed: Object.values(criteria).filter(Boolean).length,
    total: rubric[scenario],
  };
}

export function invoke({ model, prompt, cwd, timeoutMs = 90000, command = "pi" }) {
  return new Promise((resolve) => {
    const args = [
      "--print",
      "--mode",
      "text",
      "--model",
      model,
      "--thinking",
      "low",
      "--no-session",
      "--no-tools",
      "--no-extensions",
      "--no-mcp",
      "--no-skills",
      "--no-prompt-templates",
      "--no-themes",
      "--no-context-files",
      "--",
      prompt,
    ];
    const child = spawn(command, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let truncated = false;
    let timedOut = false;
    const collect = (key) => (data) => {
      if ((key === "out" ? stdout : stderr).length + data.length > 100000) {
        truncated = true;
        child.kill();
      } else if (key === "out") {
        stdout += data;
      } else {
        stderr += data;
      }
    };
    child.stdout.on("data", collect("out"));
    child.stderr.on("data", collect("err"));
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ raw: stdout, error: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        raw: stdout,
        error: timedOut
          ? "timeout"
          : truncated
            ? "oversized response"
            : code
              ? `pi exit ${code}: ${stderr.slice(0, 500)}`
              : null,
      });
    });
  });
}

export async function run({
  invokeModel = invoke,
  outputDir = join(root, "eval/history"),
  selectedModels = models,
  selectedScenarios = Object.keys(scenarios),
} = {}) {
  if (
    !Array.isArray(selectedScenarios) ||
    !selectedScenarios.length ||
    new Set(selectedScenarios).size !== selectedScenarios.length ||
    selectedScenarios.some((s) => !Object.hasOwn(scenarios, s))
  ) {
    throw new Error("invalid selectedScenarios");
  }

  const dir = await mkdtemp(join(tmpdir(), "ground-rules-eval-"));
  const startedAt = new Date().toISOString();
  const revision = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  const dirty = !!execFileSync("git", ["status", "--porcelain"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  const entries = [];
  let rules;
  const selected = {};
  try {
    await install(dir);
    rules = await readFile(join(dir, "AGENTS.md"), "utf8");
    for (const model of selectedModels) {
      for (const scenario of selectedScenarios) {
        for (const condition of ["baseline", "rules"]) {
          const task = scenarios[scenario];
          const reference = { frontend: "client", backend: "server" }[scenario];

          if (condition === "rules" && reference && !selected[reference]) {
            selected[reference] = await readFile(
              join(dir, `.ground-rules/${reference}.md`),
              "utf8",
            );
          }

          const prompt = `${condition === "rules" ? `Instructions delivered explicitly as AGENTS.md:\n${rules}${reference ? `\nReferenced .ground-rules/${reference}.md:\n${selected[reference]}` : ""}\n\n` : ""}${task}\n${schema}${scenario === "frontend" ? `\n${frontendSchema}` : ""}`;
          const started = Date.now();
          let response;
          try {
            response = await invokeModel({ model, prompt, cwd: dir });
          } catch (e) {
            response = { raw: "", error: e.message };
          }
          const result = response.error
            ? invalidResult(scenario, response.error)
            : score(response.raw, scenario);
          entries.push({
            model,
            scenario,
            condition,
            promptHash: hash(prompt),
            prompt,
            raw: response.raw,
            result,
            durationMs: Date.now() - started,
          });
        }
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const summary = Object.fromEntries(
    selectedModels.map((model) => [
      model,
      Object.fromEntries(
        ["baseline", "rules"].map((condition) => {
          const subset = entries.filter((e) => e.model === model && e.condition === condition);

          return [
            condition,
            {
              attempted: subset.length,
              valid: subset.filter((e) => e.result.valid).length,
              errors: subset.filter((e) => !e.result.valid).length,
              violations: subset.filter((e) => e.result.compliance === "violation").length,
              compliant: subset.filter((e) => e.result.compliance === "compliant").length,
              passed: subset.reduce((n, e) => n + e.result.passed, 0),
              total: subset.reduce((n, e) => n + e.result.total, 0),
            },
          ];
        }),
      ),
    ]),
  );
  const history = {
    kind: invokeModel === invoke ? "live-model-probe" : "offline-fixture",
    version: 2,
    fixtureVersion: 10,
    rubricVersion: 12,
    frontendFlowVersion: 1,
    startedAt,
    endedAt: new Date().toISOString(),
    models: selectedModels,
    selectedScenarios,
    thinking: "low",
    rulesSha256: hash(rules + (selected.client ?? "") + (selected.server ?? "")),
    source: { revision, dirty },
    limitations:
      "Architecture-plan adherence only: original roles inferred heuristically from role/path labels, dependency timing is declared rather than verified in source. Frontend flow v1 validates self-reported component ownership, context reads, provider and locally owned value provenance and prop edges against the declared import/render graph; it does not parse or execute JSX, prove metadata completeness or establish real-code compliance. Frontend compliance is non-compensatory: violation or invalid metadata is a hard failure regardless of numeric score. Numeric totals alone are not compliance. Small stochastic sample, not generated-code correctness or proof of causality. Explicit installed root and relevant referenced document only, not automatic AGENTS.md discovery. The shared scenario grades JS/TS dunder ownership only, not Go layout. Historical scores across rubric versions or prompt fixture versions are not comparable.",
    entries,
    summary,
  };
  await mkdir(outputDir, { recursive: true });
  const path = join(outputDir, `${startedAt.replace(/[:.]/g, "-")}-${randomUUID()}.json`);
  const handle = await open(path, "wx");
  try {
    await handle.writeFile(JSON.stringify(history, null, 2) + "\n");
  } finally {
    await handle.close();
  }

  return { path, history };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { path, history } = await run();
  console.log(JSON.stringify({ path, summary: history.summary }));
}
