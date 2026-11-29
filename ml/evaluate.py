"""Calibration-only threshold selection and the frozen Phase 2 evaluation."""

import csv
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
from sklearn.cluster import KMeans

from ml.features import FEATURE_COUNT, estimate_shaft_hz, extract_features
from ml.scoring import (
    ALERT_LINE,
    BASELINE_LAG,
    BASELINE_SPREAD_FLOOR,
    BASELINE_UPDATE_RATE,
    BASELINE_WINDOWS,
    STATE_COUNT,
    ConsecutiveAlertRule,
    DhwaniScorer,
    MachineBaseline,
    rms_score,
)
from simulator.generate import (
    COHORT_COUNTS,
    DAYS,
    FAILURE_DAY,
    FAULT_START_DAY,
    SensorAdapter,
    SyntheticSensorAdapter,
    generate_fleet,
)

SEED_START = 2026
SEED_COUNT = 20
SPLIT_SEED_OFFSET = 100000
CALIBRATION_PER_COHORT = 4
CALIBRATION_FALSE_ALARM_BUDGET = 1
BASELINE_POLICIES = ("score_gated", "frozen")
METHODS = ("Dhwani", "RMS")
RESULTS_DIRECTORY = Path(__file__).resolve().parents[1] / "docs" / "results"
CSV_PATH = RESULTS_DIRECTORY / "phase2_runs.csv"
PLOT_PATH = RESULTS_DIRECTORY / "phase2_scores_seed_2026.png"


@dataclass(frozen=True)
class TrainingWindows:
    """Calibration-only first-14-day rows and their provenance for tests."""

    features: np.ndarray
    states: np.ndarray
    machine_indices: np.ndarray
    window_positions: np.ndarray


@dataclass(frozen=True)
class MachineSplit:
    calibration_indices: tuple[int, ...]
    test_indices: tuple[int, ...]


@dataclass(frozen=True)
class ThresholdSelection:
    threshold: float
    calibration_false_alarms: int


class CalibrationFailure(RuntimeError):
    """Raised when calibration cannot meet its predeclared false-alarm budget."""


def split_machines(machine_ids: tuple[str, ...], cohorts: tuple[str, ...],
                   seed: int) -> MachineSplit:
    """Make the protocol's stratified calibration/test machine split."""
    if len(machine_ids) != len(cohorts):
        raise ValueError("Machine IDs and cohort labels must have equal length.")
    random = np.random.default_rng(seed + SPLIT_SEED_OFFSET)
    calibration = []
    test = []
    for cohort, expected_count in COHORT_COUNTS:
        indices = np.asarray(
            [i for i, label in enumerate(cohorts) if label == cohort], dtype=int
        )
        if indices.size != expected_count:
            raise ValueError("Fleet cohort sizes differ from the frozen protocol.")
        shuffled = random.permutation(indices)
        calibration.extend(shuffled[:CALIBRATION_PER_COHORT].tolist())
        test.extend(shuffled[CALIBRATION_PER_COHORT:].tolist())
    return MachineSplit(
        calibration_indices=tuple(sorted(calibration)),
        test_indices=tuple(sorted(test)),
    )


def extract_fleet_arrays(
    adapter: SensorAdapter, machine_ids: tuple[str, ...]
) -> tuple[np.ndarray, np.ndarray]:
    """Extract features and raw-signal speed estimates through the adapter."""
    machine_positions = {machine_id: index for index, machine_id in enumerate(machine_ids)}
    features = np.empty((len(machine_ids), DAYS, FEATURE_COUNT), dtype=np.float64)
    speeds = np.empty((len(machine_ids), DAYS), dtype=np.float64)
    seen = np.zeros((len(machine_ids), DAYS), dtype=bool)

    for window in adapter.iter_windows():
        if window.machine_id not in machine_positions or not 1 <= window.day <= DAYS:
            raise ValueError("Sensor adapter yielded an unknown machine or day.")
        machine_index = machine_positions[window.machine_id]
        day_index = window.day - 1
        features[machine_index, day_index] = extract_features(
            window.samples, window.sample_rate_hz, window.bpfo_hz
        )
        speeds[machine_index, day_index] = estimate_shaft_hz(
            window.samples, window.sample_rate_hz
        )
        seen[machine_index, day_index] = True

    if not np.all(seen):
        raise ValueError("Sensor adapter did not yield every machine/day window.")
    return features, speeds


