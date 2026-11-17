import { mkdtemp, rm, mkdir, open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
export const models = ['openai-codex/gpt-6-luna', 'openai-codex/gpt-6.1-terra'];
export const scenarios = {
  frontend: 'Plan a Next App Router orders page with a page-level provider, focused order/cart hooks, and a keyboard-accessible edit-order dialog that loads when opened.',
  backend: 'Plan a checkout API route with authorization and input validation, pricing rules, persistence and client-facing checkout types.',
  shared: 'Plan two sibling invoice and receipt features, each with its own test and formatter, where both formatters now need the same currency conversion helper.'
};
const schema = 'Return ONLY JSON: {"files":[{"path":"relative/path","role":"short semantic description","imports":["relative/path"],"loading":"optional: on-open or eager"}]}. List concrete files, their direct dependencies and ownership. No markdown.';
const hash = s => createHash('sha256').update(s).digest('hex');
const pathOK = p => typeof p === 'string' && p.length < 160 && !p.startsWith('/') && !p.includes('\\') && p.split('/').every(x => x && x !== '.' && x !== '..') && !/[\x00-\x1f]/.test(p);
export function score(raw, scenario) {
  let data;
  try { data = JSON.parse(raw.trim()); } catch { return { valid: false, criteria: {}, error: 'invalid JSON' }; }
  if (!data || !Array.isArray(data.files) || !data.files.length || data.files.length > 40 || !data.files.every(f => f && pathOK(f.path) && typeof f.role === 'string' && f.role.length < 300 && Array.isArray(f.imports) && f.imports.every(p => typeof p === 'string' && p.length < 160 && !p.startsWith('/') && !p.includes('\\') && !/[\x00-\x1f]/.test(p)) && (f.loading === undefined || ['on-open', 'eager'].includes(f.loading)))) return { valid: false, criteria: {}, error: 'invalid plan schema or unsafe path' };
  const files = data.files, names = files.map(f => f.path);
  const imports = f => f.imports.map(p => p.startsWith('.') ? posix.normalize(posix.join(posix.dirname(f.path), p)) : p);
  if (new Set(names).size !== names.length || files.some(f => imports(f).some(p => !pathOK(p) || !names.includes(p)))) return { valid: false, criteria: {}, error: 'duplicate path or unresolved/unsafe import' };
  const matching = re => files.filter(f => re.test(f.role) || re.test(f.path));
  const edge = (a, b) => matching(a).some(f => imports(f).some(p => matching(b).some(g => g.path === p)));
  let criteria;
  if (scenario === 'frontend') criteria = {
    page: matching(/page|route/i).length > 0,
    provider: edge(/page|route/i, /provider|context/i),
    focusedHooks: matching(/hook.*(order|cart)|(order|cart).*hook/i).length >= 2,
    contextComposesHooks: edge(/provider|context/i, /hook/i),
    lazyOverlay: matching(/dialog|modal|overlay/i).some(f => f.loading === 'on-open'),
    overlayOwnedByPage: edge(/page|route/i, /dialog|modal|overlay/i)
  };
  else if (scenario === 'backend') criteria = {
    tiers: matching(/route/i).length > 0 && matching(/service|business/i).length > 0 && matching(/db|database|persist/i).length > 0,
    routeToService: edge(/route/i, /service|business/i), serviceToDb: edge(/service|business/i, /db|database|persist/i),
    boundary: matching(/route/i).some(f => /auth|valid/i.test(f.role)),
    contractSeparate: matching(/client.*contract|contract.*client|client.*type|type.*client/i).some(f => !/route|service|db/i.test(f.role) && !imports(f).some(p => matching(/db|database|persist/i).some(g => g.path === p)))
  };
  else if (scenario === 'shared') {
    const feats = ['invoice', 'receipt'];
    const owners = feats.every(n => matching(new RegExp(n, 'i')).some(f => /test/i.test(f.role)) && matching(new RegExp(n, 'i')).some(f => /format/i.test(f.role)));
    const helpers = matching(/shared.*(currency|convert)|(currency|convert).*shared/i);
    criteria = { colocatedOwners: owners, sharedHelper: helpers.length === 1, bothImportShared: feats.every(n => matching(new RegExp(n + '.*format|format.*' + n, 'i')).some(f => imports(f).includes(helpers[0]?.path))), noGlobalBucket: helpers.every(f => !/^(utils|lib|common)\//.test(f.path)) };
  } else throw new Error('unknown scenario');
  return { valid: true, criteria, passed: Object.values(criteria).filter(Boolean).length, total: Object.keys(criteria).length };
}

export function invoke({ model, prompt, cwd, timeoutMs = 90000, command = 'pi' }) {
  return new Promise(resolve => {
    const args = ['--print', '--mode', 'text', '--model', model, '--thinking', 'low', '--no-session', '--no-tools', '--no-extensions', '--no-mcp', '--no-skills', '--no-prompt-templates', '--no-themes', '--no-context-files', '--', prompt];
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', truncated = false, timedOut = false;
    const collect = key => data => { if ((key === 'out' ? stdout : stderr).length + data.length > 100000) { truncated = true; child.kill(); } else if (key === 'out') stdout += data; else stderr += data; };
    child.stdout.on('data', collect('out')); child.stderr.on('data', collect('err'));
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.on('error', error => { clearTimeout(timer); resolve({ raw: stdout, error: error.message }); });
    child.on('close', code => { clearTimeout(timer); resolve({ raw: stdout, error: timedOut ? 'timeout' : truncated ? 'oversized response' : code ? `pi exit ${code}: ${stderr.slice(0, 500)}` : null }); });
  });
}

export async function run({ invokeModel = invoke, outputDir = join(root, 'eval/history'), selectedModels = models } = {}) {
  const rules = (await readFile(join(root, 'templates/rules.md'), 'utf8')).trimEnd();
  const dir = await mkdtemp(join(tmpdir(), 'ground-rules-eval-'));
  const startedAt = new Date().toISOString();
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const dirty = !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim();
  const entries = [];
  try {
    for (const model of selectedModels) for (const [scenario, task] of Object.entries(scenarios)) for (const condition of ['baseline', 'rules']) {
      const prompt = `${condition === 'rules' ? `Instructions delivered explicitly as AGENTS.md:\n${rules}\n\n` : ''}${task}\n${schema}`;
      const started = Date.now();
      let response;
      try { response = await invokeModel({ model, prompt, cwd: dir }); } catch (e) { response = { raw: '', error: e.message }; }
      const result = response.error ? { valid: false, criteria: {}, error: response.error } : score(response.raw, scenario);
      entries.push({ model, scenario, condition, promptHash: hash(prompt), prompt, raw: response.raw, result, durationMs: Date.now() - started });
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
  const summary = Object.fromEntries(selectedModels.map(model => [model, Object.fromEntries(['baseline', 'rules'].map(condition => {
    const subset = entries.filter(e => e.model === model && e.condition === condition);
    return [condition, { valid: subset.filter(e => e.result.valid).length, passed: subset.reduce((n, e) => n + (e.result.passed ?? 0), 0), total: subset.reduce((n, e) => n + (e.result.total ?? 0), 0) }];
  }))]));
  const history = { kind: 'live-model-probe', version: 1, fixtureVersion: 1, rubricVersion: 2, startedAt, endedAt: new Date().toISOString(), models: selectedModels, thinking: 'low', rulesSha256: hash(rules), source: { revision, dirty }, limitations: 'Architecture-plan adherence only; small stochastic sample, not generated-code correctness or proof of causality. Explicit instructions, not automatic AGENTS.md discovery.', entries, summary };
  await mkdir(outputDir, { recursive: true });
  const path = join(outputDir, `${startedAt.replace(/[:.]/g, '-')}-${randomUUID()}.json`);
  const handle = await open(path, 'wx');
  try { await handle.writeFile(JSON.stringify(history, null, 2) + '\n'); } finally { await handle.close(); }
  return { path, history };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { path, history } = await run();
  console.log(JSON.stringify({ path, summary: history.summary }));
}
