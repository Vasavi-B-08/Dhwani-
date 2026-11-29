"""Deterministic, label-free runtime for the local API demonstration."""

import csv
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from ml.evaluate import build_training_windows, fit_load_states
from ml.features import (
    FEATURE_COUNT,
    FEATURE_NAMES,
    estimate_shaft_hz,
    extract_features,
)
from ml.scoring import (
    ALERT_LINE,
    BASELINE_LAG,
    BASELINE_WINDOWS,
    ConsecutiveAlertRule,
    DhwaniScorer,
    MachineBaseline,
)
from simulator.generate import (
    DAYS,
    OuterRaceFaultInjector,
    SensorWindow,
    SyntheticSensorAdapter,
    generate_fleet,
)

DEMO_SEED = 2026
CALIBRATION_MACHINE_IDS = (
    "Machine 03",
    "Machine 04",
    "Machine 05",
    "Machine 06",
    "Machine 08",
    "Machine 11",
    "Machine 12",
    "Machine 13",
    "Machine 14",
    "Machine 16",
    "Machine 18",
    "Machine 19",
)
SERVED_MACHINE_IDS = (
    "Machine 01",
    "Machine 02",
    "Machine 07",
    "Machine 09",
    "Machine 10",
    "Machine 15",
    "Machine 17",
    "Machine 20",
)
PHASE2_RESULTS_PATH = (
    Path(__file__).resolve().parents[1]
    / "docs"
    / "results"
    / "phase2_runs.csv"
)


@dataclass(frozen=True)
class HealthWindow:
    """Label-free result for one machine's daily sensor window."""

    machine_id: str
    day: int
    score: float | None
    alert_line: float
    alerted: bool
    bpfo_log_energy: float


def _load_calibrated_threshold(seed: int) -> float:
    matches = []
    with PHASE2_RESULTS_PATH.open(newline="", encoding="utf-8") as results_file:
        for row in csv.DictReader(results_file):
            if (
                row["seed"] == str(seed)
                and row["method"] == "Dhwani"
                and row["baseline_policy"] == "score_gated"
            ):
                matches.append(row)

    if len(matches) != 1:
        raise RuntimeError(
            "Expected one committed score-gated Dhwani threshold for the demo seed."
        )
    result = matches[0]
    if result["calibration_status"] != "success":
        raise RuntimeError("The committed demo-seed calibration did not succeed.")
    if int(result["calibration_machines"]) != len(CALIBRATION_MACHINE_IDS):
        raise RuntimeError("The committed calibration split has changed.")
    if int(result["test_machines"]) != len(SERVED_MACHINE_IDS):
        raise RuntimeError("The committed serving split has changed.")
    if int(result["features"]) != FEATURE_COUNT:
        raise RuntimeError("The committed feature count has changed.")

    threshold = float(result["selected_threshold"])
    if not np.isfinite(threshold) or threshold <= 0:
        raise RuntimeError("The committed calibration threshold is invalid.")
    return threshold


