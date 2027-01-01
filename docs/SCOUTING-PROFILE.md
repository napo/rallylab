# Standard scouting profile — Data Volley 4.03.13

RallyLab codes reviewed events against a named profile,
`datavolley-standard-4.03.13` (`web/scouting-profile.mjs`), taken from
the Data Volley 4 manual version 4.03.13 supplied by napo. Reference
pages: 16 (correlated skills and composite coding; efficiency),
50–60 (code syntax, skills S/R/A/B/D/E/F, shot types, standard
evaluation tables pp.54–56, start/end zones pp.57–58, extended codes
pp.59–60), 68 (normalization, automatic codes, home `*` vs away `a`).

Guiding rule from the manual (p.50): few data, but certain — better to
rate one skill less than many badly. In RallyLab that means:

- What is observable (contact / missed intervention or outcome /
  no event / undetermined), the skill, team and athlete, and the
  evaluation are separate review steps. An athlete may stay unknown.
- The evaluation is optional. No vote is required to complete a
  review, and confirming a contact never confirms an evaluation.
- A reception error can be a missed intervention with no physical
  contact. It is recorded as a scouting event (`observable:
  no_contact`), never as a fabricated touch by the nearest person,
  and it can be exported (e.g. `*$$R~=`) with unknown jersey.
- The serve → reception → set → attack sequence is contextual help,
  not a mandatory chain. Block, cover, dig, free ball, second-touch
  attack and clips starting mid-rally are reviewed as observed.
  Missing events are never added as confirmed facts.
- No perfect/positive reception or set is inferred from a later set,
  attack or winning attack: manual pp.54–56 define reception quality
  by where the ball arrives (inside/outside 3 m, combinations still
  possible) and set quality by the opposing block (none/1 vs 2/3).
  Remaining proposals (terminal point/error with confirmed outcome,
  serve mirrored from a human-confirmed reception rating, attack
  mirrored from a human-confirmed dig rating, declared missed
  intervention) carry evidence and reason, stay correctable, and
  never become confirmed evaluations by themselves.
- Unknown values are never replaced by invented defaults: unknown
  evaluation stays `~`, unknown jersey `$$`, unknown zones empty.

## Evaluations (manual pp.54–56)

Italian labels and descriptions for every symbol of every skill live
in `EVALUATIONS` in `web/scouting-profile.mjs` and are shown in the
touch review next to the optional evaluation selector. Examples:
reception `#` perfect (all attack combinations possible), `+`
positive (inside 3 m, not all combinations), `!` good (outside 3 m);
set `#` perfect (next attack with no block or one blocker), `+`
positive (block of 2 or 3), `!` user-customizable; attack `!`
coverage (blocked and recovered by the attacking team), `/` blocked
for a point; block `/` invasion; serve `/` very positive (opponent
reception very poor), `#` point.

## Zones (manual pp.57–58)

Zone semantics are per skill (`ZONE_SEMANTICS`): serve start is a
back-court zone (1, 6, 5, 7, 9) and end is where the serve finishes;
reception start is the zone the opponent serve comes from
(1, 6, 5, 7, 9) and end is where the reception is played; attack
start/end are departure/arrival; block zones are the three net zones
(4, 3, 2). Restricted zones are validated: an out-of-profile zone is
refused in review and, if present in old data, makes the event
non-exportable to DVW while staying in JSON/CSV with the reason
declared. Real observed direction stays in the project and CSV;
only human-confirmed schematic zones enter the DVW.

## Teams: A/B, halves, home/away

Squadra A and Squadra B are stable project identities tied to the
calibrated halves. Home/away is a separate match property chosen at
export (`*` home, `a` away, manual pp.52/68): the exporter asks which
of A/B is home. Changing home/away never renames A/B, flips halves
or rewrites annotations.

## Rally interval scope

Summary table, counts, evaluation chains and the rally CSV/DVW all
refer to the same selected interval (`rallyRows`). Events outside it
(for example an old contact at 6.60 s while reviewing 60–75 s) stay
in the project JSON untouched and are declared as outside the
interval in the summary; they never support a vote inside it.

## Differences from OpenVolleyScout parser labels

The vendored OVS parser (`web/vendor/openvolleyscout/`) keeps its own
English evaluation labels (`EVALUATION_LABELS` in
`web/touch-direction.mjs`, reused for round-trip compatibility). The
profile above is the coding reference; where the two differ in
nuance, the manual wins for review and proposals:

| Skill/symbol | Manual 4.03.13 | OVS parser label |
| --- | --- | --- |
| Serve `/` | very positive: opponent reception very poor | `positive_no_attack` (stronger claim) |
| Serve `+` / `!` / `-` | opponent reception poor / good / positive-or-perfect | limited attack / ok no first tempo / free attack (approximations) |
| Reception `+` | inside 3 m, not all combinations | `positive_attack` |
| Reception `!` | good, outside 3 m, not all combinations | `ok_no_first_tempo` |
| Attack `!` | blocked, recovered in coverage | `blocked_for_reattack` (matches) |
| Block `-` / `!` | no easy dig / opponent recovers in coverage | both `poor_opposition_replay` (merged) |
| Dig `!` | positive coverage, attack can be built | `ok_no_first_tempo` |
| Set `!` | user-customizable | `ok` |
| Set `+` / `#` | attack vs block 2–3 / vs block 0–1 | `positive` / `perfect` (no block detail) |
| Free ball `-` / `!` | one obliged attack / sufficient, outside 3 m | `ok_high_set_only` / `ok_no_first_tempo` |

OVS provides parser, serializer and rotation repair only: no rating
inference. See `docs/OPEN-VOLLEYSCOUT-REUSE.md`.

## Verified / still to verify

Verified by automated tests (`tests/scouting-profile.test.mjs`,
`tests/touch-direction.test.mjs`, `tests/evidence-dvw.test.mjs`):
profile labels, context window clamping, no-contact reception error
export, contact vs evaluation separation, per-skill zone validation,
interval filtering of table data/CSV/DVW/chains, non-exportable
events signalled and kept in CSV, serve mirror, and export →
re-read with the vendored OVS parser comparing skills, evaluations,
times and unknown jersey. The OVS parser is the independent reader
available here; it is not Data Volley itself.

Still to verify: opening the exported DVW in Data Volley Reader
(proprietary, not available in this environment). Unknown
evaluations are exported as `~` and re-read as unknown by the OVS
parser, with a diagnostic per event; if the Reader rejects `~`,
those events must be treated as non-exportable and remain available
in JSON/CSV — the export status already lists them. No training or
model changes were made for this profile work.
