"""Cautious wording based on persisted score and one supporting feature only."""

from typing import Any

from api.database import SQLiteStore
from ml.scoring import BASELINE_WINDOWS

LIKELY_FAULT_LABEL = "likely bearing-related change (outer-race pattern)"
BPFO_FEATURE_LABEL = "log envelope energy at BPFO harmonics"


class Diagnostician:
    """Describe alert context without claiming a confirmed physical diagnosis."""

    def __init__(self, store: SQLiteStore) -> None:
        self._store = store

    def diagnose(self, machine_id: str) -> dict[str, Any]:
        alert = self._store.latest_alert(machine_id)
        history = self._store.health_history(machine_id)
        if alert is None:
            return {
                "machine_id": machine_id,
                "alert_present": False,
                "likely_fault": "No alert; no diagnosis proposed.",
                "evidence_strength": "weak",
                "supporting_feature": None,
                "explanation": "No stored alert is available to interpret.",
            }

        baseline_values = [
            float(row["bpfo_log_energy"])
            for row in history
            if row["day"] <= BASELINE_WINDOWS
            and row["bpfo_log_energy"] is not None
        ]
        alert_window = next(
            (row for row in history if row["day"] == alert["day"]), None
        )
        feature_value = (
            float(alert_window["bpfo_log_energy"])
            if alert_window is not None
            and alert_window["bpfo_log_energy"] is not None
            else None
        )
        baseline_mean = (
            sum(baseline_values) / len(baseline_values) if baseline_values else None
        )
        difference = (
            feature_value - baseline_mean
            if feature_value is not None and baseline_mean is not None
            else None
        )

        pattern_supported = difference is not None and difference > 0
        likely_fault = (
            LIKELY_FAULT_LABEL
            if pattern_supported
            else "Anomaly detected; a bearing cause is not supported by the stored BPFO feature."
        )

        if feature_value is None or baseline_mean is None:
            explanation = (
                "Evidence is weak: the stored BPFO feature or its first-14-day "
                "baseline is unavailable, so no feature comparison can be made."
            )
        elif not pattern_supported:
            explanation = (
                "Evidence is weak: the stored BPFO envelope feature did not rise "
                "above this machine's own baseline, so an outer-race pattern is "
                "not supported."
            )
        else:
            explanation = (
                "Evidence is weak: this envelope feature changed from this "
                "machine's own baseline, but one vibration feature cannot "
                "confirm a bearing fault."
            )

        return {
            "machine_id": machine_id,
            "alert_present": True,
            "likely_fault": likely_fault,
            "health_score": float(alert["score"]),
            "supporting_feature": {
                "name": BPFO_FEATURE_LABEL,
                "value": feature_value,
                "baseline_mean": baseline_mean,
                "change_from_baseline": difference,
            },
            "evidence_strength": "weak",
            "explanation": explanation,
        }
