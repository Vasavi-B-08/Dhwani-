"""FastAPI routes for the owner-controlled Dhwani demo."""

from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
from typing import Any, Callable, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from agents.dispatcher import Dispatcher
from agents.learner import Learner
from agents.lyzr import LyzrClient
from agents.planner import NO_DEMO_WINDOW, Planner
from api.database import SQLiteStore
from api.demo import DEMO_SEED, DemoRuntime
from ml.scoring import ALERT_LINE

DEFAULT_DATABASE_PATH = Path(__file__).resolve().parent / "dhwani.sqlite3"
APP_DIST_PATH = Path(__file__).resolve().parents[1] / "app" / "dist"


class FaultInjectionRequest(BaseModel):
    machine_id: str


class RepairNoteRequest(BaseModel):
    note: str = Field(min_length=1, max_length=1000)


class AdvisoryDraftRequest(BaseModel):
    language: Literal["en", "kn", "hi"] = "en"


class DemoScheduleRequest(BaseModel):
    idle_window: str = Field(min_length=1, max_length=500)


def create_app(
    database_path: str | Path = DEFAULT_DATABASE_PATH,
    runtime_factory: Callable[[], DemoRuntime] = DemoRuntime,
    lyzr_client_factory: Callable[[], LyzrClient] | None = None,
) -> FastAPI:
    """Build an app; startup fits only from the fixed calibration machines."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        runtime = runtime_factory()
        store = SQLiteStore(database_path)
        lyzr_client = None
        try:
            load_dotenv(Path(__file__).resolve().parents[1] / ".env")
            lyzr_client = (
                lyzr_client_factory()
                if lyzr_client_factory is not None
                else LyzrClient(
                    os.getenv("LYZR_API_KEY"),
                    os.getenv("LYZR_AGENT_ID"),
                )
            )
            store.register_machines(runtime.served_machine_ids)
            saved_day, input_changes = store.runtime_checkpoint()
            for machine_id, first_affected_day in input_changes:
                runtime.restore_fault_injection(
                    machine_id, first_affected_day
                )
            if saved_day > runtime.total_days:
                raise RuntimeError(
                    "Persisted demo day exceeds the simulator horizon."
                )
            for _ in range(saved_day):
                runtime.step()
            app.state.runtime = runtime
            app.state.store = store
            app.state.dispatcher = Dispatcher(store, lyzr_client)
            app.state.planner = Planner(store)
            app.state.learner = Learner(store)
            yield
        finally:
            if lyzr_client is not None:
                lyzr_client.close()
            store.close()

    app = FastAPI(title="Dhwani Demo API", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ],
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    def get_runtime(request: Request) -> DemoRuntime:
        return request.app.state.runtime

    def get_store(request: Request) -> SQLiteStore:
        return request.app.state.store

    def require_machine(runtime: DemoRuntime, machine_id: str) -> None:
        if not runtime.contains_machine(machine_id):
            raise HTTPException(status_code=404, detail="Demo machine not found.")

    @app.get("/api/health")
    def health(request: Request) -> dict[str, object]:
        return get_runtime(request).info()

    @app.get("/api/agents/mode")
    def agent_mode(request: Request) -> dict[str, str]:
        mode_label = request.app.state.dispatcher.mode_label
        return {
            "data_label": "demo data",
            "mode": mode_label.removeprefix("Mode: "),
            "mode_label": mode_label,
        }

    @app.get("/api/machines")
    def machines(request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        return {
            "data_label": "demo data",
            "machines": get_store(request).list_machines(),
            "current_day": runtime.day,
        }

    @app.get("/api/machines/{machine_id}/health")
    def health_history(machine_id: str, request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        return {
            "data_label": "demo data",
            "machine_id": machine_id,
            "alert_line": ALERT_LINE,
            "history": get_store(request).health_history(machine_id),
        }

    @app.get("/api/alerts")
    def alerts(request: Request) -> dict[str, Any]:
        return {
            "data_label": "demo data",
            "alerts": get_store(request).list_alerts(),
        }

    @app.get("/api/machines/{machine_id}/advisory")
    def advisory(machine_id: str, request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        item = get_store(request).advisory_for_machine(machine_id)
        if item is not None:
            item["diagnosis"] = json.loads(item.pop("diagnosis_json"))
            item["mode_label"] = "Mode: {0}".format(item["mode"])
            item["repair_window_text"] = (
                item["repair_window"] or NO_DEMO_WINDOW
            )
            item["schedule_label"] = "demo schedule data"
        return {
            "data_label": "demo data",
            "advisory": item,
            "message": (
                "No advisory has been proposed for this machine yet."
                if item is None
                else None
            ),
        }

    @app.post("/api/machines/{machine_id}/advisory/draft")
    def draft_advisory(
        machine_id: str, body: AdvisoryDraftRequest, request: Request
    ) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        try:
            item = request.app.state.dispatcher.draft_for_machine(
                machine_id, body.language
            )
        except ValueError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error
        return {"data_label": "demo data", "advisory": item}

    def decide(
        advisory_id: int, decision: str, request: Request
    ) -> dict[str, Any]:
        try:
            item = get_store(request).decide_advisory(advisory_id, decision)
        except KeyError as error:
            raise HTTPException(
                status_code=404, detail="Advisory not found."
            ) from error
        except ValueError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error
        item["diagnosis"] = json.loads(item.pop("diagnosis_json"))
        item["mode_label"] = "Mode: {0}".format(item["mode"])
        item["repair_window_text"] = item["repair_window"] or NO_DEMO_WINDOW
        item["schedule_label"] = "demo schedule data"
        return {
            "data_label": "demo data",
            "advisory": item,
            "production_control": "none",
            "plan": item.get("plan"),
        }

    @app.post("/api/advisories/{advisory_id}/approve")
    def approve_advisory(advisory_id: int, request: Request) -> dict[str, Any]:
        return decide(advisory_id, "approved", request)

    @app.post("/api/advisories/{advisory_id}/decline")
    def decline_advisory(advisory_id: int, request: Request) -> dict[str, Any]:
        return decide(advisory_id, "declined", request)

    @app.post("/api/advisories/{advisory_id}/later")
    def later_advisory(advisory_id: int, request: Request) -> dict[str, Any]:
        try:
            item = get_store(request).record_advisory_later(advisory_id)
        except KeyError as error:
            raise HTTPException(
                status_code=404, detail="Advisory not found."
            ) from error
        except ValueError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error
        item["diagnosis"] = json.loads(item.pop("diagnosis_json"))
        item["mode_label"] = "Mode: {0}".format(item["mode"])
        item["repair_window_text"] = item["repair_window"] or NO_DEMO_WINDOW
        item["schedule_label"] = "demo schedule data"
        return {
            "data_label": "demo data",
            "advisory": item,
            "plan": None,
            "production_control": "none",
        }

    @app.post("/api/machines/{machine_id}/sounds-odd", status_code=201)
    def sounds_odd(machine_id: str, request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        result = request.app.state.learner.record_sounds_odd(machine_id)
        return {
            "data_label": "demo data",
            **result,
        }

    @app.get("/api/machines/{machine_id}/repair-log")
    def repair_history(machine_id: str, request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        return {
            "data_label": "demo data",
            "machine_id": machine_id,
            "entries": get_store(request).repair_history(machine_id),
        }

    @app.post("/api/machines/{machine_id}/repair-log", status_code=201)
    def add_repair_note(
        machine_id: str, body: RepairNoteRequest, request: Request
    ) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        note = body.note.strip()
        if not note:
            raise HTTPException(status_code=422, detail="Repair note cannot be blank.")
        item = request.app.state.learner.record_repair_outcome(machine_id, note)
        return {"data_label": "demo data", "entry": item}

    @app.get("/api/machines/{machine_id}/demo-schedule")
    def demo_schedule(machine_id: str, request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        item = request.app.state.planner.propose_window(machine_id)
        return {"data_label": "demo data", "schedule": item}

    @app.post("/api/machines/{machine_id}/demo-schedule", status_code=201)
    def set_demo_schedule(
        machine_id: str, body: DemoScheduleRequest, request: Request
    ) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        idle_window = body.idle_window.strip()
        if not idle_window:
            raise HTTPException(
                status_code=422, detail="Demo idle window cannot be blank."
            )
        schedule = get_store(request).set_demo_schedule(machine_id, idle_window)
        return {"data_label": "demo data", "schedule": schedule}

    @app.get("/api/plans")
    def plans(request: Request) -> dict[str, Any]:
        return {
            "data_label": "demo data",
            "plans": get_store(request).list_repair_plans(),
        }

    @app.post("/api/simulation/step")
    def simulation_step(request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        try:
            results = runtime.step()
        except ValueError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error
        new_alerts = get_store(request).record_day_step(results)
        dispatcher = request.app.state.dispatcher
        drafted = []
        for alert in new_alerts:
            advisory = dispatcher.draft_for_alert(alert, "en")
            alert["advisory_id"] = advisory["advisory_id"]
            alert["mode_label"] = advisory["mode_label"]
            drafted.append(alert)
        return {
            "data_label": "demo data",
            "day": results[0].day,
            "windows_processed": len(results),
            "health": [
                {
                    "machine_id": result.machine_id,
                    "score": result.score,
                    "alert_line": result.alert_line,
                    "alerted": result.alerted,
                }
                for result in results
            ],
            "alerts": drafted,
        }

    @app.post("/api/simulation/fault", status_code=202)
    def simulate_fault(
        body: FaultInjectionRequest, request: Request
    ) -> dict[str, Any]:
        runtime = get_runtime(request)
        try:
            first_affected_day = runtime.schedule_fault_injection(body.machine_id)
        except KeyError as error:
            raise HTTPException(
                status_code=404, detail="Demo machine not found."
            ) from error
        except ValueError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error
        event_id = get_store(request).append_audit_event(
            "simulated_input_change_queued",
            body.machine_id,
            {"first_affected_day": first_affected_day},
        )
        return {
            "data_label": "demo data",
            "machine_id": body.machine_id,
            "input_change_queued": True,
            "first_affected_day": first_affected_day,
            "audit_event_id": event_id,
        }

    @app.post("/api/simulation/reset")
    def reset_simulation(request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        get_store(request).reset_simulation(DEMO_SEED)
        runtime.reset()
        return {
            "data_label": "demo data",
            "seed": DEMO_SEED,
            "current_day": runtime.day,
            "audit_history_preserved": True,
        }

    @app.get("/api/audit-log")
    def audit_log(
        request: Request,
        limit: int = Query(default=200, ge=1, le=1000),
    ) -> dict[str, Any]:
        return {
            "data_label": "demo data",
            "events": get_store(request).list_audit_log(limit),
        }

    if APP_DIST_PATH.is_dir():
        app.mount(
            "/",
            StaticFiles(directory=str(APP_DIST_PATH), html=True),
            name="frontend",
        )

    return app


app = create_app()
