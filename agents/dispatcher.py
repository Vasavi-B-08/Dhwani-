"""Owner-gated advisory drafting and persistence."""

import json
from typing import Any

from agents.diagnostician import Diagnostician
from agents.lyzr import LyzrClient
from agents.planner import Planner
from agents.sentinel import Sentinel
from api.database import SQLiteStore

SUPPORTED_LANGUAGES = ("en", "kn", "hi")

TEMPLATES = {
    "en": (
        "{machine_id}: {likely_fault}. Health score: {health_score}. "
        "Supporting feature, log envelope energy at BPFO harmonics: "
        "{bpfo_value}; own baseline mean: {bpfo_baseline}. "
        "Proposed idle window: {repair_window}. {schedule_label}. "
        "Evidence is weak; this is a synthetic advisory, not a confirmed "
        "diagnosis. Choose Yes, plan it or Later."
    ),
    "kn": (
        "{machine_id}: {likely_fault}. ಆರೋಗ್ಯ ಸ್ಕೋರ್: {health_score}. "
        "BPFO envelope feature value: {bpfo_value}; own baseline mean: "
        "{bpfo_baseline}. "
        "ಪ್ರಸ್ತಾವಿತ idle window: {repair_window}. {schedule_label}. "
        "ಸಾಕ್ಷ್ಯ ದುರ್ಬಲವಾಗಿದೆ; ಇದು ದೃಢೀಕೃತ ರೋಗನಿರ್ಣಯವಲ್ಲ, ಕೃತಕ ಡೆಮೊ ಸೂಚನೆ. "
        "Yes, plan it ಅಥವಾ Later ಆಯ್ಕೆಮಾಡಿ."
    ),
    "hi": (
        "{machine_id}: {likely_fault}। हेल्थ स्कोर: {health_score}। "
        "BPFO envelope feature value: {bpfo_value}; own baseline mean: "
        "{bpfo_baseline}। "
        "प्रस्तावित idle window: {repair_window}। {schedule_label}। "
        "साक्ष्य कमजोर है; यह पुष्टि किया हुआ निदान नहीं, बल्कि सिंथेटिक डेमो "
        "सलाह है। Yes, plan it या Later चुनें।"
    ),
}


def _display_machine_name(machine_id: str) -> str:
    if machine_id.startswith("Machine "):
        return "Pump " + machine_id.removeprefix("Machine ")
    return machine_id


class Dispatcher:
    """Create a pending proposal; only an owner decision creates a plan."""

    def __init__(
        self, store: SQLiteStore, lyzr_client: LyzrClient | None = None
    ) -> None:
        self._store = store
        self._sentinel = Sentinel(store)
        self._diagnostician = Diagnostician(store)
        self._planner = Planner(store)
        self._lyzr = lyzr_client or LyzrClient(None, None)

    @property
    def mode_label(self) -> str:
        return self._lyzr.mode_label

    def draft_for_machine(
        self, machine_id: str, language: str = "en"
    ) -> dict[str, Any]:
        if language not in SUPPORTED_LANGUAGES:
            raise ValueError("Language must be one of en, kn, or hi.")
        status = self._sentinel.inspect(machine_id)
        alert = status["alert"]
        if alert is None:
            raise ValueError("No stored alert is available for this machine.")
        return self.draft_for_alert(alert, language)

    def draft_for_alert(
        self, alert: dict[str, Any], language: str = "en"
    ) -> dict[str, Any]:
        if language not in SUPPORTED_LANGUAGES:
            raise ValueError("Language must be one of en, kn, or hi.")

        machine_id = str(alert["machine_id"])
        diagnosis = self._diagnostician.diagnose(machine_id)
        schedule = self._planner.propose_window(machine_id)
        repair_window = schedule["repair_window"]
        repair_window_text = str(schedule["display_text"])
        schedule_label = str(schedule["data_label"])
        score = float(alert["score"])
        likely_fault = str(diagnosis["likely_fault"])
        supporting_feature = diagnosis.get("supporting_feature")
        feature_value = (
            supporting_feature.get("value")
            if supporting_feature is not None
            else None
        )
        baseline_mean = (
            supporting_feature.get("baseline_mean")
            if supporting_feature is not None
            else None
        )
        fallback = TEMPLATES[language].format(
            machine_id=_display_machine_name(machine_id),
            likely_fault=likely_fault,
            health_score="{0:.3f}".format(score),
            bpfo_value=(
                "{0:.3f}".format(feature_value)
                if feature_value is not None
                else "unavailable"
            ),
            bpfo_baseline=(
                "{0:.3f}".format(baseline_mean)
                if baseline_mean is not None
                else "unavailable"
            ),
            repair_window=repair_window_text,
            schedule_label=schedule_label,
        )
        message, mode, fallback_reason = self._lyzr.draft(
            health_score=score,
            likely_fault=likely_fault,
            repair_window=repair_window_text,
            language=language,
            fallback=fallback,
        )
        stored = self._store.save_advisory_draft(
            alert_id=int(alert["alert_id"]),
            machine_id=machine_id,
            message=message,
            language=language,
            mode=mode,
            likely_fault=likely_fault,
            repair_window=repair_window,
            diagnosis=diagnosis,
        )
        stored["diagnosis"] = json.loads(stored.pop("diagnosis_json"))
        stored["repair_window_text"] = repair_window_text
        stored["mode_label"] = "Mode: {0}".format(mode)
        stored["schedule_label"] = schedule_label
        if fallback_reason is not None:
            stored["fallback_reason"] = fallback_reason
        return stored
