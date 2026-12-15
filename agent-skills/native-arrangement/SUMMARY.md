Arrangement essentials (details in /skills/native-arrangement/SKILL.md).
- `record_native_plan` first. Replace an empty sketch with `replaceSeed: true` plus new parts or a starter in the first scene. Keep the sole part until replacement.
- Fit chords to the hook's held notes and endings. Keep common tones, move inner voices by step, connect changes with bass. Reharmonize a return or sustain a modal vamp.
- Carry a pulse through the break. Cue the return with a pickup. Keep the hook familiar, change its backing rhythm or add a moving middle voice under its peak. Let that voice drop away afterward.
- `compose_native_scene` uses 960 ticks/quarter. Write `patterns` as `[startTick,durationTicks,pitch,velocity]`. In the same call use `arrange:[{partId,fill:[{motifId,sectionIds}]}]` for whole-section repetitions. Add notes, EQ or curves by part where needed. Later use existing IDs.
- Sound and batch accept `{kind:"arrangeParts",parts:[...]}` with the same entries. For a whole key change use batch `transposeParts` with pitched partIds and semitones. Compare parts once with `inspect_native_score` before paging for individual IDs.
- Inspect on write via `inspect: { sectionIds, soundPartIds }` (max three each). After `committed: true` retry only failed inspection. Reuse step keys for retries.
- `select_native_tools` switches menus. Choose sound for patches/mix/FX/automation, batch for all operations including theme, shaping, `harmonizeSection` and `sequenceSectionPattern`, or library, beat-form or sdk.
- `harmony` writes new notes. Give comp or bass a silent target. Omit it for scored chords. Use `feel:"groove"` with scene drums. Try `starter.supportKeys:true` under a featured hook.
- `finish_native_arrangement` inspects and reviews. Use one focused correction. In sound/batch, `edit_native_passage` can thin attacks, rest parts for a section or reprise a kit motif.
