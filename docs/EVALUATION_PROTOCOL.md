# Dhwani Phase 2 — Evaluation protocol

**Status:** frozen before Phase 2 ML implementation and result generation.

This protocol evaluates the simulator in `simulator/generate.py`. All results
are synthetic vibration-only results, not field validation. No features,
model settings, or thresholds may be changed after inspecting test-machine
outcomes. A proposed change requires approval, a protocol amendment, and a
new calibration-only fit.

## Reproducible runs and machine split

The headline is the mean and range over 20 complete runs. Run seeds are the
integers 2026 through 2045, inclusive. For each seed:

1. Regenerate the full fleet with `generate_fleet(seed)`.
2. Create a separate split RNG with seed `seed + 100000`.
3. In the fixed order healthy, ageing, fault, independently permute each
   cohort's machine IDs. The first 4 in each permutation are calibration; the
   remainder are test.
4. Reuse that split for Dhwani, RMS, and both baseline policies.

The simulator has 6 healthy, 7 ageing, and 7 fault machines. Each seed has 12
calibration machines and 8 test machines:

| Cohort | Calibration | Test |
|---|---:|---:|
| Healthy | 4 | 2 |
| Ageing | 4 | 3 |
| Fault | 4 | 3 |

Only calibration machines may determine load-state centroids, pooled model
parameters, component scales, or alert thresholds. Test labels and outcomes
are held by the evaluator and cannot select or change any of these.

Seed 2026 is one example run, not the headline. Report all seed-level values
and the 20-seed mean and min–max range. If a seed has no detected fault, its
warning-day median is `N/A`, not zero; report the number of seeds with a
defined median alongside missed failures.

## Feature extraction and load states

The feature extractor receives a sensor window's samples, sample rate, and
BPFO metadata. It receives no cohort or day fields. The evaluator keeps
cohort and day labels separately for stratification and metric calculation.
The scorer processes per-machine ordered features and inferred load states; it
receives no evaluator labels or fault-day marker.

Use seven features:

1. RMS.
2. Peak absolute amplitude.
3. Crest factor.
4. Fisher excess kurtosis.
5. Natural log of signal energy from 0 Hz inclusive to 500 Hz exclusive.
6. Natural log of signal energy from 500 Hz inclusive to 900 Hz inclusive.
7. Natural log of summed envelope-spectrum power within 1.5 Hz of 1x, 2x,
   and 3x BPFO.

For each log-energy feature, use `log(max(energy, 1e-12))`. Skewness is
dropped. Individual band energies are combined into two broad bands, and the
three BPFO harmonic energies are combined into one feature.

Estimate shaft speed from the largest non-DC spectral peak below 100 Hz in
each raw window. Fit a two-centroid K-means model on calibration machines'
first-14-day speed estimates only, with `n_init=10` and
`random_state=seed`. Assign later windows to the nearest fixed centroid.
Cohort, machine name, and day number are not clustering inputs. The inferred
states represent different speed/load regimes, so ordinary load changes are
compared within a regime.

## Per-machine baseline and eligible training data

Each machine's initial feature mean and population standard deviation use
exactly that machine's first 14 windows. Standardize the feature rows with
those machine-specific statistics, flooring standard deviation at `1e-6`.
The fixed rule is identical for calibration and test machines. Test
machines' first 14 windows initialize only their own normalization; they
never fit pooled models or select thresholds.

The fault onset day is never used to select training rows. Calibration model
training uses only calibration machines' first-14-day windows. Test
machines' first-14-day windows are used only for their own initialization.
With one window per day and alternating states, each machine contributes 7
windows per state. Thus each pooled per-state model fit has **84 standardized
windows** (12 calibration machines x 7 windows) and **7 features**. No
post-day-14 rows fit the pooled covariance or autoencoder.

### Headline: score-gated lagged baseline

The pooled covariance models and autoencoders are fit once and remain frozen.
The per-machine mean and spread may update slowly under this fixed,
label-free rule:

- After scoring sequence position `t` and applying its alert rule, begin at
  `t=29` and consider only that machine's window at position `t-14`. This
  means the first candidate is position 15, exactly 14 days old, and avoids
  reusing any of the initial positions 1–14. Sequence positions are one-based
  and correspond to operating days in this simulator.
- Accept the update only if no alert fired for that machine on positions
  `t-13` through `t`, inclusive.
- Update mean as `mean_new = 0.99 * mean_old + 0.01 * sample`.
- Update variance as `var_new = 0.99 * var_old + 0.01 *
  (sample - mean_old) ** 2`; floor resulting standard deviation at `1e-6`.

