import { randomUUID } from 'node:crypto';
import { execFile as execFileCallback, spawn } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { PDFDocument as PdfLibDocument, PDFName } from 'pdf-lib';
import sharp from 'sharp';
import { promisify } from 'node:util';
import { previewResult } from '../../../core/dry-run.js';
import os from 'node:os';

const execFile = promisify(execFileCallback);

function assertPdfPath(inputPath) {
  if (path.extname(inputPath).toLowerCase() !== '.pdf') {
    throw new Error(`Expected a PDF file: ${inputPath}`);
  }
}

async function assertInputFiles(inputPaths) {
  if (!Array.isArray(inputPaths) || inputPaths.length === 0) {
    throw new Error('Provide at least one input file.');
  }
  for (const input of inputPaths) {
    const stats = await fs.stat(input);
    if (!stats.isFile()) {
      throw new Error(`Not a regular file: ${input}`);
    }
  }
}

async function assertOutputFree(outputPath, overwrite) {
  if (overwrite) {
    return;
  }
  try {
    await fs.access(outputPath);
    throw new Error(`Output already exists: ${outputPath}`);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

async function writeBytes(outputPath, bytes, overwrite = false) {
  const resolved = path.resolve(outputPath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  const temporary = `${resolved}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, bytes, { flag: 'wx' });
    if (overwrite) {
      await fs.rename(temporary, resolved);
    } else {
      await fs.copyFile(temporary, resolved, fsConstants.COPYFILE_EXCL);
    }
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

async function commitExternalOutput(temporaryPath, outputPath, overwrite) {
  if (overwrite) {
    await fs.rename(temporaryPath, outputPath);
  } else {
    await fs.copyFile(temporaryPath, outputPath, fsConstants.COPYFILE_EXCL);
  }
}

function ensureDifferentPaths(inputs, outputPath) {
  const normalize = (value) => {
    const resolved = path.resolve(value);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  const target = normalize(outputPath);
  if (inputs.some((input) => normalize(input) === target)) {
    throw new Error('Output path must not be one of the input files.');
  }
}

export function parsePageSelection(value, pageCount) {
  if (!value || !Number.isInteger(pageCount) || pageCount < 1) {
    throw new Error('Provide a page selection and a valid PDF page count.');
  }
  const pages = [];
  for (const token of value.split(',')) {
    const match = token.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!match) {
      throw new Error(`Invalid page selection: ${token}`);
    }
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first < 1 || last < first || last > pageCount) {
      throw new Error(`Page range "${token}" is outside 1-${pageCount}.`);
    }
    for (let page = first; page <= last; page += 1) {
      if (pages.includes(page - 1)) {
        throw new Error(`Page ${page} is selected more than once.`);
      }
      pages.push(page - 1);
    }
  }
  return pages;
}

export async function mergePdfs(inputs, output, options = {}) {
  inputs.forEach(assertPdfPath);
  await assertInputFiles(inputs);
  ensureDifferentPaths(inputs, output);
  await assertOutputFree(output, options.overwrite);
  const preview = previewResult(options.dryRun, { inputs, output });
  if (preview) return preview;

  const merged = await PdfLibDocument.create();
  for (const input of inputs) {
    const source = await PdfLibDocument.load(await fs.readFile(input));
    const pages = await merged.copyPages(source, source.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }
  const bytes = await merged.save();
  await writeBytes(output, bytes, options.overwrite);
  return { status: 'done', inputs, output, pages: merged.getPageCount() };
}

export async function splitPdf(input, output, pageSpec, options = {}) {
  assertPdfPath(input);
  await assertInputFiles([input]);
  const source = await PdfLibDocument.load(await fs.readFile(input));
  const selectedPages = parsePageSelection(pageSpec, source.getPageCount());
  ensureDifferentPaths([input], output);
  await assertOutputFree(output, options.overwrite);
  if (options.dryRun) {
    return { status: 'planned', input, output, pages: selectedPages.map((page) => page + 1) };
  }

  const result = await PdfLibDocument.create();
  const pages = await result.copyPages(source, selectedPages);
  pages.forEach((page) => result.addPage(page));
  await writeBytes(output, await result.save(), options.overwrite);
  return { status: 'done', input, output, pages: selectedPages.map((page) => page + 1) };
}

export async function updatePdfMetadata(input, output, options = {}) {
  assertPdfPath(input);
  await assertInputFiles([input]);
  ensureDifferentPaths([input], output);
  await assertOutputFree(output, options.overwrite);
  if (options.dryRun) {
    return { status: 'planned', input, output, title: options.title, stripMetadata: Boolean(options.stripMetadata) };
  }

  const document = await PdfLibDocument.load(await fs.readFile(input));
  if (options.stripMetadata) {
    const info = document.getInfoDict();
    for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Producer', 'Creator', 'CreationDate', 'ModDate', 'Trapped']) {
      info.delete(PDFName.of(key));
    }
    document.catalog.delete(PDFName.of('Metadata'));
    document.catalog.delete(PDFName.of('PieceInfo'));
  }
  if (options.title !== undefined) {
    document.setTitle(options.title);
  }
  await writeBytes(output, await document.save(), options.overwrite);
  return { status: 'done', input, output, title: options.title, stripMetadata: Boolean(options.stripMetadata) };
}

export async function imagesToPdf(inputs, output, dpi = 150, options = {}) {
  if (!Number.isInteger(dpi) || dpi < 36 || dpi > 1200) {
    throw new Error('DPI must be an integer between 36 and 1200.');
  }
  await assertInputFiles(inputs);
  ensureDifferentPaths(inputs, output);
  await assertOutputFree(output, options.overwrite);
  const imageData = [];
  for (const input of inputs) {
    const bytes = await fs.readFile(input);
    const metadata = await sharp(bytes).metadata();
    if (!metadata.width || !metadata.height) {
      throw new Error(`Image dimensions are unavailable: ${input}`);
    }
    imageData.push({
      width: (metadata.width / dpi) * 72,
      height: (metadata.height / dpi) * 72,
      buffer: await sharp(bytes).png().toBuffer(),
    });
  }
  if (options.dryRun) {
    return { status: 'planned', inputs, output, dpi };
  }

  const chunks = [];
  const document = new PDFDocument({ autoFirstPage: false, margin: 0 });
  const buffer = new Promise((resolve, reject) => {
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });
  inputs.forEach((input, index) => {
    const image = imageData[index];
    const size = { width: image.width, height: image.height };
    document.addPage({ size: [size.width, size.height], margin: 0 });
    document.image(image.buffer, 0, 0, { width: size.width, height: size.height });
  });
  document.end();
  await writeBytes(output, await buffer, options.overwrite);
  return { status: 'done', inputs, output, dpi, pages: inputs.length };
}

function externalCandidates(tool) {
  if (tool === 'ghostscript') {
    return process.platform === 'win32'
      ? ['gswin64c.exe', 'gswin32c.exe', 'gs.exe']
      : ['gs'];
  }
  if (tool === 'libreoffice') {
    return process.platform === 'win32' ? ['soffice.exe', 'libreoffice.exe'] : ['soffice', 'libreoffice'];
  }
  return [`${tool}${process.platform === 'win32' ? '.exe' : ''}`];
}

async function executeExternal(tool, args, options = {}) {
  for (const command of externalCandidates(tool)) {
    try {
      return await execFile(command, args, {
        windowsHide: true,
        timeout: options.timeout ?? 300000,
        maxBuffer: 8 * 1024 * 1024,
      });
    } catch (error) {
      if (error.code === 'ENOENT') {
        continue;
      }
      throw new Error(`${command} failed: ${error.stderr?.trim() || error.message}`);
    }
  }
  throw new Error(`Required program not found: ${externalCandidates(tool).join(' or ')}`);
}

async function executeExternalWithInput(tool, input, options = {}) {
  for (const command of externalCandidates(tool)) {
    try {
      await new Promise((resolve, reject) => {
        const child = spawn(command, ['@-'], { windowsHide: true });
        const stdout = [];
        const stderr = [];
        let outputSize = 0;
        const timeout = setTimeout(() => {
          child.kill();
          reject(new Error(`${command} timed out.`));
        }, options.timeout ?? 300000);

        child.stdout.on('data', (chunk) => {
          outputSize += chunk.length;
          if (outputSize <= 8 * 1024 * 1024) stdout.push(chunk);
        });
        child.stderr.on('data', (chunk) => {
          outputSize += chunk.length;
          if (outputSize <= 8 * 1024 * 1024) stderr.push(chunk);
        });
        child.once('error', (error) => {
          clearTimeout(timeout);
          reject(error);
        });
        child.stdin.once('error', (error) => {
          clearTimeout(timeout);
          reject(error);
        });
        child.once('close', (code) => {
          clearTimeout(timeout);
          if (code === 0) {
            resolve(Buffer.concat(stdout).toString('utf8'));
          } else {
            reject(new Error(`${command} failed: ${Buffer.concat(stderr).toString('utf8').trim() || `exit code ${code}`}`));
          }
        });
        child.stdin.end(input);
      });
      return;
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
  }
  throw new Error(`Required program not found: ${externalCandidates(tool).join(' or ')}`);
}

export async function pdfToImages(input, outputDirectory, dpi = 150, options = {}) {
  assertPdfPath(input);
  await assertInputFiles([input]);
  if (!Number.isInteger(dpi) || dpi < 36 || dpi > 1200) {
    throw new Error('DPI must be an integer between 36 and 1200.');
  }
  if (!options.overwrite) {
    try {
      await fs.access(outputDirectory);
      throw new Error(`Output directory already exists: ${outputDirectory}`);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }
  if (options.dryRun) {
    return { status: 'planned', input, outputDirectory, dpi };
  }
  await fs.mkdir(outputDirectory, { recursive: true });
  const outputPattern = path.join(outputDirectory, 'page-%03d.png');
  await executeExternal('ghostscript', [
    '-dSAFER',
    '-dBATCH',
    '-dNOPAUSE',
    '-sDEVICE=png16m',
    `-r${dpi}`,
    `-sOutputFile=${outputPattern}`,
    input,
  ]);
  return { status: 'done', input, outputDirectory, dpi };
}

export async function runOcr(input, output, language, options = {}) {
  assertPdfPath(input);
  await assertInputFiles([input]);
  if (!/^[a-zA-Z0-9_+-]+$/.test(language)) {
    throw new Error('OCR language contains unsupported characters.');
  }
  ensureDifferentPaths([input], output);
  await assertOutputFree(output, options.overwrite);
  if (options.dryRun) {
    return { status: 'planned', input, output, language };
  }
  const resolvedOutput = path.resolve(output);
  await fs.mkdir(path.dirname(resolvedOutput), { recursive: true });
  const temporaryBase = path.join(
    path.dirname(resolvedOutput),
    `.${path.basename(resolvedOutput, '.pdf')}.${randomUUID()}`,
  );
  const generated = `${temporaryBase}.pdf`;
  try {
    await executeExternal('tesseract', [input, temporaryBase, '-l', language, 'pdf'], { timeout: 1800000 });
    await commitExternalOutput(generated, resolvedOutput, options.overwrite);
  } finally {
    await fs.rm(generated, { force: true });
  }
  return { status: 'done', input, output: resolvedOutput, language };
}

export async function compressPdf(input, output, level, options = {}) {
  assertPdfPath(input);
  await assertInputFiles([input]);
  if (!['normal', 'strong'].includes(level)) {
    throw new Error('Compression level must be normal or strong.');
  }
  ensureDifferentPaths([input], output);
  await assertOutputFree(output, options.overwrite);
  if (options.dryRun) {
    return { status: 'planned', input, output, level };
  }
  const setting = level === 'strong' ? '/screen' : '/ebook';
  const resolvedOutput = path.resolve(output);
  await fs.mkdir(path.dirname(resolvedOutput), { recursive: true });
  const temporaryOutput = path.join(
    path.dirname(resolvedOutput),
    `.${path.basename(resolvedOutput, '.pdf')}.${randomUUID()}.pdf`,
  );
  try {
    await executeExternal('ghostscript', [
      '-dSAFER',
      '-dBATCH',
      '-dNOPAUSE',
      '-sDEVICE=pdfwrite',
      '-dCompatibilityLevel=1.4',
      `-dPDFSETTINGS=${setting}`,
      '-dDetectDuplicateImages=true',
      '-dCompressFonts=true',
      `-sOutputFile=${temporaryOutput}`,
      input,
    ]);
    await commitExternalOutput(temporaryOutput, resolvedOutput, options.overwrite);
  } finally {
    await fs.rm(temporaryOutput, { force: true });
  }
  return { status: 'done', input, output: resolvedOutput, level };
}

export async function convertOfficeToPdf(input, outputPath, options = {}) {
  await assertInputFiles([input]);
  const extension = path.extname(input).toLowerCase();
  if (!['.doc', '.docx', '.odt', '.ppt', '.pptx', '.odp', '.xls', '.xlsx', '.ods'].includes(extension)) {
    throw new Error(`Unsupported Office document: ${extension}`);
  }
  const output = path.resolve(outputPath);
  assertPdfPath(output);
  await assertOutputFree(output, options.overwrite);
  if (options.dryRun) {
    return { status: 'planned', input, output };
  }
  const outputDirectory = path.dirname(output);
  await fs.mkdir(outputDirectory, { recursive: true });
  const temporaryDirectory = await fs.mkdtemp(path.join(outputDirectory, '.pdf-converter-'));
  const generated = path.join(temporaryDirectory, `${path.basename(input, extension)}.pdf`);
  const temporaryOutput = path.join(outputDirectory, `.${path.basename(output)}.${randomUUID()}.tmp`);
  try {
    await executeExternal('libreoffice', ['--headless', '--convert-to', 'pdf', '--outdir', temporaryDirectory, input]);
    await fs.copyFile(generated, temporaryOutput, fsConstants.COPYFILE_EXCL);
    if (options.overwrite) {
      await fs.rename(temporaryOutput, output);
    } else {
      await fs.copyFile(temporaryOutput, output, fsConstants.COPYFILE_EXCL);
    }
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    await fs.rm(temporaryOutput, { force: true });
  }
  return { status: 'done', input, output };
}

export async function protectPdf(input, output, action, password, options = {}) {
  assertPdfPath(input);
  await assertInputFiles([input]);
  if (!['encrypt', 'decrypt', 'remove-password'].includes(action)) {
    throw new Error(`Unsupported password action: ${action}`);
  }
  if (!password && !options.dryRun) {
    throw new Error('A PDF password is required.');
  }
  ensureDifferentPaths([input], output);
  await assertOutputFree(output, options.overwrite);
  if (options.dryRun) {
    return { status: 'planned', input, output, action };
  }

  if (/[\r\n]/.test(password)) {
    throw new Error('PDF passwords must not contain newline characters.');
  }
  await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
  const temporaryOutput = path.join(
    path.dirname(path.resolve(output)),
    `.${path.basename(output, '.pdf')}.${randomUUID()}.pdf`,
  );
  const qpdfArguments = action === 'encrypt'
    ? ['--encrypt', password, password, '256', '--', input, temporaryOutput]
    : [`--password=${password}`, '--decrypt', input, temporaryOutput];
  try {
    await executeExternalWithInput('qpdf', `${qpdfArguments.join('\n')}\n`);
    await commitExternalOutput(temporaryOutput, output, options.overwrite);
  } finally {
    await fs.rm(temporaryOutput, { force: true });
  }
  return { status: 'done', input, output, action };
}
