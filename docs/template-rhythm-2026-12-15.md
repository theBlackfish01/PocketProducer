# Last Table and Counterweight

The December 15 pass changes two of the nine template choices. Their tempo, length and section boundaries stay the same. Existing drafts can still request `broken-beat-v3` or `trap-v2` and hear their recordings. The new editions have their own scores and MP3s. Mercury Arcade is unchanged.

## What to listen for

- **Last Table** (`broken-beat-v4`, 86 BPM). In [Roy’s Since 1999](https://www.audiotool.com/track/mpbi65mzu/inside), the backbeat gave the syncopated parts room to move. In the new score the snare stays on beats two and four across the groove and return. The bass follows the alternating kicks. Electric keys roll in late and answer with just the top two notes. The E♭maj9, A♭maj7, Fm9 and B♭13 chords share tones across the changes. At the end of bar 12 the suspended chord carries through the drum pickup into the reprise.
- **Counterweight** (`trap-v3`, 144 BPM). The short high notes over a darker held part in [808Leelo’s beat](https://www.audiotool.com/track/trippie_redd_type_beat-q4aqmd/inside) suggested cutting back the bell and making the low line easier to follow. In bars 3–6 the 808 steps down G, F, E♭, D within one register. The snare stays on beat three. A quiet hat answers a stronger one. Listen for the suspension on D7 resolving to F♯ before the return to G minor. Both pieces use original notes and the existing instruments.

## Editing and verification

The two new editions use `starter-grooves.ts` for bass attacks, kit slots, voicings and chord responses. The literal hooks belong to the selected reference. A new composition can still supply different chords, a sparse rhythm or its own bass. Beatbox8 steps remain boolean. Drum gain dips cover isolated hats and return to the base level before the next step. Longer forms omit these dips if the point budget would be exceeded. The fixed grid can still sound mechanical.

The private comparison in `.local/reviews/foundations-2026-12-15/listen.html` switches at the same song position. A reproduces the second take from the December 14 comparison. B uses the new score. Compare just the rhythm section first, then listen again with the lead and answering parts. The recorded pairs match within 0.02 LUFS after encoding.

| Full mix | A integrated LUFS | B integrated LUFS | Change in 30–140 Hz during bars 13–18 |
| --- | ---: | ---: | ---: |
| Last Table | −18.79 | −18.81 | +1.64 dB |
| Counterweight | −18.44 | −18.45 | +1.24 dB |

The band measurements compare RMS energy in level-matched local reference renders. They describe the low end. They cannot establish listening preference or predict the exact sound in Audiotool Studio. For another pass, audition the bar 12 transition and the bell against the hats in Studio before changing the mix again.

Run `pnpm eval:template-previews` with FFmpeg available to regenerate the current library, and `pnpm eval:starters` for offline SDK readback. The test suite pins the historical scores as well as the current references. The comparison page and its separate rhythm tracks stay outside the app bundle.
