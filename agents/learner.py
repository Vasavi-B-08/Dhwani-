"""Learner records owner feedback only; it never changes the evaluated model."""

from typing import Any

from api.database import SQLiteStore


class Learner:
    """Persist owner taps and repair outcomes without adapting any ML behavior."""

    def __init__(self, store: SQLiteStore) -> None:
        self._store = store

    def record_sounds_odd(self, machine_id: str) -> dict[str, Any]:
        # Feedback is audit-only: it cannot update features, models, or thresholds.
        event_id = self._store.append_owner_action(
            machine_id, "owner_sounds_odd", {"source": "owner_tap"}
        )
        return {
            "event_id": event_id,
            "machine_id": machine_id,
            "recorded": True,
            "model_updated": False,
        }

    def record_repair_outcome(
        self, machine_id: str, outcome: str
    ) -> dict[str, Any]:
        # Repair outcomes are retained as notes; no scoring state is modified.
        entry = self._store.add_repair_note(machine_id, outcome)
        return {
            **entry,
            "model_updated": False,
        }
