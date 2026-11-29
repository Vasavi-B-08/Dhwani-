"""Generate deterministic synthetic bearing signals and fleet plots."""

from dataclasses import dataclass
from pathlib import Path
from typing import Iterator, Protocol

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np

SEED = 2026
DAYS = 60
SAMPLE_RATE_HZ = 4096
SAMPLES_PER_DAY = SAMPLE_RATE_HZ
FAULT_START_DAY = 35
FAILURE_DAY = 60
COHORT_COUNTS = (("healthy", 6), ("ageing", 7), ("fault", 7))
COHORT_COLORS = {"healthy": "#39856a", "ageing": "#d18b27", "fault": "#bf4a45"}
LOAD_MODES = {"light": (18.0, 0.8), "heavy": (24.0, 1.2)}
ROLLING_ELEMENTS = 8
BALL_TO_PITCH_DIAMETER_RATIO = 0.25
CONTACT_ANGLE_RADIANS = 0.0
RESONANCE_BAND_HZ = (500.0, 900.0)
RESONANCE_HZ = 700.0
RINGDOWN_SECONDS = 0.004
IMPACT_AMPLITUDE = 2.0
FAULT_GROWTH_EXPONENT = 1.5
AGEING_DRIFT_AMPLITUDE = 0.12
GEAR_MODULATION_DEPTH_RANGE = (0.4, 0.8)
GEAR_FREQUENCY_OFFSET_HZ = 1.0
ENVELOPE_HARMONICS = (1, 2, 3)
ENVELOPE_PLOT_MAX_HZ = 240.0
ENVELOPE_BANDWIDTH_HZ = 1.5


@dataclass(frozen=True)
class SyntheticFleet:
    """Synthetic daily vibration windows and their simulator metadata."""

    signals: np.ndarray
    daily_rms: np.ndarray
    machine_names: tuple[str, ...]
    cohorts: tuple[str, ...]
    load_modes: np.ndarray
    shaft_hz: np.ndarray
    bpfo_hz: np.ndarray
    fault_severity: np.ndarray
    machine_baselines: np.ndarray
    noise_levels: np.ndarray


@dataclass(frozen=True)
class SensorWindow:
    """One vibration window with machine and operating-condition metadata."""

    machine_id: str
    day: int
    sample_rate_hz: int
    samples: np.ndarray
    load_mode: str
    shaft_hz: float
    bpfo_hz: float


class SensorAdapter(Protocol):
    """Common stream interface for synthetic and future real-data sources."""

    def iter_windows(self) -> Iterator[SensorWindow]:
        """Yield one window at a time in source order."""
        ...


@dataclass(frozen=True)
class SyntheticSensorAdapter:
    """Expose generated windows without exposing their synthetic fault labels."""

    fleet: SyntheticFleet

    def iter_windows(self) -> Iterator[SensorWindow]:
        for machine_index, machine_name in enumerate(self.fleet.machine_names):
            for day_index in range(DAYS):
                yield SensorWindow(
                    machine_id=machine_name,
                    day=day_index + 1,
                    sample_rate_hz=SAMPLE_RATE_HZ,
                    samples=self.fleet.signals[machine_index, day_index],
                    load_mode=str(self.fleet.load_modes[machine_index, day_index]),
                    shaft_hz=float(self.fleet.shaft_hz[machine_index, day_index]),
                    bpfo_hz=float(self.fleet.bpfo_hz[machine_index, day_index]),
                )


class OuterRaceFaultInjector:
    """Add repeatable outer-race impacts without exposing fault labels or dates."""

    def __init__(
        self, growth_windows: int = FAILURE_DAY - FAULT_START_DAY + 1
    ) -> None:
        if growth_windows < 1:
            raise ValueError("Fault growth must span at least one window.")
        self._growth_windows = growth_windows
        self._elapsed_windows: dict[str, int] = {}

    @property
    def injected_machine_ids(self) -> tuple[str, ...]:
        return tuple(sorted(self._elapsed_windows))

    def inject(
        self, machine_id: str, samples: np.ndarray, bpfo_hz: float
    ) -> np.ndarray:
        """Return a copied window with progressively stronger BPFO impacts."""
        values = np.asarray(samples, dtype=np.float64)
        if not machine_id:
            raise ValueError("A machine ID is required for fault injection.")
        if (
            values.ndim != 1
            or not np.all(np.isfinite(values))
            or not np.isfinite(bpfo_hz)
            or bpfo_hz <= 0
        ):
            raise ValueError("Fault injection requires a valid signal and BPFO.")

        elapsed = self._elapsed_windows.get(machine_id, 0)
        severity = min((elapsed + 1) / self._growth_windows, 1.0)
        severity = severity**FAULT_GROWTH_EXPONENT
        injected = values.copy()
        _add_outer_race_impacts(injected, bpfo_hz, severity)
        self._elapsed_windows[machine_id] = elapsed + 1
        return injected

    def reset(self) -> None:
        self._elapsed_windows.clear()


