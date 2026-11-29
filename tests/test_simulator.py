import numpy as np
import pytest

from simulator.generate import (
    COHORT_COUNTS,
    DAYS,
    FAILURE_DAY,
    FAULT_START_DAY,
    SAMPLES_PER_DAY,
    generate_fleet,
    save_machine_health_plot,
)


def test_fleet_shape_and_seeded_reproducibility():
    first = generate_fleet()
    second = generate_fleet()

    assert first.signals.shape == (
        sum(count for _, count in COHORT_COUNTS),
        DAYS,
        SAMPLES_PER_DAY,
    )
    assert np.array_equal(first.signals, second.signals)
    assert first.cohorts.count("healthy") == dict(COHORT_COUNTS)["healthy"]


def test_fault_cohort_changes_after_fault_day():
    fleet = generate_fleet()
    fault_index = fleet.cohorts.index("fault")
    before_fault = fleet.daily_rms[fault_index, FAULT_START_DAY - 2]
    at_fault_start = fleet.daily_rms[fault_index, FAULT_START_DAY - 1]
    after_fault = fleet.daily_rms[fault_index, FAILURE_DAY - 1]

    assert at_fault_start > before_fault
    assert after_fault > before_fault


def test_machine_plot_rejects_unknown_machine(tmp_path):
    fleet = generate_fleet()

    with pytest.raises(IndexError, match="outside the simulated fleet"):
        save_machine_health_plot(fleet, len(fleet.machine_names), tmp_path / "bad.png")