def build_training_windows(
    features: np.ndarray, load_states: np.ndarray, calibration_indices: tuple[int, ...]
) -> TrainingWindows:
    """Select only calibration machines' first 14 windows for pooled fitting."""
    feature_array = np.asarray(features, dtype=np.float64)
    state_array = np.asarray(load_states, dtype=np.int64)
    if feature_array.ndim != 3 or feature_array.shape[2] != FEATURE_COUNT:
        raise ValueError("Fleet features must have machine/day/seven-feature shape.")
    if state_array.shape != feature_array.shape[:2]:
        raise ValueError("Every feature window must have one load-state assignment.")

    baselines = [
        MachineBaseline.from_initial_windows(machine_rows[:BASELINE_WINDOWS])
        for machine_rows in feature_array
    ]
    rows = []
    states = []
    machines = []
    positions = []
    for machine_index in calibration_indices:
        baseline = baselines[machine_index]
        for day_index in range(BASELINE_WINDOWS):
            rows.append(baseline.standardize(feature_array[machine_index, day_index]))
            states.append(state_array[machine_index, day_index])
            machines.append(machine_index)
            positions.append(day_index)

    return TrainingWindows(
        features=np.asarray(rows, dtype=np.float64),
        states=np.asarray(states, dtype=np.int64),
        machine_indices=np.asarray(machines, dtype=np.int64),
        window_positions=np.asarray(positions, dtype=np.int64),
    )


def fit_load_states(
    calibration_speeds: np.ndarray, seed: int
) -> KMeans:
    """Fit the two speed states using calibration first-14-day raw estimates."""
    values = np.asarray(calibration_speeds, dtype=np.float64).reshape(-1, 1)
    if values.size == 0 or not np.all(np.isfinite(values)):
        raise ValueError("Calibration speed estimates must be finite and non-empty.")
    model = KMeans(n_clusters=STATE_COUNT, n_init=10, random_state=seed)
    model.fit(values)
    return model


def initialize_baselines(features: np.ndarray) -> list[MachineBaseline]:
    """Create each machine's own baseline from exactly its first 14 windows."""
    return [
        MachineBaseline.from_initial_windows(machine_rows[:BASELINE_WINDOWS])
        for machine_rows in np.asarray(features, dtype=np.float64)
    ]


def _raw_scores(
    standardized_rows: np.ndarray,
    load_states: np.ndarray,
    method: str,
    scorer: DhwaniScorer,
) -> np.ndarray:
    if method == "Dhwani":
        return scorer.score_batch(standardized_rows, load_states)
    if method == "RMS":
        return rms_score(standardized_rows)
    raise ValueError("Unknown scoring method.")


def score_machine_group(
    features: np.ndarray,
    load_states: np.ndarray,
    initial_baselines: list[MachineBaseline],
    method: str,
    threshold: float,
    baseline_policy: str,
    scorer: DhwaniScorer,
) -> tuple[np.ndarray, np.ndarray]:
    """Score ordered machine streams without cohort or day-label inputs."""
    machine_count = features.shape[0]
    if features.shape != (machine_count, DAYS, FEATURE_COUNT):
        raise ValueError("Scoring features must have machine/day/seven-feature shape.")
    if load_states.shape != (machine_count, DAYS):
        raise ValueError("Load-state assignments must align with scoring features.")
    if len(initial_baselines) != machine_count:
        raise ValueError("Each scored machine needs its own initial baseline.")
    if threshold <= 0 or baseline_policy not in BASELINE_POLICIES:
        raise ValueError("Threshold and baseline policy must be valid.")

    baselines = [baseline.copy() for baseline in initial_baselines]
    scores = np.full((machine_count, DAYS), np.nan, dtype=np.float64)
    alert_days = np.zeros(machine_count, dtype=np.int64)
    rules = [ConsecutiveAlertRule() for _ in range(machine_count)]

    for day_index in range(BASELINE_WINDOWS, DAYS):
        standardized = np.stack(
            [
                baselines[machine_index].standardize(
                    features[machine_index, day_index]
                )
                for machine_index in range(machine_count)
            ]
        )
        raw = _raw_scores(standardized, load_states[:, day_index], method, scorer)
        normalized = raw / threshold
        scores[:, day_index] = normalized
        position = day_index + 1
        for machine_index, value in enumerate(normalized):
            if rules[machine_index].observe(float(value)):
                alert_days[machine_index] = position

        if baseline_policy == "score_gated" and position >= BASELINE_WINDOWS + BASELINE_LAG + 1:
            candidate_index = day_index - BASELINE_LAG
            for machine_index, baseline in enumerate(baselines):
                last_alert = alert_days[machine_index]
                if last_alert == 0 or position - last_alert >= BASELINE_LAG:
                    baseline.update(features[machine_index, candidate_index])

    return scores, alert_days


