#!/usr/bin/env node
import { readFile, lstat, stat, writeFile, rename, unlink, chmod } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const start = '<!-- ground-rules:v1:start -->';
const end = '<!-- ground-rules:v1:end -->';
const rules = (await readFile(fileURLToPath(new URL('../templates/rules.md', import.meta.url)), 'utf8')).trimEnd();
const block = `${start}\n${rules}\n${end}`;

export function upsert(original) {
  const starts = [...original.matchAll(/<!-- ground-rules:v1:start -->/g)];
  const ends = [...original.matchAll(/<!-- ground-rules:v1:end -->/g)];
  // Refuse fragments too: a damaged marker is not permission to append a second block.
  if (starts.length !== ends.length || starts.length > 1 || (original.includes('ground-rules:v1:') && (starts.length !== 1 || ends.length !== 1))) throw new Error('malformed or duplicate ground-rules markers');
  if (!starts.length) return original + (original && !original.endsWith('\n') ? '\n' : '') + (original ? '\n' : '') + block + '\n';
  const a = starts[0].index, b = ends[0].index + end.length;
  if (a >= ends[0].index || (a > 0 && original[a - 1] !== '\n') || (b < original.length && original[b] !== '\n' && original[b] !== '\r')) throw new Error('malformed ground-rules markers');
  return original.slice(0, a) + block.replaceAll('\n', original.slice(a, b).includes('\r\n') ? '\r\n' : '\n') + original.slice(b);
}

export async function install(target, mode = 'write') {
  const dir = resolve(target);
  if (!(await stat(dir)).isDirectory()) throw new Error('target must be a directory');
  const path = join(dir, 'AGENTS.md');
  let original = '', metadata;
  try {
    metadata = await lstat(path);
    if (!metadata.isFile()) throw new Error('AGENTS.md must be a regular file (no symlinks)');
    original = await readFile(path, 'utf8');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const next = upsert(original);
  if (next === original) return 'unchanged';
  if (mode !== 'write') return 'would-update';
  const tmp = join(dir, `.AGENTS.md.ground-rules-${randomUUID()}.tmp`);
  try {
    await writeFile(tmp, next, { flag: 'wx', mode: metadata?.mode ?? 0o666 });
    if (metadata) await chmod(tmp, metadata.mode);
    // Recheck before replacing to avoid following newly substituted links.
    const current = await lstat(path).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
    if (Boolean(current) !== Boolean(metadata) || (current && (!current.isFile() || current.ino !== metadata.ino || current.size !== metadata.size || current.mtimeMs !== metadata.mtimeMs))) throw new Error('AGENTS.md changed during install');
    await rename(tmp, path);
  } catch (error) { await unlink(tmp).catch(() => {}); throw error; }
  return metadata ? 'updated' : 'created';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const mode = args.includes('--check') ? 'check' : args.includes('--dry-run') ? 'dry-run' : 'write';
  const paths = args.filter(a => a !== '--check' && a !== '--dry-run');
  if (paths.length > 1 || paths.some(a => a.startsWith('-'))) { console.error('Usage: ground-rules [--check|--dry-run] [directory]'); process.exitCode = 2; }
  else try {
    const result = await install(paths[0] ?? process.cwd(), mode);
    console.log(`AGENTS.md: ${result}`);
    if (mode === 'check' && result !== 'unchanged') process.exitCode = 1;
  } catch (error) { console.error(`ground-rules: ${error.message}`); process.exitCode = 2; }
}
