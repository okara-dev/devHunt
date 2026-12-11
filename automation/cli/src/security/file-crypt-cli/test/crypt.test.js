import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { decryptPath, encryptPath } from '../lib/crypt.js';

test('encrypts and decrypts a file without changing the original', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'file-crypt-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const input = path.join(root, 'sample.txt');
  const encrypted = `${input}.enc`;
  const decrypted = path.join(root, 'restored.txt');
  await fs.writeFile(input, 'private file contents');

  await encryptPath(input, encrypted, { passphrase: 'test passphrase', isDirectory: false });
  await decryptPath(encrypted, decrypted, { passphrase: 'test passphrase', isDirectory: false });

  assert.equal(await fs.readFile(input, 'utf8'), 'private file contents');
  assert.equal(await fs.readFile(decrypted, 'utf8'), 'private file contents');
  assert.notEqual(await fs.readFile(encrypted, 'utf8'), 'private file contents');
});

test('rejects a wrong passphrase and does not leave a partial destination', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'file-crypt-auth-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const input = path.join(root, 'sample.txt');
  const encrypted = `${input}.enc`;
  const output = path.join(root, 'restored.txt');
  await fs.writeFile(input, 'authenticated data');
  await encryptPath(input, encrypted, { passphrase: 'correct passphrase', isDirectory: false });

  await assert.rejects(
    decryptPath(encrypted, output, { passphrase: 'incorrect passphrase', isDirectory: false }),
  );
  await assert.rejects(fs.access(output), { code: 'ENOENT' });
});

test('directory dry-run lists encrypted file targets without creating them', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'file-crypt-dir-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const input = path.join(root, 'source');
  const output = path.join(root, 'encrypted');
  await fs.mkdir(input);
  await fs.writeFile(path.join(input, 'note.txt'), 'note');

  const results = await encryptPath(input, output, {
    dryRun: true,
    isDirectory: true,
    passphrase: undefined,
  });

  assert.equal(results[0].status, 'planned');
  assert.equal(results[0].output, path.join(output, 'note.txt.enc'));
  await assert.rejects(fs.access(output), { code: 'ENOENT' });
});

test('encrypts and restores all files in a directory while preserving relative paths', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'file-crypt-folder-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const input = path.join(root, 'source');
  const encrypted = path.join(root, 'encrypted');
  const restored = path.join(root, 'restored');
  await fs.mkdir(path.join(input, 'nested'), { recursive: true });
  await fs.writeFile(path.join(input, 'root.txt'), 'root data');
  await fs.writeFile(path.join(input, 'nested', 'child.txt'), 'child data');

  await encryptPath(input, encrypted, { passphrase: 'folder passphrase', isDirectory: true });
  await decryptPath(encrypted, restored, { passphrase: 'folder passphrase', isDirectory: true });

  assert.equal(await fs.readFile(path.join(restored, 'root.txt'), 'utf8'), 'root data');
  assert.equal(await fs.readFile(path.join(restored, 'nested', 'child.txt'), 'utf8'), 'child data');
});
