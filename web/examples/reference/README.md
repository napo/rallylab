# Reference sample 1

Three exact source frames from the included 60 fps clip: original times 132, 133,
133.666667 seconds (analysis indices 0, 3, 5). Rebuild with `npm run reference:prepare`.
This overwrites only the bundled starter sample, never an exported review.

`sample.json` preserves the six original frames and adds twelve identity slots,
three reference frames, and **three manually drawn draft boxes for one athlete**
(the rightmost player). These boxes were drawn visually, not copied from detections.
`near-1` is a temporary identity, not a confirmed rotation position or jersey.
The other eleven identities are **unreviewed**, not assumed hidden or out of frame.
No reference is complete; no global accuracy is reported. The sample needs human
review, full annotation and a second independent check before a benchmark claim.

Open Tracking → “Apri campione annotato parziale”. Assign the formation and stable
identities, redraw or copy/correct proposals, mark fully hidden/out-of-frame
athletes without boxes. Partially visible athletes get a box around visible pixels.
Complete a reference only when all twelve states are reviewed. Turn off detection
boxes when drawing independent references. Copied boxes retain their provenance.
Export the review JSON to keep work; reopening is explicit, there is no autosave.

`dataset.json` records image/video hashes and places the **whole recording** in the
evaluation group. Training and validation require different recordings/sessions;
none are supplied. Do not split this two-second clip or adjacent rallies across
train, validation and evaluation. Do not train on corrected evaluation labels.
