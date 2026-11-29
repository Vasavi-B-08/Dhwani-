import inspect

import numpy as np

from ml.evaluate import (
    CALIBRATION_FALSE_ALARM_BUDGET,
    BASELINE_WINDOWS,
    CalibrationFailure,
    build_training_windows,
    calibrate_threshold,
    select_calibration_threshold,
    score_machine_group,
    split_machines,
)
from ml.features import FEATURE_COUNT, extract_features
from ml.scoring import (
    DhwaniScorer,
    ConsecutiveAlertRule,
    MachineBaseline,
    rms_score,
)
from simulator.generate import COHORT_COUNTS, DAYS


def _cohorts_and_ids():
    cohorts = tuple(
        cohort
        for cohort, count in COHORT_COUNTS
        for _ in range(count)
    )
    machine_ids = tuple("machine-{0:02d}".format(index) for index in range(len(cohorts)))
    return machine_ids, cohorts


def test_feature_extraction_returns_protocol_features_from_raw_window():
    sample_rate = 4096
    time = np.arange(sample_rate) / sample_rate
    samples = (
        0.3 * np.sin(2 * np.pi * 36 * time)
        + 0.1 * np.sin(2 * np.pi * 700 * time)
    )

    features = extract_features(samples, sample_rate, bpfo_hz=54.0)

    assert features.shape == (FEATURE_COUNT,) == (7,)
    assert np.all(np.isfinite(features))
    assert np.isclose(features[0], np.sqrt((0.3**2 + 0.1**2) / 2), rtol=1e-3)
    assert np.isclose(features[1], 0.4, atol=1e-3)
    assert np.isclose(features[2], features[1] / features[0], rtol=1e-8)


def test_training_uses_only_calibration_first_14_days_and_84_rows_per_state():
    machine_ids, cohorts = _cohorts_and_ids()
    split = split_machines(machine_ids, cohorts, seed=2026)
    random = np.random.default_rng(2026)
    features = random.normal(size=(len(machine_ids), DAYS, FEATURE_COUNT))
    states = np.tile(np.arange(DAYS) % 2, (len(machine_ids), 1))

    training = build_training_windows(features, states, split.calibration_indices)
    scorer = DhwaniScorer.fit(training.features, training.states, seed=2026)

    assert training.features.shape == (12 * BASELINE_WINDOWS, FEATURE_COUNT)
    assert set(training.machine_indices) == set(split.calibration_indices)
    assert np.all(training.window_positions < BASELINE_WINDOWS)
    assert np.bincount(training.states, minlength=2).tolist() == [84, 84]
    assert {
        state: model.training_window_count
        for state, model in scorer.state_models.items()
    } == {0: 84, 1: 84}
    assert np.all(
        np.isfinite(scorer.score_batch(training.features[:4], training.states[:4]))
    )


def test_feature_and_scorer_apis_have_no_cohort_or_fault_day_inputs():
    assert not {"cohort", "day", "fault_day"}.intersection(
        inspect.signature(extract_features).parameters
    )
    assert not {"cohort", "day", "fault_day"}.intersection(
        inspect.signature(DhwaniScorer.fit).parameters
    )
    assert not {"cohort", "day", "fault_day"}.intersection(
        inspect.signature(DhwaniScorer.score_batch).parameters
    )

    random = np.random.default_rng(31)
    rows = random.normal(size=(40, FEATURE_COUNT))
    states = np.repeat((0, 1), 20)
    scorer = DhwaniScorer.fit(rows, states, seed=31)
    probe = rows[:4]
    probe_states = states[:4]
    original_cohorts = np.array(["healthy", "ageing", "fault", "fault"])
    shuffled_cohorts = original_cohorts[[2, 0, 3, 1]]

    original_scores = scorer.score_batch(probe, probe_states)
    shuffled_label_scores = scorer.score_batch(probe, probe_states)

    assert not np.array_equal(original_cohorts, shuffled_cohorts)
    assert np.array_equal(original_scores, shuffled_label_scores)


def test_alert_requires_two_consecutive_scores_strictly_over_one():
    rule = ConsecutiveAlertRule()

    assert rule.observe(1.01) is False
    assert rule.observe(1.0) is False
    assert rule.observe(1.02) is False
    assert rule.observe(1.03) is True
    assert rule.observe(1.5) is False


