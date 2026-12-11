import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { organizeFiles, parseAge, parseRulesToml, undoLastOrganization } from '../lib/advanced.js';

async function makeDirectory(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'folder-organizer-advanced-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

test('parses relative age durations and rejects malformed values', () => {
  const now = 1_700_000_000_000;
  assert.equal(parseAge('2d', now).getTime(), now - 2 * 86400000);
  assert.throws(() => parseAge('30days', now), /duration/);
});

test('loads validated TOML rules and uses filename/content criteria', async (t) => {
  const root = await makeDirectory(t);
  const file = path.join(root, 'report.txt');
  const rules = path.join(root, 'rules.toml');
  await fs.writeFile(file, 'An invoice issued in 2024.');
  await fs.writeFile(rules, '[[rules]]\nmatch = "*.txt"\ncontains = "invoice"\ntarget = "Invoices/{year}"\n');

  const parsed = parseRulesToml(await fs.readFile(rules, 'utf8'));
  assert.equal(parsed[0].target, 'Invoices/{year}');
  const result = await organizeFiles(root, { dryRun: true });
  assert.equal(result.plans[0].action, 'move');
  assert.match(result.plans[0].target, /Invoices[\\/]20\d\d[\\/]report\.txt$/);
  await assert.rejects(fs.access(path.join(root, 'Invoices')));
});

test('duplicate skipping and undo restore the original files', async (t) => {
  const root = await makeDirectory(t);
  const first = path.join(root, 'first.txt');
  const second = path.join(root, 'second.txt');
  await fs.writeFile(first, 'same bytes');
  await fs.writeFile(second, 'same bytes');

  const result = await organizeFiles(root, { skipDuplicates: true });
  assert.equal(result.moved.length, 1);
  assert.equal(result.skipped.length, 1);
  const undoPreview = await undoLastOrganization(root, undefined, { dryRun: true });
  assert.equal(undoPreview.status, 'planned');
  const undo = await undoLastOrganization(root);
  assert.equal(undo.status, 'done');
  assert.equal(await fs.readFile(first, 'utf8'), 'same bytes');
  assert.equal(await fs.readFile(second, 'utf8'), 'same bytes');
});

test('overwrite conflicts are reversible through the journal', async (t) => {
  const root = await makeDirectory(t);
  const source = path.join(root, 'notes.txt');
  const destination = path.join(root, 'Documents', 'notes.txt');
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(source, 'new');
  await fs.writeFile(destination, 'old');

  const result = await organizeFiles(root, { onConflict: 'overwrite' });
  assert.equal(result.moved.length, 1);
  assert.equal(await fs.readFile(destination, 'utf8'), 'new');
  await undoLastOrganization(root);
  assert.equal(await fs.readFile(source, 'utf8'), 'new');
  assert.equal(await fs.readFile(destination, 'utf8'), 'old');
});

test('does not move into a category directory symlink', async (t) => {
  const root = await makeDirectory(t);
  const outside = await makeDirectory(t);
  await fs.writeFile(path.join(root, 'notes.txt'), 'private');
  try {
    await fs.symlink(outside, path.join(root, 'Documents'), 'junction');
  } catch (error) {
    if (['EPERM', 'EACCES', 'UNKNOWN'].includes(error.code)) {
      t.skip('Symbolic-link creation is not permitted');
      return;
    }
    throw error;
  }
  await assert.rejects(organizeFiles(root, { dryRun: true }), /symbolic link/);
});

test('direct CLI help and dry-run return without moving files', async (t) => {
  const root = await makeDirectory(t);
  const source = path.join(root, 'preview.txt');
  await fs.writeFile(source, 'preview only');
  const cliPath = path.resolve('bin/index.js');

  const help = spawnSync(process.execPath, [cliPath, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--skip-duplicates/);

  const output = execFileSync(process.execPath, [
    cliPath, 'organize', root, '--dry-run', '--json',
  ], { encoding: 'utf8' });
  assert.equal(JSON.parse(output).status, 'planned');
  assert.equal(await fs.readFile(source, 'utf8'), 'preview only');
});
