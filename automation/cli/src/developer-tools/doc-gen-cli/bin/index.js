#!/usr/bin/env node

import fs from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertOutputIsSeparate, generateDocumentation, renderMarkdown } from '../lib/docs.js';

function printHelp() {
  console.log(`doc-gen - generate Markdown documentation from source code

Usage:
  doc-gen [source-path] [options]

Options:
  --out <path>  Output file (default: ./API.md)
  --json        Output the structured documentation result
  --dry-run     Analyze sources without writing a file
  --overwrite   Replace an existing output file
  -h, --help    Show this help

Supported input: Python (.py) and JavaScript (.js, .mjs, .cjs).
`);
}

function parseArguments(args) {
  const options = {
    sourcePath: process.cwd(),
    outputPath: path.resolve('API.md'),
    json: false,
    dryRun: false,
    overwrite: false,
  };
  let hasSource = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--overwrite') {
      options.overwrite = true;
    } else if (arg === '--out') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('--out requires a file path.');
      }
      options.outputPath = path.resolve(value);
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (hasSource) {
      throw new Error('Provide only one source file or directory.');
    } else {
      options.sourcePath = path.resolve(arg);
      hasSource = true;
    }
  }
  return options;
}

async function writeOutput(outputPath, content, overwrite) {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const temporary = `${outputPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
    if (overwrite) {
      await fs.rename(temporary, outputPath);
    } else {
      await fs.copyFile(temporary, outputPath, fsConstants.COPYFILE_EXCL);
    }
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`doc-gen: ${error.message}`);
    return 2;
  }
  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    await assertOutputIsSeparate(options.outputPath, options.sourcePath);
    const result = await generateDocumentation(options.sourcePath);
    const output = options.json
      ? JSON.stringify(result, null, 2)
      : renderMarkdown(result);
    if (options.dryRun) {
      console.log(JSON.stringify({
        dryRun: true,
        sourcePath: options.sourcePath,
        outputPath: options.outputPath,
        fileCount: result.files.length,
        symbolCount: result.files.reduce((count, file) => count + file.symbols.length, 0),
        format: options.json ? 'json' : 'markdown',
      }, null, 2));
      return 0;
    }

    await writeOutput(options.outputPath, output, options.overwrite);
    console.log(`Documentation generated: ${options.outputPath}`);
    return 0;
  } catch (error) {
    console.error(`doc-gen: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = await main();
}