def _bpfo_frequency(shaft_hz: float) -> float:
    """Calculate BPFO from the simulator's stated bearing geometry."""
    geometry_factor = (ROLLING_ELEMENTS / 2) * (
        1 - BALL_TO_PITCH_DIAMETER_RATIO * np.cos(CONTACT_ANGLE_RADIANS)
    )
    return float(geometry_factor * shaft_hz)


def _add_outer_race_impacts(
    signal: np.ndarray, bpfo_hz: float, severity: float
) -> None:
    """Add BPFO-periodic impacts, each exciting a decaying bearing resonance."""
    ringdown_count = int(RINGDOWN_SECONDS * SAMPLE_RATE_HZ)
    ringdown_time = np.arange(ringdown_count) / SAMPLE_RATE_HZ
    ringdown = np.exp(-ringdown_time / RINGDOWN_SECONDS) * np.cos(
        2 * np.pi * RESONANCE_HZ * ringdown_time
    )
    impact_count = int(np.ceil(bpfo_hz))

    for impact_index in range(impact_count):
        start = int(round(impact_index * SAMPLE_RATE_HZ / bpfo_hz))
        end = min(start + ringdown_count, signal.size)
        signal[start:end] += (
            IMPACT_AMPLITUDE * severity * ringdown[: end - start]
        )


