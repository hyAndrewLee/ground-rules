import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  writeFile,
  symlink,
  rm,
  mkdir,
  readdir,
  chmod,
  stat,
  lstat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { install } from "../bin/ground-rules.js";
import { score, run, invoke } from "../eval/run.js";

async function fixture(fn) {
  const dir = await mkdtemp(join(tmpdir(), "ground-rules-test-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
}
test("CLI creates, checks, updates only owned section, preserves unicode and surrounding CRLF bytes", async () =>
  fixture(async (dir) => {
    const cli = join(process.cwd(), "bin/ground-rules.js");
    const file = join(dir, "AGENTS.md");
    assert.equal(spawnSync(process.execPath, [cli, "--check", dir]).status, 1);
    assert.equal(spawnSync(process.execPath, [cli, "--dry-run", dir]).status, 0);
    assert.deepEqual(await readdir(dir), []);
    assert.equal(spawnSync(process.execPath, [cli, dir]).status, 0);
    const first = await readFile(file, "utf8");
    assert.match(first, /Ground rules/);
    assert.match(first, /\.ground-rules\/client\.md/);
    assert.match(first, /For JS\/TS projects.*owner's `__tests__\/`/);
    assert.match(first, /In Go, tests normally sit beside implementation as `\*_test\.go`/);
    assert.match(first, /features\/__utils__\/currency\.ts/);
    assert.match(first, /\.ground-rules\/server\.md/);
    assert.doesNotMatch(first, /never call useContext/);
    const client = await readFile(join(dir, ".ground-rules/client.md"), "utf8");
    assert.match(
      client,
      /NEVER pass state or actions\/callbacks through page-specific component props.*provider-owned or component-local/,
    );
    assert.match(
      client,
      /only exception for value-bearing component props is a genuinely reusable, decoupled component with explicit public props/,
    );
    assert.match(
      client,
      /native element attributes\/events bound in the same component.*component-local UI state.*not prop drilling/,
    );
    assert.match(client, /each layout in its own standalone file, separate from `page\.tsx`/);
    assert.match(client, /every page directory has its own `layout\.tsx` alongside `page\.tsx`/);
    assert.match(
      client,
      /automatic route `layout\.tsx` owns its route shell and wraps `children` in the page-scoped client context provider once.*does not add the visual container/,
    );
    assert.match(
      client,
      /Next automatically renders the page as those children; do not import or invoke the route layout in the page/,
    );
    assert.match(client, /Keep layout and page server components/);
    assert.match(client, /required root layout/);
    assert.match(client, /__hooks__\/useOrders\.ts.*__hooks__\/useCart\.ts/);
    assert.match(client, /__hooks__\/__tests__\/useOrders\.test\.ts/);
    assert.match(client, /orders\/__tests__\/orders\.test\.tsx/);
    assert.match(
      client,
      /orders\/__components__\/OrderSummary\.tsx.*orders\/__components__\/EditOrderDialog\.tsx/,
    );
    assert.match(client, /__components__\/__tests__\/.*__components__\/__utils__\//);
    assert.doesNotMatch(first, /orders\/__components__\/OrderSummary\.tsx/);
    assert.match(
      client,
      /`page\.tsx` explicitly wrap focused visual children in a normal page-owned presentational layout component.*`orders\/__components__\/OrdersLayout\.tsx` around five separate child lines.*not a fragment/,
    );
    assert.match(
      client,
      /visual layout owns the outer styled container and arrangement.*page owns ordered composition/,
    );
    assert.match(
      client,
      /Do not put a raw outer styled container in the page.*import\/invoke Next's automatic route layout as the visual wrapper/,
    );
    assert.doesNotMatch(client, /five separate child lines in a fragment/);
    assert.doesNotMatch(client, /page owns (only )?(visual )?(layout|arrangement)/i);
    assert.match(
      client,
      /client child that opens an overlay.*dynamic import, requested only when opened/,
    );
    assert.doesNotMatch(client, /services\/createOrder\/createOrder\.ts/);
    assert.doesNotMatch(first, /__hooks__\/useOrders\.ts|services\/createOrder\/createOrder\.ts/);
    const server = await readFile(join(dir, ".ground-rules/server.md"), "utf8");
    assert.match(server, /Go, cohesive use-case files in one capability package/);
    assert.doesNotMatch(server, /index\.ts|__tests__\/|__utils__\/|go\.mod/);
    assert.match(server, /not one God service/);
    assert.match(
      server,
      /thin, readable top-down sequence of explicitly named functions.*explicit inputs\/outputs and independently testable behavior/,
    );
    assert.match(
      server,
      /Run dependent steps only after the preceding step succeeds.*preserving its original cause and meaningful domain errors/,
    );
    assert.match(
      server,
      /operation and failed-step context.*without replacing the cause with a generic error/,
    );
    assert.match(
      server,
      /single responsibility is not a separate database transaction.*transaction\/rollback integrity/,
    );
    assert.doesNotMatch(
      server,
      /__hooks__\/useOrders\.ts|orders\/__components__\/OrderSummary\.tsx/,
    );
    assert.doesNotMatch(first, /failed-step context|load order context/);
    assert.doesNotMatch(client, /failed-step context|load order context/);
    assert.match(
      server,
      /transport adapters.*→ application\/business operations.*→ owned persistence adapters/,
    );
    assert.match(server, /orders and payments modules or packages/);
    assert.match(server, /explicit public APIs and serializable contracts/);
    assert.match(server, /access its tables directly/);
    assert.match(server, /measured load.*independently scaling/);
    assert.doesNotMatch(first, /packages\/orders|measured load/);
    assert.doesNotMatch(
      await readFile(join(dir, ".ground-rules/client.md"), "utf8"),
      /packages\/orders|measured load/,
    );
    assert.equal(spawnSync(process.execPath, [cli, "--check", dir]).status, 0);
    assert.equal(await install(dir), "unchanged");
    const prefix = "雪 ☃\r\nLocal rule\r\n";
    const suffix = "\r\nTail 😊\r\n";
    await writeFile(
      file,
      prefix +
        first
          .replace("Keep files cohesive", "OLD Keep files cohesive")
          .trimEnd()
          .replaceAll("\n", "\r\n") +
        suffix,
    );
    assert.equal(await install(dir), "updated");
    const updated = await readFile(file, "utf8");
    assert.ok(updated.startsWith(prefix) && updated.endsWith(suffix));
    assert.ok(!updated.includes("OLD Keep files cohesive"));
    assert.equal(await install(dir), "unchanged");
  }));
test("upgrades legacy root and repairs missing or stale owned sidecars without touching unrelated files", async () =>
  fixture(async (dir) => {
    const root = join(dir, "AGENTS.md");
    const side = join(dir, ".ground-rules");
    await writeFile(
      root,
      "Local\n\n<!-- ground-rules:v1:start -->\nOld detailed guidance\n<!-- ground-rules:v1:end -->\n",
    );
    await install(dir);
    assert.match(await readFile(root, "utf8"), /^Local\n/);
    assert.doesNotMatch(await readFile(root, "utf8"), /Old detailed guidance/);
    await writeFile(join(side, "keep.txt"), "keep");
    const client = join(side, "client.md");
    const original = await readFile(client, "utf8");
    await writeFile(
      client,
      "Local sidecar\n" + original.replace("Client conventions", "Stale conventions"),
    );
    assert.equal(await install(dir, "check"), "would-update");
    assert.equal(await install(dir, "dry-run"), "would-update");
    assert.match(await readFile(client, "utf8"), /Stale conventions/);
    await install(dir);
    assert.match(await readFile(client, "utf8"), /^Local sidecar\n/);
    assert.doesNotMatch(await readFile(client, "utf8"), /Stale conventions/);
    await rm(join(side, "server.md"));
    assert.equal(await install(dir, "check"), "would-update");
    await install(dir);
    assert.equal(await readFile(join(side, "keep.txt"), "utf8"), "keep");
    assert.equal(await install(dir), "unchanged");
  }));
test("preflight refuses unowned or malformed sidecars and symlinked prefix without modifying root", async () =>
  fixture(async (dir) => {
    const root = join(dir, "AGENTS.md");
    const side = join(dir, ".ground-rules");
    await mkdir(side);
    for (const value of ["personal notes", "<!-- ground-rules:v1:start -->\nunfinished"]) {
      await writeFile(join(side, "client.md"), value);
      await assert.rejects(install(dir));
      assert.equal(await readFile(join(side, "client.md"), "utf8"), value);
      await assert.rejects(readFile(root));
    }
    await rm(join(side, "client.md"));
    await symlink("missing", join(side, "server.md"));
    await assert.rejects(install(dir));
    await assert.rejects(readFile(root));
    await rm(side, { recursive: true });
    await symlink(dir, side);
    await assert.rejects(install(dir));
    await assert.rejects(readFile(root));
  }));
test("rejects corrupted/duplicate markers and symlinks without modifying content", async () =>
  fixture(async (dir) => {
    const file = join(dir, "AGENTS.md");
    for (const value of [
      "<!-- ground-rules:v1:start -->\nmissing",
      "<!-- ground-rules:v1:end -->",
      "<!-- ground-rules:v1:start -->\n<!-- ground-rules:v1:end -->\n<!-- ground-rules:v1:end -->",
      "<!-- ground-rules:v1:broken -->",
    ]) {
      await writeFile(file, value);
      await assert.rejects(install(dir));
      assert.equal(await readFile(file, "utf8"), value);
    }
    await rm(file);
    await writeFile(join(dir, "other"), "safe");
    await symlink("other", file);
    await assert.rejects(install(dir));
    assert.equal(await readFile(join(dir, "other"), "utf8"), "safe");
  }));
test("CLI selects exact documents, checks selected staleness, and never writes during dry-run", async () =>
  fixture(async (dir) => {
    const cli = join(process.cwd(), "bin/ground-rules.js");
    const call = (target, ...flags) =>
      spawnSync("node", [cli, ...flags, target], { encoding: "utf8" });
    for (const [flag, chosen, absent] of [
      ["--client-only", "client", "server"],
      ["--server-only", "server", "client"],
      [null, "client", null],
    ]) {
      const target = join(dir, chosen + (flag ?? "both"));
      await mkdir(target);
      const flags = flag ? [flag] : [];
      assert.equal(call(target, ...flags, "--check").status, 1);
      assert.equal(call(target, ...flags, "--dry-run").status, 0);
      assert.deepEqual(await readdir(target), []);
      assert.equal(call(target, ...flags).status, 0);
      const root = await readFile(join(target, "AGENTS.md"), "utf8");
      const files = await readdir(join(target, ".ground-rules"));
      assert.deepEqual(files, absent ? [`${chosen}.md`] : ["client.md", "server.md"]);
      for (const name of ["client", "server"]) {
        assert.equal(root.includes(`.ground-rules/${name}.md`), files.includes(`${name}.md`));
      }
      assert.doesNotMatch(root, /\{\{[^}]+\}\}/);
      assert.equal(call(target, ...flags, "--check").status, 0);
      assert.equal(call(target, ...flags).stdout.trim(), "AGENTS.md: unchanged");
      const selected = join(target, ".ground-rules", `${chosen}.md`);
      const original = await readFile(selected, "utf8");
      await writeFile(selected, original.replace("conventions", "STALE conventions"));
      assert.equal(call(target, ...flags, "--check").status, 1);
      assert.equal(call(target, ...flags, "--dry-run").status, 0);
      assert.match(await readFile(selected, "utf8"), /STALE conventions/);
      assert.equal(call(target, ...flags).status, 0);
      assert.equal(await readFile(selected, "utf8"), original);
      await rm(selected);
      assert.equal(call(target, ...flags, "--check").status, 1);
      assert.equal(call(target, ...flags, "--dry-run").status, 0);
      assert.equal(call(target, ...flags).status, 0);
    }
  }));
test("mode switching preserves unselected content, permissions and symlinks; selected collisions fail before root update", async () =>
  fixture(async (dir) => {
    const cli = join(process.cwd(), "bin/ground-rules.js");
    const call = (...args) => spawnSync("node", [cli, ...args, dir], { encoding: "utf8" });
    const root = join(dir, "AGENTS.md");
    const side = join(dir, ".ground-rules");
    assert.equal(call().status, 0);
    const server = join(side, "server.md");
    const client = join(side, "client.md");
    await writeFile(server, "Custom server content\n" + (await readFile(server, "utf8")));
    await chmod(server, 0o600);
    const unselected = await readFile(server);
    assert.equal(call("--client-only").status, 0);
    const clientRoot = await readFile(root, "utf8");
    assert.match(clientRoot, /\.ground-rules\/client\.md/);
    assert.doesNotMatch(clientRoot, /\.ground-rules\/server\.md|\{\{[^}]+\}\}/);
    assert.deepEqual(await readFile(server), unselected);
    assert.equal((await stat(server)).mode & 0o777, 0o600);
    assert.equal(call("--client-only", "--check").status, 0);
    await rm(server);
    await symlink("missing", server);
    assert.equal(call("--client-only", "--check").status, 0);
    assert.equal(call("--client-only").status, 0);
    assert.ok((await lstat(server)).isSymbolicLink());
    for (const flags of [["--server-only"], []]) {
      const result = call(...flags);
      assert.equal(result.status, 2);
      assert.match(result.stderr, /must be a regular file/);
      assert.equal(await readFile(root, "utf8"), clientRoot);
    }
    await rm(server);
    await writeFile(server, "unowned server");
    assert.equal(call("--server-only").status, 2);
    assert.match(call("--server-only").stderr, /existing sidecar has no ground-rules markers/);
    assert.equal(await readFile(root, "utf8"), clientRoot);
    await rm(server);
    assert.equal(call("--server-only").status, 0);
    assert.match(await readFile(root, "utf8"), /\.ground-rules\/server\.md/);
    assert.doesNotMatch(await readFile(root, "utf8"), /\.ground-rules\/client\.md/);
    await writeFile(client, "unowned client");
    assert.equal(call("--server-only", "--check").status, 0);
    assert.equal(await readFile(client, "utf8"), "unowned client");
    assert.equal(call("--client-only").status, 2);
    assert.match(call("--client-only").stderr, /existing sidecar has no ground-rules markers/);
  }));
test("conflicts, unknown flags and selected malformed targets reject without writes", async () =>
  fixture(async (dir) => {
    const cli = join(process.cwd(), "bin/ground-rules.js");
    const call = (...args) => spawnSync("node", [cli, ...args, dir], { encoding: "utf8" });
    for (const flags of [
      ["--client-only", "--server-only"],
      ["--unknown"],
      ["--client-only", "--unknown"],
    ]) {
      const result = call(...flags);
      assert.equal(result.status, 2);
      assert.match(result.stderr, /Usage:/);
      assert.deepEqual(await readdir(dir), []);
    }
    const side = join(dir, ".ground-rules");
    const root = join(dir, "AGENTS.md");
    await mkdir(side);
    for (const value of [
      "unowned",
      "<!-- ground-rules:v1:start -->\nmissing",
      "<!-- ground-rules:v1:start -->\nX\n<!-- ground-rules:v1:end -->\n<!-- ground-rules:v1:start -->\nY\n<!-- ground-rules:v1:end -->",
    ]) {
      await writeFile(join(side, "client.md"), value);
      assert.equal(call("--client-only").status, 2);
      assert.equal(await readFile(join(side, "client.md"), "utf8"), value);
      await assert.rejects(readFile(root));
    }
    await rm(join(side, "client.md"));
    await symlink("missing", join(side, "client.md"));
    assert.equal(call("--client-only").status, 2);
    await assert.rejects(readFile(root));
    await rm(side, { recursive: true });
    await symlink(dir, side);
    assert.equal(call("--server-only").status, 2);
    await assert.rejects(readFile(root));
  }));
test("packed tarball runs CLI with template in an external target", async () =>
  fixture(async (dir) => {
    const filename = execFileSync("bun", ["pm", "pack", "--quiet", "--destination", dir], {
      encoding: "utf8",
    }).trim();
    const tarball = filename.startsWith("/") ? filename : join(dir, filename);
    assert.equal(dirname(tarball), dir);
    assert.match(basename(tarball), /^ground-rules-[^/]+\.tgz$/);
    assert.deepEqual(
      execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
        .trim()
        .split("\n")
        .map((p) => p.replace(/^package\//, ""))
        .sort(),
      [
        "README.md",
        "bin/ground-rules.js",
        "package.json",
        "templates/client.md",
        "templates/rules.md",
        "templates/server.md",
      ],
    );
    execFileSync("tar", ["-xf", tarball, "-C", dir]);
    const packedCli = join(dir, "package/bin/ground-rules.js");
    for (const [flag, chosen, absent] of [
      ["--client-only", "client", "server"],
      ["--server-only", "server", "client"],
    ]) {
      const selectedTarget = join(dir, `packed-${chosen}`);
      await mkdir(selectedTarget);
      assert.equal(spawnSync("node", [packedCli, flag, "--check", selectedTarget]).status, 1);
      assert.equal(spawnSync("node", [packedCli, flag, selectedTarget]).status, 0);
      assert.deepEqual(await readdir(join(selectedTarget, ".ground-rules")), [`${chosen}.md`]);
      const selectedRoot = await readFile(join(selectedTarget, "AGENTS.md"), "utf8");
      assert.match(selectedRoot, new RegExp(`\\.ground-rules/${chosen}\\.md`));
      assert.doesNotMatch(
        selectedRoot,
        new RegExp(`\\.ground-rules/${absent}\\.md|\\{\\{[^}]+\\}\\}`),
      );
      assert.equal(spawnSync("node", [packedCli, flag, "--check", selectedTarget]).status, 0);
    }
    const target = join(dir, "target");
    execFileSync("mkdir", [target]);
    const localInstructions = "# Local project instructions\nKeep the existing package layout.\n";
    await writeFile(join(target, "AGENTS.md"), localInstructions);
    execFileSync(process.execPath, [join(dir, "package/bin/ground-rules.js"), target]);
    const root = await readFile(join(target, "AGENTS.md"), "utf8");
    assert.ok(root.startsWith(localInstructions));
    assert.match(
      root,
      /Before editing project code, discover the conventions in the affected package\/subsystem/,
    );
    assert.match(
      root,
      /applicable ancestor and nested AGENTS\.md instructions, relevant language\/framework\/package manifests and format\/lint\/build\/test configuration/,
    );
    assert.match(root, /small representative set of nearby implementation and tests/);
    assert.match(
      root,
      /Higher-priority instructions and explicit scoped requirements take precedence.*surface the concrete conflict rather than silently overriding or restructuring/,
    );
    for (const name of ["client", "server"]) {
      assert.match(root, new RegExp(`\\.ground-rules/${name}\\.md`));
      assert.match(
        await readFile(join(target, `.ground-rules/${name}.md`), "utf8"),
        /ground-rules:v1:start/,
      );
    }
    const packedServer = await readFile(join(target, ".ground-rules/server.md"), "utf8");
    assert.match(packedServer, /Go, cohesive use-case files in one capability package/);
    assert.match(
      packedServer,
      /thin, readable top-down sequence of explicitly named functions.*explicit inputs\/outputs and independently testable behavior/,
    );
    assert.match(
      packedServer,
      /Run dependent steps only after the preceding step succeeds.*preserving its original cause and meaningful domain errors/,
    );
    assert.match(
      packedServer,
      /operation and failed-step context.*without replacing the cause with a generic error/,
    );
    assert.match(
      packedServer,
      /single responsibility is not a separate database transaction.*transaction\/rollback integrity/,
    );
    assert.doesNotMatch(packedServer, /index\.ts|__tests__\/|__utils__\//);
    assert.doesNotMatch(root, /failed-step context|load order context/);
    assert.match(
      await readFile(join(target, ".ground-rules/client.md"), "utf8"),
      /every page directory has its own `layout\.tsx` alongside `page\.tsx`/,
    );
    const packedClient = await readFile(join(target, ".ground-rules/client.md"), "utf8");
    assert.doesNotMatch(packedClient, /failed-step context|load order context/);
    assert.match(
      packedClient,
      /NEVER pass state or actions\/callbacks through page-specific component props.*provider-owned or component-local/,
    );
    assert.match(
      packedClient,
      /only exception for value-bearing component props is a genuinely reusable, decoupled component with explicit public props/,
    );
    assert.match(
      packedClient,
      /forwarding through it into a page-specific component still violates this rule/,
    );
    assert.match(packedClient, /each layout in its own standalone file, separate from `page\.tsx`/);
    assert.match(
      packedClient,
      /automatic route `layout\.tsx` owns its route shell and wraps `children` in the page-scoped client context provider once.*does not add the visual container/,
    );
    assert.match(
      packedClient,
      /Next automatically renders the page as those children; do not import or invoke the route layout in the page/,
    );
    assert.match(packedClient, /required root layout.*Keep layout and page server components/);
    assert.match(
      await readFile(join(target, ".ground-rules/client.md"), "utf8"),
      /__hooks__\/useOrders\.ts/,
    );
    assert.match(root, /For JS\/TS projects.*owner's `__tests__\/`/);
    assert.match(root, /In Go, tests normally sit beside implementation as `\*_test\.go`/);
    assert.match(
      await readFile(join(target, ".ground-rules/client.md"), "utf8"),
      /__hooks__\/__tests__\/useOrders\.test\.ts.*orders\/__tests__\/orders\.test\.tsx/,
    );
    assert.match(
      packedClient,
      /`page\.tsx` explicitly wrap focused visual children.*`orders\/__components__\/OrdersLayout\.tsx` around five separate child lines.*not a fragment/,
    );
    assert.match(
      packedClient,
      /visual layout owns the outer styled container and arrangement.*page owns ordered composition/,
    );
    assert.match(
      packedClient,
      /Do not put a raw outer styled container in the page.*import\/invoke Next's automatic route layout as the visual wrapper/,
    );
    assert.doesNotMatch(packedClient, /five separate child lines in a fragment/);
    assert.doesNotMatch(packedClient, /page owns (only )?(visual )?(layout|arrangement)/i);
    assert.match(
      packedClient,
      /orders\/__components__\/OrderSummary\.tsx.*orders\/__components__\/EditOrderDialog\.tsx/,
    );
    assert.match(packedClient, /__components__\/__tests__\/.*__components__\/__utils__\//);
    assert.doesNotMatch(packedClient, /ordinary `components\/`|not `__components__\/`/);
    assert.doesNotMatch(root, /orders\/__components__\/OrderSummary\.tsx/);
    assert.doesNotMatch(
      await readFile(join(target, ".ground-rules/server.md"), "utf8"),
      /orders\/__components__\/OrderSummary\.tsx/,
    );
    assert.doesNotMatch(
      root,
      /packages\/orders|__hooks__\/useOrders\.ts|services\/createOrder\/createOrder\.ts|__hooks__\/__tests__\/useOrders\.test\.ts/,
    );
  }));
test("offline scoring rejects malformed paths and counts observable graph roles", () => {
  assert.equal(score("{", "frontend").valid, false);
  assert.equal(
    score(JSON.stringify({ files: [{ path: "../oops", role: "page", imports: [] }] }), "frontend")
      .valid,
    false,
  );
  const plan = {
    files: [
      { path: "orders/page.tsx", role: "page", imports: ["orders/provider.tsx"] },
      {
        path: "orders/provider.tsx",
        role: "provider",
        imports: ["orders/useOrder.ts", "orders/useCart.ts"],
        onOpenImports: ["orders/dialog.tsx"],
      },
      { path: "orders/useOrder.ts", role: "order hook", imports: [] },
      { path: "orders/useCart.ts", role: "cart hook", imports: [] },
      { path: "orders/dialog.tsx", role: "dialog", loading: "on-open", imports: [] },
    ],
  };
  assert.equal(score(JSON.stringify(plan), "frontend").passed, 6);
  const shared = {
    files: [
      {
        path: "features/invoice/format.ts",
        role: "invoice formatter",
        imports: ["../__utils__/currency.ts"],
      },
      { path: "features/invoice/__tests__/format.test.ts", role: "invoice test", imports: [] },
      {
        path: "features/receipt/format.ts",
        role: "receipt formatter",
        imports: ["../__utils__/currency.ts"],
      },
      { path: "features/receipt/__tests__/format.test.ts", role: "receipt test", imports: [] },
      {
        path: "features/__utils__/currency.ts",
        role: "shared currency conversion helper",
        imports: [],
      },
    ],
  };
  assert.equal(score(JSON.stringify(shared), "shared").passed, 4);
  const colocated = structuredClone(shared);
  colocated.files[1].path = "features/invoice/format.test.ts";
  assert.equal(score(JSON.stringify(colocated), "shared").criteria.colocatedOwners, false);
  const misplaced = structuredClone(shared);
  misplaced.files[1].path = "features/__tests__/invoice.test.ts";
  assert.equal(score(JSON.stringify(misplaced), "shared").criteria.colocatedOwners, false);
  misplaced.files[1].path = "features/invoice/__tests__/format.test.ts";
  misplaced.files[4].path = "features/currency.ts";
  misplaced.files[0].imports = ["features/currency.ts"];
  misplaced.files[2].imports = ["features/currency.ts"];
  assert.equal(score(JSON.stringify(misplaced), "shared").criteria.nearestCommonOwner, false);
  misplaced.files[4].path = "features/invoice/__utils__/currency.ts";
  misplaced.files[0].imports = ["features/invoice/__utils__/currency.ts"];
  misplaced.files[2].imports = ["features/invoice/__utils__/currency.ts"];
  assert.equal(score(JSON.stringify(misplaced), "shared").criteria.nearestCommonOwner, false);
  shared.files[0].imports = ["../../../escape.ts"];
  assert.equal(score(JSON.stringify(shared), "shared").valid, false);
});
test("backend direction and cycles reject a superficially complete plan", () => {
  const files = [
    { path: "api/route.ts", role: "route auth validation", imports: ["server/service.ts"] },
    { path: "server/service.ts", role: "service business", imports: ["server/db.ts"] },
    { path: "server/db.ts", role: "db persistence", imports: [] },
    { path: "client/contract.ts", role: "client contract", imports: [] },
  ];
  const check = () => score(JSON.stringify({ files }), "backend");
  assert.equal(check().passed, 6);
  files.push({ path: "server/client.ts", role: "db connection", imports: [] });
  files[2].imports = ["server/client.ts"];
  assert.equal(check().passed, 6);
  files[2].imports = ["api/route.ts"];
  assert.equal(check().criteria.dependencyDirectionAndAcyclic, false);
  files[2].imports = [];
  files[0].imports.push("server/db.ts");
  assert.equal(check().criteria.dependencyDirectionAndAcyclic, false);
  files[0].imports.pop();
  files[3].imports = ["server/db.ts"];
  assert.equal(check().criteria.contractSeparate, false);
  files[3].imports = ["server/client.ts"];
  assert.equal(check().criteria.contractSeparate, false);
});
test("Go-shaped backend plan preserves direction without TypeScript layout", () => {
  const files = [
    { path: "cmd/api/main.go", role: "composition entry", imports: ["internal/orders/http.go"] },
    {
      path: "internal/orders/http.go",
      role: "route adapter auth validation",
      imports: ["internal/orders/create_order.go"],
    },
    {
      path: "internal/orders/create_order.go",
      role: "business operation",
      imports: ["internal/orders/repository.go"],
    },
    { path: "internal/orders/repository.go", role: "db persistence", imports: [] },
    { path: "internal/orders/orders.go", role: "client contract types", imports: [] },
    {
      path: "internal/orders/create_order_test.go",
      role: "test",
      imports: ["internal/orders/create_order.go"],
    },
  ];
  const check = () => score(JSON.stringify({ files }), "backend");
  assert.equal(check().passed, 6);
  files[3].imports = ["internal/orders/http.go"];
  assert.equal(check().criteria.dependencyDirectionAndAcyclic, false);
  files[3].imports = [];
  files[1].imports.push("internal/orders/repository.go");
  assert.equal(check().criteria.dependencyDirectionAndAcyclic, false);
});
test("frontend on-open must be page-owned and not a static import", () => {
  const files = [
    { path: "orders/page.tsx", role: "page", imports: ["orders/provider.tsx"] },
    {
      path: "orders/provider.tsx",
      role: "provider",
      imports: ["orders/useOrder.ts", "orders/useCart.ts"],
      onOpenImports: ["orders/dialog.tsx"],
    },
    { path: "orders/useOrder.ts", role: "order hook", imports: [] },
    { path: "orders/useCart.ts", role: "cart hook", imports: [] },
    { path: "orders/dialog.tsx", role: "dialog", loading: "on-open", imports: [] },
  ];
  const check = () => score(JSON.stringify({ files }), "frontend");
  assert.equal(check().passed, 6);
  files[1].onOpenImports = [];
  files[1].imports.push("orders/dialog.tsx");
  assert.equal(check().criteria.lazyOverlay, false);
  files[1].imports.pop();
  files[1].onOpenImports = ["elsewhere/dialog.tsx"];
  files[4].path = "elsewhere/dialog.tsx";
  assert.equal(check().criteria.overlayOwnedByPage, false);
});
test("frontend layout can own provider while page child owns on-open overlay", () => {
  const files = [
    { path: "orders/layout.tsx", role: "server layout", imports: ["orders/OrdersProvider.tsx"] },
    {
      path: "orders/page.tsx",
      role: "server page",
      imports: ["orders/components/OrderActions.tsx"],
    },
    {
      path: "orders/OrdersProvider.tsx",
      role: "client provider",
      imports: ["orders/__hooks__/useOrders.ts", "orders/__hooks__/useCart.ts"],
    },
    { path: "orders/__hooks__/useOrders.ts", role: "order hook", imports: [] },
    { path: "orders/__hooks__/useCart.ts", role: "cart hook", imports: [] },
    {
      path: "orders/components/OrderActions.tsx",
      role: "client actions",
      imports: [],
      onOpenImports: ["orders/components/EditOrderDialog.tsx"],
    },
    {
      path: "orders/components/EditOrderDialog.tsx",
      role: "dialog",
      imports: [],
      loading: "on-open",
    },
  ];
  const check = () => score(JSON.stringify({ files }), "frontend").criteria;
  assert.ok(
    Object.entries(check())
      .filter(([name]) => name !== "noPropDrilling")
      .every(([, value]) => value),
  );
  assert.equal(check().noPropDrilling, false); // Historical six-criterion fixture has no flow metadata.
  files[0].imports = [];
  assert.equal(check().provider, false); // Same-directory layout must connect to provider.
  files[0].imports = ["orders/OrdersProvider.tsx"];
  files[0].path = "other/layout.tsx";
  assert.equal(check().provider, false); // Unrelated layout does not wrap this page.
  files[0].path = "orders/layout.tsx";
  files[5].onOpenImports = [];
  files[5].imports = ["orders/components/EditOrderDialog.tsx"];
  assert.equal(check().lazyOverlay, false);
  files[5].imports = [];
  files[5].onOpenImports = ["other/EditOrderDialog.tsx"];
  files[6].path = "other/EditOrderDialog.tsx";
  assert.equal(check().overlayOwnedByPage, false);
});
test("fake subprocess history records both conditions and failures without overwriting", async () =>
  fixture(async (dir) => {
    const fake = async ({ prompt }) => ({
      raw: prompt.startsWith("Instructions")
        ? "{bad"
        : JSON.stringify({ files: [{ path: "x.ts", role: "test", imports: [] }] }),
    });
    const one = await run({ invokeModel: fake, outputDir: dir, selectedModels: ["fake/local"] });
    const two = await run({ invokeModel: fake, outputDir: dir, selectedModels: ["fake/local"] });
    assert.notEqual(one.path, two.path);
    const saved = JSON.parse(await readFile(one.path, "utf8"));
    assert.equal(saved.entries.length, 6);
    assert.equal(saved.kind, "offline-fixture");
    assert.equal(saved.fixtureVersion, 10);
    assert.equal(saved.rubricVersion, 12);
    const [frontend, backend, shared] = ["frontend", "backend", "shared"].map(
      (s) => saved.entries.find((e) => e.scenario === s && e.condition === "rules").prompt,
    );
    assert.match(frontend, /every page directory has its own `layout\.tsx` alongside `page\.tsx`/);
    assert.doesNotMatch(frontend, /routes → services\/business logic/);
    assert.match(backend, /transport adapters.*→ application\/business operations/);
    assert.doesNotMatch(backend, /every page directory has its own `layout\.tsx`/);
    assert.match(shared, /JS\/TS project using owner-local __tests__ and __utils__/);
    assert.doesNotMatch(
      shared,
      /every page directory has its own `layout\.tsx`|transport adapters.*→ application\/business operations/,
    );
    assert.equal(saved.summary["fake/local"].rules.valid, 0);
    assert.equal(saved.summary["fake/local"].rules.errors, 3);
    assert.equal(saved.summary["fake/local"].rules.total, 17);
    assert.equal(saved.summary["fake/local"].baseline.valid, 2); // Frontend now requires flow metadata.
    assert.equal(saved.summary["fake/local"].baseline.errors, 1);
    assert.ok(
      saved.entries
        .filter((e) => e.condition === "rules")
        .every(
          (e) =>
            e.prompt.includes("<!-- ground-rules:v1:start -->") &&
            e.prompt.includes("<!-- ground-rules:v1:end -->"),
        ),
    );
    assert.ok(
      saved.entries
        .filter((e) => e.condition === "baseline")
        .every((e) => !e.prompt.includes("ground-rules:v1:start")),
    );
    assert.ok(saved.entries.every((e) => e.promptHash && e.raw !== undefined && e.durationMs >= 0));
  }));
test("thrown invocation and missing executable remain failed attempted cases", async () =>
  fixture(async (dir) => {
    const failed = await invoke({
      model: "fake/local",
      prompt: "x",
      cwd: dir,
      command: join(dir, "missing-pi"),
    });
    assert.match(failed.error, /ENOENT/);
    const { history } = await run({
      invokeModel: async () => {
        throw Error("offline failure");
      },
      outputDir: dir,
      selectedModels: ["fake/local"],
    });
    for (const condition of ["baseline", "rules"]) {
      assert.deepEqual(history.summary["fake/local"][condition], {
        attempted: 3,
        valid: 0,
        errors: 3,
        violations: 0,
        compliant: 0,
        passed: 0,
        total: 17,
      });
    }
    assert.ok(
      history.entries.every((e) => e.result.error === "offline failure" && e.result.total > 0),
    );
  }));
