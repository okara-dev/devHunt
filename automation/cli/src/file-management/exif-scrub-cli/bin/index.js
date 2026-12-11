#!/usr/bin/env node

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { scrubFile } from '../lib/scrub.js';

let picocolors;
try {
  picocolors = (await import('picocolors')).default;
} catch {
  picocolors = { bold: (v) => v, cyan: (v) => v, green: (v) => v, red: (v) => v, yellow: (v) => v };
}

async function askMenuArguments() {
  const rl = readline.createInterface({ input, output });
  const abortController = new AbortController();
  const onSigint = () => abortController.abort();
  process.once('SIGINT', onSigint);

  try {
    console.log(picocolors.bold('\n--- exif-scrub ---'));
    
    // 1. Dateien abfragen
    const answer = (await rl.question(picocolors.cyan('Bild- oder PDF-Pfad(e), mehrere mit Komma getrennt: '), { signal: abortController.signal })).trim();
    if (!answer) {
      console.log(picocolors.yellow('\nAbgebrochen: Kein Dateipfad angegeben.'));
      return null;
    }

    // Aufteilen und trimmen
    const files = answer.split(',').map((file) => file.trim()).filter(Boolean);
    if (files.length === 0) {
      console.log(picocolors.yellow('\nAbgebrochen: Kein Dateipfad angegeben.'));
      return null;
    }

    // 2. Ausgabeverzeichnis abfragen
    const outputDirectory = (await rl.question(picocolors.cyan('Ausgabeverzeichnis (optional, Enter für daneben): '), { signal: abortController.signal })).trim();
    
    // 3. Dry-Run abfragen (NEU: Da das Tool das unterstützt)
    const dryRunAnswer = (await rl.question(picocolors.cyan('Nur simulieren (dry-run)? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    
    const args = [...files];
    if (outputDirectory) args.push('--out', outputDirectory);
    if (dryRunAnswer === 'j' || dryRunAnswer === 'y') args.push('--dry-run');

    return args;
  } catch (error) {
    if (error?.name === 'AbortError') {
      console.log(picocolors.yellow('\nAbgebrochen.'));
      return null;
    }
    throw error;
  } finally {
    process.removeListener('SIGINT', onSigint);
    rl.close();
    // FIX: Verhindert, dass der Node-Prozess hängen bleibt
    if (process.stdin.isTTY) process.stdin.pause();
  }
}

function printHelp() {
  console.log(`exif-scrub - remove image and PDF metadata

Usage:
  exif-scrub <file...> [options]

Options:
  --out <directory>  Write scrubbed copies to this directory
  --json             Output structured JSON
  --dry-run          Report output paths without writing files
  -h, --help         Show this help

Without --out, scrubbed copies are written next to each source with a
".scrubbed" suffix. Existing output files are never overwritten.
`);
}

function parseArguments(args) {
  const options = { files: [], outputDirectory: undefined, json: false, dryRun: false };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--out') {
      const directory = args[index + 1];
      if (!directory || directory.startsWith('--')) {
        throw new Error('--out requires a directory.');
      }
      options.outputDirectory = directory;
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.files.push(arg);
    }
  }

  if (!options.help && options.files.length === 0) {
    throw new Error('Provide at least one image or PDF file.');
  }

  return options;
}

export async function main(args = process.argv.slice(2)) {
  let options;

  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`exif-scrub: ${error.message}`);
    return 2;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  const results = [];
  for (const input of options.files) {
    const sourcePath = path.resolve(input);
    const outputPath = options.outputDirectory
      ? path.join(path.resolve(options.outputDirectory), `${path.parse(input).name}.scrubbed${path.extname(input)}`)
      : path.join(path.dirname(sourcePath), `${path.parse(sourcePath).name}.scrubbed${path.extname(sourcePath)}`);

    try {
      results.push(await scrubFile(sourcePath, outputPath, { dryRun: options.dryRun }));
    } catch (error) {
      results.push({ input: sourcePath, output: outputPath, status: 'error', error: error.message });
    }
  }

  if (options.json) {
    console.log(JSON.stringify({ dryRun: options.dryRun, results }, null, 2));
  } else {
    for (const result of results) {
      const prefix = result.status === 'error' ? 'ERROR' : options.dryRun ? 'DRY-RUN' : 'OK';
      console.log(`${prefix}: ${result.input} -> ${result.output}${result.error ? ` (${result.error})` : ''}`);
    }
  }

  return results.some((result) => result.status === 'error') ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) {
    process.exitCode = await main(args);
  }
}