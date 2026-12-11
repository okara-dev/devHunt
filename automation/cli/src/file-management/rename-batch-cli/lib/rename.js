import fs from 'node:fs/promises';
import path from 'node:path';

const UNDO_FILE = '.rename-undo.json';

function applyCase(name, style) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  let transformed;
  switch (style) {
    case 'lower': transformed = base.toLowerCase(); break;
    case 'upper': transformed = base.toUpperCase(); break;
    case 'kebab': transformed = base.replace(/[\s_]+/g, '-').toLowerCase(); break;
    case 'snake': transformed = base.replace(/[\s-]+/g, '_').toLowerCase(); break;
    default: transformed = base;
  }
  return transformed + ext;
}

function computeNewName(name, index, options) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  switch (options.mode) {
    case 1: {
      const regex = new RegExp(options.pattern, 'g');
      const newBase = base.replace(regex, options.replace);
      return newBase + ext;
    }
    case 2:
      return `${options.prefix}${name}`;
    case 3:
      return `${base}${options.suffix}${ext}`;
    case 4: {
      const num = String(index + 1).padStart(2, '0');
      return `${options.baseName}-${num}${ext}`;
    }
    case 5:
      return applyCase(name, options.caseStyle);
    default:
      return name;
  }
}

export async function buildPlan(directory, options) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const candidates = entries.filter((entry) => {
    if (entry.isDirectory()) return options.includeFolders;
    return entry.isFile();
  });

  const renames = [];
  const conflicts = [];
  const seenTargets = new Map();

  candidates.forEach((entry, index) => {
    const from = path.join(directory, entry.name);
    const newName = computeNewName(entry.name, index, options);
    if (newName === entry.name) return;
    const to = path.join(directory, newName);
    if (seenTargets.has(to)) {
      conflicts.push({ path: to, reason: `Doppelter Zielname (auch von ${seenTargets.get(to)})` });
      return;
    }
    seenTargets.set(to, from);
    renames.push({ from, to });
  });

  // Prüfe, ob Zielnamen bereits existieren (außerhalb der geplanten Umbenennungen)
  for (const rename of renames) {
    try {
      await fs.access(rename.to);
      if (!renames.some((r) => r.from === rename.to)) {
        conflicts.push({ path: rename.to, reason: 'Ziel existiert bereits' });
      }
    } catch {
      // ok
    }
  }

  return { directory, renames, conflicts };
}

export async function applyPlan(plan) {
  const undoLog = [];
  let renamed = 0;
  for (const rename of plan.renames) {
    await fs.rename(rename.from, rename.to);
    undoLog.push({ from: rename.from, to: rename.to });
    renamed += 1;
  }

  let undoFile;
  if (undoLog.length > 0) {
    undoFile = path.join(plan.directory, UNDO_FILE);
    await fs.writeFile(undoFile, JSON.stringify({ createdAt: new Date().toISOString(), operations: undoLog }, null, 2), 'utf8');
  }

  return { renamed, undoFile };
}

export async function undoLast(directory) {
  const undoFile = path.join(directory, UNDO_FILE);
  let content;
  try {
    content = await fs.readFile(undoFile, 'utf8');
  } catch {
    throw new Error(`Keine Undo-Datei gefunden: ${undoFile}`);
  }
  const data = JSON.parse(content);
  let restored = 0;
  for (const op of data.operations.reverse()) {
    try {
      await fs.rename(op.to, op.from);
      restored += 1;
    } catch {
      // Zielname fehlt oder Konflikt — überspringen
    }
  }
  await fs.rm(undoFile, { force: true });
  return { restored };
}