def _replay_threshold_candidates(
    candidates: np.ndarray,
    calibration_features: np.ndarray,
    calibration_states: np.ndarray,
    calibration_baselines: list[MachineBaseline],
    calibration_cohorts: tuple[str, ...],
    method: str,
    baseline_policy: str,
    scorer: DhwaniScorer,
) -> np.ndarray:
    """Replay calibration streams for every candidate threshold in parallel."""
    candidate_values = np.asarray(candidates, dtype=np.float64)
    machine_count = calibration_features.shape[0]
    candidate_count = candidate_values.size
    means = np.broadcast_to(
        np.stack([baseline.mean for baseline in calibration_baselines]),
        (candidate_count, machine_count, FEATURE_COUNT),
    ).copy()
    variances = np.broadcast_to(
        np.stack([baseline.variance for baseline in calibration_baselines]),
        (candidate_count, machine_count, FEATURE_COUNT),
    ).copy()
    consecutive = np.zeros((candidate_count, machine_count), dtype=np.int8)
    alert_days = np.zeros((candidate_count, machine_count), dtype=np.int64)

    for day_index in range(BASELINE_WINDOWS, DAYS):
        standardized = (
            calibration_features[:, day_index][None, :, :] - means
        ) / np.maximum(np.sqrt(variances), BASELINE_SPREAD_FLOOR)
        flat_rows = standardized.reshape(-1, FEATURE_COUNT)
        flat_states = np.broadcast_to(
            calibration_states[:, day_index], (candidate_count, machine_count)
        ).reshape(-1)
        raw = _raw_scores(flat_rows, flat_states, method, scorer).reshape(
            candidate_count, machine_count
        )
        above = raw > candidate_values[:, None]
        consecutive = np.where(above, consecutive + 1, 0)
        position = day_index + 1
        new_alert = (consecutive >= 2) & (alert_days == 0)
        alert_days[new_alert] = position

        if (
            baseline_policy == "score_gated"
            and position >= BASELINE_WINDOWS + BASELINE_LAG + 1
        ):
            candidate_index = day_index - BASELINE_LAG
            last_alert = alert_days
            eligible = (last_alert == 0) | (position - last_alert >= BASELINE_LAG)
            sample = calibration_features[:, candidate_index][None, :, :]
            old_means = means.copy()
            means[eligible] = (
                (1 - BASELINE_UPDATE_RATE) * means[eligible]
                + BASELINE_UPDATE_RATE * np.broadcast_to(
                    sample, (candidate_count, machine_count, FEATURE_COUNT)
                )[eligible]
            )
            sample_delta = np.broadcast_to(
                sample, (candidate_count, machine_count, FEATURE_COUNT)
            ) - old_means
            variances[eligible] = (
                (1 - BASELINE_UPDATE_RATE) * variances[eligible]
                + BASELINE_UPDATE_RATE * np.square(sample_delta[eligible])
            )

    fault_flags = np.asarray(
        [cohort == "fault" for cohort in calibration_cohorts], dtype=bool
    )
    false_alarm_mask = (alert_days > 0) & (
        ~fault_flags[None, :] | (alert_days < FAULT_START_DAY)
    )
    return np.sum(false_alarm_mask, axis=1)


def select_calibration_threshold(
    candidates: np.ndarray, false_alarm_counts: np.ndarray, budget: int
) -> ThresholdSelection:
    """Choose the lowest calibration-only threshold within the false-alarm budget."""
    values = np.asarray(candidates, dtype=np.float64)
    counts = np.asarray(false_alarm_counts, dtype=np.int64)
    if values.ndim != 1 or counts.shape != values.shape:
        raise ValueError("Threshold candidates and calibration counts must align.")
    eligible = np.flatnonzero(counts <= budget)
    if eligible.size == 0:
        raise CalibrationFailure(
            "No calibration threshold meets the false-alarm budget."
        )
    index = int(eligible[0])
    return ThresholdSelection(float(values[index]), int(counts[index]))


