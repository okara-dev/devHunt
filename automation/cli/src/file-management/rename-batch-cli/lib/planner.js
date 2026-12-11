export function printPlan(plan, pc) {
  if (plan.renames.length === 0) return;
  console.log(pc.bold(pc.cyan(`\n=== ${plan.renames.length} geplante Umbenennung(en) ===\n`)));
  for (const rename of plan.renames) {
    console.log(`  ${pc.dim(rename.from)}`);
    console.log(`  → ${pc.green(rename.to)}\n`);
  }
  if (plan.conflicts.length > 0) {
    console.log(pc.red(`\n⚠ ${plan.conflicts.length} Konflikt(e):`));
    for (const conflict of plan.conflicts) {
      console.log(`   ${conflict.reason}: ${conflict.path}`);
    }
  }
}