def generate_fleet(
    seed: int = SEED, *, include_generated_faults: bool = True
) -> SyntheticFleet:
    """Build raw, reproducible vibration windows for the synthetic fleet."""
    machine_count = sum(count for _, count in COHORT_COUNTS)
    random = np.random.default_rng(seed)
    time = np.arange(SAMPLES_PER_DAY, dtype=np.float64) / SAMPLE_RATE_HZ
    machine_baselines = random.uniform(0.14, 0.24, machine_count)
    noise_levels = random.uniform(0.004, 0.014, machine_count)
    gear_amplitudes = random.uniform(0.008, 0.025, machine_count)
    signals = np.empty(
        (machine_count, DAYS, SAMPLES_PER_DAY), dtype=np.float64
    )
    load_modes = np.empty((machine_count, DAYS), dtype="<U5")
    shaft_hz = np.empty((machine_count, DAYS), dtype=np.float32)
    bpfo_hz = np.empty((machine_count, DAYS), dtype=np.float32)
    fault_severity = np.zeros((machine_count, DAYS), dtype=np.float32)
    machine_names = tuple(
        "Machine {0:02d}".format(index + 1) for index in range(machine_count)
    )
    cohorts = tuple(
        cohort
        for cohort, count in COHORT_COUNTS
        for _ in range(count)
    )

    for machine_index, cohort in enumerate(cohorts):
        baseline_amplitude = machine_baselines[machine_index]
        noise_level = noise_levels[machine_index]
        gear_amplitude = gear_amplitudes[machine_index]

        for day_index in range(DAYS):
            day = day_index + 1
            mode = "heavy" if (day_index + machine_index) % 2 else "light"
            rotation_hz, load_multiplier = LOAD_MODES[mode]
            defect_hz = _bpfo_frequency(rotation_hz)
            load_modes[machine_index, day_index] = mode
            shaft_hz[machine_index, day_index] = rotation_hz
            bpfo_hz[machine_index, day_index] = defect_hz

            signal = (
                baseline_amplitude
                * load_multiplier
                * np.sin(2 * np.pi * rotation_hz * time)
            )
            signal += (
                baseline_amplitude
                * 0.12
                * load_multiplier
                * np.sin(2 * np.pi * 2 * rotation_hz * time)
            )
            signal += random.normal(0.0, noise_level, SAMPLES_PER_DAY)

            for harmonic in (3, 4, 5):
                harmonic_amplitude = baseline_amplitude * random.uniform(0.01, 0.04)
                harmonic_phase = random.uniform(0, 2 * np.pi)
                signal += harmonic_amplitude * np.sin(
                    2 * np.pi * harmonic * rotation_hz * time + harmonic_phase
                )

            nuisance_frequency = defect_hz + random.uniform(
                -GEAR_FREQUENCY_OFFSET_HZ, GEAR_FREQUENCY_OFFSET_HZ
            )
            nuisance_phase = random.uniform(0, 2 * np.pi)
            nuisance_amplitude = gear_amplitude * random.uniform(0.5, 1.5)
            modulation_depth = random.uniform(*GEAR_MODULATION_DEPTH_RANGE)
            signal += nuisance_amplitude * (
                1
                + modulation_depth
                * np.sin(2 * np.pi * nuisance_frequency * time + nuisance_phase)
            ) * np.cos(2 * np.pi * RESONANCE_HZ * time)

            if cohort == "ageing":
                ageing_progress = day_index / (DAYS - 1)
                signal += AGEING_DRIFT_AMPLITUDE * ageing_progress * np.sin(
                    2 * np.pi * rotation_hz * time
                )
            elif (
                include_generated_faults
                and cohort == "fault"
                and day >= FAULT_START_DAY
            ):
                severity = (day - FAULT_START_DAY + 1) / (
                    FAILURE_DAY - FAULT_START_DAY + 1
                )
                severity = severity**FAULT_GROWTH_EXPONENT
                fault_severity[machine_index, day_index] = severity
                _add_outer_race_impacts(signal, defect_hz, severity)

            signals[machine_index, day_index] = signal

    daily_rms = np.sqrt(np.mean(np.square(signals), axis=2))
    return SyntheticFleet(
        signals=signals,
        daily_rms=daily_rms,
        machine_names=machine_names,
        cohorts=cohorts,
        load_modes=load_modes,
        shaft_hz=shaft_hz,
        bpfo_hz=bpfo_hz,
        fault_severity=fault_severity,
        machine_baselines=machine_baselines,
        noise_levels=noise_levels,
    )


