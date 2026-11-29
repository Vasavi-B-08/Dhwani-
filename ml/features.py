"""Small vibration-only feature extractor for sensor-adapter windows."""

import numpy as np

from simulator.generate import bpfo_band_energy

FEATURE_NAMES = (
    "rms",
    "peak",
    "crest_factor",
    "excess_kurtosis",
    "log_energy_0_500_hz",
    "log_energy_500_900_hz",
    "log_bpfo_envelope_energy",
)
FEATURE_COUNT = len(FEATURE_NAMES)
ENERGY_FLOOR = 1e-12
BAND_LIMITS_HZ = ((0.0, 500.0), (500.0, 900.0))


def _band_energy(
    samples: np.ndarray, sample_rate_hz: int, low_hz: float, high_hz: float
) -> float:
    spectrum = np.fft.rfft(samples)
    frequencies = np.fft.rfftfreq(samples.size, d=1 / sample_rate_hz)
    mask = (frequencies >= low_hz) & (frequencies < high_hz)
    if high_hz == BAND_LIMITS_HZ[-1][1]:
        mask |= frequencies == high_hz
    weights = np.full(spectrum.size, 2.0)
    weights[0] = 1.0
    if samples.size % 2 == 0:
        weights[-1] = 1.0
    return float(np.sum(np.square(np.abs(spectrum[mask])) * weights[mask]) / samples.size**2)


def extract_features(
    samples: np.ndarray, sample_rate_hz: int, bpfo_hz: float
) -> np.ndarray:
    """Extract seven numeric features; accepts no cohort or time labels."""
    values = np.asarray(samples, dtype=np.float64)
    if values.ndim != 1 or values.size < 2:
        raise ValueError("A vibration window must be a one-dimensional signal.")
    if not np.all(np.isfinite(values)):
        raise ValueError("A vibration window must contain only finite samples.")
    if sample_rate_hz <= 2 * BAND_LIMITS_HZ[-1][1] or bpfo_hz <= 0:
        raise ValueError("Sample rate and BPFO must be positive and valid.")

    rms = float(np.sqrt(np.mean(np.square(values))))
    peak = float(np.max(np.abs(values)))
    crest_factor = peak / max(rms, ENERGY_FLOOR)
    centered = values - np.mean(values)
    variance = float(np.mean(np.square(centered)))
    excess_kurtosis = (
        float(np.mean(np.power(centered, 4)) / variance**2 - 3.0)
        if variance > ENERGY_FLOOR
        else 0.0
    )
    band_logs = [
        np.log(max(_band_energy(values, sample_rate_hz, low, high), ENERGY_FLOOR))
        for low, high in BAND_LIMITS_HZ
    ]
    bpfo_log_energy = np.log(
        max(bpfo_band_energy(values, bpfo_hz, sample_rate_hz), ENERGY_FLOOR)
    )

    return np.asarray(
        (
            rms,
            peak,
            crest_factor,
            excess_kurtosis,
            *band_logs,
            bpfo_log_energy,
        ),
        dtype=np.float64,
    )


def estimate_shaft_hz(samples: np.ndarray, sample_rate_hz: int) -> float:
    """Estimate shaft rotation from the strongest non-DC peak below 100 Hz."""
    values = np.asarray(samples, dtype=np.float64)
    if values.ndim != 1 or values.size < 2:
        raise ValueError("A vibration window must be a one-dimensional signal.")
    if not np.all(np.isfinite(values)) or sample_rate_hz <= 0:
        raise ValueError("Samples must be finite and sample rate positive.")

    frequencies = np.fft.rfftfreq(values.size, d=1 / sample_rate_hz)
    spectrum = np.abs(np.fft.rfft(values - np.mean(values)))
    candidates = (frequencies > 0) & (frequencies < 100)
    if not np.any(candidates):
        raise ValueError("Window has no resolvable frequency below 100 Hz.")
    candidate_indices = np.flatnonzero(candidates)
    peak_index = candidate_indices[np.argmax(spectrum[candidates])]
    return float(frequencies[peak_index])
