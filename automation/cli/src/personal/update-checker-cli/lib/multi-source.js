import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import TOML from '@iarna/toml';
import { loadTomlConfig } from '../../../core/config.js';
import { resolveUserPath } from '../../../core/paths.js';
import { isWingetAvailable, listWingetUpdates } from './winget.js';
import { installWindowsUpdates, listWindowsUpdates } from './windows-update.js';

const execFile = promisify(execFileCallback);
const SECURITY_PATTERN = /\bsecurity\b|\bcve-\d{4}-\d+\b/i;

function row(name, installed, available, source, id = name, updateCommand = '') {
  return {
    name,
    installed: installed || 'unknown',
    available: available || 'unknown',
    source,
    id,
    updateCommand,
    security: SECURITY_PATTERN.test(`${name} ${available}`),
  };
}

export function parseNpmOutdated(value) {
  const parsed = typeof value === 'string' ? JSON.parse(value || '{}') : value;
  return Object.entries(parsed).map(([name, item]) => row(
    name,
    item.current,
    item.latest,
    'npm -g',
    name,
    `npm update -g ${name}`,
  ));
}

export function parsePipOutdated(value) {
  const parsed = typeof value === 'string' ? JSON.parse(value || '[]') : value;
  if (!Array.isArray(parsed)) throw new Error('pip returned an unexpected JSON format.');
  return parsed.map((item) => row(
    item.name,
    item.version,
    item.latest_version,
    'pip',
    item.name,
    `python -m pip install --upgrade ${item.name}`,
  ));
}

export function parseChocoOutdated(value) {
  return value.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && line.includes('|'))
    .map((line) => {
      const [name, installed, available] = line.split('|');
      return row(name, installed, available, 'choco', name, `choco upgrade ${name} -y`);
    });
}

export function parseScoopOutdated(value) {
  const rows = [];
  for (const line of value.split(/\r?\n/)) {
    const match = line.trim().match(/^([^\s]+)\s+([^\s]+)\s+([^\s]+)(?:\s+.*)?$/);
    if (!match || /^(Name|---)/i.test(match[1])) continue;
    if (match[2] === match[3] || !/[0-9]/.test(match[3])) continue;
    rows.push(row(match[1], match[2], match[3], 'scoop', match[1], `scoop update ${match[1]}`));
  }
  return rows;
}

export function parseCargoOutdated(value) {
  const rows = [];
  for (const line of value.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Za-z0-9_-]+)\s+v?([0-9][^\s]*)\s+(?:->|v?)(?:\s*)v?([0-9][^\s]*)/);
    if (!match) continue;
    rows.push(row(match[1], match[2], match[3], 'cargo', match[1], `cargo install-update ${match[1]}`));
  }
  return rows;
}

async function run(command, args, options = {}) {
  const { stdout } = await execFile(command, args, {
    timeout: options.timeout ?? 120000,
    maxBuffer: options.maxBuffer ?? 8 * 1024 * 1024,
    windowsHide: true,
    shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(command),
  });
  return stdout;
}

async function capture(source, operation) {
  try {
    return { source, updates: await operation() };
  } catch (error) {
    return { source, updates: [], error: error.message };
  }
}

export async function scanRegistryApps(platform = process.platform) {
  if (platform !== 'win32') throw new Error('Registry inventory is available only on Windows.');
  const script = [
    "$ErrorActionPreference='Stop'",
    "$keys=@('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')",
    "$apps=foreach($key in $keys){Get-ItemProperty $key -ErrorAction SilentlyContinue | Where-Object {$_.DisplayName} | ForEach-Object {[PSCustomObject]@{name=$_.DisplayName;version=$_.DisplayVersion;publisher=$_.Publisher}}}",
    "$apps | Sort-Object name -Unique | ConvertTo-Json -Compress",
  ].join(';');
  const output = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 60000 });
  if (!output.trim()) return [];
  const parsed = JSON.parse(output.trim());
  return (Array.isArray(parsed) ? parsed : [parsed]).map((app) => ({
    name: String(app.name),
    version: String(app.version ?? 'unknown'),
    publisher: String(app.publisher ?? ''),
  }));
}

