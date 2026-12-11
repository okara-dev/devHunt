#!/usr/bin/env node

import readline from 'readline';
import path from 'path';
import fs from 'fs';
import { Organizer } from '../lib/organizer.js';
import { organizeFiles, parseAge, undoLastOrganization, watchDirectory } from '../lib/advanced.js';
import { formatTable, writeJson } from '../../../core/output.js';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  bgGreen: '\x1b[42m',
  bgRed: '\x1b[41m'
};

let organizer = null;

function showBanner() {
  console.log(`
${colors.bold}${colors.cyan}╔══════════════════════════════════════════════════════════╗
║              📁 Folder Organizer - Clean Up Your Files!        ║
║       Automatically sort files into categorized folders        ║
╚══════════════════════════════════════════════════════════╝${colors.reset}
`);
}

function showHelp() {
  console.log(`
${colors.bold}Commands:${colors.reset}
  ${colors.green}organize${colors.reset} [path]        - Organize files in the specified folder
  ${colors.green}preview${colors.reset} [path]         - Preview what would be organized
  ${colors.green}stats${colors.reset} [path]           - Show statistics of a folder
  ${colors.green}path${colors.reset} [directory]       - Change working directory
  ${colors.green}config${colors.reset}                  - Show current configuration
  ${colors.green}help${colors.reset}                   - Show this help
  ${colors.green}exit${colors.reset}                   - Exit

${colors.dim}Example:${colors.reset}
  folder-organizer organize /home/user/Downloads
  folder-organizer preview ./Documents
  folder-organizer stats ./Desktop
`);
}

function showDirectHelp() {
  console.log(`folder-organizer - Organize files safely

Usage:
  folder-organizer organize <dir> [--dry-run] [--json]
  folder-organizer preview <dir> [--rules <file>] [--by-content] [--skip-duplicates]
  folder-organizer undo <dir> [--journal <file>]
  folder-organizer watch <dir> [--dry-run] [--json]
  folder-organizer organize <dir> --older-than 30d --move-to <dir>

Options:
  --rules <file>                 TOML rules file (default: <dir>\\rules.toml)
  --older-than <duration>        Filter by age: 30d, 12h, or 2w
  --move-to <dir>                Destination for files matching --older-than
  --by-content                   Classify text and OCR-readable files
  --skip-duplicates              Skip files with duplicate SHA-256 hashes
  --on-conflict rename|skip|overwrite
  --journal <file>               Undo journal path
  --watch <dir>                  Watch top-level directory changes
  --dry-run                      Plan actions without modifying files
  --json                         Output structured JSON
`);
}

