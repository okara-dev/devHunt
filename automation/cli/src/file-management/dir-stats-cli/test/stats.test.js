import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { scanDirectory, renderTree } from '../lib/stats.js';

test('scanDirectory calculates recursive sizes and sorts largest entries', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dir-stats-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  await fs.mkdir(path.join(root, 'small'));
  await fs.mkdir(path.join(root, 'large'));
  await fs.writeFile(path.join(root, 'small', 'a.txt'), 'a');
  await fs.writeFile(path.join(root, 'large', 'b.txt'), '12345');
  await fs.writeFile(path.join(root, 'root.txt'), 'xy');

  const report = await scanDirectory(root);

  assert.deepEqual(report.summary, { files: 3, directories: 2, bytes: 8 });
  assert.equal(report.largestDirectories[0].path, path.join(root, 'large'));
  assert.equal(report.largestFiles[0].sizeBytes, 5);
  assert.equal(report.tree.sizeBytes, 8);
});

test('renderTree respects the maximum depth', () => {
  const tree = {
    name: 'root',
    sizeBytes: 3,
    children: [
      {
        name: 'nested',
        type: 'directory',
        sizeBytes: 3,
        children: [{ name: 'file.txt', type: 'file', sizeBytes: 3 }],
      },
    ],
  };

  const rendered = renderTree(tree, 1);
  assert.match(rendered, /nested\//);
  assert.match(rendered, /entries/);
  assert.doesNotMatch(rendered, /file\.txt/);
});

test('scanDirectory rejects a regular file as the input root', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dir-stats-file-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'input.txt');
  await fs.writeFile(file, 'data');

  await assert.rejects(scanDirectory(file), /Not a directory/);
});