export async function collectUpdateSources(options = {}) {
  const platform = options.platform ?? process.platform;
  const sources = [];
  sources.push(await capture('winget', async () => {
    if (platform !== 'win32' || !(await isWingetAvailable())) throw new Error('winget is unavailable.');
    const updates = await listWingetUpdates();
    return updates.map((item) => row(
      item.name, item.version, item.available, 'winget', item.id,
      `winget upgrade --id ${item.id} --exact`,
    ));
  }));

  sources.push(await capture('Windows Update', async () => {
    if (platform !== 'win32') throw new Error('Windows Update is available only on Windows.');
    const result = await listWindowsUpdates();
    if (result.error) throw new Error(result.error);
    return (result.updates ?? []).map((item) => ({
      ...row(item.title, 'not installed', 'available', 'Windows Update', item.title, 'Windows Update UI'),
      security: SECURITY_PATTERN.test(`${item.title} ${item.description}`),
      description: item.description,
      rebootRequired: item.rebootRequired,
    }));
  }));

  sources.push(await capture('choco', async () => parseChocoOutdated(await run(
    'choco.exe', ['outdated', '--limit-output'],
  ))));
  sources.push(await capture('scoop', async () => {
    if (platform !== 'win32') throw new Error('Scoop source is available only on Windows.');
    return parseScoopOutdated(await run(
      'powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'scoop status'],
    ));
  }));
  sources.push(await capture('npm -g', async () => {
    try {
      return parseNpmOutdated(await run(platform === 'win32' ? 'npm.cmd' : 'npm', ['outdated', '-g', '--json']));
    } catch (error) {
      if (error.stdout) return parseNpmOutdated(error.stdout);
      throw error;
    }
  }));
  sources.push(await capture('pip', async () => parsePipOutdated(await run(
    process.platform === 'win32' ? 'py.exe' : 'python3',
    process.platform === 'win32' ? ['-m', 'pip', 'list', '--outdated', '--format=json'] : ['-m', 'pip', 'list', '--outdated', '--format=json'],
  ))));
  sources.push(await capture('cargo', async () => parseCargoOutdated(await run(
    platform === 'win32' ? 'cargo.exe' : 'cargo', ['install-update', '--list'],
  ))));

  const registry = await capture('Windows Registry', async () => scanRegistryApps(platform));
  sources.push(registry);
  return {
    sources,
    updates: sources.filter((source) => source.source !== 'Windows Registry').flatMap((source) => source.updates),
    installedApps: registry.updates ?? [],
  };
}

export function filterUpdates(updates, options = {}) {
  const ignored = (options.ignore ?? []).map((item) => item.toLowerCase());
  return updates.filter((item) => {
    const match = `${item.name} ${item.id}`.toLowerCase();
    if (ignored.some((ignoredName) => match.includes(ignoredName))) return false;
    if (options.securityOnly && !item.security) return false;
    return true;
  });
}

export async function loadUpdateConfig(configPath) {
  try {
    const { config } = await loadTomlConfig('updatecheck', (source) => TOML.parse(source), {
      path: configPath ? resolveUserPath(configPath) : undefined,
      optional: true,
      defaultValue: {},
    });
    if (config.github !== undefined && (config.github === null || typeof config.github !== 'object' || Array.isArray(config.github))) {
      throw new Error('The [github] section must map application names to owner/repository.');
    }
    return { github: config.github ?? {} };
  } catch (error) {
    if (error.code === 'ENOENT') return { github: {} };
    throw new Error(`Cannot load updatecheck config: ${error.message}`, { cause: error });
  }
}

