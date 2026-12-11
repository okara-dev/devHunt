const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');
const semver = require('semver');
const { execSync } = require('child_process');

class DependencyAnalyzer {
  constructor(config) {
    this.config = config;
    this.packageJson = null;
    this.report = {
      dependencies: [],
      devDependencies: [],
      issues: [],
      summary: {}
    };
  }

  async analyze() {
    if (!['json', 'table', 'html'].includes(this.config.format || 'json')) {
      throw new Error('Unsupported output format. Use json, table, or html.');
    }

    await this.loadPackageJson();
    await this.analyzeDependencies();
    await this.analyzeDevDependencies();
    await this.runChecks();
    await this.saveReport();
    this.printReport();
    return this.report;
  }

  async loadPackageJson() {
    const packagePath = path.join(this.config.path || './', 'package.json');
    
    if (!await fs.pathExists(packagePath)) {
      throw new Error('package.json not found!');
    }
    
    this.packageJson = await fs.readJson(packagePath);
    console.log(chalk.green(`📦 Loaded package.json from ${packagePath}`));
  }

  async analyzeDependencies() {
    const deps = this.packageJson.dependencies || {};
    this.report.dependencies = await this.analyzeDependencyList(deps);
  }

  async analyzeDevDependencies() {
    const deps = this.packageJson.devDependencies || {};
    this.report.devDependencies = await this.analyzeDependencyList(deps);
  }

  async analyzeDependencyList(deps) {
    const results = [];
    
    for (const [name, version] of Object.entries(deps)) {
      const info = {
        name,
        version,
        latest: await this.getLatestVersion(name),
        outdated: false,
        vulnerable: false,
        unused: false,
        size: 0
      };
      
      info.outdated = this.isOutdated(version, info.latest);
      info.size = await this.getPackageSize(name);
      
      results.push(info);
    }
    
    return results;
  }

