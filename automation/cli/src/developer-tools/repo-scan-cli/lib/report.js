let picocolors;
try {
  picocolors = (await import('picocolors')).default;
} catch {
  picocolors = { bold: (v) => v, cyan: (v) => v, green: (v) => v, red: (v) => v, yellow: (v) => v, dim: (v) => v, magenta: (v) => v };
}

export function formatJson(report) {
  return JSON.stringify(report, null, 2);
}

export function printReport(report) {
  if (report.totalProjects === 0) {
    console.log(picocolors.yellow(`\nKeine Projekte in ${report.root} gefunden.`));
    return;
  }

  console.log(picocolors.bold(picocolors.cyan(`\n=== ${report.totalProjects} Projekt(e) in ${report.root} ===\n`)));

  const byType = new Map();
  for (const project of report.projects) {
    if (!byType.has(project.type)) byType.set(project.type, []);
    byType.get(project.type).push(project);
  }

  for (const [type, projects] of byType) {
    console.log(picocolors.bold(picocolors.magenta(`\n${type.toUpperCase()} (${projects.length})`)));
    for (const project of projects) {
      const name = picocolors.green(project.name);
      const version = picocolors.dim(`v${project.version}`);
      const deps = picocolors.dim(`${project.dependencyCount} Abhängigkeiten`);
      console.log(`  ${name} ${version} — ${deps}`);
      console.log(`    ${picocolors.dim(project.directory)}`);
      if (project.outdated && project.outdated.length > 0) {
        console.log(picocolors.yellow(`    ⚠ ${project.outdated.length} veraltete(s) Paket(e):`));
        for (const pkg of project.outdated.slice(0, 5)) {
          console.log(`      - ${pkg.name}: ${pkg.current} → ${pkg.latest}`);
        }
        if (project.outdated.length > 5) {
          console.log(picocolors.dim(`      … und ${project.outdated.length - 5} weitere`));
        }
      }
    }
  }
  console.log();
}