The rule sees only ordered windows and prior alert history; it never consults
cohort labels or the simulator's day-35 fault marker. A fault that remains
below threshold may pass the gate and later be absorbed. This is an accepted
limitation of the headline policy; report any warning-time loss it causes.

### Ablation: frozen per-machine baseline

After initialization from the first 14 windows, never update per-machine
baseline statistics. This is a predeclared ablation, not the headline.
Calibrate its thresholds independently on calibration machines, under the
same false-alarm budget as the headline.

## One scoring pipeline and the RMS comparator

For each inferred state, fit exactly one pooled Ledoit-Wolf shrinkage
covariance on its 84 standardized calibration normal windows. Its score is
the square root of squared Mahalanobis distance. Fit one small autoencoder
per state on the same windows using a seven-input, three-hidden-unit
`MLPRegressor`: `tanh` activation, `alpha=0.1`, `solver="lbfgs"`,
`max_iter=500`, and `random_state=seed`. Its score is mean squared
reconstruction error.

Scale each component by its linearly interpolated 95th percentile on the
calibration normal training windows, with a scale floor of `1e-8`. The raw
Dhwani score is the equal-weight mean of the two scaled components. For each
seed, method, and baseline policy, choose a threshold using calibration
trajectories only. Divide subsequent raw scores by that threshold so the
reported alert line is **1.0**.

The plain RMS comparator uses the same machine-specific baseline policy and
its one-sided score `max(0, (RMS - baseline_mean) /
max(baseline_std, 1e-6))`. Calibrate its threshold separately, using the same
calibration machines and false-alarm budget.

An alert occurs only when the normalized score is **strictly greater than
1.0 on two consecutive daily windows**. The first day that can be scored is
day 15; this is the first eligible scoring day, not an emitted alert. With the
two-day rule, the earliest possible emitted alert is day 16.

## Calibration budget and threshold selection

The budget is at most **1 false-alarm machine among 12 calibration
machines**, for each method and baseline policy. Search sorted unique
calibration raw-score values and choose the lowest threshold that meets the
budget after applying the two-consecutive-day rule. Replay the baseline-update
gate for each candidate threshold, because alert history controls updates.
Choose thresholds separately for Dhwani and RMS. If no candidate meets the
budget, report calibration failure; do not inspect test outcomes to repair it.

Test resolution is coarse: there are only **5 non-fault test machines** (2
healthy and 3 ageing), so one false alarm changes that subset's rate by 1/5.
Report false-alarm counts out of all 8 test machines as requested, and make
the 20-seed mean and range—not a single split—the main evidence.

## Definitions, summary, and decision rule

- **False alarm:** any alert on a healthy or ageing machine, or any alert on a
  fault machine before day 35. Count each machine at most once.
- **Warning days:** for each fault machine alerted on or after day 35,
  `60 - first alert day on or after day 35`.
- **Missed failure:** a fault test machine with no alert before day 60. An
  alert first emitted on day 60 is a miss under this definition. It also has
  zero warning days under the warning formula; report both outcomes rather
  than changing either boundary.
- **Reported metrics:** for every seed, method, and baseline policy, report
  false alarms out of 8, missed failures out of 3, and median warning days
  over alerted fault machines where defined. Report seed-level rows and the
  20-seed mean and min–max range for each metric. Report the count of seeds
  with a defined warning-day median. Seed 2026 is an example only.

Declare **“Dhwani beats RMS”** only if the 20-seed means show no more false
alarms, no more missed failures, and no fewer median warning days than RMS,
with a strict improvement in at least one metric. If metrics trade off or
Dhwani is no better on any metric, report a mixed result or that Dhwani did
not beat RMS. Do not recast a trade-off as a win.

If results are poor, report them unchanged. Diagnose features, load states,
calibration thresholds, and baseline absorption without retuning on test
machines. Present any proposed change as a separate option for approval; do
not tune toward deck numbers.

## Required artifacts

- `docs/results/phase2_runs.csv`: one row per method, baseline policy, and
  seed, including split sizes, selected calibration threshold, false alarms,
  missed failures, and warning-day median where defined.
- Printed summary: the 20-seed mean and range for both methods and both
  baseline policies, with seed 2026 identified as an example run.
- `docs/results/phase2_scores_seed_2026.png`: two predetermined test-machine
  panels, one fault machine and one ageing machine, showing normalized score
  and the 1.0 alert line. Choose the lowest-ID test machine in each cohort,
  not machines with favorable-looking scores.
- Tests for feature values, pooled fit sample counts, scorer behavior, the
  two-day alert rule, absence of cohort/day inputs to the scorer, and
  calibration/test split stratification and isolation.
