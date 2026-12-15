---
name: native-arrangement
description: Construct an editable native musical arrangement from a user's direction using Pocket Producer's validated tools.
---

Text alone is sufficient; owned recordings are optional. Start with `record_native_plan`: capture form, sound goals, explicit constraints and development tasks. The plan is durable progress, not accepted music. Use `advance_native_stage` as construction moves through building, refining and reviewed. A reviewed stage needs inspection of at least two current sections after the last change. On a resumed request, inspect the current document and saved plan before acting; do not repeat confirmed steps.

Prefer `compose_native_scene` for exact integer-tick construction (960 ticks per quarter note); it can add a complete multi-part scene with explicit motifs and placements in one atomic step. On a fresh generation, a fitting starter can supply the rhythm section while you write the hook and harmonic direction. Aim to construct the first useful identity within roughly ten turns instead of exhausting discovery first. `inspect_editable_sound` answers patch, ranges, writable automation paths and drum-contract questions together; raw SDK fields are not canonical paths. Use `develop_native_theme` to vary named instances or hand motifs between instruments and `shape_native_sections` for local curves/feedback/clip levels. These are shortcuts over the same protected operations, not new write authority.

For a starter, supply the full `structure`, accepted meter, original `patterns` and `placements` on `lead`, and `starter` with its ID, the chosen chord sequence, one energy per section and a landing chord. Each starter voice comes with its device, effects and mix. Keep the supplied kit's groove. Only declare extra voices in `parts`; use `starter.chords` and `starter.arc` for the provided backing. Use one arc entry per section. `spare` pares the bass and hats back. `driving` adds bass pickups in duple grooves. Set `lead:false` when a separate lead is unwanted. For an original bass hook, set `bassLine:"authored"` and put your patterns and placements on `bass`, including its ending. The other voices keep their backing. `broken-beat-v2` puts pitched attacks behind the beat. `chamber-waltz-v2` supplies drumless strings and bass in 3/4. Use free scenes when a brief calls for a different ensemble, meter or ending. The finished reference hooks are kept out of all starters.

For an answering hook use `varyMotifInstance` with `noteEdits` on the reply, keeping its recognizable rhythm. In the sound or batch menu, `edit_native_passage` can thin a section, land selected parts in its final bar (empty pitches rest), or repeat an existing Beatbox8 groove over exact bars. For example, `{"kind":"reuseKitPattern","partId":"drums","motifId":"kit-pocket","offsetBars":0,"repeats":2}` places that groove at the start of the selected section. Read the actual part and motif IDs. The tool checks the boundaries and returns the amended section.

Prefer `patterns` with `events: [[startTick, durationTicks, pitch, velocity], ...]` over verbose note objects. Note IDs are deterministic; inspect the committed motif before precise note edits. Build the full form with a few core patterns first, then add remaining roles and develop sections in later scene calls (`replaceSeed: false`). Keep individual responses concise; do not attempt hundreds of verbose notes for the entire finished song in one call. This is incremental construction, not permission to finish with a sketch.

Use `arrange` in a scene to group related edits by part. In the sound and batch menus the same list goes in `{kind:"arrangeParts", parts:[...]}`. This example repeats a previously defined hook and adds a small EQ move and a bass pickup.

```json
[
  {"partId":"lead","fill":[{"motifId":"hook","sectionIds":["chorus","return"]}],
   "eq":[{"id":"presence","hz":2300,"db":1.5,"width":0.5}],
   "curves":[{"id":"lift","target":"effect.presence.postGainDb","points":[[0,0.5],[30720,0.5625]]}]},
  {"partId":"bass","notes":[[15120,210,43,0.58]]}
]
```

Each fill must fit complete cycles of the motif. For a partial phrase use an explicit placement. Use absolute ticks for extra notes and linear curve points. Values on curves are normalized to 0–1. Add a band or curve only for a musical reason. Inspect existing lanes first and use explicit replacement operations to change them. Keep unrelated changes separate so a mistake only requires retrying one idea.

Use `inspect_native_score` once to compare MIDI events across relevant part IDs and optional section IDs. Check omission counts. Read a specific part or motif for note IDs and use `inspect_editable_sound` for controls. Reuse facts until the score changes.