def calibrate_threshold(
    calibration_features: np.ndarray,
    calibration_states: np.ndarray,
    calibration_baselines: list[MachineBaseline],
    calibration_cohorts: tuple[str, ...],
    method: str,
    baseline_policy: str,
    scorer: DhwaniScorer,
    budget: int = CALIBRATION_FALSE_ALARM_BUDGET,
) -> ThresholdSelection:
    """Select a threshold using calibration machines and labels only."""
    calibration_machine_count = calibration_features.shape[0]
    frozen_baselines = [baseline.copy() for baseline in calibration_baselines]
    candidate_scores, _ = score_machine_group(
        calibration_features,
        calibration_states,
        frozen_baselines,
        method,
        threshold=1.0,
        baseline_policy="frozen",
        scorer=scorer,
    )
    candidates = np.unique(candidate_scores[:, BASELINE_WINDOWS:])
    candidates = candidates[np.isfinite(candidates) & (candidates > 0)]
    if candidates.size == 0:
        raise CalibrationFailure(
            "Calibration produced no positive threshold candidates."
        )

    counts = _replay_threshold_candidates(
        candidates,
        calibration_features,
        calibration_states,
        calibration_baselines,
        calibration_cohorts,
        method,
        baseline_policy,
        scorer,
    )
    if counts.shape != (candidates.size,) or calibration_machine_count != len(
        calibration_cohorts
    ):
        raise RuntimeError("Calibration-only threshold replay returned bad dimensions.")
    return select_calibration_threshold(candidates, counts, budget)


def _machine_metrics(
    alert_days: np.ndarray, cohorts: tuple[str, ...]
) -> tuple[int, int, float | None]:
    false_alarms = 0
    warning_days = []
    missed = 0
    for alert_day, cohort in zip(alert_days.tolist(), cohorts):
        if alert_day and (cohort != "fault" or alert_day < FAULT_START_DAY):
            false_alarms += 1
        if cohort == "fault":
            if alert_day == 0 or alert_day >= FAILURE_DAY:
                missed += 1
            if alert_day >= FAULT_START_DAY:
                warning_days.append(FAILURE_DAY - alert_day)
    median_warning = (
        float(np.median(warning_days)) if warning_days else None
    )
    return false_alarms, missed, median_warning


def _load_arrays(seed: int) -> tuple[Any, np.ndarray, np.ndarray]:
    fleet = generate_fleet(seed)
    adapter = SyntheticSensorAdapter(fleet)
    features, speed_estimates = extract_fleet_arrays(adapter, fleet.machine_names)
    return fleet, features, speed_estimates


def _summarize_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    summary = []
    for method in METHODS:
        for policy in BASELINE_POLICIES:
            selected = [
                row for row in rows
                if row["method"] == method and row["baseline_policy"] == policy
            ]
            valid = [
                row for row in selected
                if row["calibration_status"] == "success"
            ]
            failures = len(selected) - len(valid)
            warnings = [
                float(row["median_warning_days"])
                for row in valid
                if row["median_warning_days"] != ""
            ]
            for metric in ("test_false_alarms", "test_missed_failures"):
                values = [int(row[metric]) for row in valid if row[metric] != ""]
                summary.append(
                    {
                        "method": method,
                        "baseline_policy": policy,
                        "metric": metric,
                        "mean": float(np.mean(values)) if values else float("nan"),
                        "minimum": int(np.min(values)) if values else float("nan"),
                        "maximum": int(np.max(values)) if values else float("nan"),
                        "defined_seeds": len(values),
                        "calibration_failures": failures,
                    }
                )
            summary.append(
                {
                    "method": method,
                    "baseline_policy": policy,
                    "metric": "median_warning_days",
                    "mean": float(np.mean(warnings)) if warnings else float("nan"),
                    "minimum": float(np.min(warnings)) if warnings else float("nan"),
                    "maximum": float(np.max(warnings)) if warnings else float("nan"),
                    "defined_seeds": len(warnings),
                    "calibration_failures": failures,
                }
            )
    return summary


