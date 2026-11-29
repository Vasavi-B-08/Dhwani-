# Dhwani Phase 2 evaluation results

These are synthetic vibration-only results from the committed protocol. Each
of seeds 2026–2045 regenerated all 20 machines and created a new stratified
split. Every run had 12 calibration machines (4 per cohort) and 8 test
machines (2 healthy, 3 ageing, 3 fault). All 20 runs met the calibration
false-alarm budget; no seed was omitted.

The table's warning value is the mean of the per-seed median warning days.
The range is the min–max range across the 20 seed-level values. False alarms
are counts among the 8 test machines; missed failures are counts among the 3
fault test machines.

| Method | Baseline | Mean false alarms (range) / 8 | Mean missed failures (range) / 3 | Mean median warning days (range) | Seeds with warning median |
|---|---|---:|---:|---:|---:|
| Dhwani | Score-gated, 14-day lag | 1.15 (0–3) | 0.00 (0–0) | 20.65 (20–21) | 20/20 |
| RMS | Score-gated, 14-day lag | 1.25 (0–3) | 0.00 (0–0) | 14.15 (12–16) | 20/20 |
| Dhwani | Frozen baseline ablation | 1.25 (0–3) | 0.00 (0–0) | 20.35 (19–21) | 20/20 |
| RMS | Frozen baseline ablation | 1.30 (0–3) | 0.00 (0–0) | 12.85 (11–14) | 20/20 |

## Reading the result

Under the protocol's rule, **Dhwani beats RMS** for the headline score-gated
baseline: its mean false-alarm count is lower, missed failures are equal, and
its mean median warning time is higher. The frozen-baseline ablation also
meets that rule. These are results for this seeded simulator and protocol,
not evidence of real-world machine performance.

There are only five non-fault machines in each test split, so one false alarm
is a coarse change in the per-seed test rate. The 20-seed mean and range are
the main evidence. The deck's `1 of 20` versus `6 of 20` false-alarm figures
use a different denominator and are not reproduced by this evaluation:
the measured means here are 1.15 versus 1.25 false-alarm machines out of 8
test machines per seed. The 20.65-day warning result also differs from the
deck's 14-day example; it is the simulator's mean of per-seed medians under
the explicitly defined test split and alert rules.

### Seed 2026 example only

| Method | Baseline | Selected threshold | Test false alarms | Missed failures | Median warning days |
|---|---|---:|---:|---:|---:|
| Dhwani | Score-gated | 13.0026 | 1/8 | 0/3 | 21 |
| RMS | Score-gated | 1.0908 | 1/8 | 0/3 | 15 |
| Dhwani | Frozen | 21.4271 | 1/8 | 0/3 | 21 |
| RMS | Frozen | 1.5010 | 1/8 | 0/3 | 13 |

Seed 2026 is an example, not the headline. Each fitted state model used 84
calibration windows and seven features.

## Implementation caveat

During the evaluation, scikit-learn emitted multiple `ConvergenceWarning`
messages for the protocol-configured autoencoder. The LBFGS optimizer reported
an abnormal termination before its 500-iteration limit for those fits. The
run used the returned models without changing the protocol or tuning on test
machines; this limits how confidently the autoencoder component can be
interpreted. The result above remains the measured output of that committed
run, and any optimizer or feature change should be approved and evaluated as a
separate experiment.

## Committed artifacts

- `phase2_runs.csv`: all 80 seed/method/baseline rows, including split sizes,
  feature and training counts, calibration status, selected threshold, and
  test metrics.
- `phase2_scores_seed_2026.png`: normalized Dhwani score and the 1.0 alert
  line for the lowest-ID fault and ageing test machines in seed 2026.
