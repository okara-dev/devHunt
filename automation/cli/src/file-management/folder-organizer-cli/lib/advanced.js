import { createHash, randomUUID } from 'node:crypto';
import { execFile as execFileCallback } from 'node:child_process';
import { watch } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import TOML from '@iarna/toml';
import { parseToml } from '../../../core/config.js';
import { previewResult } from '../../../core/dry-run.js';
import { Organizer } from './organizer.js';

const execFile = promisify(execFileCallback);
const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.csv', '.tsv', '.log', '.json', '.xml', '.html', '.htm',
]);
const OCR_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff', '.bmp']);

function isWithin(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function assertNoSymlinkComponents(root, directory) {
  const relative = path.relative(root, directory);
  let current = root;
  for (const component of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, component);
    try {
      if ((await fs.lstat(current)).isSymbolicLink()) {
        throw new Error(`Target path contains a symbolic link: ${current}`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
  }
}

function escapeRegex(value) {
  return value.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
}

function matchesGlob(filename, pattern) {
  return new RegExp(`^${escapeRegex(pattern)}$`, 'i').test(filename);
}

export function parseAge(value, now = Date.now()) {
  const match = String(value).match(/^(\d+)([smhdw])$/i);
  if (!match) throw new Error('Age must use a duration such as 30d, 12h, or 2w.');
  const units = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
  const cutoff = now - Number(match[1]) * units[match[2].toLowerCase()];
  if (!Number.isFinite(cutoff)) throw new Error('Age duration is outside the supported range.');
  return new Date(cutoff);
}

export function parseRulesToml(source) {
  let parsed;
  try {
    parsed = parseToml(source, (text) => TOML.parse(text));
  } catch (error) {
    throw new Error(`Invalid rules.toml: ${error.message}`, { cause: error });
  }
  if (!Array.isArray(parsed.rules)) {
    throw new Error('rules.toml must contain one or more [[rules]] entries.');
  }
  return parsed.rules.map((rule, index) => {
    if (!rule || typeof rule !== 'object' || typeof rule.target !== 'string' || !rule.target.trim()) {
      throw new Error(`Rule ${index + 1} must define a non-empty target.`);
    }
    if (rule.match !== undefined && typeof rule.match !== 'string') {
      throw new Error(`Rule ${index + 1} match must be a string glob.`);
    }
    if (rule.contains !== undefined && typeof rule.contains !== 'string') {
      throw new Error(`Rule ${index + 1} contains must be a string.`);
    }
    if (!rule.match && !rule.contains) {
      throw new Error(`Rule ${index + 1} must define match or contains.`);
    }
    return {
      match: rule.match,
      contains: rule.contains,
      target: rule.target,
    };
  });
}

async function loadRules(rulesPath) {
  if (!rulesPath) return [];
  try {
    return parseRulesToml(await fs.readFile(rulesPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function getSearchableContent(file) {
  const extension = path.extname(file.path).toLowerCase();
  if (TEXT_EXTENSIONS.has(extension)) return fs.readFile(file.path, 'utf8');
  if (extension === '.pdf') {
    try {
      const { stdout } = await execFile('pdftotext', ['-layout', file.path, '-'], {
        timeout: 60000,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
      });
      if (stdout.trim()) return stdout;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'folder-organizer-ocr-'));
    try {
      const prefix = path.join(temporaryDirectory, 'page');
      await execFile('pdftoppm', ['-f', '1', '-l', '5', '-png', '-r', '120', file.path, prefix], {
        timeout: 120000,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
      });
      const images = (await fs.readdir(temporaryDirectory))
        .filter((name) => name.toLowerCase().endsWith('.png'))
        .sort()
        .map((name) => path.join(temporaryDirectory, name));
      if (images.length === 0) throw new Error('PDF renderer produced no pages.');
      const pages = await Promise.all(images.map(async (image) => {
        const { stdout } = await execFile('tesseract', [image, 'stdout', '-l', 'eng'], {
          timeout: 60000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        });
        return stdout;
      }));
      return pages.join('\n');
    } finally {
      await fs.rm(temporaryDirectory, { recursive: true, force: true });
    }
  }
  if (OCR_EXTENSIONS.has(extension)) {
    const { stdout } = await execFile('tesseract', [file.path, 'stdout', '-l', 'eng'], {
      timeout: 60000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout;
  }
  return '';
}

function contentCategory(content, fallback) {
  const text = content.toLowerCase();
  if (/\b(invoice|receipt|rechnung|beleg|invoice number)\b/.test(text)) return 'Documents';
  if (/\b(contract|agreement|vertrag|terms and conditions)\b/.test(text)) return 'Documents';
  if (/\b(resume|curriculum vitae|lebenslauf)\b/.test(text)) return 'Documents';
  if (/\b(function|class |import |const |let |def |return )/.test(text)) return 'Code';
  return fallback;
}

async function sha256(filePath) {
  const hash = createHash('sha256');
  const stream = (await import('node:fs')).createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function conflictName(targetPath, index) {
  const extension = path.extname(targetPath);
  return path.join(path.dirname(targetPath), `${path.basename(targetPath, extension)}_${index}${extension}`);
}

async function chooseTarget(targetPath, conflictPolicy) {
  if (!(await exists(targetPath))) return { target: targetPath, conflict: false };
  if (conflictPolicy === 'overwrite') return { target: targetPath, conflict: true };
  if (conflictPolicy === 'skip') return { target: targetPath, conflict: true };

  let index = 1;
  let candidate = conflictName(targetPath, index);
  while (await exists(candidate)) {
    index += 1;
    candidate = conflictName(targetPath, index);
  }
  return { target: candidate, conflict: true };
}

async function planTargets(basePath, files, options) {
  const organizer = new Organizer(basePath);
  const rulesPath = path.resolve(options.rulesPath ?? path.join(basePath, 'rules.toml'));
  const rules = await loadRules(rulesPath);
  const cutoff = options.olderThan ? parseAge(options.olderThan) : null;
  const seenHashes = new Set();
  const plans = [];

  for (const file of files) {
    if (cutoff && file.modified > cutoff) continue;

    let category = organizer.getFileCategory(file);
    let targetDirectory;
    let reason = 'default category';

    if (options.moveTo) {
      targetDirectory = path.resolve(basePath, options.moveTo);
      reason = `older than ${options.olderThan}`;
    } else {
      for (const rule of rules) {
        const filename = path.basename(file.path);
        if (rule.match && !matchesGlob(filename, rule.match)) continue;
        if (rule.contains) {
          let content;
          try {
            content = await getSearchableContent(file);
          } catch (error) {
            throw new Error(`Cannot inspect content of "${file.path}": ${error.message}`, { cause: error });
          }
          if (!content.toLowerCase().includes(rule.contains.toLowerCase())) continue;
        }
        const year = file.modified.getFullYear();
        const expanded = rule.target.replaceAll('{year}', String(year));
        targetDirectory = path.resolve(basePath, expanded);
        if (!isWithin(basePath, targetDirectory)) {
          throw new Error(`Rule target escapes the organizer root: ${rule.target}`);
        }
        reason = `matched rule "${rule.match ?? rule.contains}"`;
        break;
      }

      if (!targetDirectory && options.byContent) {
        try {
          category = contentCategory(await getSearchableContent(file), category);
          reason = `content category: ${category}`;
        } catch (error) {
          if (error.code === 'ENOENT') {
            throw new Error(`Content inspection for "${file.path}" requires Tesseract and, for PDFs, Poppler.`, { cause: error });
          }
          throw new Error(`Cannot classify content of "${file.path}": ${error.message}`, { cause: error });
        }
      }
      if (!targetDirectory) targetDirectory = path.join(basePath, category);
    }

    const originalDirectory = path.dirname(file.path);
    if (path.resolve(originalDirectory) === path.resolve(targetDirectory)) {
      plans.push({ file: file.path, target: path.join(targetDirectory, path.basename(file.path)), action: 'skip', reason: 'already in target folder' });
      continue;
    }
    if (isWithin(basePath, targetDirectory)) {
      await assertNoSymlinkComponents(basePath, targetDirectory);
    }

    if (options.skipDuplicates) {
      const digest = await sha256(file.path);
      if (seenHashes.has(digest)) {
        plans.push({ file: file.path, target: path.join(targetDirectory, path.basename(file.path)), action: 'skip', reason: 'duplicate content hash' });
        continue;
      }
      seenHashes.add(digest);
    }

    const initialTarget = path.join(targetDirectory, path.basename(file.path));
    const selected = await chooseTarget(initialTarget, options.onConflict ?? 'rename');
    if (selected.conflict && options.onConflict === 'skip') {
      plans.push({ file: file.path, target: selected.target, action: 'skip', reason: 'target already exists' });
    } else {
      plans.push({
        file: file.path,
        target: selected.target,
        action: 'move',
        reason: selected.conflict && options.onConflict === 'overwrite' ? `${reason}; overwrite target` : reason,
      });
    }
  }
  return plans;
}

async function moveFile(source, target) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.rename(source, target);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await fs.copyFile(source, target);
    await fs.unlink(source);
  }
}

async function readJournal(journalPath) {
  try {
    const journal = JSON.parse(await fs.readFile(journalPath, 'utf8'));
    if (!Array.isArray(journal.batches)) throw new Error('Invalid journal format.');
    return journal;
  } catch (error) {
    if (error.code === 'ENOENT') return { batches: [] };
    throw new Error(`Cannot read organizer journal: ${error.message}`, { cause: error });
  }
}

async function writeJournal(journalPath, journal) {
  await fs.mkdir(path.dirname(journalPath), { recursive: true });
  const temporary = `${journalPath}.${process.pid}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(journal, null, 2)}\n`, { flag: 'w' });
  await fs.rename(temporary, journalPath);
}

export async function organizeFiles(basePath, options = {}) {
  const root = path.resolve(basePath);
  const stats = await fs.stat(root);
  if (!stats.isDirectory()) throw new Error(`Not a directory: ${root}`);
  const organizer = new Organizer(root);
  const journalPath = path.resolve(options.journalPath ?? path.join(root, '.folder-organizer-journal.json'));
  const rulesPath = path.resolve(options.rulesPath ?? path.join(root, 'rules.toml'));
  const excludedFiles = new Set([journalPath, rulesPath].map((file) => file.toLowerCase()));
  let files = (await organizer.getFiles()).filter((file) => !excludedFiles.has(path.resolve(file.path).toLowerCase()));
  if (options.topLevelOnly) {
    files = files.filter((file) => path.dirname(file.path) === root);
  }
  const plans = await planTargets(root, files, options);
  const result = { status: options.dryRun ? 'planned' : 'done', plans, moved: [], skipped: [], errors: [] };

  if (options.dryRun) return result;

  const journal = await readJournal(journalPath);
  const batch = { timestamp: new Date().toISOString(), moves: [] };
  for (const plan of plans) {
    if (plan.action === 'skip') {
      result.skipped.push(plan);
      continue;
    }
    let backup;
    try {
      if (options.onConflict === 'overwrite' && await exists(plan.target)) {
        backup = `${plan.target}.folder-organizer-backup-${randomUUID()}`;
        await fs.rename(plan.target, backup);
      }
      await moveFile(plan.file, plan.target);
      const move = { from: plan.file, to: plan.target, ...(backup ? { backup } : {}) };
      batch.moves.push(move);
      result.moved.push({ ...move, reason: plan.reason });
    } catch (error) {
      if (backup && await exists(backup) && !(await exists(plan.target))) {
        await fs.rename(backup, plan.target);
      }
      result.errors.push({ ...plan, error: error.message });
    }
  }
  if (batch.moves.length > 0) {
    journal.batches.push(batch);
    try {
      await writeJournal(journalPath, journal);
    } catch (journalError) {
      const rollbackErrors = [];
      for (const move of [...batch.moves].reverse()) {
        try {
          await moveFile(move.to, move.from);
          if (move.backup) await moveFile(move.backup, move.to);
        } catch (error) {
          rollbackErrors.push(`${move.to}: ${error.message}`);
        }
      }
      if (rollbackErrors.length > 0) {
        throw new Error(
          `Could not save the undo journal (${journalError.message}); rollback was incomplete: ${rollbackErrors.join('; ')}`,
          { cause: journalError },
        );
      }
      throw new Error(`Could not save the undo journal; all completed moves were rolled back: ${journalError.message}`, {
        cause: journalError,
      });
    }
  }
  if (result.errors.length > 0) result.status = 'partial';
  return result;
}

export async function undoLastOrganization(basePath, journalPath, options = {}) {
  const root = path.resolve(basePath);
  const resolvedJournal = path.resolve(journalPath ?? path.join(root, '.folder-organizer-journal.json'));
  const journal = await readJournal(resolvedJournal);
  const batch = journal.batches.at(-1);
  if (!batch) throw new Error('No organization batch is available to undo.');
  const preview = previewResult(options.dryRun, {
    undo: [...batch.moves].reverse().map((move) => ({ from: move.to, to: move.from, restoreBackup: move.backup ?? null })),
  });
  if (preview) return preview;
  journal.batches.pop();

  const undone = [];
  const errors = [];
  const remaining = [];
  for (const move of [...batch.moves].reverse()) {
    try {
      if (!(await exists(move.to))) throw new Error(`Moved file no longer exists: ${move.to}`);
      if (await exists(move.from)) throw new Error(`Original path is occupied: ${move.from}`);
      await moveFile(move.to, move.from);
      if (move.backup) {
        try {
          if (await exists(move.to)) throw new Error(`Cannot restore overwritten target: ${move.to}`);
          await moveFile(move.backup, move.to);
        } catch (error) {
          await moveFile(move.from, move.to);
          throw error;
        }
      }
      undone.push({ from: move.to, to: move.from });
    } catch (error) {
      errors.push({ move, error: error.message });
      remaining.unshift(move);
    }
  }
  if (remaining.length > 0) {
    journal.batches.push({ ...batch, moves: remaining });
  }
  await writeJournal(resolvedJournal, journal);
  return { status: errors.length ? 'partial' : 'done', undone, errors };
}

export function watchDirectory(directory, onChange, options = {}) {
  const root = path.resolve(directory);
  let timer;
  let running = false;
  const watcher = watch(root, { persistent: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (running) return;
      running = true;
      try {
        await onChange();
      } finally {
        running = false;
      }
    }, options.debounceMs ?? 500);
  });
  watcher.once('close', () => clearTimeout(timer));
  return watcher;
}
