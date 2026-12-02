// One-off check that the local embedding model downloads and runs: pnpm --filter @reellm/worker smoke:embed
import { embedText } from "./embed";

const model = process.env.EMBED_MODEL ?? "Xenova/all-MiniLM-L6-v2";
const t0 = Date.now();
const a = await embedText("The wave function describes the quantum state of a particle.", model);
const b = await embedText("A particle's quantum state is described by its wave function.", model);
const c = await embedText("Supply and demand set the market price of goods.", model);
const cos = (x: number[], y: number[]) => x.reduce((s, v, i) => s + v * y[i]!, 0);
console.log(`dim=${a.length} time=${Date.now() - t0}ms`);
console.log(`similar=${cos(a, b).toFixed(3)} unrelated=${cos(a, c).toFixed(3)}`);
if (!(cos(a, b) > cos(a, c))) {
  console.error("Embedding sanity check failed");
  process.exit(1);
}
