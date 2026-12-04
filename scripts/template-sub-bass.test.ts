import { expect, it } from "vitest";
import { subBass } from "./template-sub-bass.js";

it("uses the last coincident 808 note and still plays later attacks", () => {
  const note = (pitch: number, startTick: number) => ({ id: `n-${pitch}`, startTick, pitch, durationTicks: 80, velocity: .8 });
  const first = note(36, 0), last = note(43, 0), later = note(39, 800);
  const render = (notes: typeof first[]) => {
    const track = new Float32Array(32000);
    subBass(track, notes, .001, 60, 32000);
    return track;
  };
  const result = render([first, last, later]);
  expect(Buffer.from(result.buffer).equals(Buffer.from(render([last, later]).buffer))).toBe(true);
  expect(Math.max(...result.subarray(25600, 27500))).toBeGreaterThan(.4);
});
