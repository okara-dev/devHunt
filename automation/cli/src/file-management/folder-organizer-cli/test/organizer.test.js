import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Organizer } from '../lib/organizer.js';

test('does not traverse symbolic-link directories outside the organizer root', async (t) => {
  const basePath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-organizer-'));
  const outsidePath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-organizer-outside-'));
  const outsideFile = path.join(outsidePath, 'private.txt');
  fs.writeFileSync(outsideFile, 'outside');

  try {
    try {
      fs.symlinkSync(outsidePath, path.join(basePath, 'linked'), 'junction');
    } catch (error) {
      if (['EPERM', 'EACCES', 'UNKNOWN'].includes(error.code)) {
        t.skip('Symbolic-link creation is not permitted');
        return;
      }
      throw error;
    }

    const files = await new Organizer(basePath).getFiles();
    assert.deepEqual(files, []);
  } finally {
    fs.rmSync(basePath, { recursive: true, force: true });
    fs.rmSync(outsidePath, { recursive: true, force: true });
  }
});
