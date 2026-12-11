const fs = require('fs-extra');
const path = require('path');
const { execSync } = require('child_process');

async function performNpmAudit(projectPath) {
  const packageJsonPath = path.join(projectPath, 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    return [];
  }

  let output;
  try {
    output = execSync('npm audit --json', {
      cwd: projectPath,
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore']
    });
  } catch (error) {
    if (!error.stdout) {
      throw new Error(`npm audit could not be completed: ${error.message}`, { cause: error });
    }
    output = error.stdout;
  }

  let auditData;
  try {
    auditData = JSON.parse(output);
  } catch (error) {
    throw new Error('npm audit returned invalid JSON', { cause: error });
  }

  if (
    !auditData ||
    typeof auditData !== 'object' ||
    !auditData.vulnerabilities ||
    typeof auditData.vulnerabilities !== 'object' ||
    Array.isArray(auditData.vulnerabilities)
  ) {
    const message = auditData?.error?.summary || 'npm audit returned an incomplete report';
    throw new Error(message);
  }

  return Object.entries(auditData.vulnerabilities || {}).flatMap(([packageName, vuln]) => {
    if (!vuln.severity) return [];
    return [{
      type: 'npm-vulnerability',
      title: `NPM Dependency Vulnerability: ${packageName}`,
      description: vuln.via ? vuln.via[0]?.title || 'Known vulnerability' : 'Known vulnerability',
      severity: mapSeverity(vuln.severity),
      location: `package.json - ${packageName}`,
      recommendation: `Update to version ${vuln.to || 'latest'} or higher`
    }];
  });
}

function mapSeverity(severity) {
  const map = {
    critical: 'critical',
    high: 'high',
    moderate: 'medium',
    medium: 'medium',
    low: 'low'
  };
  return map[severity.toLowerCase()] || 'medium';
}

module.exports = { performNpmAudit };
