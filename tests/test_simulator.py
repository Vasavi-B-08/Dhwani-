import numpy as np
import pytest

from simulator.generate import (
    COHORT_COUNTS,
    DAYS,
    FAILURE_DAY,
    FAULT_START_DAY,
    LOAD_MODES,
    SAMPLE_RATE_HZ,
    SAMPLES_PER_DAY,
    SyntheticSensorAdapter,
    bpfo_band_energy,
    generate_fleet,
    save_envelope_waterfall,
    save_machine_health_plot,
)


def test_fleet_windows_are_seeded_and_include_both_load_modes():
    first = generate_fleet()
    second = generate_fleet()
    machine_count = sum(count for _, count in COHORT_COUNTS)

    assert dict(COHORT_COUNTS) == {"healthy": 6, "ageing": 7, "fault": 7}
    assert first.signals.shape == (machine_count, DAYS, SAMPLES_PER_DAY)
    assert first.signals.dtype == np.float64
    assert np.array_equal(first.signals, second.signals)
    assert np.array_equal(first.load_modes, second.load_modes)
    assert {
        cohort: first.cohorts.count(cohort) for cohort, _ in COHORT_COUNTS
    } == dict(COHORT_COUNTS)
    assert np.unique(first.machine_baselines).size == machine_count
    assert np.unique(first.noise_levels).size == machine_count

    healthy_index = first.cohorts.index("healthy")
    light_days = np.flatnonzero(first.load_modes[healthy_index] == "light")
    heavy_days = np.flatnonzero(first.load_modes[healthy_index] == "heavy")
    assert first.shaft_hz[healthy_index, light_days[0]] != first.shaft_hz[
        healthy_index, heavy_days[0]
    ]
    assert first.daily_rms[healthy_index, heavy_days[0]] > first.daily_rms[
        healthy_index, light_days[0]
    ]


def test_demo_mode_can_disable_generated_faults():
    fleet = generate_fleet(include_generated_faults=False)

    assert np.all(fleet.fault_severity == 0)


def test_ageing_drift_and_fault_severity_follow_their_profiles():
    fleet = generate_fleet()
    ageing_indices = [
        index for index, cohort in enumerate(fleet.cohorts) if cohort == "ageing"
    ]
    fault_index = fleet.cohorts.index("fault")

    for ageing_index in ageing_indices:
        for mode in LOAD_MODES:
            mode_days = np.flatnonzero(fleet.load_modes[ageing_index] == mode)
            early_days = mode_days[mode_days < 10]
            late_days = mode_days[mode_days >= DAYS - 10]
            assert fleet.daily_rms[ageing_index, late_days].mean() > fleet.daily_rms[
                ageing_index, early_days
            ].mean()

    assert np.all(fleet.fault_severity[ageing_indices] == 0)
    assert fleet.fault_severity[fault_index, FAULT_START_DAY - 2] == 0
    assert fleet.fault_severity[fault_index, FAULT_START_DAY - 1] > 0
    assert fleet.fault_severity[fault_index, FAILURE_DAY - 1] == 1


def test_bpfo_energy_rises_only_in_the_fault_cohort():
    fleet = generate_fleet()
    energies = np.empty((len(fleet.machine_names), DAYS))

    for machine_index in range(len(fleet.machine_names)):
        for day_index in range(DAYS):
            energies[machine_index, day_index] = bpfo_band_energy(
                fleet.signals[machine_index, day_index],
                float(fleet.bpfo_hz[machine_index, day_index]),
                SAMPLE_RATE_HZ,
            )

    healthy_indices = [
        index for index, cohort in enumerate(fleet.cohorts) if cohort == "healthy"
    ]
    ageing_indices = [
        index for index, cohort in enumerate(fleet.cohorts) if cohort == "ageing"
    ]
    fault_indices = [
        index for index, cohort in enumerate(fleet.cohorts) if cohort == "fault"
    ]
    healthy_energy = energies[healthy_indices]
    ageing_before = energies[ageing_indices, : FAULT_START_DAY - 1].mean()
    ageing_after = energies[ageing_indices, FAULT_START_DAY - 1 :].mean()
    fault_before = energies[fault_indices, : FAULT_START_DAY - 1].mean()
    fault_after = energies[fault_indices, FAULT_START_DAY - 1 :].mean()
    early_fault_energy = energies[fault_indices, FAULT_START_DAY - 1]
    late_fault_energy = energies[fault_indices, FAILURE_DAY - 10 :]

    assert np.all(healthy_energy > 0)
    assert np.ptp(healthy_energy) > 0
    assert ageing_after <= ageing_before * 1.1
    assert np.all(fleet.fault_severity[ageing_indices] == 0)
    assert fault_after > fault_before
    assert (
        healthy_energy.min()
        <= np.median(early_fault_energy)
        <= healthy_energy.max()
    )
    assert late_fault_energy.mean() > healthy_energy.max()


def test_sensor_adapter_yields_unlabelled_raw_window():
    fleet = generate_fleet()
    window = next(SyntheticSensorAdapter(fleet).iter_windows())

    assert window.machine_id == fleet.machine_names[0]
    assert window.day == 1
    assert window.sample_rate_hz == SAMPLE_RATE_HZ
    assert np.array_equal(window.samples, fleet.signals[0, 0])
    assert window.load_mode == str(fleet.load_modes[0, 0])
    assert not hasattr(window, "fault_severity")


def test_plots_validate_machine_selection_and_create_envelope_waterfall(tmp_path):
    fleet = generate_fleet()

    with pytest.raises(IndexError, match="outside the simulated fleet"):
        save_machine_health_plot(fleet, len(fleet.machine_names), tmp_path / "bad.png")

    envelope_path = tmp_path / "envelope.png"
    save_envelope_waterfall(fleet, fleet.cohorts.index("fault"), envelope_path)
    assert envelope_path.is_file()
    assert envelope_path.stat().st_size > 0

    with pytest.raises(ValueError, match="fault-cohort"):
        save_envelope_waterfall(fleet, fleet.cohorts.index("healthy"), tmp_path / "bad.png")
