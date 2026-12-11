import os from 'node:os';
import path from 'node:path';

function validateToolName(toolName) {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(toolName)) {
    throw new Error(`Invalid tool name for a config path: ${toolName}`);
  }
}

export function getToolConfigDirectory(toolName, homeDirectory = os.homedir()) {
  validateToolName(toolName);
  return path.join(homeDirectory, '.config', toolName);
}

export function getToolConfigPath(toolName, filename = 'config.toml', homeDirectory = os.homedir()) {
  if (path.basename(filename) !== filename || filename === '.' || filename === '..') {
    throw new Error('Config filename must be a single path component.');
  }
  return path.join(getToolConfigDirectory(toolName, homeDirectory), filename);
}

export function resolveUserPath(value, homeDirectory = os.homedir()) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('A non-empty path is required.');
  }
  if (value === '~') return homeDirectory;
  if (value.startsWith(`~${path.sep}`) || value.startsWith('~/') || value.startsWith('~\\')) {
    return path.resolve(homeDirectory, value.slice(2));
  }
  return path.resolve(value);
}
