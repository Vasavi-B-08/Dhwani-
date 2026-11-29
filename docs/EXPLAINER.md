# Dhwani Phase 1 — Synthetic bearing simulator

## What this phase builds

Phase 1 generates raw vibration windows for a seeded fleet of **synthetic**
machines. Each machine has a window for every simulated operating day. The
fleet contains 6 healthy machines, 7 ageing machines, and 7 fault machines,
generated with seed 2026. These are computer-generated signals, not
measurements from real machines or a claim of field performance.

The simulator distinguishes operating variation from damage:

- Healthy machines switch between light and heavy loads. The modes change both
  shaft speed and signal amplitude, so normal shifts can look different.
- Ageing machines gradually gain vibration at shaft rotation frequency. They
  have no simulated bearing impacts.
- Fault machines receive repeating impacts at BPFO, beginning on day 35 and
  growing non-linearly to the simulated failure day, day 60. The early impacts
  are intentionally small enough to overlap normal BPFO-band energy.

The signal assumptions are intentionally visible in `simulator/generate.py`.
The simulated bearing has eight rolling elements, a ball-to-pitch-diameter
ratio of 0.25, and a zero-degree contact angle. That geometry makes BPFO three
times shaft speed. Light and heavy modes use shaft speeds of 18 Hz and 24 Hz.
The impact ring-down is centered at 700 Hz. These are chosen simulation
parameters, not measurements of a particular loom or bearing.

Each machine has a distinct seeded baseline and broadband noise level. Windows
also include shaft harmonics and a varying, non-fault periodic modulation near
BPFO. That modulation represents nuisance vibration such as gear mesh or
looseness; it is a smooth oscillation, not an injected bearing impact. These
nuisance signals make healthy BPFO-band energy small, non-zero, and variable,
so a future scorer cannot get a perfect result by treating any BPFO energy as a
fault.

**Only the vibration channel is simulated**, sampled at 4096 Hz. The separate
16 kHz microphone/audio channel from the product concept is not simulated.

## Architecture

```text
Fixed seed and synthetic machine profiles
                  |
                  v
simulator/generate.py -- raw daily windows + operating metadata
          |                 |                      |
          v                 v                      v
  Fleet RMS plot     One-machine RMS plot    Envelope spectrum waterfall
          |
          v
SyntheticSensorAdapter -- SensorWindow stream for later feature extraction
          ^
          |
tests/test_simulator.py -- reproducibility, operating modes, fault physics
```

The adapter exposes samples, machine/day identity, sample rate, load mode,
shaft speed, and BPFO. It deliberately does not expose the synthetic cohort or
fault severity, so a later scorer can consume observations without being
handed the answer. A future CWRU, MIMII, or IMS adapter can implement the same
`iter_windows()` contract. Those real-data adapters are not part of this phase.

## Files and outputs

- `simulator/__init__.py`: marks the simulator as an importable Python package.
- `simulator/generate.py`: defines seeded machine profiles, load modes, bearing
  geometry, raw windows, nuisance signals, fault impacts, the common
  sensor-adapter interface, envelope analysis, and plot functions. Running it
  writes three plots under `simulator/outputs/`.
- `simulator/outputs/fleet_waterfall.png`: one daily RMS trace per machine.
- `simulator/outputs/machine_20_health.png`: one fault-cohort machine's RMS
  trend, with fault-start and simulated-failure markers.
- `simulator/outputs/machine_20_envelope_waterfall.png`: one faulted machine's
  envelope-spectrum magnitude by day. The overlay labels 1x, 2x, and 3x BPFO.
- `tests/test_simulator.py`: checks seeded and distinct machine profiles,
  load-mode variation, gradual ageing, small overlapping early fault energy,
  BPFO energy variability and growth, adapter output, and plot validation.
- `requirements.txt`: lists NumPy for signal generation and FFTs, Matplotlib
  for plots, and pytest for tests. The envelope calculation uses NumPy's FFT,
  so it does not need SciPy.
- `.gitignore`: keeps Python cache files out of Git.

## Run and verify

From the repository root, install the listed packages if needed, then run:

```powershell
python -m simulator.generate
python -m pytest -q
```