function parseDirectArguments(args) {
  const parsed = {
    action: 'organize',
    positionals: [],
    dryRun: false,
    json: false,
    byContent: false,
    skipDuplicates: false,
    onConflict: 'rename',
  };
  const actions = new Set(['organize', 'preview', 'stats', 'undo', 'watch']);
  const valueOptions = new Set(['--rules', '--older-than', '--move-to', '--on-conflict', '--journal', '--watch']);

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (actions.has(arg) && parsed.positionals.length === 0) {
      parsed.action = arg;
    } else if (arg === '--dry-run') {
      parsed.dryRun = true;
    } else if (arg === '--json') {
      parsed.json = true;
    } else if (arg === '--by-content') {
      parsed.byContent = true;
    } else if (arg === '--skip-duplicates') {
      parsed.skipDuplicates = true;
    } else if (valueOptions.has(arg)) {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value.`);
      if (arg === '--rules') parsed.rulesPath = value;
      if (arg === '--older-than') parsed.olderThan = value;
      if (arg === '--move-to') parsed.moveTo = value;
      if (arg === '--journal') parsed.journalPath = value;
      if (arg === '--watch') {
        parsed.watchDirectory = value;
        parsed.action = 'watch';
      }
      if (arg === '--on-conflict') {
        if (!['rename', 'skip', 'overwrite'].includes(value)) {
          throw new Error('--on-conflict must be rename, skip, or overwrite.');
        }
        parsed.onConflict = value;
      }
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      parsed.positionals.push(arg);
    }
  }
  if (parsed.olderThan) parseAge(parsed.olderThan);
  if (Boolean(parsed.olderThan) !== Boolean(parsed.moveTo)) {
    throw new Error('--older-than and --move-to must be provided together.');
  }
  return parsed;
}

function printDirectResult(result, json) {
  if (json) {
    writeJson(result);
    return;
  }
  if (result.plans) {
    console.log(formatTable(
      ['FILE', 'TARGET', 'REASON'],
      result.plans.map((plan) => [path.basename(plan.file), plan.target, plan.reason]),
      { maximumWidth: 44 },
    ));
    console.log(`\n${result.status}: ${result.moved?.length ?? result.plans.length} planned/moved; ${result.skipped?.length ?? 0} skipped; ${result.errors?.length ?? 0} errors`);
    return;
  }
  writeJson(result);
}

async function runDirectCommand(args) {
  if (args.length === 0) return null;
  if (args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    showDirectHelp();
    return 0;
  }

  let options;
  try {
    options = parseDirectArguments(args);
  } catch (error) {
    console.error(`folder-organizer: ${error.message}`);
    return 2;
  }
  const directory = path.resolve(options.watchDirectory ?? options.positionals[0] ?? '.');
  if (options.positionals.length > 1) {
    console.error('folder-organizer: provide one directory.');
    return 2;
  }
  rl.close();

  try {
    if (options.action === 'undo') {
      const result = await undoLastOrganization(directory, options.journalPath, { dryRun: options.dryRun });
      printDirectResult(result, options.json);
      return result.errors.length ? 1 : 0;
    }
    if (options.action === 'stats') {
      const result = await new Organizer(directory).scan();
      printDirectResult(result, options.json);
      return 0;
    }
    if (options.action === 'watch') {
      const watchRoot = options.watchDirectory ? path.resolve(options.watchDirectory) : directory;
      if (!(await fs.promises.stat(watchRoot)).isDirectory()) {
        throw new Error(`Not a directory: ${watchRoot}`);
      }
      console.log(`Watching top-level changes in ${watchRoot}. Press Ctrl+C to stop.`);
      const watcher = watchDirectory(watchRoot, async () => {
        try {
          const result = await organizeFiles(watchRoot, {
            ...options,
            topLevelOnly: true,
          });
          printDirectResult(result, options.json);
          if (result.errors.length) process.exitCode = 1;
        } catch (error) {
          console.error(`folder-organizer watch: ${error.message}`);
          process.exitCode = 1;
        }
      });
      watcher.on('error', (error) => {
        console.error(`folder-organizer: watch failed: ${error.message}`);
        process.exitCode = 1;
        watcher.close();
      });
      process.once('SIGINT', () => {
        watcher.close();
        process.exitCode = process.exitCode || 130;
      });
      return new Promise((resolve) => watcher.once('close', resolve));
    }
    const result = await organizeFiles(directory, {
      ...options,
      dryRun: options.dryRun || options.action === 'preview',
    });
    printDirectResult(result, options.json);
    return result.errors.length ? 1 : 0;
  } catch (error) {
    if (options.json) console.log(JSON.stringify({ status: 'error', error: error.message }, null, 2));
    else console.error(`folder-organizer: ${error.message}`);
    return 1;
  }
}

function showProgress(current, total, message = '') {
  const percentage = Math.round((current / total) * 100);
  const barLength = 30;
  const filled = Math.round((percentage / 100) * barLength);
  const empty = barLength - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  
  process.stdout.write(`\r${colors.dim}[${bar}] ${percentage}% ${message}${colors.reset}`);
  if (percentage === 100) {
    process.stdout.write('\n');
  }
}

async function handleOrganize(targetPath, options = {}) {
  try {
    const resolvedPath = path.resolve(targetPath || '.');
    
    if (!fs.existsSync(resolvedPath)) {
      console.log(`${colors.red}❌ Path does not exist: ${resolvedPath}${colors.reset}`);
      return;
    }

    if (!fs.statSync(resolvedPath).isDirectory()) {
      console.log(`${colors.red}❌ Not a directory: ${resolvedPath}${colors.reset}`);
      return;
    }

    organizer = new Organizer(resolvedPath);
    const stats = await organizer.scan();

    console.log(`\n${colors.bold}📊 Scan Results:${colors.reset}`);
    console.log(`  ${colors.blue}Files found:${colors.reset} ${stats.totalFiles}`);
    console.log(`  ${colors.blue}File types:${colors.reset} ${stats.fileTypes.join(', ')}`);
    console.log(`  ${colors.blue}Categories:${colors.reset} ${stats.categories.join(', ')}`);
    
    if (stats.totalFiles === 0) {
      console.log(`\n${colors.yellow}📭 No files to organize.${colors.reset}`);
      return;
    }

    // Show sample of files to organize
    console.log(`\n${colors.bold}📋 Files to organize:${colors.reset}`);
    const files = await organizer.getFiles();
    const sortedFiles = files.slice(0, 10);
    sortedFiles.forEach((file, index) => {
      const category = organizer.getFileCategory(file);
      const icon = organizer.getCategoryIcon(category);
      console.log(`  ${icon} ${path.basename(file.path)} → ${colors.green}${category}${colors.reset}`);
    });
    if (files.length > 10) {
      console.log(`  ${colors.dim}... and ${files.length - 10} more files${colors.reset}`);
    }

    // Ask for confirmation
    console.log(`\n${colors.yellow}❓ Do you want to organize these files? (yes/no): ${colors.reset}`);
    rl.question('', async (answer) => {
      if (answer.toLowerCase() !== 'yes' && answer.toLowerCase() !== 'y') {
        console.log(`\n${colors.yellow}❌ Organization cancelled.${colors.reset}`);
        return;
      }

      console.log(`\n${colors.bold}${colors.cyan}🔄 Organizing files...${colors.reset}`);
      console.log('='.repeat(50));

      try {
        const result = await organizer.organize((progress) => {
          showProgress(progress.current, progress.total, progress.message);
        });

        console.log(`\n${colors.bold}${colors.bgGreen}${colors.green}🎉 Organization Complete!${colors.reset}`);
        console.log('\n' + '='.repeat(50));
        console.log(`${colors.green}✅ ${result.moved} files organized into ${result.foldersCreated} folders${colors.reset}`);
        
        if (result.alreadyOrganized > 0) {
          console.log(`${colors.dim}📂 ${result.alreadyOrganized} files were already in correct folders${colors.reset}`);
        }
        
        if (result.errors > 0) {
          console.log(`${colors.red}⚠️ ${result.errors} errors encountered${colors.reset}`);
        }

        // Show final structure
        console.log(`\n${colors.bold}📂 Final Folder Structure:${colors.reset}`);
        const finalStats = await organizer.scan();
        const categories = finalStats.categories || [];
        categories.forEach(cat => {
          const count = finalStats.categoryCounts?.[cat] || 0;
          const icon = organizer.getCategoryIcon(cat);
          console.log(`  ${icon} ${cat}/ (${count} files)`);
        });

      } catch (error) {
        console.log(`\n${colors.red}❌ Error organizing files: ${error.message}${colors.reset}`);
      }
    });

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function handlePreview(targetPath) {
  try {
    const resolvedPath = path.resolve(targetPath || '.');
    
    if (!fs.existsSync(resolvedPath)) {
      console.log(`${colors.red}❌ Path does not exist: ${resolvedPath}${colors.reset}`);
      return;
    }

    if (!fs.statSync(resolvedPath).isDirectory()) {
      console.log(`${colors.red}❌ Not a directory: ${resolvedPath}${colors.reset}`);
      return;
    }

    organizer = new Organizer(resolvedPath);
    const files = await organizer.getFiles();
    const stats = await organizer.scan();

    console.log(`\n${colors.bold}📊 Preview for: ${resolvedPath}${colors.reset}`);
    console.log('='.repeat(50));
    console.log(`${colors.blue}Total files:${colors.reset} ${stats.totalFiles}`);
    console.log(`${colors.blue}File types:${colors.reset} ${stats.fileTypes.join(', ')}`);
    console.log(`${colors.blue}Categories:${colors.reset} ${stats.categories.join(', ')}`);

    if (files.length === 0) {
      console.log(`\n${colors.yellow}📭 No files to organize.${colors.reset}`);
      return;
    }

    console.log(`\n${colors.bold}📋 File breakdown by category:${colors.reset}`);
    const categorized = {};
    files.forEach(file => {
      const category = organizer.getFileCategory(file);
      if (!categorized[category]) {
        categorized[category] = [];
      }
      categorized[category].push(file);
    });

    const sortedCategories = Object.keys(categorized).sort();
    sortedCategories.forEach(cat => {
      const icon = organizer.getCategoryIcon(cat);
      const count = categorized[cat].length;
      console.log(`\n  ${icon} ${colors.bold}${cat}${colors.reset} (${count} files):`);
      const files = categorized[cat].slice(0, 5);
      files.forEach(f => {
        console.log(`    ${colors.dim}• ${path.basename(f.path)}${colors.reset}`);
      });
      if (categorized[cat].length > 5) {
        console.log(`    ${colors.dim}... and ${categorized[cat].length - 5} more${colors.reset}`);
      }
    });

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function handleStats(targetPath) {
  try {
    const resolvedPath = path.resolve(targetPath || '.');
    
    if (!fs.existsSync(resolvedPath)) {
      console.log(`${colors.red}❌ Path does not exist: ${resolvedPath}${colors.reset}`);
      return;
    }

    if (!fs.statSync(resolvedPath).isDirectory()) {
      console.log(`${colors.red}❌ Not a directory: ${resolvedPath}${colors.reset}`);
      return;
    }

    organizer = new Organizer(resolvedPath);
    const stats = await organizer.scan();

    console.log(`\n${colors.bold}📊 Statistics for: ${resolvedPath}${colors.reset}`);
    console.log('='.repeat(50));
    console.log(`${colors.blue}Total files:${colors.reset} ${stats.totalFiles}`);
    console.log(`${colors.blue}Total folders:${colors.reset} ${stats.totalFolders}`);
    console.log(`${colors.blue}File types:${colors.reset} ${stats.fileTypes.join(', ') || 'None'}`);
    console.log(`${colors.blue}Categories:${colors.reset} ${stats.categories.join(', ') || 'None'}`);
    
    if (stats.categoryCounts) {
      console.log(`\n${colors.bold}📂 Category Breakdown:${colors.reset}`);
      const sorted = Object.entries(stats.categoryCounts).sort((a, b) => b[1] - a[1]);
      sorted.forEach(([cat, count]) => {
        const icon = organizer.getCategoryIcon(cat);
        const percentage = Math.round((count / stats.totalFiles) * 100);
        console.log(`  ${icon} ${cat}: ${count} files (${percentage}%)`);
      });
    }

    // Show largest files
    const files = await organizer.getFiles();
    if (files.length > 0) {
      const sortedBySize = [...files].sort((a, b) => b.size - a.size).slice(0, 5);
      console.log(`\n${colors.bold}📏 Largest files:${colors.reset}`);
      sortedBySize.forEach(file => {
        const size = (file.size / 1024 / 1024).toFixed(2);
        console.log(`  ${colors.dim}• ${path.basename(file.path)} (${size} MB)${colors.reset}`);
      });
    }

  } catch (error) {
    console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
  }
}

async function main() {
  if (process.env.INIT_CWD) {
    try {
      process.chdir(process.env.INIT_CWD);
    } catch (error) {
      console.error(`${colors.red}❌ Cannot use npm invocation directory: ${error.message}${colors.reset}`);
      process.exitCode = 1;
      return;
    }
  }

  const directResult = await runDirectCommand(process.argv.slice(2));
  if (directResult !== null) {
    process.exitCode = directResult;
    rl.close();
    return;
  }

  showBanner();
  showHelp();

  const defaultPath = process.cwd();
  console.log(`${colors.dim}💡 Current directory: ${defaultPath}${colors.reset}`);
  console.log(`${colors.dim}💡 Type 'organize /path/to/folder' to start${colors.reset}`);

  console.log('\n' + '─'.repeat(50));

  rl.on('line', async (input) => {
    const parts = input.trim().split(/\s+/);
    const cmd = parts[0]?.toLowerCase();
    const args = parts.slice(1);

    try {
      switch (cmd) {
        case 'organize':
        case 'o': {
          const targetPath = args[0] || '.';
          await handleOrganize(targetPath);
          break;
        }

        case 'preview':
        case 'p': {
          const targetPath = args[0] || '.';
          await handlePreview(targetPath);
          break;
        }

        case 'stats':
        case 's': {
          const targetPath = args[0] || '.';
          await handleStats(targetPath);
          break;
        }

        case 'path':
        case 'cd': {
          const newPath = args[0] || '.';
          const resolvedPath = path.resolve(newPath);
          
          if (!fs.existsSync(resolvedPath)) {
            console.log(`${colors.red}❌ Path does not exist: ${resolvedPath}${colors.reset}`);
            break;
          }
          
          if (!fs.statSync(resolvedPath).isDirectory()) {
            console.log(`${colors.red}❌ Not a directory: ${resolvedPath}${colors.reset}`);
            break;
          }
          
          process.chdir(resolvedPath);
          console.log(`${colors.green}✅ Changed to: ${resolvedPath}${colors.reset}`);
          organizer = new Organizer(resolvedPath);
          break;
        }

        case 'config':
        case 'c': {
          console.log(`\n${colors.bold}⚙️ Configuration:${colors.reset}`);
          console.log(`  ${colors.dim}Categories:${colors.reset}`);
          const categories = Organizer.getCategories();
          categories.forEach(cat => {
            const icon = Organizer.getCategoryIcon(cat);
            console.log(`    ${icon} ${cat}`);
          });
          console.log(`\n  ${colors.dim}Supported file types:${colors.reset}`);
          const types = Organizer.getFileTypes();
          Object.entries(types).forEach(([category, extensions]) => {
            console.log(`    ${category}: ${extensions.slice(0, 5).join(', ')}${extensions.length > 5 ? '...' : ''}`);
          });
          break;
        }

        case 'help':
        case 'h':
          showHelp();
          break;

        case 'exit':
        case 'quit':
        case 'q':
          console.log(`\n${colors.bold}👋 Goodbye!${colors.reset}`);
          process.exit(0);
          break;

        default:
          if (cmd) {
            console.log(`${colors.red}❌ Unknown command: ${cmd}${colors.reset}`);
            console.log(`${colors.yellow}💡 Type 'help' for available commands${colors.reset}`);
          }
      }
    } catch (error) {
      console.log(`${colors.red}❌ Error: ${error.message}${colors.reset}`);
    }
  });

  process.stdout.write(`\n${colors.cyan}folder-organizer${colors.reset}> `);
}

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error(`${colors.red}❌ Unexpected error: ${error.message}${colors.reset}`);
  process.exitCode = 1;
  rl.close();
});

main();