For a whole key change use one batch operation such as `{"kind":"transposeParts","partIds":["bass","pad","lead"],"semitones":2}`. Pick only pitched parts that should move. This shifts free notes and each placed motif once across the entire arrangement. For a local change use the section or motif tools instead.

All batch/scene/theme/shape tools accept optional `inspect: { sectionIds: [...], soundPartIds: [...] }` (up to three each). Use it to verify a coherent edit without another model round trip. An inspection failure with `committed: true` means the music already changed: retry the read, not the edit with a new key. Replaying an identical step key is idempotent; changed arguments with that key are a conflict. A section-specific request cannot use global sound/routing changes to bypass its scope. Keep existing melody/bass and shared dependencies protected.

The advertised tools stay compact: `compose_native_scene` remains available throughout construction and revision. Later scenes add motifs/placements to existing part IDs without repeating parts or removing the seed. Use `select_native_tools` with `sound` for `configure_native_sound` (patch/mix/effects/automation/shared ambience), `batch` for the complete low-level operation set, `beat-form` for the older beat builder, `library` for connected resources, or `sdk` for raw schema details; `none`/`scene` returns to incremental composition. Scene, sound and batch are alternative menus, not cumulative. Tools remain validated and registered across selection/recovery. Section automation points must include exact section start/end ticks, preserve the end value and any incoming linear boundary value, and use normalized 0–1 values rather than patch Hz/ms/dB. Inspect the existing curve before shaping it.

Finish through a short evidence loop: choose the highest-impact unresolved critic finding, inspect the named material once, apply a coherent targeted batch, verify its actual notes/curves and preserved material, then review the final score. A justified no-change decision is valid; repeated unrelated inspections are not musical development. Use the current finishing checklist and retained findings, not older score snapshots. Aim for useful reviewed work before 50 turns without dropping explicit requirements. An unusable critic result is not approval: format recovery is bounded and still consumes the ordinary call/cost allowance. Do not request repeated reviews of an unchanged valid result. Update task checkboxes and discovery references as bookkeeping; put changed musical requirements in the actual plan/goals, not only in `unfinishedTasks`. Stop optional exploration when the requested music is complete.

Continue later tick scenes for new section material. When low-level edits are needed, select `batch` for `apply_native_batch`: `harmonizeSection` writes chosen chord voicings over a cycle and `sequenceSectionPattern` writes expressive velocity/timing on MIDI instruments. Both join the notes a part already has in that section; set `replace: true` to write over them, for example when thinning a busy section. Individual motif and note operations handle other details. The older `compose_native_form` is available only through the optional beat-form menu; it is not required preparation for a scene. Keep stable IDs/step keys, inspect actual differences in at least two sections and refine omissions before ending. Correct a definite rejected write with fresh corrected arguments; never reissue an uncertain effect or a committed edit under a new key.

Read this skill once. Retained local guidance remains valid when its original exchange is compacted. Do not repeat the plan or read the same instructions while the seed remains unchanged. Inspect only the specific control needed, construct with validated settings you know, then refine the confirmed music. A missing optional patch detail is not a reason to delay all composition.

Use sections to give the piece a beginning, development and ending. Prefer distinct roles and instrument colors over copies of one phrase. Define motifs as reusable note relationships, place them in sections, then vary later occurrences deliberately. Inspect a section's onset, overlap and range measurements before declaring its development complete. `developSectionNotes` can alter notes in one section while preserving crossing material elsewhere. `silenceSectionClips` and `setSectionClipGain` split once-only and exactly representable looping clips at section edges while preserving source phase elsewhere; pass `regionId` to edit one clip rather than every clip on that part. A loop whose sample duration cannot map to an integer tick is rejected instead of approximated. `moveSectionClip` retimes one fully contained clip without changing its source offset; `shiftSectionClip` shifts and crops only the chosen section of a crossing clip, retaining original phase and both outside intervals. `editSectionAutomation` splices stepped/linear points with exact boundary values. Sloped easing cannot be split without changing its behavior outside the selection. Beatbox8 is an on/off drum grid: notes use only MIDI 36/38/42/46, sixteenth-step beat positions, quarter-beat duration and velocity 1. Pitched instruments can use expressive velocity and duration. Device/effect parameter names and ranges are in `native-sound-design` and the capability inspector. Route only through supported operations; if a requested device or sample cannot be validated, choose a supported alternative and say so.

