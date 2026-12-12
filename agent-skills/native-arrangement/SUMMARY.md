Arrangement essentials (details in /skills/native-arrangement/SKILL.md).
- `record_native_plan` first. Replace an empty sketch with `replaceSeed: true` plus new parts or a starter in the first scene. Keep the sole part until replacement.
- Fit chords to the hook's held notes and endings. Keep common tones, move inner voices by step, connect changes with bass. Reharmonize a return or sustain a modal vamp.
- Carry a pulse through the break. Cue the return with a pickup. Keep the hook familiar, change its backing rhythm or add a moving middle voice under its peak. Let that voice drop away afterward.
- `compose_native_scene` uses 960 ticks/quarter. Write `patterns` as `[startTick,durationTicks,pitch,velocity]`. Later use `replaceSeed: false` and existing part IDs.
- Inspect on write via `inspect: { sectionIds, soundPartIds }` (max three each). After `committed: true` retry only failed inspection. Reuse step keys for retries.
- `select_native_tools` switches menus. Choose sound for patches/mix/FX/automation, batch for all operations including theme, shaping, `harmonizeSection` and `sequenceSectionPattern`, or library, beat-form or sdk.
- `chordProgression` voices silent sections. Give `sectionIds`, tonic, mode, chords in bars, comp and/or bass, optional ending. Use `feel:"groove"` with scene drums, or match existing swing/grid. Write riffs with patterns.
- `finish_native_arrangement` inspects and reviews. Fix a concrete omission in one edit or retain the suggestion. Use sound/batch `edit_native_passage` to reprise a kit motif over selected bars.