function compareVersions(installed, available) {
  const parse = (version) => {
    const match = String(version).match(/^\s*v?(\d+(?:\.\d+){0,3})/i);
    return match ? match[1].split('.').map(Number) : null;
  };
  const left = parse(installed);
  const right = parse(available);
  if (!left || !right) return null;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) return b > a;
  }
  return false;
}

export async function compareGithubReleases(installedApps, mapping = {}, fetchImpl = globalThis.fetch) {
  const results = [];
  for (const app of installedApps) {
    const repository = mapping[app.name];
    if (!repository) continue;
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) {
      results.push({ ...app, error: `Invalid GitHub repository mapping: ${repository}` });
      continue;
    }
    try {
      const response = await fetchImpl(`https://api.github.com/repos/${repository}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'devhunt-updatecheck' },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`GitHub API returned HTTP ${response.status}.`);
      const release = await response.json();
      results.push({
        ...app,
        source: 'GitHub Releases',
        available: release.tag_name ?? release.name ?? 'unknown',
        url: release.html_url,
        updateAvailable: compareVersions(app.version, release.tag_name ?? release.name),
        security: SECURITY_PATTERN.test(`${release.name ?? ''} ${release.body ?? ''}`),
      });
    } catch (error) {
      results.push({ ...app, source: 'GitHub Releases', error: error.message });
    }
  }
  return results;
}

export function buildUpgradeCommand(update) {
  if (!/^[A-Za-z0-9@._/+:-]+$/.test(update.id)) {
    throw new Error(`Unsafe package identifier: ${update.id}`);
  }
  switch (update.source) {
    case 'winget':
      return { command: 'winget.exe', args: ['upgrade', '--id', update.id, '--exact', '--accept-source-agreements', '--accept-package-agreements'] };
    case 'choco':
      return { command: 'choco.exe', args: ['upgrade', update.id, '-y'] };
    case 'scoop':
      return {
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-Command', `scoop update '${update.id}'`],
      };
    case 'npm -g':
      return { command: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['update', '-g', update.id] };
    case 'pip':
      return { command: process.platform === 'win32' ? 'py.exe' : 'python3', args: ['-m', 'pip', 'install', '--upgrade', update.id] };
    case 'cargo':
      return { command: process.platform === 'win32' ? 'cargo.exe' : 'cargo', args: ['install-update', update.id] };
    default:
      throw new Error(`Updates from "${update.source}" cannot be upgraded by this CLI.`);
  }
}

export async function upgradeUpdates(updates, options = {}) {
  const selected = options.only
    ? updates.filter((item) => `${item.name} ${item.id}`.toLowerCase().includes(options.only.toLowerCase()))
    : updates;
  if (options.only && selected.length === 0) throw new Error(`No update matches "${options.only}".`);
  const results = [];
  const windowsUpdates = selected.filter((item) => item.source === 'Windows Update');
  if (windowsUpdates.length > 0) {
    if (options.only || options.securityOnly) {
      throw new Error('Windows Update cannot selectively install by app or security status; remove --only/--security-only.');
    }
    if (options.dryRun) {
      results.push({
        update: 'Windows Update',
        status: 'planned',
        command: 'Windows Update COM API',
        args: ['install all available Windows updates'],
      });
    } else {
      const result = await installWindowsUpdates();
      results.push({
        update: 'Windows Update',
        status: result.success ? 'done' : 'error',
        ...(result.error ? { error: result.error } : {}),
        ...(result.rebootRequired ? { rebootRequired: true } : {}),
      });
    }
  }
  for (const update of selected.filter((item) => item.source !== 'Windows Update')) {
    try {
      const built = buildUpgradeCommand(update);
      if (options.dryRun) {
        results.push({ update: update.name, status: 'planned', command: built.command, args: built.args });
      } else {
        await run(built.command, built.args, { timeout: 1800000, maxBuffer: 32 * 1024 * 1024 });
        results.push({ update: update.name, status: 'done' });
      }
    } catch (error) {
      results.push({ update: update.name, status: 'error', error: error.message });
    }
  }
  return results;
}
