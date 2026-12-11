import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadTomlConfig, parseToml } from '../config.js';
import { planOrExecute, previewResult } from '../dry-run.js';
import { createLogger } from '../logging.js';
import { formatTable, stringifyJson } from '../output.js';
import { getToolConfigPath, resolveUserPath } from '../paths.js';

test('config paths are scoped and home-relative paths resolve consistently', () => {
  const home = path.join(os.tmpdir(), 'home-folder');
  assert.equal(getToolConfigPath('netinfo', 'config.toml', home), path.join(home, '.config', 'netinfo', 'config.toml'));
  assert.equal(resolveUserPath('~\\notes.txt', home), path.join(home, 'notes.txt'));
  assert.throws(() => getToolConfigPath('../outside'), /Invalid tool name/);
});

test('TOML loader accepts injected parsers and reports invalid or missing files', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'cli-core-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'config.toml');
  await fs.writeFile(file, '{"enabled":true}');
  const loaded = await loadTomlConfig('sample', JSON.parse, { path: file });
  assert.deepEqual(loaded.config, { enabled: true });
  assert.deepEqual(parseToml('{"x":1}', JSON.parse), { x: 1 });
  await assert.rejects(loadTomlConfig('sample', JSON.parse, { path: path.join(directory, 'missing.toml') }), /Cannot load config/);
  assert.deepEqual(
    (await loadTomlConfig('sample', JSON.parse, { path: path.join(directory, 'missing.toml'), optional: true })).config,
    {},
  );
});

test('dry-run helpers plan without executing side effects', async () => {
  let executed = false;
  const planned = await planOrExecute(
    { dryRun: true },
    async () => ({ output: 'preview.txt' }),
    async () => { executed = true; return { status: 'done' }; },
  );
  assert.deepEqual(planned, { status: 'planned', output: 'preview.txt' });
  assert.equal(executed, false);
  assert.deepEqual(previewResult(true, { input: 'a' }), { status: 'planned', input: 'a' });
});

test('logger levels and shared JSON/table output are deterministic', () => {
  const records = [];
  const sink = Object.fromEntries(['log', 'info', 'warn', 'error'].map((method) => [
    method,
    (...values) => records.push([method, ...values]),
  ]));
  const logger = createLogger('test', { level: 'warn', sink });
  logger.info('hidden');
  logger.warn('visible');
  assert.equal(records.length, 1);
  assert.deepEqual(JSON.parse(stringifyJson({ ok: true })), { ok: true });
  assert.match(formatTable(['Name', 'Value'], [['x', 1]]), /Name \| Value/);
});
