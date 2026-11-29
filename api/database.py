"""SQLite persistence for API health history, owner actions, and audit events."""

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from api.demo import HealthWindow


def _utc_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat()


class SQLiteStore:
    """Small single-connection repository; audit events are append-only."""

    def __init__(self, database_path: str | Path) -> None:
        path_text = str(database_path)
        if path_text != ":memory:":
            Path(path_text).parent.mkdir(parents=True, exist_ok=True)
        self._connection = sqlite3.connect(path_text, check_same_thread=False)
        self._connection.row_factory = sqlite3.Row
        self._lock = threading.RLock()
        self._initialize()

    def _initialize(self) -> None:
        with self._lock, self._connection:
            self._connection.executescript(
                """
                PRAGMA foreign_keys = ON;
                CREATE TABLE IF NOT EXISTS machines (
                    machine_id TEXT PRIMARY KEY,
                    latest_day INTEGER NOT NULL DEFAULT 0,
                    latest_score REAL
                );
                CREATE TABLE IF NOT EXISTS health_history (
                    machine_id TEXT NOT NULL REFERENCES machines(machine_id),
                    day INTEGER NOT NULL,
                    score REAL,
                    alert_line REAL NOT NULL,
                    alerted INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (machine_id, day)
                );
                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    machine_id TEXT NOT NULL REFERENCES machines(machine_id),
                    day INTEGER NOT NULL,
                    score REAL NOT NULL,
                    created_at TEXT NOT NULL,
                    UNIQUE (machine_id)
                );
                CREATE TABLE IF NOT EXISTS advisories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    alert_id INTEGER NOT NULL UNIQUE REFERENCES alerts(id),
                    machine_id TEXT NOT NULL REFERENCES machines(machine_id),
                    message TEXT NOT NULL,
                    status TEXT NOT NULL CHECK (
                        status IN ('pending', 'approved', 'declined')
                    ),
                    created_at TEXT NOT NULL,
                    decided_at TEXT
                );
                CREATE TABLE IF NOT EXISTS repair_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    machine_id TEXT NOT NULL REFERENCES machines(machine_id),
                    note TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    machine_id TEXT,
                    event_type TEXT NOT NULL,
                    details_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    def close(self) -> None:
        with self._lock:
            self._connection.close()

    @staticmethod
    def _append_audit(
        connection: sqlite3.Connection,
        event_type: str,
        machine_id: str | None,
        details: dict[str, Any],
    ) -> None:
        connection.execute(
            """
            INSERT INTO audit_log
                (machine_id, event_type, details_json, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                machine_id,
                event_type,
                json.dumps(details, sort_keys=True, allow_nan=False),
                _utc_timestamp(),
            ),
        )

    def register_machines(self, machine_ids: tuple[str, ...]) -> None:
        with self._lock, self._connection:
            self._connection.executemany(
                "INSERT OR IGNORE INTO machines (machine_id) VALUES (?)",
                ((machine_id,) for machine_id in machine_ids),
            )

    def list_machines(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._connection.execute(
                """
                SELECT m.machine_id, m.latest_day, m.latest_score,
                       EXISTS (
                           SELECT 1 FROM alerts a
                           WHERE a.machine_id = m.machine_id
                       ) AS alerted
                FROM machines m
                ORDER BY m.machine_id
                """
            ).fetchall()
        machines = [dict(row) for row in rows]
        for machine in machines:
            machine["alerted"] = bool(machine["alerted"])
        return machines

    def record_day_step(self, results: list[HealthWindow]) -> list[dict[str, Any]]:
        created_alerts = []
        with self._lock, self._connection:
            for result in results:
                created_at = _utc_timestamp()
                self._connection.execute(
                    """
                    INSERT INTO health_history
                        (machine_id, day, score, alert_line, alerted, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        result.machine_id,
                        result.day,
                        result.score,
                        result.alert_line,
                        int(result.alerted),
                        created_at,
                    ),
                )
                self._connection.execute(
                    """
                    UPDATE machines
                    SET latest_day = ?, latest_score = ?
                    WHERE machine_id = ?
                    """,
                    (result.day, result.score, result.machine_id),
                )

                if not result.alerted:
                    continue
                alert_cursor = self._connection.execute(
                    """
                    INSERT INTO alerts (machine_id, day, score, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (result.machine_id, result.day, result.score, created_at),
                )
                alert_id = int(alert_cursor.lastrowid)
                message = (
                    "Demo data: {0}'s vibration score crossed the alert line. "
                    "This is a synthetic advisory; the owner decides whether to "
                    "inspect. No repair time is supplied."
                ).format(result.machine_id)
                advisory_cursor = self._connection.execute(
                    """
                    INSERT INTO advisories
                        (alert_id, machine_id, message, status, created_at)
                    VALUES (?, ?, ?, 'pending', ?)
                    """,
                    (alert_id, result.machine_id, message, created_at),
                )
                advisory_id = int(advisory_cursor.lastrowid)
                details = {
                    "advisory_id": advisory_id,
                    "alert_id": alert_id,
                    "day": result.day,
                    "score": result.score,
                }
                self._append_audit(
                    self._connection,
                    "advisory_proposed",
                    result.machine_id,
                    details,
                )
                created_alerts.append(
                    {
                        "alert_id": alert_id,
                        "advisory_id": advisory_id,
                        "machine_id": result.machine_id,
                        "day": result.day,
                        "score": result.score,
                        "created_at": created_at,
                    }
                )
        return created_alerts

    def health_history(self, machine_id: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._connection.execute(
                """
                SELECT machine_id, day, score, alert_line, alerted, created_at
                FROM health_history
                WHERE machine_id = ?
                ORDER BY day
                """,
                (machine_id,),
            ).fetchall()
        history = [dict(row) for row in rows]
        for entry in history:
            entry["alerted"] = bool(entry["alerted"])
        return history

    def list_alerts(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._connection.execute(
                """
                SELECT a.id AS alert_id, a.machine_id, a.day, a.score,
                       a.created_at, v.id AS advisory_id, v.status AS advisory_status
                FROM alerts a
                JOIN advisories v ON v.alert_id = a.id
                ORDER BY a.id
                """
            ).fetchall()
        return [dict(row) for row in rows]

    def advisory_for_machine(self, machine_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._connection.execute(
                """
                SELECT id AS advisory_id, alert_id, machine_id, message, status,
                       created_at, decided_at
                FROM advisories
                WHERE machine_id = ?
                ORDER BY id DESC
                LIMIT 1
                """,
                (machine_id,),
            ).fetchone()
        return dict(row) if row is not None else None

    def decide_advisory(
        self, advisory_id: int, decision: str
    ) -> dict[str, Any]:
        timestamp = _utc_timestamp()
        with self._lock, self._connection:
            cursor = self._connection.execute(
                """
                UPDATE advisories
                SET status = ?, decided_at = ?
                WHERE id = ? AND status = 'pending'
                """,
                (decision, timestamp, advisory_id),
            )
            if cursor.rowcount == 0:
                row = self._connection.execute(
                    "SELECT status FROM advisories WHERE id = ?",
                    (advisory_id,),
                ).fetchone()
                if row is None:
                    raise KeyError(advisory_id)
                raise ValueError("This advisory already has an owner decision.")

            row = self._connection.execute(
                """
                SELECT id AS advisory_id, alert_id, machine_id, message, status,
                       created_at, decided_at
                FROM advisories WHERE id = ?
                """,
                (advisory_id,),
            ).fetchone()
            if row is None:
                raise RuntimeError("The decided advisory could not be loaded.")
            advisory = dict(row)
            self._append_audit(
                self._connection,
                "owner_{0}".format(decision),
                str(advisory["machine_id"]),
                {"advisory_id": advisory_id},
            )
        return advisory

    def append_owner_action(
        self, machine_id: str, event_type: str, details: dict[str, Any]
    ) -> int:
        with self._lock, self._connection:
            cursor = self._connection.execute(
                """
                INSERT INTO audit_log
                    (machine_id, event_type, details_json, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (
                    machine_id,
                    event_type,
                    json.dumps(details, sort_keys=True, allow_nan=False),
                    _utc_timestamp(),
                ),
            )
            return int(cursor.lastrowid)

    def add_repair_note(self, machine_id: str, note: str) -> dict[str, Any]:
        timestamp = _utc_timestamp()
        with self._lock, self._connection:
            cursor = self._connection.execute(
                """
                INSERT INTO repair_log (machine_id, note, created_at)
                VALUES (?, ?, ?)
                """,
                (machine_id, note, timestamp),
            )
            repair_id = int(cursor.lastrowid)
            self._append_audit(
                self._connection,
                "repair_logged",
                machine_id,
                {"repair_log_id": repair_id},
            )
        return {
            "repair_log_id": repair_id,
            "machine_id": machine_id,
            "note": note,
            "created_at": timestamp,
        }

    def repair_history(self, machine_id: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._connection.execute(
                """
                SELECT id AS repair_log_id, machine_id, note, created_at
                FROM repair_log
                WHERE machine_id = ?
                ORDER BY id
                """,
                (machine_id,),
            ).fetchall()
        return [dict(row) for row in rows]

    def append_audit_event(
        self, event_type: str, machine_id: str | None, details: dict[str, Any]
    ) -> int:
        with self._lock, self._connection:
            cursor = self._connection.execute(
                """
                INSERT INTO audit_log
                    (machine_id, event_type, details_json, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (
                    machine_id,
                    event_type,
                    json.dumps(details, sort_keys=True, allow_nan=False),
                    _utc_timestamp(),
                ),
            )
            return int(cursor.lastrowid)

    def list_audit_log(self, limit: int) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._connection.execute(
                """
                SELECT id, machine_id, event_type, details_json, created_at
                FROM audit_log
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [
            {
                "id": row["id"],
                "machine_id": row["machine_id"],
                "event_type": row["event_type"],
                "details": json.loads(row["details_json"]),
                "created_at": row["created_at"],
            }
            for row in rows
        ]

    def reset_simulation(self, seed: int) -> None:
        with self._lock, self._connection:
            self._connection.execute("DELETE FROM advisories")
            self._connection.execute("DELETE FROM alerts")
            self._connection.execute("DELETE FROM health_history")
            self._connection.execute(
                "UPDATE machines SET latest_day = 0, latest_score = NULL"
            )
            self._append_audit(
                self._connection,
                "simulation_reset",
                None,
                {"seed": seed, "audit_history_preserved": True},
            )

    def runtime_checkpoint(self) -> tuple[int, tuple[tuple[str, int], ...]]:
        with self._lock:
            day_row = self._connection.execute(
                "SELECT MIN(latest_day) AS first_day, MAX(latest_day) AS last_day "
                "FROM machines"
            ).fetchone()
            if day_row is None or day_row["first_day"] is None:
                raise RuntimeError("The demo machine checkpoint is missing.")
            if day_row["first_day"] != day_row["last_day"]:
                raise RuntimeError("Persisted machines are on inconsistent days.")

            reset_row = self._connection.execute(
                """
                SELECT id FROM audit_log
                WHERE event_type = 'simulation_reset'
                ORDER BY id DESC
                LIMIT 1
                """
            ).fetchone()
            reset_event_id = int(reset_row["id"]) if reset_row is not None else 0
            input_events = self._connection.execute(
                """
                SELECT machine_id, details_json
                FROM audit_log
                WHERE event_type = 'simulated_input_change_queued' AND id > ?
                ORDER BY id
                """,
                (reset_event_id,),
            ).fetchall()

        changes = tuple(
            (
                str(row["machine_id"]),
                int(json.loads(row["details_json"])["first_affected_day"]),
            )
            for row in input_events
        )
        return int(day_row["last_day"]), changes
