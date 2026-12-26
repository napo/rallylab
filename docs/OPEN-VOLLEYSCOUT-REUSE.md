# OpenVolleyScout reuse in RallyLab — audit (2026-12-26)

Vendored code (`web/vendor/openvolleyscout/`, source commit and licence in
`SOURCE.json`, AGPL-3.0-or-later, behaviour unchanged):

| File | Origin in napo/openvolleyscout | Reused for |
|---|---|---|
| `parser.mjs` | `src/features/import/parser/datavolley-parser.ts` | DVW round-trip verification on export (`web/dvw-export.mjs`); skill codes S/R/E/A/B/D/F, evaluation labels per skill, start/end zone and subzone positions, point rows (`*p25:23`) |
| `serializer.mjs` | `src/features/export/datavolley/serializer/datavolley-serializer.ts` | Writing the `.dvw` model (teams, players, sets, scout rows) |
| `static-rotation-repair.mjs` | `src/features/import/parser/static-rotation-repair.ts` | Rotation repair on imported DVW |

What OpenVolleyScout does **not** provide, verified in the vendored code:
no rating inference, no point/error detection, no reception-quality
scoring, no direction tracking. Those stay RallyLab proposals for human
confirmation, using OVS semantics so values mean the same in both tools:

- Evaluation labels per skill are mirrored in `web/touch-direction.mjs`
  (`EVALUATION_LABELS`, from the parser's table): e.g. reception `+` is
  `positive_attack`, `#` is `perfect_pass`; attack `!` is
  `blocked_for_reattack`, **not** "dug"; serve `/` is
  `positive_no_attack`.
- Zones use the DataVolley layout per half (`courtZone`), written by the
  serializer at the fixed start/end positions the parser reads back.
- Rating rule: a vote is proposed only when a human-confirmed rally
  outcome (point/error, winner side) or a confirmed touch chain
  (reception → set → attack, set → attack, serve mirrored from a
  confirmed reception rating, attack mirrored from a confirmed dig
  rating) supports it. Otherwise the rating is explicitly unknown with
  the reason, and stays `~` in the DVW until a human confirms or
  corrects it. The next recorded touch alone never supports a vote: a
  gap over 1.6 s is treated as a probably missing touch.
- Direction of confirmed serves/attacks comes from observed ball points
  only; estimated/bridge points are context, never evidence. Zones are
  floor projections of an airborne ball and stay unknown when the
  projection is implausible.

Still missing for full DVW parity, and deliberately not invented:
rosters/lineups/rotations, attack combinations and setter calls, ball
type/tempo, blockers count, subzones. They remain empty/`~` with
diagnostics in the export manifest.