def _print_summary(rows: list[dict[str, Any]]) -> None:
    summary = _summarize_rows(rows)
    print(
        "method,baseline,metric,mean,range,defined seeds,calibration failures"
    )
    for item in summary:
        print(
            "{method},{baseline_policy},{metric},{mean:.4f},"
            "[{minimum},{maximum}],{defined_seeds},{calibration_failures}".format(
                **item
            )
        )
    print("\nSeed 2026 example:")
    for row in rows:
        if row["seed"] == SEED_START:
            if row["calibration_status"] == "failed":
                print(
                    "{method},{baseline_policy},calibration failure: {failure_reason}".format(
                        **row
                    )
                )
                continue
            print(
                "{method},{baseline_policy},threshold={selected_threshold:.6g},"
                "false_alarms={test_false_alarms}/8,missed={test_missed_failures}/3,"
                "median_warning_days={median_warning_days}".format(**row)
            )

    for policy in BASELINE_POLICIES:
        dhwani = {
            item["metric"]: item["mean"]
            for item in summary
            if item["method"] == "Dhwani" and item["baseline_policy"] == policy
        }
        rms = {
            item["metric"]: item["mean"]
            for item in summary
            if item["method"] == "RMS" and item["baseline_policy"] == policy
        }
        beats = (
            dhwani["test_false_alarms"] <= rms["test_false_alarms"]
            and dhwani["test_missed_failures"] <= rms["test_missed_failures"]
            and dhwani["median_warning_days"] >= rms["median_warning_days"]
            and (
                dhwani["test_false_alarms"] < rms["test_false_alarms"]
                or dhwani["test_missed_failures"] < rms["test_missed_failures"]
                or dhwani["median_warning_days"] > rms["median_warning_days"]
            )
        )
        print(
            "Dhwani beats RMS ({0} baseline): {1}".format(
                policy, "yes" if beats else "no"
            )
        )


def _write_results(rows: list[dict[str, Any]]) -> None:
    RESULTS_DIRECTORY.mkdir(parents=True, exist_ok=True)
    fieldnames = (
        "seed",
        "method",
        "baseline_policy",
        "calibration_machines",
        "test_machines",
        "features",
        "training_windows_per_state",
        "calibration_status",
        "failure_reason",
        "calibration_false_alarm_budget",
        "calibration_false_alarms",
        "selected_threshold",
        "test_false_alarms",
        "test_missed_failures",
        "median_warning_days",
    )
    with CSV_PATH.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def _write_score_plot(
    example_scores: dict[str, np.ndarray],
    example_cohorts: dict[str, str],
) -> None:
    RESULTS_DIRECTORY.mkdir(parents=True, exist_ok=True)
    figure, axes = plt.subplots(2, 1, figsize=(11, 8), sharex=True)
    days = np.arange(1, DAYS + 1)
    for axis, cohort in zip(axes, ("fault", "ageing")):
        scores = example_scores[cohort]
        axis.plot(days, scores, color="#315c9b", linewidth=1.8)
        axis.axhline(ALERT_LINE, color="#bf4a45", linestyle="--", label="Alert line")
        axis.set_title(
            "SYNTHETIC DATA — {0} test machine {1}".format(
                cohort.capitalize(), example_cohorts[cohort]
            )
        )
        axis.set_ylabel("Normalized Dhwani score")
        axis.set_xlim(1, DAYS)
        axis.grid(alpha=0.25)
        axis.legend()
    axes[-1].set_xlabel("Operating day")
    figure.tight_layout()
    figure.savefig(PLOT_PATH, dpi=150)
    plt.close(figure)


