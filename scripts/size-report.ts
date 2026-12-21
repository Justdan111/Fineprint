// Attributes the minified content-script bytes to source files, using the sourcemap
// from `FP_SOURCEMAP=1 pnpm build`. For finding what to trim when size-check fails.
import { readFileSync } from "node:fs";
import path from "node:path";
import { SourceMapConsumer } from "source-map-js";

const file = path.resolve(import.meta.dirname, "../.output/chrome-mv3/content-scripts/content.js");
const code = readFileSync(file, "utf8");
const map = new SourceMapConsumer(JSON.parse(readFileSync(`${file}.map`, "utf8")) as never);

const lines = code.split("\n");
const bytes = new Map<string, number>();
lines.forEach((line, i) => {
  let last = { col: 0, src: "(unmapped)" };
  const add = (to: number) => bytes.set(last.src, (bytes.get(last.src) ?? 0) + (to - last.col));
  for (let col = 0; col < line.length; col++) {
    const pos = map.originalPositionFor({
      line: i + 1,
      column: col,
      bias: SourceMapConsumer.GREATEST_LOWER_BOUND,
    });
    const src = (pos.source || "(unmapped)").replace(
      /.*node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?/,
      "",
    );
    if (src !== last.src) {
      add(col);
      last = { col, src };
    }
  }
  add(line.length);
});
console.log(`total ${code.length} bytes`);
for (const [src, n] of [...bytes].sort((a, b) => b[1] - a[1]).slice(0, 30))
  console.log(String(n).padStart(6), src);
