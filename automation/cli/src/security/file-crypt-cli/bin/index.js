#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { decryptPath, encryptPath } from '../lib/crypt.js';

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
    console.log(picocolors.bold('\n--- file-crypt ---'));
    
    // 1. Aktion abfragen
    let action;
    while (!action) {
      const answer = (await rl.question(picocolors.cyan('Aktion (encrypt/decrypt): '), { signal: abortController.signal })).trim().toLowerCase();
      if (!answer) {
        console.log(picocolors.yellow('\nAbgebrochen: Keine Aktion angegeben.'));
        return null;
      }
      if (answer === 'encrypt' || answer === 'decrypt') {
        action = answer;
      } else {
        console.log(picocolors.red('Bitte "encrypt" oder "decrypt" eingeben.'));
      }
    }

    // 2. Pfad abfragen
    const filePath = (await rl.question(picocolors.cyan('Datei- oder Verzeichnis-Pfad: '), { signal: abortController.signal })).trim();
    if (!filePath) {
      console.log(picocolors.yellow('\nAbgebrochen: Kein Pfad angegeben.'));
      return null;
    }

    // 3. Ausgabepfad abfragen (optional)
    const outputPath = (await rl.question(picocolors.cyan('Ausgabepfad (optional, Enter für Standard): '), { signal: abortController.signal })).trim();

    // 4. Dry-Run abfragen
    const dryRunAnswer = (await rl.question(picocolors.cyan('Nur simulieren (dry-run)? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const dryRun = dryRunAnswer === 'j' || dryRunAnswer === 'y';

    // 5. JSON abfragen
    const jsonAnswer = (await rl.question(picocolors.cyan('Als JSON ausgeben? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const json = jsonAnswer === 'j' || jsonAnswer === 'y';

    // Argumente zusammenbauen
    const args = [action, filePath];
    if (outputPath) args.push('--out', outputPath);
    if (dryRun) args.push('--dry-run');
    if (json) args.push('--json');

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
  console.log(`file-crypt - encrypt or decrypt files and folders

Usage:
  file-crypt <encrypt|decrypt> <file-or-directory> [options]

Options:
  --out <path>       Output file/directory (defaults to a sibling copy)
  --password-stdin   Read the passphrase from standard input
  --dry-run          Show planned outputs without changing files
  --json             Output structured JSON
  -h, --help         Show this help

Interactive runs prompt for a passphrase without echoing it. Originals are
never removed or overwritten; encrypted files use the .enc extension.
`);
}

function parseArguments(args) {
  if (args[0] === '--help' || args[0] === '-h') {
    return { help: true };
  }

  const [action, input, ...rest] = args;
  const options = { action, input, dryRun: false, json: false, passwordStdin: false };

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--password-stdin') {
      options.passwordStdin = true;
    } else if (arg === '--out') {
      const output = rest[index + 1];
      if (!output || output.startsWith('--')) {
        throw new Error('--out requires a path.');
      }
      options.output = output;
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }

  if (!options.action || !['encrypt', 'decrypt'].includes(options.action)) {
    throw new Error('Choose the "encrypt" or "decrypt" action.');
  }
  if (!options.input) {
    throw new Error('Provide a file or directory path.');
  }
  return options;
}

async function readPassphraseFromStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  const passphrase = Buffer.concat(chunks).toString('utf8').replace(/[\r\n]+$/, '');
  if (!passphrase) {
    throw new Error('No passphrase received from standard input.');
  }
  return passphrase;
}

function promptPassphrase() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Use --password-stdin when standard input is not an interactive terminal.');
  }

  return new Promise((resolve, reject) => {
    const input = process.stdin;
    let passphrase = '';
    const finish = (error) => {
      input.removeListener('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) {
        reject(error);
      } else {
        resolve(passphrase);
      }
    };
    const enteredBytes = [];
    const onData = (chunk) => {
      for (const byte of chunk) {
        if (byte === 3) {
          finish(new Error('Passphrase entry cancelled.'));
          return;
        }
        if (byte === 13 || byte === 10) {
          passphrase = Buffer.from(enteredBytes).toString('utf8');
          finish();
          return;
        }
        if (byte === 8 || byte === 127) {
          enteredBytes.pop();
          while (enteredBytes.length > 0 && (enteredBytes[enteredBytes.length - 1] & 0xc0) === 0x80) {
            enteredBytes.pop();
          }
        } else {
          enteredBytes.push(byte);
        }
      }
      passphrase = Buffer.from(enteredBytes).toString('utf8');
    };

    process.stdout.write('Passphrase: ');
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`file-crypt: ${error.message}`);
    return 2;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    const input = path.resolve(options.input);
    const stats = await fs.stat(input);
    if (!options.dryRun && !options.passwordStdin && !process.stdin.isTTY) {
      throw new Error('Provide --password-stdin for non-interactive use.');
    }
    const passphrase = options.dryRun
      ? undefined
      : options.passwordStdin
        ? await readPassphraseFromStdin()
        : await promptPassphrase();
    const operation = options.action === 'encrypt' ? encryptPath : decryptPath;
    const results = await operation(input, options.output, {
      dryRun: options.dryRun,
      passphrase,
      isDirectory: stats.isDirectory(),
    });

    if (options.json) {
      console.log(JSON.stringify({ action: options.action, dryRun: options.dryRun, results }, null, 2));
    } else {
      for (const result of results) {
        console.log(`${result.status.toUpperCase()}: ${result.input} -> ${result.output}`);
      }
    }

    return results.some((result) => result.status === 'error') ? 1 : 0;
  } catch (error) {
    console.error(`file-crypt: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}