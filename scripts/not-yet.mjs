// Placeholder for root scripts whose roadmap step hasn't landed yet.
// Exits non-zero so CI can never pass on a stub (decision 0016).
const [script = 'script', step = 'a later step'] = process.argv.slice(2);
console.error(`pnpm ${script}: not available yet; roadmap step ${step} adds it (docs/roadmap.md).`);
process.exit(1);
