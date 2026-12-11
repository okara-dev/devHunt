import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { generateStructure, parseStructure } from '../lib/generate.js';

test('rejects structure paths that escape the target directory', () => {
  const tempPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-structure-'));
  const basePath = path.join(tempPath, 'base');
  fs.mkdirSync(basePath);

  try {
    assert.throws(
      () => generateStructure(basePath, parseStructure('../escaped.txt')),
      /escapes target directory/
    );
    assert.equal(fs.existsSync(path.join(tempPath, 'escaped.txt')), false);
  } finally {
    fs.rmSync(tempPath, { recursive: true, force: true });
  }
});

test('rejects structure paths that traverse an existing symbolic link', (t) => {
  const basePath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-structure-'));
  const outsidePath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-structure-outside-'));
  const linkPath = path.join(basePath, 'linked');

  try {
    try {
      fs.symlinkSync(outsidePath, linkPath, 'junction');
    } catch (error) {
      if (['EPERM', 'EACCES', 'UNKNOWN'].includes(error.code)) {
        t.skip('Symbolic-link creation is not permitted');
        return;
      }
      throw error;
    }

    assert.throws(
      () => generateStructure(basePath, parseStructure('linked/created.txt')),
      /symbolic link/
    );
    assert.equal(fs.existsSync(path.join(outsidePath, 'created.txt')), false);
  } finally {
    fs.rmSync(basePath, { recursive: true, force: true });
    fs.rmSync(outsidePath, { recursive: true, force: true });
  }
});
