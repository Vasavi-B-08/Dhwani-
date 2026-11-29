"""Sentinel reads persisted health and alert records; it never scores signals."""

from typing import Any

from api.database import SQLiteStore


class Sentinel:
    """Expose the latest stored health record and alert for one machine."""

    def __init__(self, store: SQLiteStore) -> None:
        self._store = store

    def inspect(self, machine_id: str) -> dict[str, Any]:
        health = self._store.latest_machine_health(machine_id)
        alert = self._store.latest_alert(machine_id)
        return {
            "machine_id": machine_id,
            "health": health,
            "alert": alert,
            "alert_present": alert is not None,
        }
