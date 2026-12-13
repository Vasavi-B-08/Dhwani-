import json
import sqlite3

import httpx
from fastapi import FastAPI

from agents.diagnostician import (
    BPFO_FEATURE_LABEL,
    LIKELY_FAULT_LABEL,
    Diagnostician,
)
from agents.dispatcher import Dispatcher
from agents.learner import Learner
from agents.lyzr import LyzrClient
from agents.planner import NO_DEMO_WINDOW, Planner
from agents.sentinel import Sentinel
from api.database import SQLiteStore
from api.demo import HealthWindow
from api.main import create_app
from ml.scoring import BASELINE_WINDOWS


def _store_with_alert(
    machine_id: str = "Demo Pump 1", alert_feature: float = 3.5
) -> SQLiteStore:
    store = SQLiteStore(":memory:")
    store.register_machines((machine_id,))
    store.record_day_step(
        [
            HealthWindow(
                machine_id=machine_id,
                day=day,
                score=None,
                alert_line=1.0,
                alerted=False,
                bpfo_log_energy=2.0,
            )
            for day in range(1, BASELINE_WINDOWS + 1)
        ]
    )
    store.record_day_step(
        [
            HealthWindow(
                machine_id=machine_id,
                day=BASELINE_WINDOWS + 1,
                score=1.25,
                alert_line=1.0,
                alerted=True,
                bpfo_log_energy=alert_feature,
            )
        ]
    )
    return store


def test_sentinel_and_diagnostician_read_persisted_evidence_cautiously():
    store = _store_with_alert()
    sentinel = Sentinel(store)
    diagnostician = Diagnostician(store)

    snapshot = sentinel.inspect("Demo Pump 1")
    diagnosis = diagnostician.diagnose("Demo Pump 1")

    assert snapshot["alert_present"] is True
    assert snapshot["health"]["score"] == 1.25
    assert diagnosis["likely_fault"] == LIKELY_FAULT_LABEL
    assert diagnosis["supporting_feature"]["name"] == BPFO_FEATURE_LABEL
    assert diagnosis["supporting_feature"]["value"] == 3.5
    assert diagnosis["supporting_feature"]["baseline_mean"] == 2.0
    assert diagnosis["evidence_strength"] == "weak"
    assert "cannot confirm a bearing fault" in diagnosis["explanation"]
    store.close()


def test_diagnostician_does_not_label_a_pattern_without_bpfo_rise():
    store = _store_with_alert(alert_feature=2.0)
    diagnosis = Diagnostician(store).diagnose("Demo Pump 1")

    assert diagnosis["likely_fault"] != LIKELY_FAULT_LABEL
    assert diagnosis["supporting_feature"]["change_from_baseline"] == 0.0
    assert "not supported" in diagnosis["explanation"]
    store.close()


def test_planner_uses_only_a_stored_demo_schedule():
    store = _store_with_alert()
    planner = Planner(store)

    missing = planner.propose_window("Demo Pump 1")
    assert missing["repair_window"] is None
    assert missing["display_text"] == NO_DEMO_WINDOW
    assert store.set_demo_schedule(
        "Demo Pump 1", "Sunday 2 to 6 pm"
    )["data_label"] == "demo schedule data"
    proposal = planner.propose_window("Demo Pump 1")

    assert proposal["repair_window"] == "Sunday 2 to 6 pm"
    assert proposal["data_label"] == "demo schedule data"
    assert proposal["source"] == "stored demo schedule"
    store.close()


def test_dispatcher_proposal_is_not_a_plan_until_owner_approves():
    store = _store_with_alert()
    store.set_demo_schedule("Demo Pump 1", "Sunday 2 to 6 pm")
    dispatcher = Dispatcher(store)
    draft = dispatcher.draft_for_machine("Demo Pump 1", "en")

    assert draft["status"] == "pending"
    assert draft["mode_label"] == "Mode: template"
    assert "Sunday 2 to 6 pm" in draft["message"]
    assert "log envelope energy at BPFO harmonics: 3.500" in draft["message"]
    assert "own baseline mean: 2.000" in draft["message"]
    assert draft["diagnosis"]["likely_fault"] == LIKELY_FAULT_LABEL
    assert store.list_repair_plans() == []
    assert "advisory_proposed" in {
        event["event_type"] for event in store.list_audit_log(100)
    }

    later = store.record_advisory_later(draft["advisory_id"])
    assert later["status"] == "pending"
    assert store.list_repair_plans() == []
    assert "owner_later" in {
        event["event_type"] for event in store.list_audit_log(100)
    }

    store.set_demo_schedule("Demo Pump 1", "Monday 3 to 5 pm")
    approved = store.decide_advisory(draft["advisory_id"], "approved")

    assert approved["status"] == "approved"
    assert approved["plan"]["repair_window"] == "Sunday 2 to 6 pm"
    assert approved["plan"]["data_label"] == "demo schedule data"
    assert len(store.list_repair_plans()) == 1
    audit_types = {event["event_type"] for event in store.list_audit_log(100)}
    assert {"owner_approved", "repair_plan_created"} <= audit_types
    store.close()