The generator prints the fleet size, cohort split, fixed seed, and plot paths.
All three plots say `SYNTHETIC DATA`. The tests check that healthy BPFO energy
is non-zero and variable, early fault energy overlaps the healthy range, later
fault energy rises, and ageing drift does not create BPFO impacts or meaningful
BPFO-band growth.

This phase does not train a model, issue alerts, calculate warning days, or
report false-alarm rates. Those are evaluation questions for Phase 2; no result
is inferred from these plots.

## Phase 2 — ML scoring and evaluation

The Phase 2 scorer is one fixed pipeline applied to the synthetic raw windows.
`ml/features.py` extracts seven values from each window: RMS, peak, crest
factor, excess kurtosis, two broad frequency-band energies, and combined
envelope energy near the first three BPFO harmonics. Its public feature
function accepts samples, sample rate, and BPFO metadata—not cohort labels or
day numbers. `ml/evaluate.py` obtains each window through the sensor adapter,
keeps labels on the evaluation side, and estimates shaft speed from the raw
signal.

`ml/evaluate.py` creates a fresh stratified calibration/test split for each
seed. The load-state model is fitted from calibration machines' first 14 days
of estimated shaft speed only. Each machine's first 14 feature windows set
its own mean and spread. After that normalization, each state model is fitted
on 84 calibration windows with seven features. Test machines never fit the
pooled models or choose thresholds.

`ml/scoring.py` fits one Ledoit-Wolf covariance model and one small
autoencoder for each inferred state. Their scaled scores are averaged into a
single Dhwani score. The comparator uses only the normalized RMS feature.
Thresholds are selected independently for each method and baseline policy,
using calibration machines and the same false-alarm budget. The emitted
alert requires two consecutive daily scores strictly above the normalized
line at 1.0.

The headline baseline slowly updates from a window 14 days old, and only
while no alert has fired during the most recent 14 positions. The predeclared
frozen-baseline comparison never updates after the first 14 windows. This
score-gated update cannot know whether an unseen sub-threshold change is a
fault; it can absorb slow changes, so its warning-time impact must be reported.

`docs/EVALUATION_PROTOCOL.md` defines the complete experiment before results
are run. Once the code and tests are committed, `python -m ml.evaluate` runs
seeds 2026–2045 and writes a CSV table and a score plot under
`docs/results/`. These are synthetic results, not evidence from real machines.
The evaluation summary must report means and ranges across all 20 regenerated
fleets, and keep seed 2026 as an example rather than the headline.

### Phase 2 files

- `ml/__init__.py`: marks the scoring code as an importable Python package.
- `ml/features.py`: turns one adapter-provided vibration window into the
  seven protocol-defined numeric features and estimates shaft frequency for
  load-state grouping.
- `ml/scoring.py`: owns per-machine standardization, pooled state models,
  score fusion, the plain-RMS comparator, and the two-consecutive-day alert
  rule.
- `ml/evaluate.py`: performs reproducible stratified splits, fits only from
  calibration data, selects thresholds only on calibration data, evaluates
  held-out test machines, and creates the required table and plot.
- `tests/test_ml.py`: checks feature shape and values, training eligibility
  and per-state sample counts, the alert boundary, label isolation, split
  stratification, and calibration-only threshold selection.
- `requirements.txt`: includes scikit-learn for covariance shrinkage,
  K-means state grouping, and the small autoencoder.

Run the focused checks before evaluating:

```powershell
python -m pytest tests/test_ml.py -q
```

Only after the implementation commit, run the predeclared evaluation:

```powershell
python -m ml.evaluate
```

## Phase 2 glossary additions

- **Anomaly score**: one value summarizing how unusual a window looks
  compared with that machine's own baseline and the pooled model.
- **Autoencoder**: a small neural network trained to reconstruct normal input;
  unusual input is expected to reconstruct less accurately.
- **Calibration set**: the machines allowed to fit states, pooled models,
  component scales, and alert thresholds.
- **Covariance**: a matrix describing how feature values vary and move
  together in normal examples.
- **Excess kurtosis**: a measure of how strongly a signal has unusually large
  peaks compared with a normal-shaped distribution.
- **False alarm**: an alert on a healthy or ageing machine, or on a fault
  machine before its simulated fault begins.
- **K-means**: a method that groups similar numeric observations around a
  chosen number of centers; here it separates two speed/load states.
