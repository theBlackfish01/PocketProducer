Sound essentials (details in /skills/native-sound-design/SKILL.md).
- Heisenberg, Pulverisateur, Gakki, Beatbox8. Effects include delay, pitch delay, chorus, tube, reverb, compressor, EQ and auto-filter. Use `inspect_editable_sound` for exact fields, ranges and automation.
- Beatbox8 steps allow pitches 36/38/42/46 only, starts on the 240-tick grid, duration 240, velocity 1. Use a preset-backed Gakki kit or synth for dynamics.
- Scenes pin known GM instruments and kits directly. For other sounds select the library menu. Inspect custom presets and samples before use.
- Use `recipe` in a scene or `applyRecipe` in edits. Group drums before `setGroupParallel`. wetMix specifies blend only.
- Check existing inserts and sends. Pair short attacks with a softer held voice. Keep bass centered. For a thin high hook try a quiet lower octave on a spare Heisenberg operator (detuneFactor 0.5). Share a room and echo into gaps. Avoid duplicate effects and polish-only edits.