def test_dispatcher_has_english_kannada_and_hindi_fixed_templates():
    store = _store_with_alert(machine_id="Machine 01")
    dispatcher = Dispatcher(store)

    english = dispatcher.draft_for_machine("Machine 01", "en")
    kannada = dispatcher.draft_for_machine("Machine 01", "kn")
    hindi = dispatcher.draft_for_machine("Machine 01", "hi")

    assert "Health score: 1.250" in english["message"]
    assert "Pump 01" in english["message"]
    assert "Pump 01" in kannada["message"]
    assert "Pump 01" in hindi["message"]
    assert "ಆರೋಗ್ಯ ಸ್ಕೋರ್: 1.250" in kannada["message"]
    assert "हेल्थ स्कोर: 1.250" in hindi["message"]
    assert all(
        item["mode_label"] == "Mode: template"
        for item in (english, kannada, hindi)
    )
    store.close()


def test_lyzr_rest_request_contains_only_approved_context_and_returns_text():
    requests_seen = []

    def handle(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        requests_seen.append((request, body))
        return httpx.Response(
            200,
            json={
                "response": (
                    "Score 1.250. {0}. No idle window entered "
                    "(demo schedule data)."
                ).format(LIKELY_FAULT_LABEL)
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handle))
    lyzr = LyzrClient("test-key", "agent-123", client=client)
    fallback = "fixed template 1.250"
    text, mode, reason = lyzr.draft(
        health_score=1.25,
        likely_fault=LIKELY_FAULT_LABEL,
        repair_window="No idle window entered (demo schedule data).",
        language="en",
        fallback=fallback,
    )

    request, body = requests_seen[0]
    assert request.url.path == "/v3/agent/agent-123/chat"
    assert request.headers["x-api-key"] == "test-key"
    assert set(body) == {"message", "session_id"}
    for approved_value in (
        "1.250",
        LIKELY_FAULT_LABEL,
        "No idle window entered (demo schedule data).",
        "language code en",
    ):
        assert approved_value in body["message"]
    assert "samples" not in body["message"].lower()
    assert LIKELY_FAULT_LABEL in text
    assert "No idle window entered (demo schedule data)." in text
    assert mode == "Lyzr"
    assert reason is None
    client.close()


def test_lyzr_replies_with_unsupported_numbers_fall_back_to_template():
    client = httpx.Client(
        transport=httpx.MockTransport(
            lambda _request: httpx.Response(
                200,
                json={
                    "response": (
                        "Repair will take 500 hours. {0}. "
                        "No idle window entered (demo schedule data)."
                    ).format(LIKELY_FAULT_LABEL)
                },
            )
        )
    )
    lyzr = LyzrClient("test-key", "agent-123", client=client)

    text, mode, reason = lyzr.draft(
        health_score=1.25,
        likely_fault=LIKELY_FAULT_LABEL,
        repair_window="No idle window entered (demo schedule data).",
        language="en",
        fallback="Fixed template with score 1.250.",
    )

    assert text == "Fixed template with score 1.250."
    assert mode == "template"
    assert reason == "lyzr_unsupported_number"
    client.close()


def test_lyzr_rejects_unlabelled_mechanic_claims():
    client = httpx.Client(
        transport=httpx.MockTransport(
            lambda _request: httpx.Response(
                200,
                json={
                    "response": (
                        "Mechanic Ramesh will inspect it. {0}. "
                        "No idle window entered (demo schedule data)."
                    ).format(LIKELY_FAULT_LABEL)
                },
            )
        )
    )
    lyzr = LyzrClient("test-key", "agent-123", client=client)

    text, mode, reason = lyzr.draft(
        health_score=1.25,
        likely_fault=LIKELY_FAULT_LABEL,
        repair_window="No idle window entered (demo schedule data).",
        language="en",
        fallback="Fixed template.",
    )

    assert text == "Fixed template."
    assert mode == "template"
    assert reason == "lyzr_changed_approved_facts"
    client.close()


def test_learner_only_records_owner_input_and_does_not_change_scores():
    store = _store_with_alert()
    learner = Learner(store)
    score_before = store.latest_machine_health("Demo Pump 1")["score"]

    odd = learner.record_sounds_odd("Demo Pump 1")
    repair = learner.record_repair_outcome(
        "Demo Pump 1", "Owner-reported bearing inspection completed"
    )

    assert odd["recorded"] is True
    assert odd["model_updated"] is False
    assert repair["model_updated"] is False
    assert store.latest_machine_health("Demo Pump 1")["score"] == score_before
    assert {
        event["event_type"] for event in store.list_audit_log(100)
    } >= {"owner_sounds_odd", "repair_logged"}
    store.close()


def test_no_machine_control_routes_or_agent_control_functions_exist():
    app: FastAPI = create_app(":memory:")
    forbidden_route_terms = ("stop", "start", "shutdown", "control")
    routes = [
        route
        for route in app.routes
        if getattr(route, "path", "").startswith("/api/")
    ]

    assert all(
        not any(term in route.path.lower() for term in forbidden_route_terms)
        for route in routes
    )
    assert all(
        not any(
            term in getattr(route.endpoint, "__name__", "").lower()
            for term in ("stop_machine", "start_machine", "control_machine")
        )
        for route in routes
    )


def test_lyzr_numeric_guard_accepts_only_values_in_the_supplied_context():
    assert LyzrClient.numbers_are_supported(
        "Score 1.25; suggested window 2 to 6.",
        ("1.250", "Sunday 2 to 6 pm"),
    )
    assert not LyzrClient.numbers_are_supported(
        "Score 1.25; repair cost 500.",
        ("1.250", "No idle window entered"),
    )


def test_lyzr_is_enabled_only_when_both_credentials_are_present():
    clients = (
        LyzrClient("key", None),
        LyzrClient(None, "agent"),
        LyzrClient("key", "agent"),
        LyzrClient(None, None),
    )
    try:
        assert not clients[0].enabled
        assert not clients[1].enabled
        assert clients[2].enabled
        assert clients[3].mode_label == "Mode: template"
    finally:
        for client in clients:
            client.close()


def test_sqlite_store_migrates_phase4a_schema_for_agent_fields(tmp_path):
    database_path = tmp_path / "phase4a.sqlite3"
    connection = sqlite3.connect(database_path)
    connection.executescript(
        """
        CREATE TABLE machines (
            machine_id TEXT PRIMARY KEY,
            latest_day INTEGER NOT NULL DEFAULT 0,
            latest_score REAL
        );
        CREATE TABLE health_history (
            machine_id TEXT NOT NULL,
            day INTEGER NOT NULL,
            score REAL,
            alert_line REAL NOT NULL,
            alerted INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (machine_id, day)
        );
        CREATE TABLE alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            machine_id TEXT NOT NULL,
            day INTEGER NOT NULL,
            score REAL NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE (machine_id)
        );
        CREATE TABLE advisories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            alert_id INTEGER NOT NULL UNIQUE,
            machine_id TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            decided_at TEXT
        );
        CREATE TABLE repair_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            machine_id TEXT NOT NULL,
            note TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            machine_id TEXT,
            event_type TEXT NOT NULL,
            details_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """
    )
    connection.close()

    store = SQLiteStore(database_path)
    with store._connection:
        health_columns = {
            row["name"]
            for row in store._connection.execute(
                "PRAGMA table_info(health_history)"
            )
        }
        advisory_columns = {
            row["name"]
            for row in store._connection.execute("PRAGMA table_info(advisories)")
        }
        tables = {
            row["name"]
            for row in store._connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }

    assert "bpfo_log_energy" in health_columns
    assert {
        "language",
        "mode",
        "likely_fault",
        "repair_window",
        "diagnosis_json",
    } <= advisory_columns
    assert {"demo_schedules", "repair_plans"} <= tables
    store.close()