class DemoRuntime:
    """Train from the frozen calibration set and stream held-out machines."""

    def __init__(self) -> None:
        self.seed = DEMO_SEED
        self.threshold = _load_calibrated_threshold(self.seed)
        self._bpfo_feature_index = FEATURE_NAMES.index(
            "log_bpfo_envelope_energy"
        )

        # The API uses sensor windows only; hidden simulator metadata stays internal.
        fleet = generate_fleet(self.seed, include_generated_faults=False)
        machine_ids = fleet.machine_names
        machine_positions = {
            machine_id: index for index, machine_id in enumerate(machine_ids)
        }
        calibration_set = set(CALIBRATION_MACHINE_IDS)
        served_set = set(SERVED_MACHINE_IDS)
        if calibration_set & served_set or calibration_set | served_set != set(
            machine_ids
        ):
            raise RuntimeError("The fixed demo machine split is invalid.")

        self._windows: dict[tuple[str, int], SensorWindow] = {}
        initial_features = np.empty(
            (len(machine_ids), BASELINE_WINDOWS, FEATURE_COUNT), dtype=np.float64
        )
        initial_speeds = np.empty(
            (len(machine_ids), BASELINE_WINDOWS), dtype=np.float64
        )
        seen = np.zeros((len(machine_ids), BASELINE_WINDOWS), dtype=bool)

        for window in SyntheticSensorAdapter(fleet).iter_windows():
            self._windows[(window.machine_id, window.day)] = window
            if window.day > BASELINE_WINDOWS:
                continue
            machine_index = machine_positions[window.machine_id]
            day_index = window.day - 1
            initial_features[machine_index, day_index] = extract_features(
                window.samples, window.sample_rate_hz, window.bpfo_hz
            )
            initial_speeds[machine_index, day_index] = estimate_shaft_hz(
                window.samples, window.sample_rate_hz
            )
            seen[machine_index, day_index] = True

        if not np.all(seen):
            raise RuntimeError("The sensor adapter omitted baseline windows.")

        calibration_indices = tuple(
            machine_positions[machine_id] for machine_id in CALIBRATION_MACHINE_IDS
        )
        calibration_speeds = initial_speeds[
            np.asarray(calibration_indices)
        ].reshape(-1, 1)
        self._load_state_model = fit_load_states(calibration_speeds, self.seed)
        initial_states = self._load_state_model.predict(
            initial_speeds.reshape(-1, 1)
        ).reshape(initial_speeds.shape)
        training = build_training_windows(
            initial_features, initial_states, calibration_indices
        )
        self._scorer = DhwaniScorer.fit(
            training.features, training.states, seed=self.seed
        )
        if any(
            model.training_window_count != 84
            for model in self._scorer.state_models.values()
        ):
            raise RuntimeError("The demo scorer did not receive 84 windows per state.")

        self._day = 0
        self._feature_history: dict[str, list[np.ndarray]] = {
            machine_id: [] for machine_id in SERVED_MACHINE_IDS
        }
        self._baselines: dict[str, MachineBaseline] = {}
        self._alert_rules = {
            machine_id: ConsecutiveAlertRule()
            for machine_id in SERVED_MACHINE_IDS
        }
        self._alert_days = {machine_id: 0 for machine_id in SERVED_MACHINE_IDS}
        self._fault_starts: dict[str, int] = {}
        self._fault_injector = OuterRaceFaultInjector()

    @property
    def day(self) -> int:
        return self._day

    @property
    def total_days(self) -> int:
        return DAYS

    @property
    def calibration_machine_ids(self) -> tuple[str, ...]:
        return CALIBRATION_MACHINE_IDS

    @property
    def served_machine_ids(self) -> tuple[str, ...]:
        return SERVED_MACHINE_IDS

    @property
    def training_windows_per_state(self) -> dict[int, int]:
        return {
            state: model.training_window_count
            for state, model in self._scorer.state_models.items()
        }

    @property
    def scheduled_input_changes(self) -> dict[str, int]:
        return dict(self._fault_starts)

    def info(self) -> dict[str, object]:
        return {
            "data_label": "demo data",
            "seed": self.seed,
            "current_day": self.day,
            "total_days": self.total_days,
            "calibration_machine_count": len(CALIBRATION_MACHINE_IDS),
            "served_machine_count": len(SERVED_MACHINE_IDS),
            "training_windows_per_state": self.training_windows_per_state,
            "calibrated_threshold": self.threshold,
            "alert_line": ALERT_LINE,
            "baseline_windows": BASELINE_WINDOWS,
            "baseline_lag_days": BASELINE_LAG,
            "production_control_enabled": False,
        }

    def contains_machine(self, machine_id: str) -> bool:
        return machine_id in SERVED_MACHINE_IDS

    def schedule_fault_injection(self, machine_id: str) -> int:
        """Schedule a sensor-only change, beginning no earlier than scored data."""
        if not self.contains_machine(machine_id):
            raise KeyError(machine_id)
        if self.day >= DAYS:
            raise ValueError("The demo stream has reached its final day.")
        if machine_id in self._fault_starts:
            raise ValueError("This machine already has a scheduled input change.")

        first_affected_day = max(self.day + 1, BASELINE_WINDOWS + 1)
        self._fault_starts[machine_id] = first_affected_day
        return first_affected_day

    def restore_fault_injection(self, machine_id: str, first_affected_day: int) -> None:
        """Restore a persisted sensor-input change before replaying prior days."""
        if not self.contains_machine(machine_id):
            raise RuntimeError("Persisted input change references an unknown machine.")
        if not BASELINE_WINDOWS < first_affected_day <= DAYS:
            raise RuntimeError("Persisted input-change day is outside the demo stream.")
        if machine_id in self._fault_starts:
            raise RuntimeError("Persisted input changes contain a duplicate machine.")
        self._fault_starts[machine_id] = first_affected_day

    def step(self) -> list[HealthWindow]:
        """Consume and score the next day, one adapter window per served machine."""
        if self.day >= DAYS:
            raise ValueError("The demo stream has reached its final day.")
        next_day = self.day + 1
        results = []

        for machine_id in SERVED_MACHINE_IDS:
            window = self._windows[(machine_id, next_day)]
            samples = window.samples
            fault_start = self._fault_starts.get(machine_id)
            if fault_start is not None and next_day >= fault_start:
                samples = self._fault_injector.inject(
                    machine_id, samples, window.bpfo_hz
                )

            features = extract_features(
                samples, window.sample_rate_hz, window.bpfo_hz
            )
            speed = estimate_shaft_hz(samples, window.sample_rate_hz)
            state = int(self._load_state_model.predict([[speed]])[0])
            history = self._feature_history[machine_id]
            history.append(features)

            score = None
            alerted = False
            if next_day <= BASELINE_WINDOWS:
                if next_day == BASELINE_WINDOWS:
                    self._baselines[machine_id] = (
                        MachineBaseline.from_initial_windows(np.asarray(history))
                    )
            else:
                baseline = self._baselines[machine_id]
                standardized = baseline.standardize(features)
                raw_score = self._scorer.score_batch(
                    standardized.reshape(1, -1), np.asarray([state])
                )[0]
                score = float(raw_score / self.threshold)
                alerted = self._alert_rules[machine_id].observe(score)
                if alerted:
                    self._alert_days[machine_id] = next_day

                if (
                    next_day >= BASELINE_WINDOWS + BASELINE_LAG + 1
                    and (
                        self._alert_days[machine_id] == 0
                        or next_day - self._alert_days[machine_id] >= BASELINE_LAG
                    )
                ):
                    candidate_position = next_day - BASELINE_LAG
                    baseline.update(history[candidate_position - 1])

            results.append(
                HealthWindow(
                    machine_id=machine_id,
                    day=next_day,
                    score=score,
                    alert_line=ALERT_LINE,
                    alerted=alerted,
                    bpfo_log_energy=float(features[self._bpfo_feature_index]),
                )
            )

        self._day = next_day
        return results

    def reset(self) -> None:
        self._day = 0
        self._feature_history = {
            machine_id: [] for machine_id in SERVED_MACHINE_IDS
        }
        self._baselines.clear()
        self._alert_rules = {
            machine_id: ConsecutiveAlertRule()
            for machine_id in SERVED_MACHINE_IDS
        }
        self._alert_days = {machine_id: 0 for machine_id in SERVED_MACHINE_IDS}
        self._fault_starts.clear()
        self._fault_injector.reset()
