const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { analyzeDependencies } = require('../lib/analyzer.js');

test('does not execute or request invalid dependency names', async () => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-analyzer-'));
  const reportPath = path.join(projectPath, 'report.json');
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new Error('Invalid package name must not make a registry request');
  };

  try {
    fs.writeFileSync(
      path.join(projectPath, 'package.json'),
      JSON.stringify({ dependencies: { 'safe; invalid': '^1.0.0' } })
    );

    await analyzeDependencies({
      path: projectPath,
      output: reportPath,
      format: 'json',
      checks: []
    });

    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    assert.equal(report.dependencies[0].latest, 'unknown');
    assert.equal(report.dependencies[0].size, '0');
  } finally {
    global.fetch = originalFetch;
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});

test('writes escaped HTML when the html output format is selected', async () => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-analyzer-html-'));
  const reportPath = path.join(projectPath, 'report.html');

  try {
    fs.writeFileSync(
      path.join(projectPath, 'package.json'),
      JSON.stringify({ dependencies: { '<script>alert(1)</script>': '^1.0.0' } })
    );

    await analyzeDependencies({
      path: projectPath,
      output: reportPath,
      format: 'html',
      checks: []
    });

    const report = fs.readFileSync(reportPath, 'utf8');
    assert.match(report, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(report, /<script>alert\(1\)<\/script>/);
  } finally {
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});

test('rejects unsupported report formats', async () => {
  await assert.rejects(
    analyzeDependencies({ format: 'xml' }),
    /Unsupported output format/
  );
});
