import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import test from 'node:test';
import { convertImage } from '../lib/converter.js';

const cliPath = fileURLToPath(new URL('../bin/index.js', import.meta.url));

test('resizes with contain and creates lossless PNG output', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'imgconvert-resize-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const input = path.join(directory, 'source.png');
  const output = path.join(directory, 'resized.png');
  await sharp({ create: { width: 100, height: 50, channels: 3, background: '#336699' } }).png().toFile(input);

  await convertImage(input, output, 'png', 90, {
    resize: { width: 20, height: 20 },
    fit: 'contain',
    lossless: true,
    stripMetadata: true,
  });

  const metadata = await sharp(output).metadata();
  assert.equal(metadata.width, 20);
  assert.equal(metadata.height, 20);
  assert.equal(metadata.format, 'png');
  assert.equal(metadata.exif, undefined);
});

test('dry-run reports a glob batch without creating output files', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'imgconvert-batch-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sourceDirectory = path.join(directory, 'source');
  const outputDirectory = path.join(directory, 'converted');
  fs.mkdirSync(sourceDirectory);
  await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ff0000' } })
    .png().toFile(path.join(sourceDirectory, 'one.png'));
  await sharp({ create: { width: 2, height: 2, channels: 3, background: '#00ff00' } })
    .png().toFile(path.join(sourceDirectory, 'two.png'));

  const result = spawnSync(process.execPath, [
    cliPath,
    path.join(sourceDirectory, '*.png'),
    '--to', 'jpg',
    '--out', outputDirectory,
    '--dry-run',
    '--report',
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /one\.png/);
  assert.match(result.stdout, /two\.png/);
  assert.equal(fs.existsSync(outputDirectory), false);
});
