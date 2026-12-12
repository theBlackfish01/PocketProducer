import type { materializedNotes } from "@pocket/core";

const tau = Math.PI * 2;
// Keep one oscillator for this legato part. Only overlapping notes bend
// into their successor, following the written performance and patch glide.
export function subBass(track: Float32Array, notes: ReturnType<typeof materializedNotes>, secondsPerTick: number, glideMs: number, rate: number, octave = 0) {
  const framesPerTick = secondsPerTick * rate;
  const glideFrames = Math.max(1, Math.round(glideMs * rate / 1000));
  let phase = 0, hz = 0, targetHz = 0, ratio = 1, glideEnd = 0;
  let gain = 0, velocity = 0, release = 0;
  let next = 0, onset = Math.round((notes[0]?.startTick ?? Infinity) * framesPerTick);
  const attack = 1 - Math.exp(-1 / (.004 * rate)), decay = 1 - Math.exp(-1 / (.034 * rate));
  for (let frame = 0; frame < track.length; frame++) {
    if (frame === onset) {
      // A monophonic voice plays the last note at a shared onset. Consume every
      // event at this frame so a pending duplicate cannot block later attacks.
      while (Math.round((notes[next + 1]?.startTick ?? Infinity) * framesPerTick) === frame) next++;
      const note = notes[next++]!;
      targetHz = 440 * 2 ** ((note.pitch - 69) / 12);
      const legato = frame < release;
      if (!legato) hz = targetHz;
      ratio = legato ? (targetHz / hz) ** (1 / glideFrames) : 1;
      glideEnd = legato ? frame + glideFrames : frame;
      release = Math.round((note.startTick + note.durationTicks) * framesPerTick);
      velocity = .78 * note.velocity ** 1.4;
      onset = Math.round((notes[next]?.startTick ?? Infinity) * framesPerTick);
    }
    hz = frame < glideEnd ? hz * ratio : targetHz;
    phase = (phase + tau * hz / rate) % tau;
    gain += frame < release ? (velocity - gain) * attack : -gain * decay;
    // The upper oscillator shares the glide and follows the same phase.
    track[frame] = gain * Math.tanh(1.45 * (Math.sin(phase) + octave * Math.sin(2 * phase)));
  }
}
