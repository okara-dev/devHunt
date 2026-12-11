import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildUpgradeCommand,
  compareGithubReleases,
  filterUpdates,
  loadUpdateConfig,
  parseChocoOutdated,
  parseNpmOutdated,
  parsePipOutdated,
  parseScoopOutdated,
  upgradeUpdates,
} from '../lib/multi-source.js';

test('parses package manager update output into a consistent update shape', () => {
  assert.equal(parseNpmOutdated('{"alpha":{"current":"1.0","latest":"2.0"}}')[0].available, '2.0');
  assert.equal(parsePipOutdated('[{"name":"beta","version":"1","latest_version":"2"}]')[0].source, 'pip');
  assert.equal(parseChocoOutdated('gamma|1.0|2.0|false')[0].id, 'gamma');
  assert.equal(parseScoopOutdated('gamma 1.0 2.0').length, 1);
});

test('filters ignored and non-security entries and builds safe source-specific commands', () => {
  const updates = parseNpmOutdated(JSON.stringify({
    safe: { current: '1.0', latest: '2.0' },
    'security-tool': { current: '1.0', latest: 'CVE-2025-1234' },
  }));
  assert.deepEqual(filterUpdates(updates, { ignore: ['safe'], securityOnly: true }).map((item) => item.name), ['security-tool']);
  assert.deepEqual(buildUpgradeCommand(updates[0]), {
    command: 'npm.cmd',
    args: ['update', '-g', 'safe'],
  });
});

test('loads TOML GitHub mappings and identifies a newer release', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'updatecheck-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const configPath = path.join(directory, 'config.toml');
  await fs.writeFile(configPath, '[github]\n"Example App" = "example/app"\n');
  const config = await loadUpdateConfig(configPath);
  const results = await compareGithubReleases(
    [{ name: 'Example App', version: '1.2.0' }],
    config.github,
    async () => ({
      ok: true,
      json: async () => ({ tag_name: 'v1.3.0', html_url: 'https://github.com/example/app/releases/tag/v1.3.0' }),
    }),
  );
  assert.equal(results[0].updateAvailable, true);
  assert.equal(results[0].source, 'GitHub Releases');
});

test('Windows Update dry-run never installs and rejects unsupported selective installs', async () => {
  const updates = [{ name: 'Cumulative Update', id: 'Cumulative Update', source: 'Windows Update' }];
  const result = await upgradeUpdates(updates, { dryRun: true });
  assert.equal(result[0].status, 'planned');
  await assert.rejects(upgradeUpdates(updates, { dryRun: true, only: 'Cumulative' }), /cannot selectively install/);
});

test('CLI provides help without invoking update sources', () => {
  const cliPath = path.resolve('bin/index.js');
  const result = spawnSync(process.execPath, [cliPath, '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /--security-only/);
});
