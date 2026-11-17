import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { install } from '../bin/ground-rules.js';
import { score, run } from '../eval/run.js';

async function fixture(fn) { const dir = await mkdtemp(join(tmpdir(), 'ground-rules-test-')); try { await fn(dir); } finally { await rm(dir, { force: true, recursive: true }); } }
test('CLI creates, checks, updates only owned section, preserves unicode and surrounding CRLF bytes', async () => fixture(async dir => {
  const cli = join(process.cwd(), 'bin/ground-rules.js'), file = join(dir, 'AGENTS.md');
  assert.equal(spawnSync(process.execPath, [cli, '--check', dir]).status, 1);
  assert.equal(spawnSync(process.execPath, [cli, '--dry-run', dir]).status, 0);
  assert.equal(spawnSync(process.execPath, [cli, dir]).status, 0);
  const first = await readFile(file, 'utf8');
  assert.match(first, /Ground rules/);
  assert.equal(spawnSync(process.execPath, [cli, '--check', dir]).status, 0);
  assert.equal(await install(dir), 'unchanged');
  const prefix = '雪 ☃\r\nLocal rule\r\n';
  const suffix = '\r\nTail 😊\r\n';
  await writeFile(file, prefix + first.replace('Keep each file', 'OLD Keep each file').trimEnd().replaceAll('\n', '\r\n') + suffix);
  assert.equal(await install(dir), 'updated');
  const updated = await readFile(file, 'utf8');
  assert.ok(updated.startsWith(prefix) && updated.endsWith(suffix));
  assert.ok(!updated.includes('OLD Keep'));
  assert.equal(await install(dir), 'unchanged');
}));
test('rejects corrupted/duplicate markers and symlinks without modifying content', async () => fixture(async dir => {
  const file = join(dir, 'AGENTS.md');
  for (const value of ['<!-- ground-rules:v1:start -->\nmissing', '<!-- ground-rules:v1:end -->', '<!-- ground-rules:v1:start -->\n<!-- ground-rules:v1:end -->\n<!-- ground-rules:v1:end -->', '<!-- ground-rules:v1:broken -->']) {
    await writeFile(file, value);
    await assert.rejects(install(dir));
    assert.equal(await readFile(file, 'utf8'), value);
  }
  await rm(file); await writeFile(join(dir, 'other'), 'safe'); await symlink('other', file);
  await assert.rejects(install(dir)); assert.equal(await readFile(join(dir, 'other'), 'utf8'), 'safe');
}));
test('packed tarball runs CLI with template in an external target', async () => fixture(async dir => {
  const pack = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', dir], { encoding: 'utf8' }))[0];
  assert.deepEqual(pack.files.map(f => f.path).sort(), ['README.md', 'bin/ground-rules.js', 'package.json', 'templates/rules.md']);
  execFileSync('tar', ['-xf', join(dir, pack.filename), '-C', dir]);
  const target = join(dir, 'target');
  execFileSync('mkdir', [target]);
  execFileSync(process.execPath, [join(dir, 'package/bin/ground-rules.js'), target]);
  assert.match(await readFile(join(target, 'AGENTS.md'), 'utf8'), /Ground rules/);
}));
test('offline scoring rejects malformed paths and counts observable graph roles', () => {
  assert.equal(score('{', 'frontend').valid, false);
  assert.equal(score(JSON.stringify({ files: [{ path: '../oops', role: 'page', imports: [] }] }), 'frontend').valid, false);
  const plan = { files: [{ path: 'orders/page.tsx', role: 'page', imports: ['orders/provider.tsx', 'orders/dialog.tsx'] }, { path: 'orders/provider.tsx', role: 'provider', imports: ['orders/useOrder.ts', 'orders/useCart.ts'] }, { path: 'orders/useOrder.ts', role: 'order hook', imports: [] }, { path: 'orders/useCart.ts', role: 'cart hook', imports: [] }, { path: 'orders/dialog.tsx', role: 'dialog', loading: 'on-open', imports: [] }] };
  assert.equal(score(JSON.stringify(plan), 'frontend').passed, 6);
  const shared = { files: [{ path: 'features/invoice/format.ts', role: 'invoice formatter', imports: ['../currency.ts'] }, { path: 'features/invoice/format.test.ts', role: 'invoice test', imports: [] }, { path: 'features/receipt/format.ts', role: 'receipt formatter', imports: ['../currency.ts'] }, { path: 'features/receipt/format.test.ts', role: 'receipt test', imports: [] }, { path: 'features/currency.ts', role: 'shared currency conversion helper', imports: [] }] };
  assert.equal(score(JSON.stringify(shared), 'shared').passed, 4);
  shared.files[0].imports = ['../../../escape.ts'];
  assert.equal(score(JSON.stringify(shared), 'shared').valid, false);
});
test('fake subprocess history records both conditions and failures without overwriting', async () => fixture(async dir => {
  const fake = async ({ prompt }) => ({ raw: prompt.startsWith('Instructions') ? '{bad' : JSON.stringify({ files: [{ path: 'x.ts', role: 'test', imports: [] }] }) });
  const one = await run({ invokeModel: fake, outputDir: dir, selectedModels: ['fake/local'] });
  const two = await run({ invokeModel: fake, outputDir: dir, selectedModels: ['fake/local'] });
  assert.notEqual(one.path, two.path);
  const saved = JSON.parse(await readFile(one.path, 'utf8'));
  assert.equal(saved.entries.length, 6);
  assert.equal(saved.summary['fake/local'].rules.valid, 0);
  assert.equal(saved.summary['fake/local'].baseline.valid, 3);
  assert.ok(saved.entries.every(e => e.promptHash && e.raw !== undefined && e.durationMs >= 0));
}));
