import fs from 'node:fs/promises';
import path from 'node:path';
import { constants as fsConstants } from 'node:fs';

const imageFormats = new Map([
  ['.avif', 'avif'],
  ['.gif', 'gif'],
  ['.jpeg', 'jpeg'],
  ['.jpg', 'jpeg'],
  ['.png', 'png'],
  ['.tif', 'tiff'],
  ['.tiff', 'tiff'],
  ['.webp', 'webp'],
]);

async function ensureOutputDoesNotExist(outputPath) {
  try {
    await fs.access(outputPath, fsConstants.F_OK);
    throw new Error(`Output already exists: ${outputPath}`);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

async function writeWithoutOverwrite(outputPath, writeTemporaryFile) {
  const directory = path.dirname(outputPath);
  await fs.mkdir(directory, { recursive: true });

  const temporaryPath = path.join(
    directory,
    `.${path.basename(outputPath)}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`,
  );

  try {
    await writeTemporaryFile(temporaryPath);
    await fs.copyFile(temporaryPath, outputPath, fsConstants.COPYFILE_EXCL);
  } finally {
    await fs.rm(temporaryPath, { force: true });
  }
}

async function scrubImage(inputPath, outputPath, format) {
  const sharp = (await import('sharp')).default;
  await writeWithoutOverwrite(outputPath, async (temporaryPath) => {
    await sharp(inputPath, { animated: true })
      .rotate()
      .toFormat(format)
      .toFile(temporaryPath);
  });
}

async function scrubPdf(inputPath, outputPath) {
  const { PDFDocument, PDFName } = await import('pdf-lib');
  const document = await PDFDocument.load(await fs.readFile(inputPath));

  document.setTitle('');
  document.setAuthor('');
  document.setSubject('');
  document.setKeywords([]);
  document.setProducer('');
  document.setCreator('');
  document.setCreationDate(new Date(0));
  document.setModificationDate(new Date(0));
  document.catalog.delete(PDFName.of('Metadata'));
  document.catalog.delete(PDFName.of('PieceInfo'));

  const bytes = await document.save();
  await writeWithoutOverwrite(outputPath, (temporaryPath) => fs.writeFile(temporaryPath, bytes));
}

export async function scrubFile(inputPath, outputPath, { dryRun = false } = {}) {
  const sourcePath = path.resolve(inputPath);
  const destinationPath = path.resolve(outputPath);
  if (sourcePath === destinationPath) {
    throw new Error('Source and output paths must be different.');
  }

  const sourceStats = await fs.stat(sourcePath);
  if (!sourceStats.isFile()) {
    throw new Error(`Not a regular file: ${sourcePath}`);
  }

  await ensureOutputDoesNotExist(destinationPath);
  const extension = path.extname(sourcePath).toLowerCase();

  if (extension === '.pdf') {
    if (!dryRun) {
      await scrubPdf(sourcePath, destinationPath);
    }
    return { input: sourcePath, output: destinationPath, type: 'pdf', status: dryRun ? 'planned' : 'scrubbed' };
  }

  const format = imageFormats.get(extension);
  if (!format) {
    throw new Error(`Unsupported file type: ${extension || '(no extension)'}`);
  }

  if (!dryRun) {
    await scrubImage(sourcePath, destinationPath, format);
  }

  return { input: sourcePath, output: destinationPath, type: 'image', status: dryRun ? 'planned' : 'scrubbed' };
}
