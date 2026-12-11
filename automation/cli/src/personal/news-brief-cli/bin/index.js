#!/usr/bin/env node

import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { promptSecret } from '../../../core/secret.js';
import { getVaultKey } from '../../../core/vault.js';
import { readConfig } from '../lib/config.js';
import { fetchArticles, summarizeArticles } from '../lib/news.js';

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
    console.log(picocolors.bold('\n--- news-brief ---'));
    
    // 1. Kategorie abfragen
    const categoryAnswer = (await rl.question(picocolors.cyan('Thema/Kategorie (all/politics/tech, Enter für all): '), { signal: abortController.signal })).trim().toLowerCase();
    let category = 'all';
    if (categoryAnswer) {
      if (['all', 'politics', 'tech'].includes(categoryAnswer)) {
        category = categoryAnswer;
      } else {
        console.log(picocolors.yellow('Unbekannte Kategorie; verwende "all".'));
      }
    }

    // 2. Limit abfragen
    const limitAnswer = (await rl.question(picocolors.cyan('Maximale Anzahl Artikel (Enter für 10): '), { signal: abortController.signal })).trim();
    let limit = 10;
    if (limitAnswer && /^\d+$/.test(limitAnswer) && Number(limitAnswer) > 0) {
      limit = Number(limitAnswer);
    }

    // 3. KI-Zusammenfassung abfragen
    const summarizeAnswer = (await rl.question(picocolors.cyan('KI-Zusammenfassung nutzen? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const summarize = summarizeAnswer === 'j' || summarizeAnswer === 'y';

    // 4. Dry-Run abfragen
    const dryRunAnswer = (await rl.question(picocolors.cyan('Nur simulieren (dry-run)? [j/N]: '), { signal: abortController.signal })).trim().toLowerCase();
    const dryRun = dryRunAnswer === 'j' || dryRunAnswer === 'y';

    // Argumente zusammenbauen
    const args = ['--category', category, '--limit', String(limit)];
    if (summarize) args.push('--summarize');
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
  console.log(`news-brief - collect current politics and technology news

Usage:
  news-brief [options]

Options:
  --category <all|politics|tech>  Select feed category (default: all)
  --limit <n>                     Maximum number of articles (default: 10)
  --summarize                     Summarize articles using the configured LLM
  --config <path>                 TOML configuration file
  --json                          Output structured JSON
  --dry-run                       Show the configured plan without network requests
  -h, --help                      Show this help

Default config: ~/.config/news-brief/config.toml
API credentials are retrieved from the local vault when --summarize is used.
`);
}

function parseArguments(args) {
  const options = {
    category: 'all',
    limit: 10,
    summarize: false,
    json: false,
    dryRun: false,
    configPath: path.join(os.homedir(), '.config', 'news-brief', 'config.toml'),
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--summarize') {
      options.summarize = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--category' || arg === '--limit' || arg === '--config') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a value.`);
      }
      if (arg === '--category') {
        options.category = value;
      } else if (arg === '--limit') {
        options.limit = Number(value);
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(options.limit) || options.limit < 1) {
          throw new Error('--limit requires a positive integer.');
        }
      } else {
        options.configPath = path.resolve(value);
      }
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!['all', 'politics', 'tech'].includes(options.category)) {
    throw new Error('--category must be all, politics, or tech.');
  }
  return options;
}

async function formatResult(result, options) {
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (result.dryRun) {
    console.log('Dry run: no feeds were fetched and no files were changed.');
    console.log(`Configured sources: ${result.sources.map((source) => `${source.name} (${source.category})`).join(', ')}`);
    return;
  }

  if (result.summary) {
    console.log(`\nSummary\n${result.summary}\n`);
  }
  for (const article of result.articles) {
    console.log(`[${article.category}] ${article.title}`);
    console.log(`  ${article.source} · ${article.publishedAt || 'date unavailable'}`);
    console.log(`  ${article.link}`);
    if (article.description) {
      console.log(`  ${article.description}\n`);
    }
  }
  for (const error of result.errors) {
    console.error(`Source error (${error.source}): ${error.error}`);
  }
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(args);
  } catch (error) {
    console.error(`news-brief: ${error.message}`);
    return 2;
  }
  if (options.help) {
    printHelp();
    return 0;
  }

  try {
    const config = await readConfig(options.configPath);
    const sources = config.sources.filter(
      (source) => options.category === 'all' || source.category === options.category,
    );
    if (sources.length === 0) {
      throw new Error(`No configured sources for category "${options.category}".`);
    }

    if (options.dryRun) {
      await formatResult({ dryRun: true, sources }, options);
      return 0;
    }

    const { articles, errors } = await fetchArticles(sources, options.limit);
    let summary;
    if (options.summarize) {
      if (!config.summary?.endpoint || !config.summary?.model || !config.summary?.keyName) {
        throw new Error('Configure [summary] endpoint, model, and key_name in the TOML config before using --summarize.');
      }
      const masterPassword = await promptSecret('Vault master password (input hidden): ');
      const apiKey = getVaultKey(masterPassword, config.summary.keyName);
      summary = await summarizeArticles(articles, config.summary, apiKey);
    }

    const result = {
      generatedAt: new Date().toISOString(),
      category: options.category,
      articles,
      errors,
      summary,
    };
    await formatResult(result, options);
    return errors.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(`news-brief: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.length <= 2 ? await askMenuArguments() : process.argv.slice(2);
  if (args) process.exitCode = await main(args);
}