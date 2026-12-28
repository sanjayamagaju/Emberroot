import assert from 'node:assert/strict';
import test from 'node:test';
import { GameLoop } from '../src/core/GameLoop.js';

test('a frame stamped before the loop started never steps time backwards', () => {
  const real = globalThis.requestAnimationFrame;
  let frame;
  globalThis.requestAnimationFrame = (f) => { frame = f; return 1; };
  try {
    const steps = [];
    const loop = new GameLoop((dt, raw) => steps.push([dt, raw]));
    loop.start();
    const t = loop.last;
    frame(t - 1500); frame(t - 1500); frame(t - 1484); frame(t + 5000);
    assert.ok(steps.every(([dt, raw]) => dt >= 0 && raw >= 0), JSON.stringify(steps));
    assert.ok(Math.abs(steps[2][0] - 0.016) < 1e-6); // normal frames are unaffected
    assert.equal(steps[3][0], 0.05); // long gaps are still capped
  } finally { globalThis.requestAnimationFrame = real; }
});
