import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import {
  convertOfficeToPdf,
  compressPdf,
  imagesToPdf,
  mergePdfs,
  parsePageSelection,
  pdfToImages,
  protectPdf,
  runOcr,
  splitPdf,
  updatePdfMetadata,
} from '../lib/advanced.js';

const cliPath = path.resolve('bin/index.js');

async function temporaryDirectory(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-converter-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

async function createPdf(filePath, pages = 1, title) {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) pdf.addPage();
  if (title) pdf.setTitle(title);
  await fs.writeFile(filePath, await pdf.save());
}

test('parsePageSelection validates ranges and rejects duplicate pages', () => {
  assert.deepEqual(parsePageSelection('1-3,5', 5), [0, 1, 2, 4]);
  assert.throws(() => parsePageSelection('1,1', 2), /selected more than once/);
  assert.throws(() => parsePageSelection('2-1', 2), /outside/);
});

test('merge and split create valid PDFs and dry-run does not write output', async (t) => {
  const directory = await temporaryDirectory(t);
  const first = path.join(directory, 'first.pdf');
  const second = path.join(directory, 'second.pdf');
  const merged = path.join(directory, 'merged.pdf');
  const selected = path.join(directory, 'selected.pdf');
  const planned = path.join(directory, 'planned.pdf');
  await createPdf(first, 2);
  await createPdf(second, 1);

  const dryRun = await mergePdfs([first, second], planned, { dryRun: true });
  assert.equal(dryRun.status, 'planned');
  await assert.rejects(fs.access(planned));

  const merge = await mergePdfs([first, second], merged);
  assert.equal(merge.pages, 3);
  const split = await splitPdf(merged, selected, '1,3');
  assert.deepEqual(split.pages, [1, 3]);
  const output = await PDFDocument.load(await fs.readFile(selected));
  assert.equal(output.getPageCount(), 2);
});

test('metadata stripping removes PDF info metadata while allowing a replacement title', async (t) => {
  const directory = await temporaryDirectory(t);
  const input = path.join(directory, 'source.pdf');
  const output = path.join(directory, 'clean.pdf');
  await createPdf(input, 1, 'Sensitive title');

  await updatePdfMetadata(input, output, { stripMetadata: true, title: 'Public title' });
  const result = await PDFDocument.load(await fs.readFile(output));
  assert.equal(result.getTitle(), 'Public title');
  assert.equal(result.getAuthor(), undefined);
});

test('image conversion creates a PDF from an image', async (t) => {
  const directory = await temporaryDirectory(t);
  const image = path.join(directory, 'image.webp');
  const output = path.join(directory, 'image.pdf');
  await sharp({ create: { width: 8, height: 6, channels: 3, background: '#4488cc' } })
    .webp()
    .toFile(image);

  const result = await imagesToPdf([image], output, 72);
  assert.equal(result.pages, 1);
  const pdf = await PDFDocument.load(await fs.readFile(output));
  assert.equal(pdf.getPageCount(), 1);
});

test('Office conversion dry-run validates and plans output without LibreOffice', async (t) => {
  const directory = await temporaryDirectory(t);
  const input = path.join(directory, 'report.docx');
  const output = path.join(directory, 'converted.pdf');
  await fs.writeFile(input, 'not a real Office document');

  const result = await convertOfficeToPdf(input, output, { dryRun: true });
  assert.equal(result.status, 'planned');
  assert.equal(result.output, output);
  await assert.rejects(fs.access(output));
});

test('external PDF operations provide tool-free dry-run plans', async (t) => {
  const directory = await temporaryDirectory(t);
  const input = path.join(directory, 'source.pdf');
  await createPdf(input);
  assert.equal((await compressPdf(input, path.join(directory, 'small.pdf'), 'strong', { dryRun: true })).status, 'planned');
  assert.equal((await runOcr(input, path.join(directory, 'ocr.pdf'), 'eng', { dryRun: true })).status, 'planned');
  assert.equal((await pdfToImages(input, path.join(directory, 'pages'), 144, { dryRun: true })).status, 'planned');
});

test('password operation dry-run needs no password and CLI exposes help and JSON preview', async (t) => {
  const directory = await temporaryDirectory(t);
  const input = path.join(directory, 'source.pdf');
  const output = path.join(directory, 'encrypted.pdf');
  const planned = path.join(directory, 'planned.pdf');
  await createPdf(input);

  const result = await protectPdf(input, output, 'encrypt', undefined, { dryRun: true });
  assert.equal(result.status, 'planned');

  const help = spawnSync(process.execPath, [cliPath, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--dry-run/);

  const preview = execFileSync(process.execPath, [
    cliPath, 'merge', input, input, '--output', planned, '--dry-run', '--json',
  ], { encoding: 'utf8' });
  assert.equal(JSON.parse(preview).status, 'planned');
  await assert.rejects(fs.access(planned));

  const usageError = spawnSync(process.execPath, [cliPath, 'merge', input], { encoding: 'utf8' });
  assert.equal(usageError.status, 2);
});

test('legacy convert entry point retains output, type, and page-size options', async (t) => {
  const directory = await temporaryDirectory(t);
  const input = path.join(directory, 'notes.txt');
  const output = path.join(directory, 'notes.pdf');
  const previewOutput = path.join(directory, 'preview.pdf');
  await fs.writeFile(input, 'A backwards-compatible conversion test.');

  const preview = execFileSync(process.execPath, [
    cliPath, 'convert', input, '--type', 'text', '--page-size', 'A4',
    '--output', previewOutput, '--dry-run', '--json',
  ], { encoding: 'utf8' });
  assert.equal(JSON.parse(preview).status, 'planned');
  await assert.rejects(fs.access(previewOutput));

  const converted = execFileSync(process.execPath, [
    cliPath, 'convert', input, '--type', 'text', '--page-size', 'A4', '--output', output, '--json',
  ], { encoding: 'utf8' });
  assert.equal(JSON.parse(converted).status, 'done');
  const pdf = await PDFDocument.load(await fs.readFile(output));
  assert.equal(pdf.getPageCount(), 1);
});

test('batch CLI JSON dry-run reports conversions without creating PDFs', async (t) => {
  const directory = await temporaryDirectory(t);
  await fs.writeFile(path.join(directory, 'batch.txt'), 'batch input');
  const output = execFileSync(process.execPath, [
    cliPath, 'batch', directory, '--dry-run', '--json',
  ], { encoding: 'utf8' });
  const result = JSON.parse(output);
  assert.equal(result.results[0].status, 'planned');
  await assert.rejects(fs.access(path.join(directory, 'batch.pdf')));
});

test('text and create commands preview writes without creating output files', async (t) => {
  const directory = await temporaryDirectory(t);
  const textOutput = path.join(directory, 'text.pdf');
  const createOutput = path.join(directory, 'create.pdf');

  const textResult = execFileSync(process.execPath, [
    cliPath, 'text', 'A', 'sample', 'document', '--output', textOutput, '--dry-run', '--json',
  ], { encoding: 'utf8' });
  const createResult = execFileSync(process.execPath, [
    cliPath, 'create', 'Sample', 'Report', '--output', createOutput, '--dry-run', '--json',
  ], { encoding: 'utf8' });
  assert.equal(JSON.parse(textResult).status, 'planned');
  assert.equal(JSON.parse(createResult).status, 'planned');
  await assert.rejects(fs.access(textOutput));
  await assert.rejects(fs.access(createOutput));
});
