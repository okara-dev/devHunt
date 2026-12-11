import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);

const MANIFESTS = [
  { file: 'package.json', type: 'node' },
  { file: 'requirements.txt', type: 'python' },
  { file: 'pyproject.toml', type: 'python' },
  { file: 'Cargo.toml', type: 'rust' },
  { file: 'go.mod', type: 'go' },
  { file: 'pom.xml', type: 'java' },
  { file: 'composer.json', type: 'php' },
];

const IGNORED = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'target', 'dist', 'build', '.next']);

async function detectManifests(directory) {
  const found = [];
  for (const manifest of MANIFESTS) {
    const fullPath = path.join(directory, manifest.file);
    try {
      const stats = await fs.stat(fullPath);
      if (stats.isFile()) {
        found.push({ ...manifest, path: fullPath });
      }
    } catch {
      // ignore
    }
  }
  return found;
}

async function readManifestInfo(manifest) {
  try {
    const content = await fs.readFile(manifest.path, 'utf8');
    if (manifest.type === 'node') {
      const pkg = JSON.parse(content);
      const depCount = Object.keys(pkg.dependencies ?? {}).length
        + Object.keys(pkg.devDependencies ?? {}).length;
      return {
        name: pkg.name ?? path.basename(path.dirname(manifest.path)),
        version: pkg.version ?? 'unknown',
        dependencyCount: depCount,
      };
    }
    if (manifest.type === 'python' && manifest.file === 'requirements.txt') {
      const lines = content.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
      return {
        name: path.basename(path.dirname(manifest.path)),
        version: 'n/a',
        dependencyCount: lines.length,
      };
    }
    if (manifest.type === 'rust') {
      const nameMatch = content.match(/^name\s*=\s*"([^"]+)"/m);
      const versionMatch = content.match(/^version\s*=\s*"([^"]+)"/m);
      return {
        name: nameMatch?.[1] ?? path.basename(path.dirname(manifest.path)),
        version: versionMatch?.[1] ?? 'unknown',
        dependencyCount: (content.match(/^[a-z0-9_-]+\s*=/gm) ?? []).length,
      };
    }
    if (manifest.type === 'go') {
      const modMatch = content.match(/^module\s+(\S+)/m);
      const deps = content.match(/^\s+\S+\s+v\S+/gm) ?? [];
      return {
        name: modMatch?.[1] ?? path.basename(path.dirname(manifest.path)),
        version: 'n/a',
        dependencyCount: deps.length,
      };
    }
    return {
      name: path.basename(path.dirname(manifest.path)),
      version: 'unknown',
      dependencyCount: 0,
    };
  } catch {
    return {
      name: path.basename(path.dirname(manifest.path)),
      version: 'unreadable',
      dependencyCount: 0,
    };
  }
}

async function checkOutdated(directory) {
  try {
    const { stdout } = await execFile(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['outdated', '--json'],
      { cwd: directory, timeout: 60000, maxBuffer: 4 * 1024 * 1024, shell: process.platform === 'win32' },
    );
    return JSON.parse(stdout || '{}');
  } catch (error) {
    // npm outdated exits with 1 when outdated packages exist
    if (error.stdout) {
      try {
        return JSON.parse(error.stdout);
      } catch {
        return {};
      }
    }
    return {};
  }
}

async function scanDirectory(directory, depth, remaining, options, results) {
  const manifests = await detectManifests(directory);
  if (manifests.length > 0) {
    for (const manifest of manifests) {
      const info = await readManifestInfo(manifest);
      const project = {
        directory,
        type: manifest.type,
        manifestFile: manifest.file,
        ...info,
        outdated: null,
      };
      if (options.checkOutdated && manifest.type === 'node') {
        const outdated = await checkOutdated(directory);
        project.outdated = Object.entries(outdated).map(([name, item]) => ({
          name,
          current: item.current,
          wanted: item.wanted,
          latest: item.latest,
        }));
      }
      results.push(project);
    }
  }

  if (remaining <= 0) return;

  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || IGNORED.has(entry.name)) continue;
    await scanDirectory(path.join(directory, entry.name), depth + 1, remaining - 1, options, results);
  }
}

export async function scanRepositories(root, options = {}) {
  const results = [];
  await scanDirectory(root, 0, options.depth ?? Infinity, options, results);
  results.sort((a, b) => a.directory.localeCompare(b.directory));
  return {
    root,
    scannedAt: new Date().toISOString(),
    totalProjects: results.length,
    projects: results,
  };
}