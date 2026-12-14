from time import perf_counter

import numpy as np
import pytest
from fastapi.testclient import TestClient

import api.main as api_main
from api.demo import DemoRuntime
from api.main import create_app
from agents.lyzr import LyzrClient
from ml.scoring import BASELINE_WINDOWS
from simulator.generate import OuterRaceFaultInjector


@pytest.fixture(scope="module")
def api_context(tmp_path_factory):
    database_path = tmp_path_factory.mktemp("dhwani-api") / "test.sqlite3"
    app = create_app(
        database_path, lyzr_client_factory=lambda: LyzrClient(None, None)
    )
    with TestClient(app) as client:
        yield client, app.state.runtime


def _reset(client: TestClient) -> None:
    response = client.post("/api/simulation/reset")
    assert response.status_code == 200


def _advance_to_baseline_end(client: TestClient) -> None:
    for _ in range(BASELINE_WINDOWS):
        response = client.post("/api/simulation/step")
        assert response.status_code == 200
        assert all(point["score"] is None for point in response.json()["health"])


def _cause_deterministic_alerts(
    client: TestClient, runtime: DemoRuntime, monkeypatch: pytest.MonkeyPatch
) -> dict:
    _reset(client)
    _advance_to_baseline_end(client)
    monkeypatch.setattr(
        runtime._scorer,
        "score_batch",
        lambda rows, _states: np.full(
            rows.shape[0], runtime.threshold * 1.1, dtype=np.float64
        ),
    )

    first_scored_day = client.post("/api/simulation/step").json()
    assert first_scored_day["alerts"] == []
    return client.post("/api/simulation/step").json()


def _assert_label_free(payload) -> None:
    forbidden = {"cohort", "fault_day", "fault_severity"}
    if isinstance(payload, dict):
        assert not forbidden.intersection(payload)
        for value in payload.values():
            _assert_label_free(value)
    elif isinstance(payload, list):
        for value in payload:
            _assert_label_free(value)


