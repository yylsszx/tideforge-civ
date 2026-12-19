import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const binary = readFileSync(new URL("../web/core.wasm", import.meta.url));
const core = new WebAssembly.Instance(new WebAssembly.Module(binary)).exports;
function run(seed, steps) {
  core.init(seed);
  let frame,
    trained = false;
  for (let tick = 0; tick < 20000; tick += steps) {
    const address = core.step(steps),
      buffer = core.memory.buffer;
    const [now, count] = new Float32Array(buffer, address, 2);
    assert.equal(now, tick + steps);
    const extra = 50 + count * 4;
    frame = new Float32Array(buffer, address, extra + 182);
    assert.ok(frame.every(Number.isFinite));
    for (let index = 0; index < 6; index++) {
      const city = extra + index * 18;
      assert.ok(frame[city] >= 0 && frame[city] <= 60);
      for (let group = 0; group < 3; group++) {
        const supply = frame[city + 7 + 4 * group];
        assert.ok(supply >= 0 && supply <= 100);
        trained ||= frame[extra + 147 + index * 6 + group * 2] > 0;
      }
    }
  }
  console.log({
    seed,
    count: frame[1],
    alive: Array.from({ length: 6 }, (_, index) => frame[5 + index * 8]).filter(
      Boolean,
    ).length,
    trained,
  });
  return frame.slice();
}
assert.deepEqual(run(731, 100), run(731, 50));
for (const seed of [732, 733, 17, 99]) run(seed, 100);