For a precise answer or changed ending in only one placement, inspect its original motif and use `varyMotifInstance.noteEdits` with source-note IDs. Omit, move, repitch, resize or reshape the specific notes in a cloned motif; other placements keep their original notes. An unchanged edit is rejected.

Owned sources are optional. A placed interval is only “placed/referenced,” never “audibly used” until its selected bytes and a future render are checked. Do not invent sample IDs, presets or rights metadata. Make assumptions explicit in the structural explanation. No native audio is available in this milestone; do not claim to have listened or judged mix quality.

Read `references/creative-development.md` when deciding density, palette, a defining event or development. Use `search_native_examples` and `read_native_example` selectively; their original canonical forms are unheard references, not templates. Save selected reference IDs and exact chosen resource identities through `record_native_creative_state` before large mutations so they survive context compaction and restart.

## Harmony, phrases and groove helpers

Let the tools do the arithmetic. `chordProgression` (a `harmony` entry in `compose_native_scene`, or an operation in `apply_native_batch`) writes chords and an optional bass line from chord symbols into sections where those parts are still silent:

```json
{ "kind": "chordProgression", "sectionIds": ["verse", "chorus"], "key": "E major",
  "chords": [{ "symbol": "E", "bars": 2 }, { "symbol": "Aadd9", "bars": 2 }],
  "comp": { "partId": "keys", "pattern": "broken", "register": "mid", "voices": 4, "extensions": "as-written" },
  "bass": { "partId": "bass", "pattern": "syncopated" },
  "feel": { "swing": 0.5 },
  "ending": { "symbol": "E6", "bars": 1 } }
```

Comp patterns: sustain, stabs, backbeat, pulse-quarters, pulse-eighths, arpeggio-up, arpeggio-updown, broken, waltz. Bass patterns: roots, root-fifth, syncopated, pulse-eighths, octaves, walking. With a key, added 7ths/9ths and walking approaches stay in the key. Rhythmic patterns repeat a cycle of up to 8 bars; sustained chords up to 16. The cycle repeats through every listed section; `ending` replaces the last bars of the last listed section with one held chord and its bass note, so the piece lands on purpose instead of stopping mid-cycle.

Drums: give the drum part a kit and let a scene `grooves` entry write it. The kit is pinned for you, and the groove has ghost notes, dynamics, the style's swing and a fill that closes each listed section:

```json
{ "parts": [{ "id": "drums", "name": "Drums", "role": "percussion", "kit": "brush-kit", "gain": 0.7, "pan": 0 }],
  "grooves": [{ "partId": "drums", "sectionIds": ["verse", "chorus"], "style": "boom-bap", "density": "medium", "fill": "snare-roll" }],
  "space": "room" }
```

Styles: boom-bap, four-on-the-floor, two-step, half-time, funk, straight-pop, trap, brushed-waltz, shuffle. Use a different density or style in a later section for contrast. Without a library, a Beatbox8 recipe part takes the same groove as straight steps. `space` ("room" or "hall") adds one shared reverb and a send per part by role; later scenes only add sends for new parts. A part can also take a GM `instrument` (for example `acoustic-piano`, `string-ensemble`, `fingered-bass`) instead of a recipe.

Keys are short strings: `"D minor"`, `"Bb dorian"`, `"F# harmonicMinor"` (modes: major, minor, dorian, phrygian, lydian, mixolydian, locrian, harmonicMinor, melodicMinor).

Develop a phrase without leaving the key: `varyMotifInstance` or `developSectionNotes` with `"key": "D minor"` and `"diatonicSteps": 2` (up a third in key) or `"invertAround": 62` (mirror around D4). A semitone `pitchShiftSemitones` is a key change; use it only when you mean one.

In scene harmony, `feel:"groove"` uses each section’s drum swing and grid. For drums from an earlier scene, specify swing and grid. Empty sections, mixed feels and straight step machines stay straight. Omit feel for the original straight timing, or set `swing` and `grid` explicitly when the brief calls for a different pocket. Patterns, batch progressions and `developSectionNotes` accept explicit feel. Beatbox8 uses straight steps. Weigh the checklist’s score evidence against the brief.
