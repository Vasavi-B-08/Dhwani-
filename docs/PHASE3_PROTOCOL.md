# Dhwani Phase 3 — NASA IMS real-data check

**Status:** protocol committed before downloading or scoring the selected data.
**No Phase 3 measurements have been produced.**

## Purpose and scope

This is a single-bearing, chronological sanity check of the unsupervised
feature/scoring pipeline on real vibration data. It is not a fleet evaluation,
does not estimate a general false-alarm rate, and cannot validate the Phase 2
20-seed comparison. The target selected for this phase is Set 2, bearing 1,
whose outer-race failure description must be confirmed from the downloaded
archive documentation before analysis.

The Phase 2 results and files are frozen. Phase 3 outputs will be reported
separately and will not be added to or used to revise Phase 2 results.

## Data source and acquisition

Use the public IMS Bearings archive linked from the
[NASA Open Data dataset page](https://data.nasa.gov/dataset/ims-bearings).
NASA describes the data as experiments on bearings provided by the Center
for Intelligent Maintenance Systems at the University of Cincinnati. The
[NASA Prognostics Data Repository](https://www.nasa.gov/intelligent-systems-division/discovery-and-systems-health/pcoe/pcoe-data-set-repository/)
also lists the bearing archive and its citation.

Download the archive from the NASA dataset resource or its NASA-listed
[Bearings ZIP](https://phm-datasets.s3.amazonaws.com/NASA/4.+Bearings.zip).
After approval to proceed, extract it outside the Git repository. Do not
commit the archive or extracted sensor files. The eventual adapter will take
the local extracted-data directory as an argument and fail clearly if the
expected files are absent.

Before feature extraction, record the archive checksum, selected Set 2
directory, channel-to-bearing mapping, timestamp order, sample rate, number
of records, and total elapsed span. Confirm from the archive's own metadata
that bearing 1 is the outer-race-fault target. Do not infer the channel,
failure label, speed, or bearing geometry from score behavior.

## Preflight stop conditions

No score may be produced unless all of these are true:

1. The source archive and documentation identify the selected records as
   Set 2 and identify the selected channel as bearing 1 with an outer-race
   failure.
2. The archive documents the channel mapping and sample rate, and the
   records can be ordered by their timestamps.
3. Shaft speed and the bearing geometry needed to calculate BPFO are
   available from documented metadata. Do not substitute the simulator's
   bearing geometry or estimate BPFO from the known fault outcome. If these
   inputs are unavailable, stop and report that the seven-feature scorer
   cannot be applied as specified.
4. The chronological record span contains at least 14 calendar days for the
   early-data period below, followed by at least two later test records. If
   it does not, stop before training or scoring and ask for approval to
   amend the baseline protocol. Do not silently shorten the baseline.
5. Fit `KMeans(n_clusters=2, n_init=10, random_state=2026)` to shaft-speed
   estimates from the first 10 days. The two centers must differ by at least
   one FFT frequency bin (`sample_rate / samples_per_window`), and each
   cluster must contain at least 84 windows. Otherwise stop and request
   approval for a single-state adaptation rather than manufacturing a second
   state.

These are go/no-go checks, not results. The 14-day and two-state requirements
preserve the important Phase 2 design assumptions; this single-run dataset
may not satisfy them. Treat the first 14 days as an unlabeled early-data
period, not as verified healthy ground truth. If archive documentation
indicates that the target fault is already present in this period, stop and
ask for an approved protocol change rather than choosing a later baseline
using fault knowledge.

## Frozen processing procedure

- Use only the bearing 1 accelerometer channel. One timestamped archive
  record is one sensor window. Preserve original samples and sample rate;
  do not resample or combine channels.
- Adapt the source records to the existing sensor-window contract. The
  feature extractor receives samples, sample rate, and documented BPFO
  metadata only. Cohort/fault labels and timestamps stay in the evaluator.
- Treat the first 10 calendar days as the unlabeled model-fit period. Fit
  this machine's feature mean and population spread there, with the existing
  `1e-6` standard-deviation floor. The current Phase 2 baseline constructor
  is specific to its 14 daily windows; Phase 3 will compute these same
  statistics for the longer chronological period without changing Phase 2
  code or results. Fit the existing seven-feature
  Ledoit-Wolf plus autoencoder scorer on those windows, grouped by the two
  speed states fitted from those same windows.
- Use calendar days 11–14 as a chronological calibration period. With the
  frozen scorer and baseline, set each method's raw-score threshold to the
  95th percentile of its calibration-period scores. Dhwani and the
  one-sided RMS comparator get separate thresholds. This one-machine
  calibration is not the Phase 2 budget of one false-alarm machine in 12.
- Keep the per-machine baseline frozen for the later test period. The
  14-day-lagged update is not evaluated in this phase because one recorded
  run cannot establish its fleet-level benefit under the Phase 2 protocol.
- Implement a Phase 3 chronological scoring loop rather than using the
  Phase 2 evaluator's fixed 60-day, one-window-per-day array layout. Keep the
  Phase 2 feature extractor and scorer settings unchanged.
- On records after day 14, normalize scores by their calibration threshold
  and apply the existing rule: alert only after two consecutive scores
  strictly above 1.0. These are two consecutive records, not two
  consecutive days. Report the timestamp interval between them; do not
  describe this as a two-day alert rule.
- Do not use the outer-race label to choose features, thresholds, states,
  fitting windows, channels, or the first alert. Use the documented terminal
  failure time only after scoring to calculate a lead time. If the archive
  does not give a defensible failure timestamp, report elapsed time to the
  last recorded observation instead and do not call it days-to-failure.

## Required reporting

Report the selected archive version and checksum, channel and sample-rate
metadata, observed duration, number of windows per state and period,
calibration thresholds, any convergence warnings, and the first alert time
for each method. Include score-versus-threshold plots for the fixed bearing 1
channel and a CSV of its timestamped feature/score results.

There is only one fault-bearing run and no healthy/ageing control fleet in
this selection. Do not report a false-alarm rate, claim statistical
significance, or treat a successful trace as a replication of the Phase 2
fleet metrics. The real-data check tests whether the score trajectory is
plausible on this record; it cannot establish a fleet-level warning claim.

## Planned implementation and tests

After approval, the planned additions are:

- `ml/ims_adapter.py`: read the documented Set 2 bearing 1 channel and yield
  ordered sensor windows without outcome labels.
- `ml/evaluate_ims.py`: perform preflight, calibration, scoring, and
  post-score reporting without changing the Phase 2 evaluator.
- `tests/test_ims.py`: test parsing, order, metadata validation, feature
  inputs, and that outcome labels do not reach the scorer using a small
  synthetic fixture; the NASA archive will not be bundled.
- `docs/results/phase3_ims_report.md`, a CSV, and a plot: create only after
  preflight succeeds and the user approves the implementation and run.

The download instructions above are the documentation for obtaining the
public dataset. Cite the IMS data set as requested by the NASA repository.
