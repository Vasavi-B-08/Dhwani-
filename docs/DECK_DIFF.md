# Round-1 deck claims vs. Phase 2 evidence

## Scope

The round-1 deck file was not present in the repository. This comparison
covers the four claims named in the request; it cannot certify that every
claim on other deck slides has been reviewed. The measurements below are
from the committed synthetic Phase 2 evaluation, seeds 2026–2045, and are
not field results. The full table and definitions are in
[`phase2_summary.md`](./results/phase2_summary.md) and
[`EVALUATION_PROTOCOL.md`](./EVALUATION_PROTOCOL.md).

## 1. “14 days” of warning

**Measured:** Dhwani's mean of per-seed median warning days was **20.65 days**
(range **20–21**) on this synthetic test. RMS was **14.15 days** (range
**12–16**). The Dhwani result does not reproduce the deck's exact 14-day
number; it is 6.65 days higher in this particular synthetic evaluation.

**Corrected claim:** “On the committed synthetic evaluation, Dhwani's mean
per-seed median warning was 20.65 days (20–21); this does not establish a
14-day warning in real machinery.”

## 2. “1 of 20 vs. 6 of 20” false alarms

**Measured:** Dhwani averaged **1.15 false-alarm machines out of 8 test
machines per seed** (range **0–3**); RMS averaged **1.25 out of 8** (range
**0–3**). Each seed's test set contains 8 machines, not 20. The numbers are
means over 20 newly generated and split fleets, so they cannot be compared
as if they were counts out of the deck's 20-machine denominator.

**Corrected claim:** “With 8 held-out machines per seed, the 20-seed mean was
1.15 Dhwani false alarms versus 1.25 RMS false alarms; the deck's 1/20 and
6/20 figures were not reproduced by this protocol.”

## 3. “RMS cries wolf on drift”

**Measured:** The committed results retain total test false alarms, not
false alarms broken out by healthy versus ageing cohort. Total means were
**1.25/8 for RMS** and **1.15/8 for Dhwani** under the headline baseline.
That is a 0.10-machine difference and does not show that RMS specifically
alerts on ageing drift. No cohort-specific false-alarm count is claimed here.

**Corrected claim:** “This run found 1.25 total RMS false-alarm machines out
of 8 test machines per seed, but did not measure or establish that those
alarms were specifically caused by ageing drift.”

## 4. Benefit from the 14-day-lagged baseline

**Measured:** For Dhwani, the score-gated lagged baseline versus the frozen
baseline had mean median warning days of **20.65 vs. 20.35** (**+0.30 days**),
mean false alarms of **1.15 vs. 1.25** (**-0.10 machines per 8**), and
**0 vs. 0** missed failures. RMS also changed between its score-gated and
frozen versions: warning days were **14.15 vs. 12.85** (**+1.30 days**) and
false alarms **1.25 vs. 1.30** (**-0.05 machines per 8**), with no missed
failures in either version. These are descriptive means; no significance
test was performed.

**Corrected claim:** “In this synthetic run, the score-gated baseline was
associated with a small Dhwani improvement over frozen baseline (0.30 more
warning days and 0.10 fewer false alarms on average), but it does not show a
large or uniquely Dhwani-specific benefit.”