def evaluate_seed(
    seed: int,
) -> tuple[list[dict[str, Any]], dict[str, np.ndarray], dict[str, str]]:
    """Run one complete, stratified seed without exposing labels to scoring."""
    fleet, all_features, speed_estimates = _load_arrays(seed)
    split = split_machines(fleet.machine_names, fleet.cohorts, seed)
    calibration = np.asarray(split.calibration_indices, dtype=int)
    test = np.asarray(split.test_indices, dtype=int)
    state_model = fit_load_states(
        speed_estimates[calibration, :BASELINE_WINDOWS].reshape(-1), seed
    )
    all_states = state_model.predict(speed_estimates.reshape(-1, 1)).reshape(
        len(fleet.machine_names), DAYS
    )
    all_baselines = initialize_baselines(all_features)
    training = build_training_windows(
        all_features, all_states, split.calibration_indices
    )
    scorer = DhwaniScorer.fit(training.features, training.states, seed)

    calibration_features = all_features[calibration]
    calibration_states = all_states[calibration]
    calibration_baselines = [all_baselines[index] for index in calibration]
    calibration_cohorts = tuple(fleet.cohorts[index] for index in calibration)
    test_features = all_features[test]
    test_states = all_states[test]
    test_baselines = [all_baselines[index] for index in test]
    test_cohorts = tuple(fleet.cohorts[index] for index in test)
    rows = []
    example_scores: dict[str, np.ndarray] = {}
    example_cohorts: dict[str, str] = {}

    for method in METHODS:
        for policy in BASELINE_POLICIES:
            try:
                selection = calibrate_threshold(
                    calibration_features,
                    calibration_states,
                    calibration_baselines,
                    calibration_cohorts,
                    method,
                    policy,
                    scorer,
                )
            except CalibrationFailure as error:
                rows.append(
                    {
                        "seed": seed,
                        "method": method,
                        "baseline_policy": policy,
                        "calibration_machines": len(calibration),
                        "test_machines": len(test),
                        "features": FEATURE_COUNT,
                        "training_windows_per_state": (
                            scorer.state_models[0].training_window_count
                        ),
                        "calibration_status": "failed",
                        "failure_reason": str(error),
                        "calibration_false_alarm_budget": (
                            CALIBRATION_FALSE_ALARM_BUDGET
                        ),
                        "calibration_false_alarms": "",
                        "selected_threshold": "",
                        "test_false_alarms": "",
                        "test_missed_failures": "",
                        "median_warning_days": "",
                    }
                )
                continue
            scores, alert_days = score_machine_group(
                test_features,
                test_states,
                test_baselines,
                method,
                selection.threshold,
                policy,
                scorer,
            )
            false_alarms, missed, median_warning = _machine_metrics(alert_days, test_cohorts)
            rows.append(
                {
                    "seed": seed,
                    "method": method,
                    "baseline_policy": policy,
                    "calibration_machines": len(calibration),
                    "test_machines": len(test),
                    "features": FEATURE_COUNT,
                    "training_windows_per_state": (
                        scorer.state_models[0].training_window_count
                    ),
                    "calibration_status": "success",
                    "failure_reason": "",
                    "calibration_false_alarm_budget": CALIBRATION_FALSE_ALARM_BUDGET,
                    "calibration_false_alarms": selection.calibration_false_alarms,
                    "selected_threshold": selection.threshold,
                    "test_false_alarms": false_alarms,
                    "test_missed_failures": missed,
                    "median_warning_days": (
                        "" if median_warning is None else median_warning
                    ),
                }
            )
            if seed == SEED_START and method == "Dhwani" and policy == "score_gated":
                for cohort in ("fault", "ageing"):
                    eligible = [
                        (fleet.machine_names[test[index]], index)
                        for index, label in enumerate(test_cohorts)
                        if label == cohort
                    ]
                    machine_id, index = min(eligible)
                    example_scores[cohort] = scores[index].copy()
                    example_cohorts[cohort] = machine_id

    return rows, example_scores, example_cohorts


def run_evaluation() -> list[dict[str, Any]]:
    """Run the predeclared 20 seeds, write results, and print the summary."""
    all_rows = []
    seed_2026_scores: dict[str, np.ndarray] = {}
    seed_2026_cohorts: dict[str, str] = {}
    for seed in range(SEED_START, SEED_START + SEED_COUNT):
        rows, example_scores, example_cohorts = evaluate_seed(seed)
        all_rows.extend(rows)
        if seed == SEED_START:
            seed_2026_scores = example_scores
            seed_2026_cohorts = example_cohorts
    _write_results(all_rows)
    if set(seed_2026_scores) == {"fault", "ageing"}:
        _write_score_plot(seed_2026_scores, seed_2026_cohorts)
    else:
        print(
            "Seed 2026 score plot unavailable because headline calibration failed."
        )
    _print_summary(all_rows)
    print("\nResults CSV: {0}".format(CSV_PATH))
    print("Score plot: {0}".format(PLOT_PATH))
    return all_rows


def main() -> None:
    run_evaluation()


if __name__ == "__main__":
    main()
