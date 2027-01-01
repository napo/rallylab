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
- Rating rule (profile `datavolley-standard-4.03.13`, see
  `docs/SCOUTING-PROFILE.md`): no perfect/positive reception or set
  is inferred from a later set/attack or a winning attack (manual
  pp.54-56 define those qualities by ball arrival and opposing
  block). A vote is proposed only from a human-confirmed rally
  outcome, a serve mirrored from a human-confirmed reception rating,
  an attack mirrored from a human-confirmed dig rating, or a declared
  missed intervention; proposals carry evidence/reason and stay `~`
  in the DVW until a human confirms or corrects them. Evaluation is
  optional and separate from contact confirmation.
- Direction of confirmed serves/attacks comes from observed ball points
  only; estimated/bridge points are context, never evidence. Zones are
  floor projections of an airborne ball and stay unknown when the
  projection is implausible.

Still missing for full DVW parity, and deliberately not invented:
rosters/lineups/rotations, attack combinations and setter calls, ball
type/tempo, blockers count, subzones. They remain empty/`~` with
diagnostics in the export manifest.
