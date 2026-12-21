// Fails when the minified content script exceeds its budget (spec §9). Runs in CI after `pnpm build`.
import { statSync } from "node:fs";
import path from "node:path";

const BUDGET = 40_000; // bytes; "40 KB minified", read conservatively as decimal kilobytes
const file = path.resolve(import.meta.dirname, "../.output/chrome-mv3/content-scripts/content.js");

let size: number;
try {
  size = statSync(file).size;
} catch {
  console.error(`No build found at ${file}. Run \`pnpm build\` first.`);
  process.exit(1);
}
const pct = ((size / BUDGET) * 100).toFixed(1);
if (size > BUDGET) {
  console.error(
    `✗ content script is ${size} bytes, over the ${BUDGET}-byte budget (${pct}%). See \`FP_SOURCEMAP=1 pnpm build && pnpm exec tsx scripts/size-report.ts\`.`,
  );
  process.exit(1);
}
console.log(`✓ content script ${size} bytes (${pct}% of the ${BUDGET}-byte budget)`);