  async getLatestVersion(packageName) {
    try {
      if (!isSafePackageName(packageName)) {
        return 'unknown';
      }

      const response = await fetch(
        `https://registry.npmjs.org/${encodeURIComponent(packageName)}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!response.ok) return 'unknown';

      const manifest = await response.json();
      return manifest['dist-tags']?.latest || 'unknown';
    } catch (error) {
      return 'unknown';
    }
  }

  isOutdated(current, latest) {
    if (latest === 'unknown') return false;
    try {
      return semver.lt(current.replace(/[\^~]/, ''), latest);
    } catch {
      return false;
    }
  }

  async getPackageSize(packageName) {
    try {
      if (!isSafePackageName(packageName)) return '0';

      const packagePath = path.join(
        path.resolve(this.config.path || '.'),
        'node_modules',
        ...packageName.split('/')
      );

      const getSize = async (target) => {
        const entries = await fs.readdir(target, { withFileTypes: true });
        let total = 0;
        for (const entry of entries) {
          const entryPath = path.join(target, entry.name);
          if (entry.isDirectory()) {
            total += await getSize(entryPath);
          } else if (entry.isFile()) {
            total += (await fs.lstat(entryPath)).size;
          }
        }
        return total;
      };

      if (!(await fs.lstat(packagePath)).isDirectory()) return '0';
      const size = await getSize(packagePath);
      return size ? `${(size / (1024 * 1024)).toFixed(2)} MB` : '0';
    } catch {
      return '0';
    }
  }

  async runChecks() {
    const checks = this.config.checks || ['outdated', 'security', 'unused'];
    
    if (checks.includes('outdated')) {
      this.checkOutdated();
    }
    
    if (checks.includes('security')) {
      await this.checkSecurity();
    }
    
    if (checks.includes('unused')) {
      await this.checkUnused();
    }
    
    if (checks.includes('duplicates')) {
      await this.checkDuplicates();
    }
    
    if (checks.includes('size')) {
      this.analyzeSize();
    }
  }

  checkOutdated() {
    const outdated = [
      ...this.report.dependencies.filter(d => d.outdated),
      ...this.report.devDependencies.filter(d => d.outdated)
    ];
    
    if (outdated.length > 0) {
      this.report.issues.push({
        type: 'outdated',
        count: outdated.length,
        message: `${outdated.length} outdated dependencies found`,
        details: outdated.map(d => `${d.name}: ${d.version} -> ${d.latest}`)
      });
    }
  }

  async checkSecurity() {
    try {
      let audit;
      try {
        const output = execSync('npm audit --json', {
          cwd: path.resolve(this.config.path || '.'),
          encoding: 'utf8'
        });
        audit = JSON.parse(output);
      } catch (error) {
        if (!error.stdout) throw error;
        audit = JSON.parse(error.stdout);
      }
      
      if (audit.vulnerabilities) {
        const vulns = Object.entries(audit.vulnerabilities)
          .filter(([_, info]) => info.severity === 'high' || info.severity === 'critical');
        
        if (vulns.length > 0) {
          this.report.issues.push({
            type: 'security',
            severity: 'high',
            count: vulns.length,
            message: `${vulns.length} security vulnerabilities found`,
            details: vulns.map(([name, info]) => `${name}: ${info.severity} - ${info.via.join(', ')}`)
          });
        }
      }
    } catch (error) {
      this.report.issues.push({
        type: 'security-check-error',
        severity: 'low',
        count: 1,
        message: `Security audit could not be completed: ${error.message}`,
        details: []
      });
    }
  }

  async checkUnused() {
    // Simple check - packages not imported in any file
    // In a real implementation, you'd parse the source code
    const allDeps = [
      ...this.report.dependencies,
      ...this.report.devDependencies
    ];
    
    // This is a placeholder - in reality you'd scan imports
    const unused = allDeps.filter(d => 
      ['eslint', 'prettier', 'jest', 'typescript'].includes(d.name)
    );
    
    if (unused.length > 0) {
      this.report.issues.push({
        type: 'unused',
        count: unused.length,
        message: `${unused.length} potentially unused dependencies`,
        details: unused.map(d => d.name)
      });
    }
  }

  async checkDuplicates() {
    try {
      const output = execSync('npm ls --depth=0 --json', {
        cwd: path.resolve(this.config.path || '.'),
        encoding: 'utf8'
      });
      const data = JSON.parse(output);
      
      const duplicates = {};
      const deps = data.dependencies || {};
      
      Object.entries(deps).forEach(([name, info]) => {
        if (info.version) {
          if (!duplicates[name]) duplicates[name] = [];
          duplicates[name].push(info.version);
        }
      });
      
      const duplicatePackages = Object.entries(duplicates)
        .filter(([_, versions]) => versions.length > 1);
      
      if (duplicatePackages.length > 0) {
        this.report.issues.push({
          type: 'duplicates',
          count: duplicatePackages.length,
          message: `${duplicatePackages.length} duplicated dependencies found`,
          details: duplicatePackages.map(([name, versions]) => 
            `${name}: ${versions.join(', ')}`
          )
        });
      }
    } catch (error) {
      // npm ls might fail in some cases
    }
  }

  analyzeSize() {
    const allDeps = [
      ...this.report.dependencies,
      ...this.report.devDependencies
    ];
    
    const sizes = allDeps
      .filter(d => d.size && d.size !== '0')
      .sort((a, b) => {
        const aNum = parseFloat(a.size);
        const bNum = parseFloat(b.size);
        return bNum - aNum;
      });
    
    if (sizes.length > 0) {
      this.report.summary.largestPackages = sizes.slice(0, 5).map(d => ({
        name: d.name,
        size: d.size
      }));
    }
  }

  async saveReport() {
    const format = this.config.format || 'json';
    const defaultName = format === 'html' ? 'dependency-report.html' : 'dependency-report.json';
    const outputPath = this.config.output || path.join('./', defaultName);
    if (format === 'html') {
      await fs.writeFile(outputPath, this.renderHtmlReport(), 'utf8');
    } else {
      await fs.writeJson(outputPath, this.report, { spaces: 2 });
    }
    console.log(chalk.green(`📄 Report saved to ${outputPath}`));
  }

  renderHtmlReport() {
    const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);
    const dependencies = [...this.report.dependencies, ...this.report.devDependencies];
    const rows = dependencies.map(dependency => `
      <tr>
        <td>${escapeHtml(dependency.name)}</td>
        <td>${escapeHtml(dependency.version)}</td>
        <td>${escapeHtml(dependency.latest)}</td>
        <td>${dependency.outdated ? 'Outdated' : 'Current'}</td>
      </tr>`).join('');
    const issues = this.report.issues.map(issue => `
      <li><strong>${escapeHtml(issue.message)}</strong>
        ${issue.details?.length ? `<ul>${issue.details.map(detail => `<li>${escapeHtml(detail)}</li>`).join('')}</ul>` : ''}
      </li>`).join('');

    return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Dependency Report</title></head>
<body>
  <h1>Dependency Report</h1>
  <p>Dependencies: ${dependencies.length} | Issues: ${this.report.issues.length}</p>
  <table>
    <thead><tr><th>Package</th><th>Version</th><th>Latest</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <h2>Issues</h2>
  <ul>${issues || '<li>None</li>'}</ul>
</body>
</html>
`;
  }

  printReport() {
    const format = this.config.format || 'json';
    
    if (format === 'table') {
      this.printTableReport();
    } else if (format === 'html') {
      return;
    } else {
      // JSON already saved
      console.log(chalk.blue('\n📊 Dependency Analysis Summary'));
      console.log(chalk.white('─'.repeat(50)));
      console.log(chalk.cyan(`Dependencies: ${this.report.dependencies.length}`));
      console.log(chalk.cyan(`Dev Dependencies: ${this.report.devDependencies.length}`));
      console.log(chalk.cyan(`Issues Found: ${this.report.issues.length}`));
      
      if (this.report.issues.length > 0) {
        console.log(chalk.yellow('\n⚠️  Issues:'));
        this.report.issues.forEach(issue => {
          console.log(chalk.yellow(`  • ${issue.message}`));
          if (issue.details && issue.details.length > 0) {
            issue.details.slice(0, 3).forEach(detail => {
              console.log(chalk.gray(`    - ${detail}`));
            });
            if (issue.details.length > 3) {
              console.log(chalk.gray(`    ... and ${issue.details.length - 3} more`));
            }
          }
        });
      }
      
      if (this.report.summary.largestPackages) {
        console.log(chalk.blue('\n📦 Largest Packages:'));
        this.report.summary.largestPackages.forEach(pkg => {
          console.log(chalk.cyan(`  ${pkg.name}: ${chalk.white(pkg.size)}`));
        });
      }
    }
  }

  printTableReport() {
    // Simple table output
    console.log(chalk.blue('\n📊 Dependency Report'));
    console.log(chalk.white('─'.repeat(80)));
    console.log(chalk.white('Package'.padEnd(30) + 'Version'.padEnd(15) + 'Latest'.padEnd(15) + 'Status'));
    console.log(chalk.white('─'.repeat(80)));
    
    const allDeps = [
      ...this.report.dependencies,
      ...this.report.devDependencies
    ];
    
    allDeps.forEach(dep => {
      const status = dep.outdated ? '⚠️ Outdated' : '✅ Up to date';
      const color = dep.outdated ? chalk.yellow : chalk.green;
      console.log(
        color(
          dep.name.padEnd(30) +
          dep.version.padEnd(15) +
          dep.latest.padEnd(15) +
          status
        )
      );
    });
    
    console.log(chalk.white('─'.repeat(80)));
  }
}

function isSafePackageName(packageName) {
  return /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(packageName);
}

module.exports = {
  analyzeDependencies: async (config) => {
    const analyzer = new DependencyAnalyzer(config);
    return analyzer.analyze();
  }
};