# Guided player identification - agreed direction, not implemented yet

The coach can initialize identity at the start of every set by assigning jersey numbers on an overhead court. Each team is viewed from its own end line: front row 4, 3, 2; back row 5, 6, 1. These are rotation positions at a rally boundary, not fixed locations during play.

The application needs separate state for the six rotation slots and the six athletes physically on court. A libero already on court must be linked to the regular player being replaced; the libero must not become an extra seventh athlete or occupy a regular-player slot in DVW lineup columns.

Suggested interaction:

1. Select the set, each team's physical court half, six starting numbers and, where known, setter number.
2. Confirm libero identity/number from the different shirt; allow a second libero where relevant.
3. If the libero is already present, identify the regular player being replaced.
4. Track movement automatically, treating starting order and jersey identity as constraints rather than fixed coordinates.
5. Propose ordinary substitutions or libero exchanges when entrances/exits are detected. Ask the coach to confirm in/out numbers and the timing window.
6. If occlusion or an off-screen entrance prevents identification, flag the uncertain identity rather than assigning a number silently.
7. On a side-out, update the rotation state from confirmed scoring/serving state, not just apparent movement.

Ordinary substitutions and libero exchanges must be represented by different events. The former can generate DVW substitution rows; the latter update physical presence while the regular six-player lineup remains consistent with OVS/DataVolley conventions. All automatic suggestions retain evidence and require review when ambiguous.

Current version 0.3.0 provides review and DVW export but does not yet implement this onboarding, exchange detection or lineup state machine. Unknown lineups are exported empty.