def envelope_spectrum(
    samples: np.ndarray, sample_rate_hz: int = SAMPLE_RATE_HZ
) -> tuple[np.ndarray, np.ndarray]:
    """Return the magnitude spectrum of the resonance-band vibration envelope."""
    values = np.asarray(samples, dtype=np.float64)
    if values.ndim != 1 or values.size < 2:
        raise ValueError("A vibration window must be a one-dimensional signal.")
    if sample_rate_hz <= 2 * RESONANCE_BAND_HZ[1]:
        raise ValueError("Sample rate must exceed twice the resonance-band limit.")

    frequencies = np.fft.rfftfreq(values.size, d=1 / sample_rate_hz)
    band = (frequencies >= RESONANCE_BAND_HZ[0]) & (
        frequencies <= RESONANCE_BAND_HZ[1]
    )
    resonance = np.fft.irfft(np.fft.rfft(values) * band, n=values.size)
    numerical_floor = (
        np.finfo(np.float64).eps * np.max(np.abs(values)) * 128
    )
    if np.max(np.abs(resonance)) <= numerical_floor:
        resonance = np.zeros_like(resonance)

    full_spectrum = np.fft.fft(resonance)
    analytic_multiplier = np.zeros(values.size)
    analytic_multiplier[0] = 1
    if values.size % 2 == 0:
        analytic_multiplier[values.size // 2] = 1
        analytic_multiplier[1 : values.size // 2] = 2
    else:
        analytic_multiplier[1 : (values.size + 1) // 2] = 2
    envelope = np.abs(np.fft.ifft(full_spectrum * analytic_multiplier))
    envelope = envelope - np.mean(envelope)

    magnitude = np.abs(np.fft.rfft(envelope)) * (2 / values.size)
    magnitude[0] *= 0.5
    return np.fft.rfftfreq(values.size, d=1 / sample_rate_hz), magnitude


def bpfo_band_energy(
    samples: np.ndarray, bpfo_hz: float, sample_rate_hz: int = SAMPLE_RATE_HZ
) -> float:
    """Sum envelope-spectrum power around 1x, 2x, and 3x BPFO."""
    frequencies, magnitude = envelope_spectrum(samples, sample_rate_hz)
    energy = 0.0
    for harmonic in ENVELOPE_HARMONICS:
        center = harmonic * bpfo_hz
        band = np.abs(frequencies - center) <= ENVELOPE_BANDWIDTH_HZ
        energy += float(np.sum(np.square(magnitude[band])))
    return energy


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
    axis.axvline(
        FAULT_START_DAY,
        color=COHORT_COLORS["fault"],
        linestyle="--",
        label="Outer-race fault begins",
    )
    axis.axvline(
        FAILURE_DAY, color="#333333", linestyle=":", label="Failure day"
    )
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


def save_envelope_waterfall(
    fleet: SyntheticFleet, machine_index: int, output_path: Path
) -> None:
    """Save daily envelope spectra and the speed-dependent BPFO harmonics."""
    if not 0 <= machine_index < len(fleet.machine_names):
        raise IndexError("machine_index is outside the simulated fleet")
    if fleet.cohorts[machine_index] != "fault":
        raise ValueError("Envelope fault plot requires a fault-cohort machine")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    spectra = []
    for day_index in range(DAYS):
        _, magnitude = envelope_spectrum(fleet.signals[machine_index, day_index])
        spectra.append(magnitude)

    frequencies = np.fft.rfftfreq(SAMPLES_PER_DAY, d=1 / SAMPLE_RATE_HZ)
    visible = frequencies <= ENVELOPE_PLOT_MAX_HZ
    figure, axis = plt.subplots(figsize=(12, 6))
    image = axis.imshow(
        np.asarray(spectra)[:, visible].T,
        origin="lower",
        aspect="auto",
        extent=(
            0.5,
            DAYS + 0.5,
            frequencies[visible][0],
            frequencies[visible][-1],
        ),
        cmap="magma",
    )
    days = np.arange(1, DAYS + 1)
    for harmonic in ENVELOPE_HARMONICS:
        axis.plot(
            days,
            fleet.bpfo_hz[machine_index] * harmonic,
            linewidth=1.5,
            label="{0}x BPFO".format(harmonic),
        )

    axis.set_title(
        "SYNTHETIC DATA — Envelope spectrum waterfall ({0})".format(
            fleet.machine_names[machine_index]
        )
    )
    axis.set_xlabel("Operating day")
    axis.set_ylabel("Envelope frequency (Hz)")
    axis.set_xlim(1, DAYS)
    axis.set_ylim(0, ENVELOPE_PLOT_MAX_HZ)
    axis.legend(loc="upper left")
    figure.colorbar(image, ax=axis, label="Envelope magnitude (synthetic units)")
    figure.tight_layout()
    figure.savefig(output_path, dpi=150)
    plt.close(figure)


def main() -> None:
    fleet = generate_fleet()
    output_dir = Path(__file__).resolve().parent / "outputs"
    waterfall_path = output_dir / "fleet_waterfall.png"
    machine_path = output_dir / "machine_20_health.png"
    envelope_path = output_dir / "machine_20_envelope_waterfall.png"
    machine_index = len(fleet.machine_names) - 1

    save_fleet_waterfall(fleet, waterfall_path)
    save_machine_health_plot(fleet, machine_index, machine_path)
    save_envelope_waterfall(fleet, machine_index, envelope_path)
    cohort_summary = ", ".join(
        "{0}={1}".format(cohort, fleet.cohorts.count(cohort))
        for cohort, _ in COHORT_COUNTS
    )
    print(
        "Generated {0} synthetic machines across {1} days ({2}); seed {3}.".format(
            len(fleet.machine_names), DAYS, cohort_summary, SEED
        )
    )
    print("Simulated channel: vibration at {0} Hz; no 16 kHz microphone.".format(
        SAMPLE_RATE_HZ
    ))
    print("Plots saved to:")
    print("  {0}".format(waterfall_path))
    print("  {0}".format(machine_path))
    print("  {0}".format(envelope_path))


if __name__ == "__main__":
    main()
