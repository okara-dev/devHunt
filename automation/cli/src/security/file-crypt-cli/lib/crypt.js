import { createCipheriv, createDecipheriv, randomBytes, scrypt as scryptCallback, randomUUID } from 'node:crypto';
import { constants as fsConstants, createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const MAGIC = Buffer.from('DHCRPT01');
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const HEADER_LENGTH = MAGIC.length + SALT_LENGTH + IV_LENGTH;

async function deriveKey(passphrase, salt) {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('A non-empty passphrase is required.');
  }
  return scrypt(passphrase, salt, 32);
}

async function ensureDestinationIsFree(outputPath) {
  try {
    await fs.access(outputPath);
    throw new Error(`Output already exists: ${outputPath}`);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

async function createTemporaryPath(outputPath) {
  const directory = path.dirname(outputPath);
  await fs.mkdir(directory, { recursive: true });
  return path.join(directory, `.${path.basename(outputPath)}.${randomUUID()}.tmp`);
}

async function publishFile(temporaryPath, outputPath) {
  await fs.copyFile(temporaryPath, outputPath, fsConstants.COPYFILE_EXCL);
  await fs.rm(temporaryPath, { force: true });
}

async function encryptFile(inputPath, outputPath, passphrase) {
  const salt = randomBytes(SALT_LENGTH);
  const iv = randomBytes(IV_LENGTH);
  const key = await deriveKey(passphrase, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const header = Buffer.concat([MAGIC, salt, iv]);
  const temporaryPath = await createTemporaryPath(outputPath);

  try {
    await fs.writeFile(temporaryPath, header, { flag: 'wx' });
    await pipeline(
      createReadStream(inputPath),
      cipher,
      createWriteStream(temporaryPath, { flags: 'a' }),
    );
    await fs.appendFile(temporaryPath, cipher.getAuthTag());
    await publishFile(temporaryPath, outputPath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true });
    throw error;
  }
}

async function decryptFile(inputPath, outputPath, passphrase) {
  const fileHandle = await fs.open(inputPath, 'r');
  let fileSize;
  let header;
  let tag;
  try {
    fileSize = (await fileHandle.stat()).size;
    if (fileSize < HEADER_LENGTH + TAG_LENGTH) {
      throw new Error(`Invalid encrypted file (too short): ${inputPath}`);
    }
    header = Buffer.alloc(HEADER_LENGTH);
    tag = Buffer.alloc(TAG_LENGTH);
    await fileHandle.read(header, 0, HEADER_LENGTH, 0);
    await fileHandle.read(tag, 0, TAG_LENGTH, fileSize - TAG_LENGTH);
  } finally {
    await fileHandle.close();
  }

  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error(`Unrecognized encrypted file format: ${inputPath}`);
  }

  const salt = header.subarray(MAGIC.length, MAGIC.length + SALT_LENGTH);
  const iv = header.subarray(MAGIC.length + SALT_LENGTH);
  const key = await deriveKey(passphrase, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const temporaryPath = await createTemporaryPath(outputPath);
  const encryptedSize = fileSize - HEADER_LENGTH - TAG_LENGTH;

  try {
    await pipeline(
      encryptedSize === 0
        ? (async function* emptySource() {})()
        : createReadStream(inputPath, {
            start: HEADER_LENGTH,
            end: fileSize - TAG_LENGTH - 1,
          }),
      decipher,
      createWriteStream(temporaryPath, { flags: 'wx' }),
    );
    await publishFile(temporaryPath, outputPath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true });
    if (error.code === 'ERR_OSSL_EVP_BAD_DECRYPT') {
      throw new Error('Decryption failed: wrong passphrase or damaged file.');
    }
    throw error;
  }
}

async function collectFiles(directory) {
  const files = [];
  const skipped = [];

  async function visit(currentDirectory) {
    const entries = await fs.readdir(currentDirectory, { withFileTypes: true });
    for (const entry of entries) {
      const currentPath = path.join(currentDirectory, entry.name);
      if (entry.isSymbolicLink()) {
        skipped.push({ input: currentPath, output: '', status: 'skipped' });
      } else if (entry.isDirectory()) {
        await visit(currentPath);
      } else if (entry.isFile()) {
        files.push(currentPath);
      }
    }
  }

  await visit(directory);
  return { files, skipped };
}

function defaultOutput(inputPath, isDirectory, action) {
  if (isDirectory) {
    return `${inputPath}.${action === 'encrypt' ? 'encrypted' : 'decrypted'}`;
  }
  if (action === 'encrypt') {
    return `${inputPath}.enc`;
  }
  return inputPath.toLowerCase().endsWith('.enc')
    ? inputPath.slice(0, -4)
    : `${inputPath}.decrypted`;
}

async function processDirectory(input, output, action, options) {
  const { files, skipped } = await collectFiles(input);
  const results = [...skipped];
  if (action === 'decrypt') {
    for (const file of files) {
      if (!file.toLowerCase().endsWith('.enc')) {
        results.push({ input: file, output: '', status: 'skipped' });
      }
    }
  }

  const processable = action === 'decrypt'
    ? files.filter((file) => file.toLowerCase().endsWith('.enc'))
    : files;

  for (const source of processable) {
    const relativePath = path.relative(input, source);
    const relativeOutput = action === 'encrypt' ? `${relativePath}.enc` : relativePath.slice(0, -4);
    const destination = path.join(output, relativeOutput);
    try {
      await ensureDestinationIsFree(destination);
      if (!options.dryRun) {
        if (action === 'encrypt') {
          await encryptFile(source, destination, options.passphrase);
        } else {
          await decryptFile(source, destination, options.passphrase);
        }
      }
      results.push({ input: source, output: destination, status: options.dryRun ? 'planned' : 'done' });
    } catch (error) {
      results.push({ input: source, output: destination, status: 'error', error: error.message });
    }
  }

  return results;
}

async function processSingleFile(input, output, action, options) {
  await ensureDestinationIsFree(output);
  if (!options.dryRun) {
    if (action === 'encrypt') {
      await encryptFile(input, output, options.passphrase);
    } else {
      await decryptFile(input, output, options.passphrase);
    }
  }
  return [{ input, output, status: options.dryRun ? 'planned' : 'done' }];
}

async function runPath(input, output, action, options) {
  const stats = await fs.lstat(input);
  if (stats.isSymbolicLink()) {
    throw new Error(`Symbolic links are not supported: ${input}`);
  }

  if (stats.isDirectory()) {
    const resolvedOutput = path.resolve(output);
    if (resolvedOutput === path.resolve(input) || resolvedOutput.startsWith(`${path.resolve(input)}${path.sep}`)) {
      throw new Error('Output directory must not be inside the input directory.');
    }
    return processDirectory(input, resolvedOutput, action, options);
  }
  if (!stats.isFile()) {
    throw new Error(`Input is not a regular file or directory: ${input}`);
  }
  return processSingleFile(input, path.resolve(output), action, options);
}

export async function encryptPath(input, output, options) {
  return runPath(input, output ?? defaultOutput(input, options.isDirectory, 'encrypt'), 'encrypt', options);
}

export async function decryptPath(input, output, options) {
  return runPath(input, output ?? defaultOutput(input, options.isDirectory, 'decrypt'), 'decrypt', options);
}
