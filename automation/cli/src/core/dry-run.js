export function previewResult(dryRun, details) {
  return dryRun ? { status: 'planned', ...details } : null;
}

export async function planOrExecute(options, plan, execute) {
  const details = await plan();
  if (options.dryRun) return { status: 'planned', ...details };
  return execute(details);
}
