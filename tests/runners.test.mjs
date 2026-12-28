import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { CHARACTERS, CHARACTER_IDS as listed, validChoice } from '../src/player/Characters.js';
import { buildClips, lowestPoint, runPose } from '../tools/clips.mjs';
import { CHARACTER_IDS as built } from '../tools/runner.mjs';

test('every runner on the menu has a built model', () => {
  assert.deepEqual([...listed].sort(), [...built].sort());
  for (const id of listed) assert.ok(existsSync(new URL(`../public/models/runner-${id}.glb`, import.meta.url)), id);
});

test('damaged or outdated saves fall back to a valid runner and outfit', () => {
  for (const bad of [undefined, null, {}, { id: 'nobody' }, { id: 'zuri', outfits: { zuri: 99 } }, { outfits: null }]) {
    const c = validChoice(bad);
    assert.ok(CHARACTERS[c.id].outfits[c.outfits[c.id]]);
  }
  assert.equal(validChoice({ id: 'bram', outfits: { bram: 2 } }).outfits.bram, 2);
});

test('clips are finite, looping clips join up, and running feet never sink into the floor', () => {
  const clips = Object.fromEntries(buildClips().map((c) => [c.name, c]));
  for (const name of ['Idle', 'Run', 'Jump', 'JumpB', 'Slide', 'SlideB', 'Stumble', 'Crash', 'Fall']) assert.ok(clips[name], name);
  for (const c of Object.values(clips)) for (const t of c.tracks) assert.ok(t.values.every(Number.isFinite), `${c.name} ${t.name}`);
  for (const name of ['Idle', 'Run']) for (const t of clips[name].tracks) {
    const n = t.getValueSize(), last = t.values.length - n;
    for (let i = 0; i < n; i++) assert.ok(Math.abs(t.values[i] - t.values[last + i]) < 1e-3, `${name} ${t.name}`);
  }
  const hips = clips.Run.tracks.find((t) => t.name === 'hips.position'), frames = hips.times.length;
  for (let i = 0; i < frames; i++) assert.ok(lowestPoint(runPose(i / (frames - 1))) + hips.values[i * 3 + 1] - 0.95 > -1e-3, `frame ${i}`);
});
