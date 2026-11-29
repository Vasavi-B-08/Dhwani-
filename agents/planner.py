"""Planner reads explicitly entered demo schedule data and never guesses slots."""

from typing import Any

from api.database import SQLiteStore

NO_DEMO_WINDOW = "No idle window entered (demo schedule data)."


class Planner:
    """Return a stored idle window, or state plainly that none was entered."""

    def __init__(self, store: SQLiteStore) -> None:
        self._store = store

    def propose_window(self, machine_id: str) -> dict[str, Any]:
        schedule = self._store.demo_schedule(machine_id)
        if schedule is None:
            return {
                "machine_id": machine_id,
                "repair_window": None,
                "display_text": NO_DEMO_WINDOW,
                "data_label": "demo schedule data",
                "source": "not entered",
            }
        return {
            "machine_id": machine_id,
            "repair_window": schedule["idle_window"],
            "display_text": schedule["idle_window"],
            "data_label": schedule["data_label"],
            "source": "stored demo schedule",
            "updated_at": schedule["updated_at"],
        }
