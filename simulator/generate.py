"""Generate deterministic synthetic bearing signals and fleet plots."""

from dataclasses import dataclass
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np

SEED = 2026
DAYS = 60
SAMPLES_PER_DAY = 1024
FAULT_START_DAY = 35
FAILURE_DAY = 60
COHORT_COUNTS = (("healthy", 8), ("ageing", 6), ("fault", 6))
COHORT_COLORS = {"healthy": "#39856a", "ageing": "#d18b27", "fault": "#bf4a45"}


@dataclass(frozen=True)
class SyntheticFleet:
    """Raw daily vibration signals and their daily RMS summaries."""

    signals: np.ndarray
    daily_rms: np.ndarray
    machine_names: tuple[str, ...]
    cohorts: tuple[str, ...]


def generate_fleet(seed: int = SEED) -> SyntheticFleet:
    """Build a reproducible fleet of synthetic bearing signals."""
    machine_count = sum(count for _, count in COHORT_COUNTS)
    random = np.random.default_rng(seed)
    time = np.arange(SAMPLES_PER_DAY) / SAMPLES_PER_DAY
    signals = np.empty((machine_count, DAYS, SAMPLES_PER_DAY), dtype=np.float32)
    machine_names = tuple("Machine {0:02d}".format(i + 1) for i in range(machine_count))
    cohorts = tuple(
        cohort
        for cohort, count in COHORT_COUNTS
        for _ in range(count)
    )

    impact_positions = np.arange(0, SAMPLES_PER_DAY, 64)
    impact_shape = np.exp(-np.arange(24) / 4.0)

    for machine_index, cohort in enumerate(cohorts):
        baseline = 0.20 + 0.01 * (machine_index % 5)
        rotation = np.sin(2 * np.pi * 5 * time)
        harmonic = 0.12 * np.sin(2 * np.pi * 17 * time)

        for day_index in range(DAYS):
            day = day_index + 1
            ageing_progress = np.clip((day - 14) / (DAYS - 14), 0, 1)
            fault_progress = np.clip(
                (day - (FAULT_START_DAY - 1)) / (FAILURE_DAY - (FAULT_START_DAY - 1)),
                0,
                1,
            )

            signal = baseline * rotation + harmonic
            if cohort == "ageing":
                signal = signal + 0.20 * ageing_progress * rotation
            elif cohort == "fault":
                signal = signal + 0.15 * ageing_progress * rotation
                signal = signal + 0.04 * fault_progress * rotation

                if day >= FAULT_START_DAY:
                    impacts = np.zeros(SAMPLES_PER_DAY)
                    for position in impact_positions:
                        end = min(position + len(impact_shape), SAMPLES_PER_DAY)
                        impacts[position:end] += impact_shape[: end - position]
                    signal = signal + fault_progress * impacts

            noise_scale = 0.07 + (0.02 * fault_progress if cohort == "fault" else 0)
            signals[machine_index, day_index] = (
                signal + random.normal(0, noise_scale, SAMPLES_PER_DAY)
            )

    daily_rms = np.sqrt(np.mean(np.square(signals), axis=2))
    return SyntheticFleet(
        signals=signals,
        daily_rms=daily_rms,
        machine_names=machine_names,
        cohorts=cohorts,
    )


def save_fleet_waterfall(fleet: SyntheticFleet, output_path: Path) -> None:
    """Save a 3D daily-RMS waterfall plot with one trace per machine."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    days = np.arange(1, DAYS + 1)
    figure = plt.figure(figsize=(12, 8))
    axis = figure.add_subplot(111, projection="3d")
    labelled_cohorts = set()

    for index, cohort in enumerate(fleet.cohorts):
        label = cohort.capitalize() if cohort not in labelled_cohorts else None
        axis.plot(
            days,
            np.full(DAYS, index + 1),
            fleet.daily_rms[index],
            color=COHORT_COLORS[cohort],
            linewidth=1.2,
            label=label,
        )
        labelled_cohorts.add(cohort)

    axis.set_title("SYNTHETIC DATA — Fleet bearing vibration waterfall")
    axis.set_xlabel("Operating day")
    axis.set_ylabel("Machine")
    axis.set_zlabel("Vibration RMS (synthetic units)")
    axis.set_xlim(1, DAYS)
    axis.set_yticks(range(1, len(fleet.machine_names) + 1, 2))
    axis.legend(loc="upper left")
    figure.tight_layout()
    figure.savefig(output_path, dpi=150)
    plt.close(figure)


def save_machine_health_plot(
    fleet: SyntheticFleet, machine_index: int, output_path: Path
) -> None:
    """Save the daily vibration RMS trend for one selected machine."""
    if not 0 <= machine_index < len(fleet.machine_names):
        raise IndexError("machine_index is outside the simulated fleet")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    days = np.arange(1, DAYS + 1)
    figure, axis = plt.subplots(figsize=(10, 5))
    axis.plot(days, fleet.daily_rms[machine_index], color="#315c9b", linewidth=2)
    axis.axvline(FAULT_START_DAY, color=COHORT_COLORS["fault"], linestyle="--",
                 label="Outer-race fault begins")
    axis.axvline(FAILURE_DAY, color="#333333", linestyle=":", label="Failure day")
    axis.set_title(
        "SYNTHETIC DATA — {0} ({1})".format(
            fleet.machine_names[machine_index], fleet.cohorts[machine_index]
        )
    )
    axis.set_xlabel("Operating day")
    axis.set_ylabel("Vibration RMS (synthetic units)")
    axis.set_xlim(1, DAYS)
    axis.legend()
    axis.grid(alpha=0.25)
    figure.tight_layout()
    figure.savefig(output_path, dpi=150)
    plt.close(figure)


def main() -> None:
    fleet = generate_fleet()
    output_dir = Path(__file__).resolve().parent / "outputs"
    waterfall_path = output_dir / "fleet_waterfall.png"
    machine_path = output_dir / "machine_20_health.png"

    save_fleet_waterfall(fleet, waterfall_path)
    save_machine_health_plot(fleet, len(fleet.machine_names) - 1, machine_path)
    print(
        "Generated synthetic data for {0} machines across {1} days.".format(
            len(fleet.machine_names), DAYS
        )
    )
    print("Plots saved to:")
    print("  {0}".format(waterfall_path))
    print("  {0}".format(machine_path))


if __name__ == "__main__":
    main()
