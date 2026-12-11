#!/usr/bin/env node

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { promptSecret } from '../../../core/secret.js';
import { getVaultKey } from '../../../core/vault.js';
import { readPsyConfig } from '../lib/config.js';
import { findReferences } from '../lib/research.js';
import { writeArticle } from '../lib/writer.js';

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
    console.log(picocolors.bold('\n--- psy-writer ---'));
    
    // 1. Thema abfragen
    const topic = (await rl.question(picocolors.cyan('Thema: '), { signal: abortController.signal })).trim();
    if (!topic) {
      console.log(picocolors.yellow('\nAbgebrochen: Kein Thema angegeben.'));
      return null;
    }

    // 2. Anzahl Quellen abfragen
    const refAnswer = (await rl.question(picocolors.cyan('Anzahl wissenschaftlicher Quellen (Enter für 8, max 20): '), { signal: abortController.signal })).trim();
    let referenceCount = 8;
    if (refAnswer && /^\d+$/.test(refAnswer)) {
      const num = Number(refAnswer);
      if (num >= 1 && num <= 20) {
        referenceCount = num;
      } else {
        console.log(picocolors.yellow('Ungültige Anzahl. Verwende 8.'));
      }
    }

    // 3. Ausgabepfad abfragen
    const outputPath = (await rl.question(picocolors.cyan('Als Datei speichern (optional, Pfad eingeben oder Enter für Konsole): '), { signal: abortController.signal })).trim();

    // 4. Dry-Run abfragen
    const dryRunAnswer = (await rl.question(picocolors.cyan('Nur simulieren (dry-run)? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const dryRun = dryRunAnswer === 'j' || dryRunAnswer === 'y';

    // Argumente zusammenbauen
    const args = [topic, '--references', String(referenceCount)];
    if (outputPath) args.push('--output', outputPath);
    if (dryRun) args.push('--dry-run');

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
  console.log(`psy-writer - write a sourced psychology article

Usage:
  psy-writer <topic> [options]

Options:
  --references <n>  Number of scholarly references to search (default: 8)
  --config <path>   TOML configuration file
  --output <path>   Save Markdown without overwriting an existing file
  --json            Output structured JSON
  --dry-run         Show the plan without network requests or file writes
  -h, --help        Show this help

Default config: ~/.config/psy-writer/config.toml
API credentials are retrieved from the local vault.
`);
}

function parseArguments(args) {
  if (args[0] === '--help' || args[0] === '-h') {
    return { help: true };
  }
  const options = {
    topic: undefined,
    referenceCount: 8,
    json: false,
    dryRun: false,
    configPath: path.join(os.homedir(), '.config', 'psy-writer', 'config.toml'),
    outputPath: undefined,
  };
  const valueOptions = new Set(['--references', '--config', '--output']);

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (valueOptions.has(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      if (arg === '--references') {
        options.referenceCount = Number(value);
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(options.referenceCount) || options.referenceCount < 1 || options.referenceCount > 20) {
          throw new Error('--references must be between 1 and 20.');
        }
      } else if (arg === '--config') {
        options.configPath = path.resolve(value);
      } else {
        options.outputPath = path.resolve(value);
      }
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!options.topic) {
      options.topic = arg;
    } else {
      throw new Error('Provide one quoted topic.');
    }
  }

  if (!options.topic || !options.topic.trim()) {
    throw new Error('Provide a psychology article topic.');
  }
  if (options.topic.length > 300) {
    throw new Error('Topic must be 300 characters or fewer.');
  }
  return options;
}

function renderMarkdown(result) {
  const outline = result.outline.map((item, index) => `${index + 1}. ${item}`).join('\n');
  const references = result.sources.map((source, index) => (
    `[S${index + 1}] ${source.authors}. ${source.title}. ${source.journal} (${source.year}). ${source.url}`
  )).join('\n');
  return `# ${result.title}\n\n## Gliederung\n\n${outline}\n\n## Artikel\n\n${result.article}\n\n## Quellen\n\n${references}\n\n> Hinweis: Dieser Text dient der allgemeinen Information und ersetzt keine individuelle psychologische oder medizinische Beratung.\n`;
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`psy-writer: ${error.message}`);
    return 2;
  }
  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    const config = await readPsyConfig(options.configPath);
    if (options.dryRun) {
      const plan = {
        dryRun: true,
        topic: options.topic,
        referenceCount: options.referenceCount,
        referenceSource: 'Crossref',
        llmEndpoint: config.endpoint,
        model: config.model,
        outputPath: options.outputPath,
      };
      console.log(JSON.stringify(plan, null, 2));
      return 0;
    }

    const sources = await findReferences(options.topic, options.referenceCount);
    if (sources.length === 0) {
      throw new Error('No scholarly references were found for this topic.');
    }
    const masterPassword = await promptSecret('Vault master password (input hidden): ');
    const apiKey = getVaultKey(masterPassword, config.keyName);
    const draft = await writeArticle(options.topic, sources, config, apiKey);
    const result = {
      generatedAt: new Date().toISOString(),
      topic: options.topic,
      ...draft,
      sources,
    };
    const markdown = renderMarkdown(result);

    if (options.outputPath) {
      await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
      await fs.writeFile(options.outputPath, markdown, { encoding: 'utf8', flag: 'wx' });
    }
    if (options.json) {
      console.log(JSON.stringify({ ...result, markdown, outputPath: options.outputPath }, null, 2));
    } else {
      console.log(markdown);
      if (options.outputPath) {
        console.log(`Saved to ${options.outputPath}`);
      }
    }
    return 0;
  } catch (error) {
    console.error(`psy-writer: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}