import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { scrubFile } from '../lib/scrub.js';

test('dry-run reports a scrubbed image destination without writing a file', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'exif-scrub-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'photo.png');
  const output = path.join(root, 'photo.scrubbed.png');
  await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ff0000' } }).png().toFile(source);

  const result = await scrubFile(source, output, { dryRun: true });

  assert.equal(result.status, 'planned');
  await assert.rejects(fs.access(output), { code: 'ENOENT' });
});

test('scrubs standard PDF metadata and refuses to overwrite an existing destination', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'exif-scrub-pdf-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'source.pdf');
  const output = path.join(root, 'source.scrubbed.pdf');
  const document = await PDFDocument.create();
  document.addPage();
  document.setTitle('Private title');
  document.setAuthor('Private author');
  document.setCreator('Private creator');
  await fs.writeFile(source, await document.save());

  await scrubFile(source, output);
  const scrubbed = await PDFDocument.load(await fs.readFile(output));
  assert.equal(scrubbed.getTitle(), '');
  assert.equal(scrubbed.getAuthor(), '');
  assert.equal(scrubbed.getCreator(), '');
  await assert.rejects(scrubFile(source, output), /Output already exists/);
});