- **Mahalanobis distance**: a distance from normal that accounts for feature
  scales and correlations instead of treating every feature independently.
- **Population standard deviation**: the typical spread of all baseline
  windows, calculated without a sample-size correction.
- **RMS baseline**: the machine's typical RMS level, used by the simple
  comparator to measure how far a later RMS value has risen.
- **Shrinkage**: a statistical adjustment that stabilizes a covariance
  estimate when the training sample is small or features are correlated.
- **Standardization**: subtracting a machine's baseline mean and dividing by
  its baseline spread so its features are compared on a common scale.
- **Test set**: held-out machines used only to measure performance after all
  model and threshold choices are fixed.
- **Threshold**: the calibrated boundary above which a score counts as
  unusual; the final normalized alert line is 1.0.
- **Warning days**: simulated days from the first qualifying fault alert to
  the failure day, according to the committed evaluation definition.

## Phase 2 evaluation snapshot

Across seeds 2026–2045, the score-gated Dhwani pipeline averaged 1.15 false
alarms out of 8 test machines, zero missed failures out of 3 fault test
machines, and a 20.65-day mean of per-seed median warning days. The RMS
comparator averaged 1.25, zero, and 14.15 days respectively. The frozen
baseline ablation is reported separately. By the committed decision rule,
Dhwani beats RMS in both baseline comparisons. These numbers come only from
the seeded synthetic simulator; they do not reproduce the deck's false-alarm
denominator or establish real-world performance. Multiple autoencoder fits
emitted LBFGS convergence warnings, which are documented with the metrics in
[`phase2_summary.md`](./results/phase2_summary.md). No model settings were
changed after observing the results.

## Glossary

- **Ageing drift**: a slow change in a machine's baseline vibration, modeled
  here as a gradual increase at shaft rotation frequency without fault impacts.
- **Amplitude**: how large a vibration is.
- **Analytic signal / envelope**: a mathematical way to estimate how the
  strength of a vibration changes over time.
- **Bearing**: a machine part that supports a rotating shaft.
- **Broadband noise**: small random vibration spread over many frequencies.
- **BPFO (ball-pass frequency, outer race)**: the rate at which rolling
  elements pass a defect on a bearing's stationary outer ring. In this
  simulator it is calculated from shaft speed and the stated bearing geometry.
- **Cohort**: a group of synthetic machines following the same condition:
  healthy, ageing, or fault.
- **Deterministic / reproducible**: using the same fixed seed produces the same
  generated windows.
- **Envelope spectrum**: a frequency summary of the vibration envelope. A
  bearing impact that repeats at BPFO can create peaks at BPFO and its integer
  multiples.
- **FFT (Fast Fourier Transform)**: a calculation that expresses a sampled
  signal as its component frequencies.
- **Failure day**: the final simulated day for the fault progression; it is
  not a real-world prediction.
- **Harmonic / 1x, 2x, 3x**: a frequency at one, two, or three times a base
  frequency. Here the base is BPFO.
- **Load mode**: the simulated light or heavy operating condition, each with a
  different shaft speed and vibration amplitude.
- **Modulation**: a repeating change in the strength of a signal. Here a
  non-fault modulation can create energy near BPFO without bearing impacts.
- **Outer-race fault**: simulated damage on the stationary outer ring of a
  bearing.
- **Periodic impact**: a repeated short vibration pulse. The simulator spaces
  fault impacts according to BPFO and gives each a decaying high-frequency
  ring-down.
- **RMS (root mean square)**: one number summarizing the overall size of a
  vibration window; a larger value means stronger vibration in that window.
- **Resonance band**: a frequency range where a structure vibrates strongly
  after an impact. The simulator uses a band around its modeled ring-down.
- **Sample rate**: how many signal values are recorded per second.
- **Sensor adapter**: a small interface that provides machine vibration
  windows in a consistent shape, regardless of whether they come from this
  simulator or a later dataset reader.
- **Seed**: a starting value for the random-number generator that makes
  generated sensor noise repeatable.
- **Synthetic data**: computer-generated data that was not collected from a
  physical machine.
- **Waterfall plot**: a plot that stacks vibration information by machine or
  day so changes can be compared over time.
