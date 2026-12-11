const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { performCodeAnalysis } = require('../lib/checks/code-analysis.js');
const { performNpmAudit } = require('../lib/checks/npm-audit.js');
const { detectSecrets } = require('../lib/checks/secrets-detection.js');

test('reports repeated insecure-pattern matches across source lines', async () => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vulnscan-code-'));
  try {
    fs.writeFileSync(path.join(projectPath, 'sample.js'), "eval('one');\neval('two');\n");

    const issues = await performCodeAnalysis(projectPath);
    assert.equal(issues.filter(issue => issue.type === 'eval-usage').length, 2);
  } finally {
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});

test('does not flag static require calls as dynamic requires', async () => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vulnscan-require-'));
  try {
    fs.writeFileSync(
      path.join(projectPath, 'sample.js'),
      "const fs = require('fs');\nconst module = require(moduleName);\n"
    );

    const issues = await performCodeAnalysis(projectPath);
    assert.equal(issues.filter(issue => issue.type === 'dynamic-require').length, 1);
  } finally {
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});

test('detects repeated secret-pattern matches across source lines', async () => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vulnscan-secrets-'));
  try {
    fs.writeFileSync(
      path.join(projectPath, 'sample.js'),
      "api_key = '123456789012';\napi_key = 'abcdefghijkl';\n"
    );

    const issues = await detectSecrets(projectPath);
    assert.equal(issues.filter(issue => issue.type === 'api-key').length, 2);
  } finally {
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});

test('reports npm audit execution failures instead of returning a clean scan', async () => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vulnscan-npm-'));
  const originalPath = process.env.PATH;
  fs.writeFileSync(path.join(projectPath, 'package.json'), '{}');

  try {
    process.env.PATH = '';
    await assert.rejects(
      performNpmAudit(projectPath),
      /npm audit could not be completed/
    );
  } finally {
    process.env.PATH = originalPath;
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});
