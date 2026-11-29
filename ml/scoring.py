"""Per-machine normalization and the single fused Dhwani anomaly scorer."""

from dataclasses import dataclass

import numpy as np
from sklearn.covariance import LedoitWolf
from sklearn.neural_network import MLPRegressor

from ml.features import FEATURE_COUNT

BASELINE_WINDOWS = 14
BASELINE_LAG = 14
BASELINE_UPDATE_RATE = 0.01
BASELINE_SPREAD_FLOOR = 1e-6
SCORE_SCALE_FLOOR = 1e-8
ALERT_LINE = 1.0
STATE_COUNT = 2
AUTOENCODER_HIDDEN_UNITS = 3


@dataclass
class MachineBaseline:
    """Per-machine feature mean and variance, initialized from normal windows."""

    mean: np.ndarray
    variance: np.ndarray

    @classmethod
    def from_initial_windows(cls, features: np.ndarray) -> "MachineBaseline":
        rows = np.asarray(features, dtype=np.float64)
        if rows.ndim != 2 or rows.shape[0] != BASELINE_WINDOWS:
            raise ValueError("Baseline initialization requires exactly 14 windows.")
        if rows.shape[1] != FEATURE_COUNT or not np.all(np.isfinite(rows)):
            raise ValueError("Baseline windows must be finite seven-feature rows.")
        mean = np.mean(rows, axis=0)
        variance = np.mean(np.square(rows - mean), axis=0)
        return cls(mean=mean, variance=variance)

    @property
    def spread(self) -> np.ndarray:
        return np.maximum(np.sqrt(self.variance), BASELINE_SPREAD_FLOOR)

    def standardize(self, features: np.ndarray) -> np.ndarray:
        return (np.asarray(features, dtype=np.float64) - self.mean) / self.spread

    def update(self, sample: np.ndarray) -> None:
        row = np.asarray(sample, dtype=np.float64)
        if row.shape != (FEATURE_COUNT,) or not np.all(np.isfinite(row)):
            raise ValueError("Baseline update must be a finite seven-feature row.")
        old_mean = self.mean.copy()
        self.mean = (
            (1 - BASELINE_UPDATE_RATE) * old_mean
            + BASELINE_UPDATE_RATE * row
        )
        self.variance = (
            (1 - BASELINE_UPDATE_RATE) * self.variance
            + BASELINE_UPDATE_RATE * np.square(row - old_mean)
        )

    def copy(self) -> "MachineBaseline":
        return MachineBaseline(self.mean.copy(), self.variance.copy())


@dataclass
class StateAnomalyModel:
    """One load state's pooled covariance and autoencoder."""

    covariance: LedoitWolf
    autoencoder: MLPRegressor
    mahalanobis_scale: float
    reconstruction_scale: float
    training_window_count: int

    def score_standardized(self, rows: np.ndarray) -> np.ndarray:
        values = np.asarray(rows, dtype=np.float64)
        if values.ndim == 1:
            values = values.reshape(1, -1)
        difference = values - self.covariance.location_
        squared_distance = np.einsum(
            "ij,jk,ik->i",
            difference,
            self.covariance.precision_,
            difference,
        )
        mahalanobis = np.sqrt(np.maximum(squared_distance, 0.0))
        reconstruction = np.mean(
            np.square(self.autoencoder.predict(values) - values), axis=1
        )
        return 0.5 * (
            mahalanobis / self.mahalanobis_scale
            + reconstruction / self.reconstruction_scale
        )


@dataclass
class DhwaniScorer:
    """Two per-state statistical/autoencoder models sharing one score API."""

    state_models: dict[int, StateAnomalyModel]

    @classmethod
    def fit(
        cls, standardized_rows: np.ndarray, load_states: np.ndarray, seed: int
    ) -> "DhwaniScorer":
        rows = np.asarray(standardized_rows, dtype=np.float64)
        states = np.asarray(load_states, dtype=np.int64)
        if rows.ndim != 2 or rows.shape[1] != FEATURE_COUNT:
            raise ValueError("Training data must have seven feature columns.")
        if states.shape != (rows.shape[0],) or not np.all(np.isfinite(rows)):
            raise ValueError("Training rows and load states must align and be finite.")
        if set(np.unique(states)) != set(range(STATE_COUNT)):
            raise ValueError("Training data must include both inferred load states.")

        models: dict[int, StateAnomalyModel] = {}
        for state in range(STATE_COUNT):
            state_rows = rows[states == state]
            if state_rows.shape[0] <= FEATURE_COUNT:
                raise ValueError("Each state needs more training windows than features.")

            covariance = LedoitWolf().fit(state_rows)
            difference = state_rows - covariance.location_
            distances = np.sqrt(
                np.maximum(
                    np.einsum(
                        "ij,jk,ik->i",
                        difference,
                        covariance.precision_,
                        difference,
                    ),
                    0.0,
                )
            )
            autoencoder = MLPRegressor(
                hidden_layer_sizes=(AUTOENCODER_HIDDEN_UNITS,),
                activation="tanh",
                solver="lbfgs",
                alpha=0.1,
                max_iter=500,
                random_state=seed,
            )
            autoencoder.fit(state_rows, state_rows)
            reconstruction = np.mean(
                np.square(autoencoder.predict(state_rows) - state_rows), axis=1
            )
            models[state] = StateAnomalyModel(
                covariance=covariance,
                autoencoder=autoencoder,
                mahalanobis_scale=max(
                    float(np.quantile(distances, 0.95, method="linear")),
                    SCORE_SCALE_FLOOR,
                ),
                reconstruction_scale=max(
                    float(np.quantile(reconstruction, 0.95, method="linear")),
                    SCORE_SCALE_FLOOR,
                ),
                training_window_count=state_rows.shape[0],
            )
        return cls(state_models=models)

    def score_standardized(self, row: np.ndarray, load_state: int) -> float:
        if load_state not in self.state_models:
            raise ValueError("Unknown load state.")
        return float(
            self.state_models[load_state].score_standardized(row)[0]
        )

    def score_batch(
        self, standardized_rows: np.ndarray, load_states: np.ndarray
    ) -> np.ndarray:
        rows = np.asarray(standardized_rows, dtype=np.float64)
        states = np.asarray(load_states, dtype=np.int64)
        if rows.ndim != 2 or rows.shape != (states.size, FEATURE_COUNT):
            raise ValueError("Rows and load-state assignments must align.")
        scores = np.empty(states.size, dtype=np.float64)
        for state, model in self.state_models.items():
            selected = states == state
            if np.any(selected):
                scores[selected] = model.score_standardized(rows[selected])
        if not np.all(np.isfinite(scores)):
            raise ValueError("Scorer produced a non-finite score.")
        return scores


class ConsecutiveAlertRule:
    """Emit one alert after two consecutive scores strictly above 1.0."""

    def __init__(self) -> None:
        self._consecutive = 0
        self.alerted = False

    def observe(self, normalized_score: float) -> bool:
        if not np.isfinite(normalized_score):
            raise ValueError("Alert score must be finite.")
        if self.alerted:
            return False
        if normalized_score > ALERT_LINE:
            self._consecutive += 1
        else:
            self._consecutive = 0
        if self._consecutive >= 2:
            self.alerted = True
            return True
        return False


def rms_score(standardized_features: np.ndarray) -> np.ndarray:
    """One-sided RMS z-deviation for the plain-RMS comparator."""
    values = np.asarray(standardized_features, dtype=np.float64)
    if values.shape[-1] != FEATURE_COUNT:
        raise ValueError("RMS scoring requires seven standardized features.")
    return np.maximum(values[..., 0], 0.0)