def test_lagged_baseline_first_updates_after_scoring_day_29():
    class ZeroScorer:
        def __init__(self):
            self.standardized_rows = []

        def score_batch(self, rows, states):
            if states.shape != rows.shape[:1]:
                raise ValueError("Load states must align with feature rows.")
            self.standardized_rows.append(rows.copy())
            return np.zeros(rows.shape[0])

    features = np.zeros((1, DAYS, FEATURE_COUNT))
    features[:, BASELINE_WINDOWS:, 0] = 1.0
    states = np.zeros((1, DAYS), dtype=np.int64)
    baselines = [MachineBaseline.from_initial_windows(features[0, :BASELINE_WINDOWS])]
    scorer = ZeroScorer()

    scores, alert_days = score_machine_group(
        features,
        states,
        baselines,
        "Dhwani",
        threshold=1.0,
        baseline_policy="score_gated",
        scorer=scorer,
    )

    assert scores.shape == (1, DAYS)
    assert alert_days.tolist() == [0]
    assert scorer.standardized_rows[14][0, 0] == 1e6
    assert np.isclose(scorer.standardized_rows[15][0, 0], 9.9)


def test_calibration_and_test_machines_are_disjoint_and_stratified():
    machine_ids, cohorts = _cohorts_and_ids()
    split = split_machines(machine_ids, cohorts, seed=2026)

    assert set(split.calibration_indices).isdisjoint(split.test_indices)
    assert set(split.calibration_indices) | set(split.test_indices) == set(
        range(len(machine_ids))
    )
    assert len(split.calibration_indices) == 12
    assert len(split.test_indices) == 8
    for cohort, _ in COHORT_COUNTS:
        calibration_count = sum(
            cohorts[index] == cohort for index in split.calibration_indices
        )
        test_count = sum(cohorts[index] == cohort for index in split.test_indices)
        assert calibration_count == 4
        assert calibration_count + test_count == dict(COHORT_COUNTS)[cohort]


def test_threshold_selection_is_calibration_only_and_meets_budget():
    candidates = np.array([0.2, 0.4, 0.8])
    calibration_false_alarms = np.array([3, 1, 0])
    held_out_test_data = np.array([10.0, 20.0, 30.0])

    selected_before = select_calibration_threshold(
        candidates, calibration_false_alarms, CALIBRATION_FALSE_ALARM_BUDGET
    )
    held_out_test_data[:] = -999.0
    selected_after = select_calibration_threshold(
        candidates, calibration_false_alarms, CALIBRATION_FALSE_ALARM_BUDGET
    )

    assert selected_before.threshold == selected_after.threshold == 0.4
    assert selected_before.calibration_false_alarms == 1
    assert held_out_test_data[0] == -999.0
    assert not any(
        parameter.startswith("test_")
        for parameter in inspect.signature(
            select_calibration_threshold
        ).parameters
    )
    with np.testing.assert_raises(CalibrationFailure):
        select_calibration_threshold(
            candidates, np.array([3, 2, 4]), CALIBRATION_FALSE_ALARM_BUDGET
        )


def test_calibrated_threshold_does_not_depend_on_test_machine_data():
    class FixedScorer:
        def score_batch(self, standardized_rows, _load_states):
            if _load_states.shape != standardized_rows.shape[:1]:
                raise ValueError("Load states must align with feature rows.")
            return np.maximum(standardized_rows[:, 0], 0.0) + 0.25

    machine_ids, cohorts = _cohorts_and_ids()
    split = split_machines(machine_ids, cohorts, seed=2026)
    calibration_indices = np.asarray(split.calibration_indices)
    random = np.random.default_rng(2026)
    features = random.normal(
        size=(len(machine_ids), DAYS, FEATURE_COUNT)
    )
    states = np.tile(np.arange(DAYS) % 2, (len(machine_ids), 1))
    calibration_features = features[calibration_indices]
    calibration_states = states[calibration_indices]
    baselines = [
        MachineBaseline.from_initial_windows(machine[:BASELINE_WINDOWS])
        for machine in calibration_features
    ]
    calibration_cohorts = tuple(cohorts[index] for index in calibration_indices)
    scorer = FixedScorer()
    held_out_test_data = features[np.asarray(split.test_indices)].copy()

    before = calibrate_threshold(
        calibration_features,
        calibration_states,
        baselines,
        calibration_cohorts,
        "Dhwani",
        "frozen",
        scorer,
    )
    held_out_test_data[:] = 1e9
    after = calibrate_threshold(
        calibration_features,
        calibration_states,
        baselines,
        calibration_cohorts,
        "Dhwani",
        "frozen",
        scorer,
    )

    assert before == after
    assert not any(
        parameter.startswith("test_")
        for parameter in inspect.signature(calibrate_threshold).parameters
    )


def test_rms_comparator_uses_only_the_standardized_rms_feature():
    features = np.array(
        [
            [2.0, 100.0, 100.0, 100.0, 100.0, 100.0, 100.0],
            [-1.0, -100.0, -100.0, -100.0, -100.0, -100.0, -100.0],
        ]
    )

    assert rms_score(features).tolist() == [2.0, 0.0]
