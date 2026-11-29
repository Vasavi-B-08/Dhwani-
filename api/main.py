"""FastAPI routes for the owner-controlled Dhwani demo."""

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Callable

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from api.database import SQLiteStore
from api.demo import DEMO_SEED, DemoRuntime
from ml.scoring import ALERT_LINE

DEFAULT_DATABASE_PATH = Path(__file__).resolve().parent / "dhwani.sqlite3"


class FaultInjectionRequest(BaseModel):
    machine_id: str


class RepairNoteRequest(BaseModel):
    note: str = Field(min_length=1, max_length=1000)


def create_app(
    database_path: str | Path = DEFAULT_DATABASE_PATH,
    runtime_factory: Callable[[], DemoRuntime] = DemoRuntime,
) -> FastAPI:
    """Build an app; startup fits only from the fixed calibration machines."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        runtime = runtime_factory()
        store = SQLiteStore(database_path)
        try:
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
            yield
        finally:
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
        return {
            "data_label": "demo data",
            "advisory": item,
            "message": (
                "No advisory has been proposed for this machine yet."
                if item is None
                else None
            ),
        }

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
        return {
            "data_label": "demo data",
            "advisory": item,
            "production_control": "none",
        }

    @app.post("/api/advisories/{advisory_id}/approve")
    def approve_advisory(advisory_id: int, request: Request) -> dict[str, Any]:
        return decide(advisory_id, "approved", request)

    @app.post("/api/advisories/{advisory_id}/decline")
    def decline_advisory(advisory_id: int, request: Request) -> dict[str, Any]:
        return decide(advisory_id, "declined", request)

    @app.post("/api/machines/{machine_id}/sounds-odd", status_code=201)
    def sounds_odd(machine_id: str, request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        require_machine(runtime, machine_id)
        event_id = get_store(request).append_owner_action(
            machine_id, "owner_sounds_odd", {"source": "owner_tap"}
        )
        return {
            "data_label": "demo data",
            "event_id": event_id,
            "machine_id": machine_id,
            "recorded": True,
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
        item = get_store(request).add_repair_note(machine_id, note)
        return {"data_label": "demo data", "entry": item}

    @app.post("/api/simulation/step")
    def simulation_step(request: Request) -> dict[str, Any]:
        runtime = get_runtime(request)
        try:
            results = runtime.step()
        except ValueError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error
        new_alerts = get_store(request).record_day_step(results)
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
            "alerts": new_alerts,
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

    return app


app = create_app()