def test_app_dist_is_served_at_root_without_changing_api_routes(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text(
        "<main>Dhwani app shell</main>", encoding="utf-8"
    )
    monkeypatch.setattr(api_main, "APP_DIST_PATH", tmp_path)
    app = create_app(":memory:")

    client = TestClient(app)
    page = client.get("/")
    assert page.status_code == 200
    assert "Dhwani app shell" in page.text


def test_health_and_machines_use_the_fixed_held_out_demo_split(api_context):
    client, runtime = api_context
    health = client.get("/api/health").json()
    machines = client.get("/api/machines").json()

    assert health["data_label"] == "demo data"
    assert health["seed"] == 2026
    assert health["calibration_machine_count"] == 12
    assert health["served_machine_count"] == 8
    assert health["training_windows_per_state"] == {"0": 84, "1": 84}
    assert health["calibrated_threshold"] == runtime.threshold
    assert set(runtime.calibration_machine_ids).isdisjoint(
        runtime.served_machine_ids
    )
    assert {item["machine_id"] for item in machines["machines"]} == set(
        runtime.served_machine_ids
    )
    _assert_label_free(health)
    _assert_label_free(machines)


def test_single_day_step_completes_under_two_seconds(api_context):
    client, _ = api_context
    _reset(client)

    started = perf_counter()
    response = client.post("/api/simulation/step")
    elapsed = perf_counter() - started

    assert response.status_code == 200
    assert response.json()["day"] == 1
    assert elapsed < 2.0, f"single-day API step took {elapsed:.3f}s"


def test_api_alerts_require_two_consecutive_scores_and_create_audit_proposal(
    api_context, monkeypatch
):
    client, runtime = api_context
    result = _cause_deterministic_alerts(client, runtime, monkeypatch)

    assert result["day"] == BASELINE_WINDOWS + 2
    assert len(result["alerts"]) == len(runtime.served_machine_ids)
    assert all(alert["day"] == BASELINE_WINDOWS + 2 for alert in result["alerts"])
    assert all(alert["score"] > 1.0 for alert in result["alerts"])
    assert len(client.get("/api/alerts").json()["alerts"]) == 8

    machine_id = runtime.served_machine_ids[0]
    history = client.get(f"/api/machines/{machine_id}/health").json()["history"]
    assert history[-2]["score"] > 1.0
    assert history[-1]["alerted"] is True
    advisory = client.get(f"/api/machines/{machine_id}/advisory").json()["advisory"]
    assert advisory["status"] == "pending"
    assert "demo schedule data" in advisory["message"]
    assert advisory["mode_label"] == "Mode: template"
    assert advisory["diagnosis"]["evidence_strength"] == "weak"
    audit_types = {
        event["event_type"]
        for event in client.get("/api/audit-log").json()["events"]
    }
    assert "advisory_proposed" in audit_types


def test_owner_actions_and_repair_log_are_audited_without_machine_control(
    api_context, monkeypatch
):
    client, runtime = api_context
    _cause_deterministic_alerts(client, runtime, monkeypatch)
    machine_id = runtime.served_machine_ids[0]
    advisory = client.get(f"/api/machines/{machine_id}/advisory").json()[
        "advisory"
    ]

    decision = client.post(
        f"/api/advisories/{advisory['advisory_id']}/approve"
    )
    assert decision.status_code == 200
    assert decision.json()["production_control"] == "none"
    assert decision.json()["advisory"]["status"] == "approved"
    assert decision.json()["plan"]["data_label"] == "demo schedule data"
    assert decision.json()["plan"]["repair_window"] is None
    other_machine_id = runtime.served_machine_ids[1]
    other_advisory = client.get(
        f"/api/machines/{other_machine_id}/advisory"
    ).json()["advisory"]
    declined = client.post(
        f"/api/advisories/{other_advisory['advisory_id']}/decline"
    )
    assert declined.status_code == 200
    assert declined.json()["advisory"]["status"] == "declined"
    assert declined.json()["plan"] is None
    assert (
        client.post(f"/api/machines/{machine_id}/sounds-odd").status_code == 201
    )
    repair = client.post(
        f"/api/machines/{machine_id}/repair-log",
        json={"note": "Owner-recorded demo inspection"},
    )
    assert repair.status_code == 201
    assert client.get(f"/api/machines/{machine_id}/repair-log").json()[
        "entries"
    ][0]["note"] == "Owner-recorded demo inspection"

    audit_types = {
        event["event_type"]
        for event in client.get("/api/audit-log").json()["events"]
    }
    assert {
        "owner_approved",
        "owner_declined",
        "owner_sounds_odd",
        "repair_logged",
    } <= audit_types

    _reset(client)
    assert client.get(f"/api/machines/{machine_id}/repair-log").json()[
        "entries"
    ][0]["note"] == "Owner-recorded demo inspection"


def test_fault_endpoint_queues_only_one_machine_input_change(api_context):
    client, runtime = api_context
    _reset(client)
    machine_id = runtime.served_machine_ids[0]

    response = client.post(
        "/api/simulation/fault", json={"machine_id": machine_id}
    )

    assert response.status_code == 202
    assert response.json()["data_label"] == "demo data"
    assert response.json()["first_affected_day"] == BASELINE_WINDOWS + 1
    assert runtime.scheduled_input_changes == {
        machine_id: BASELINE_WINDOWS + 1
    }
    _assert_label_free(response.json())


def test_injector_changes_a_copy_and_progresses_impact_strength():
    sample_rate = 4096
    time = np.arange(sample_rate) / sample_rate
    original = 0.1 * np.sin(2 * np.pi * 36 * time)
    unchanged = original.copy()
    injector = OuterRaceFaultInjector()

    first = injector.inject("demo-machine", original, bpfo_hz=54.0)
    second = injector.inject("demo-machine", original, bpfo_hz=54.0)

    assert np.array_equal(original, unchanged)
    assert not np.array_equal(first, original)
    assert np.linalg.norm(second - original) > np.linalg.norm(first - original)
    assert injector.injected_machine_ids == ("demo-machine",)


def test_reset_replays_the_same_seed_and_preserves_audit_history(api_context):
    client, runtime = api_context
    _reset(client)
    first = client.post("/api/simulation/step").json()
    assert first["windows_processed"] == len(runtime.served_machine_ids)
    audit_count_before = len(client.get("/api/audit-log").json()["events"])

    _reset(client)
    second = client.post("/api/simulation/step").json()

    assert first == second
    assert runtime.day == 1
    assert len(client.get("/api/audit-log").json()["events"]) > audit_count_before
    assert client.get("/api/alerts").json()["alerts"] == []


def test_restart_restores_saved_day_and_sensor_injection(tmp_path):
    database_path = tmp_path / "restart.sqlite3"
    offline_lyzr = lambda: LyzrClient(None, None)
    first_app = create_app(database_path, lyzr_client_factory=offline_lyzr)
    with TestClient(first_app) as first_client:
        runtime = first_app.state.runtime
        machine_id = runtime.served_machine_ids[0]
        queued = first_client.post(
            "/api/simulation/fault", json={"machine_id": machine_id}
        )
        assert queued.status_code == 202
        for _ in range(BASELINE_WINDOWS + 1):
            assert first_client.post("/api/simulation/step").status_code == 200
        assert runtime.day == BASELINE_WINDOWS + 1

    restarted_app = create_app(database_path, lyzr_client_factory=offline_lyzr)
    with TestClient(restarted_app) as restarted_client:
        restarted_runtime = restarted_app.state.runtime
        assert restarted_runtime.day == BASELINE_WINDOWS + 1
        assert restarted_runtime.scheduled_input_changes == {
            machine_id: BASELINE_WINDOWS + 1
        }
        response = restarted_client.post("/api/simulation/step")
        assert response.status_code == 200
        assert response.json()["day"] == BASELINE_WINDOWS + 2
        history = restarted_client.get(
            f"/api/machines/{machine_id}/health"
        ).json()["history"]
        assert len(history) == BASELINE_WINDOWS + 2


def test_api_rejects_calibration_machine_and_steps_past_simulation_end(api_context):
    client, runtime = api_context
    calibration_machine = runtime.calibration_machine_ids[0]
    assert (
        client.get(
            f"/api/machines/{calibration_machine}/health"
        ).status_code
        == 404
    )

    _reset(client)
    for _ in range(60):
        assert client.post("/api/simulation/step").status_code == 200
    assert client.post("/api/simulation/step").status_code == 409


def test_agent_api_supports_schedule_language_later_and_mode(
    api_context, monkeypatch
):
    client, runtime = api_context
    _cause_deterministic_alerts(client, runtime, monkeypatch)
    machine_id = runtime.served_machine_ids[0]

    mode = client.get("/api/agents/mode").json()
    assert mode["mode_label"] in {"Mode: template", "Mode: Lyzr"}
    assert mode["mode"] in {"template", "Lyzr"}

    schedule = client.post(
        f"/api/machines/{machine_id}/demo-schedule",
        json={"idle_window": "Sunday 2 to 6 pm"},
    )
    assert schedule.status_code == 201
    assert schedule.json()["schedule"]["data_label"] == "demo schedule data"

    drafted = client.post(
        f"/api/machines/{machine_id}/advisory/draft",
        json={"language": "kn"},
    )
    assert drafted.status_code == 200
    advisory = drafted.json()["advisory"]
    assert advisory["language"] == "kn"
    assert advisory["mode_label"] in {"Mode: template", "Mode: Lyzr"}
    assert "Sunday 2 to 6 pm" in advisory["message"]
    assert advisory["diagnosis"]["supporting_feature"]["value"] is not None

    later = client.post(f"/api/advisories/{advisory['advisory_id']}/later")
    assert later.status_code == 200
    assert later.json()["advisory"]["status"] == "pending"
    assert later.json()["plan"] is None
    assert client.get("/api/plans").json()["plans"] == []
    assert "owner_later" in {
        event["event_type"]
        for event in client.get("/api/audit-log").json()["events"]
    }
