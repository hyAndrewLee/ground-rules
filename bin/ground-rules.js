#!/usr/bin/env node
import { readFile, lstat, stat, mkdir, writeFile, rename, unlink, chmod } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const start = "<!-- ground-rules:v1:start -->";
const end = "<!-- ground-rules:v1:end -->";
const selections = ["both", "client", "server"];
const options = ["--check", "--dry-run", "--client-only", "--server-only"];
const templates = Object.fromEntries(
  await Promise.all(
    ["rules", "client", "server"].map(async (name) => [
      name,
      (
        await readFile(fileURLToPath(new URL(`../templates/${name}.md`, import.meta.url)), "utf8")
      ).trimEnd(),
    ]),
  ),
);
const sidecarGuidance = {
  client:
    "For UI, pages, routing, client context, hooks, or overlays, read `.ground-rules/client.md` when relevant.",
  server:
    "For APIs, auth, business logic, persistence, or contracts, read `.ground-rules/server.md` when relevant.",
};
const root = (selection) => {
  const guidance = ["client", "server"]
    .filter((name) => selection === "both" || selection === name)
    .map((name) => sidecarGuidance[name]);
  const closing =
    selection === "both"
      ? "For mixed work read both; for unrelated work neither detailed document is needed."
      : "For unrelated work the detailed document is not needed.";

  return templates.rules.replace(
    "{{ground-rules:sidecars}}",
    `- ${guidance.join(" ")} ${closing} These are ordinary Markdown references, not automatically loaded instructions.`,
  );
};
const block = (name, selection) =>
  `${start}\n${name === "rules" ? root(selection) : templates[name]}\n${end}`;

export function upsert(original, name = "rules", owned = false, selection = "both") {
  const starts = [...original.matchAll(/<!-- ground-rules:v1:start -->/g)];
  const ends = [...original.matchAll(/<!-- ground-rules:v1:end -->/g)];
  // Refuse fragments too: a damaged marker is not permission to append a second block.

  if (
    starts.length !== ends.length ||
    starts.length > 1 ||
    (original.includes("ground-rules:v1:") && (starts.length !== 1 || ends.length !== 1))
  ) {
    throw new Error("malformed or duplicate ground-rules markers");
  }

  if (!starts.length) {
    if (owned) {
      throw new Error("existing sidecar has no ground-rules markers");
    }

    return (
      original +
      (original && !original.endsWith("\n") ? "\n" : "") +
      (original ? "\n" : "") +
      block(name, selection) +
      "\n"
    );
  }

  const a = starts[0].index;
  const b = ends[0].index + end.length;

  if (
    a >= ends[0].index ||
    (a > 0 && original[a - 1] !== "\n") ||
    (b < original.length && original[b] !== "\n" && original[b] !== "\r")
  ) {
    throw new Error("malformed ground-rules markers");
  }

  return (
    original.slice(0, a) +
    block(name, selection).replaceAll("\n", original.slice(a, b).includes("\r\n") ? "\r\n" : "\n") +
    original.slice(b)
  );
}

export async function install(target, mode = "write", selection = "both") {
  if (!selections.includes(selection)) {
    throw new Error("invalid install selection");
  }

  const dir = resolve(target);

  if (!(await stat(dir)).isDirectory()) {
    throw new Error("target must be a directory");
  }

  const sideDir = join(dir, ".ground-rules");
  const prefix = await lstat(sideDir).catch((e) => {
    if (e.code === "ENOENT") {
      return null;
    }
    throw e;
  });

  if (prefix && !prefix.isDirectory()) {
    throw new Error(".ground-rules must be a real directory (no symlinks)");
  }
  // Preflight all targets before creating any directory or replacing any document.

  const names = ["client", "server"].filter((name) => selection === "both" || selection === name);
  const targets = await Promise.all(
    [
      ["rules", join(dir, "AGENTS.md")],
      ...names.map((name) => [name, join(sideDir, `${name}.md`)]),
    ].map(async ([name, path]) => {
      const metadata = await lstat(path).catch((e) => {
        if (e.code === "ENOENT") {
          return null;
        }
        throw e;
      });

      if (metadata && !metadata.isFile()) {
        throw new Error(`${path} must be a regular file (no symlinks)`);
      }

      const original = metadata ? await readFile(path, "utf8") : "";

      return {
        path,
        metadata,
        next: upsert(original, name, name !== "rules" && !!metadata, selection),
        original,
      };
    }),
  );
  const changed = targets.filter((t) => t.next !== t.original);

  if (!changed.length) {
    return "unchanged";
  }

  if (mode !== "write") {
    return "would-update";
  }

  if (!prefix) {
    await mkdir(sideDir);
  }
  // Sidecars first: failure cannot leave a newly referenced but missing document.
  for (const { path, metadata, next } of [
    ...targets.slice(1).filter((t) => t.next !== t.original),
    ...changed.filter((t) => t === targets[0]),
  ]) {
    if (path !== targets[0].path) {
      const currentDir = await lstat(sideDir);

      if (!currentDir.isDirectory() || (prefix && currentDir.ino !== prefix.ino)) {
        throw new Error(".ground-rules changed during install");
      }
    }

    const tmp = join(dirname(path), `.ground-rules-${randomUUID()}.tmp`);
    try {
      await writeFile(tmp, next, { flag: "wx", mode: metadata?.mode ?? 0o666 });
      if (metadata) {
        await chmod(tmp, metadata.mode);
      }

      const current = await lstat(path).catch((e) => {
        if (e.code === "ENOENT") {
          return null;
        }
        throw e;
      });

      if (
        Boolean(current) !== Boolean(metadata) ||
        (current &&
          (!current.isFile() ||
            current.ino !== metadata.ino ||
            current.size !== metadata.size ||
            current.mtimeMs !== metadata.mtimeMs))
      ) {
        throw new Error(`${path} changed during install`);
      }
      await rename(tmp, path);
    } catch (error) {
      await unlink(tmp).catch(() => {});
      throw error;
    }
  }

  return targets[0].metadata ? "updated" : "created";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const mode = args.includes("--check")
    ? "check"
    : args.includes("--dry-run")
      ? "dry-run"
      : "write";
  const selection = args.includes("--client-only")
    ? "client"
    : args.includes("--server-only")
      ? "server"
      : "both";
  const paths = args.filter((a) => !options.includes(a));

  if (
    (args.includes("--client-only") && args.includes("--server-only")) ||
    paths.length > 1 ||
    paths.some((a) => a.startsWith("-"))
  ) {
    console.error(
      "Usage: ground-rules [--client-only|--server-only] [--check|--dry-run] [directory]",
    );
    process.exitCode = 2;
  } else {
    try {
      const result = await install(paths[0] ?? process.cwd(), mode, selection);
      console.log(`AGENTS.md: ${result}`);
      if (mode === "check" && result !== "unchanged") {
        process.exitCode = 1;
      }
    } catch (error) {
      console.error(`ground-rules: ${error.message}`);
      process.exitCode = 2;
    }
  }
}
