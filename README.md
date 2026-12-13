# Dhwani

Dhwani is an offline-first prototype that learns a pump set's own vibration baseline and raises an advisory when a sustained change appears. This submission focuses on one single-phase motor-driven centrifugal pump set using synthetic data, with owner approval required before a repair plan is recorded.

## Screenshots

These are synthetic demo screens from seed 2026 after injecting a fault into
Pump 01; its alert appears on day 19. The app focuses on Pump 01 by default;
other simulated units are hidden unless **Show other simulated units (demo)**
is enabled.

| Pump overview | Pump detail and parts | Advisory |
|---|---|---|
| ![Pump overview](docs/screenshots/fleet.png) | ![Pump detail and Parts panel](docs/screenshots/detail.png) | ![Pump advisory](docs/screenshots/advisory.png) |

## Chosen pump

The target is one **single-phase motor-driven centrifugal pump set**. The
component-level failure-mode analysis is in
[docs/MACHINE_FMEA.md](docs/MACHINE_FMEA.md). It is general engineering
hypothesis material, not field-verified pump guidance.

## Three-minute demo

Follow [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) for seed 2026, the exact
steps, owner actions, and observed alerts. In brief:

1. Start the API and app below, then reset the simulation.
2. Inject a synthetic fault into Pump 01 before advancing the stream.
3. Advance 19 day-steps; Pump 01 alerts on day 19 in this demo.
4. Review the Parts panel, weak-evidence advisory and language options; choose
   Later or explicitly approve a plan.
5. Remember that a secondary simulated unit, Pump 10, also alerts around day
   41 if the simulation continues. It stays hidden unless the demo-units toggle
   is enabled; this nuisance alert is still disclosed.

## Run on Windows

From the repository root, install Python dependencies and start the API:

```powershell
python -m pip install -r requirements.txt
python -m uvicorn api.main:app --reload
```

In a second PowerShell terminal, install the locked app dependencies and
start Vite:

```powershell
Set-Location .\app
npm.cmd ci
npm.cmd run dev
```

Open `http://127.0.0.1:5173`. If `npm.cmd ci` reports that no lockfile is
available, use `npm.cmd install` instead. For checks from `app`:

```powershell
npm.cmd test
npm.cmd run build
```

With no Lyzr credentials configured, the app reports **Mode: template** and
uses the local fixed messages. Optional Lyzr credentials belong only in the
ignored local `.env` or the hosting provider's secret settings.

## Architecture

```mermaid
flowchart LR
    S[Synthetic vibration simulator] --> A[Sensor adapter]
    A --> F[Feature extraction]
    F --> M[Existing ML scorer and alert rule]
    M --> D[FastAPI demo runtime]
    D <--> DB[(SQLite demo records)]
    D --> G[Owner-gated agents]
    G --> UI[React + TypeScript app]
    UI -->|approve / later / feedback| D
    UI -->|step / reset / inject demo fault| D
```

The scorer and alert rule are the frozen Phase 2 implementation. Agents
explain stored results and draft messages; only owner approval records a plan.
No application path controls or stops a pump.

## What is real vs. demo data

- **Real software:** local FastAPI endpoints, SQLite persistence, the React
  app, feature/scoring code, tests, and an audit log of owner actions.
- **Synthetic demo data:** pump vibration, scores, alerts, the fault
  injection, and any entered schedule. The API retains secondary simulated
  units for the existing demo stream; the app presents Pump 01 by default and
  reveals the others only behind the clearly labelled demo toggle. Internal
  API IDs such as `Machine 01` are displayed as `Pump 01`; this is
  presentation wording, not a sensor-data rename.
- **Not completed:** data is synthetic; no real-data validation was completed
  (NASA IMS Set 2 was too short for the protocol's 14-day baseline); no pump
  field interviews have been done.
- **Optional wording service:** Lyzr runs through its REST API only when both
  `LYZR_API_KEY` and `LYZR_AGENT_ID` are configured. Otherwise the app uses
  fixed local templates and shows **Mode: template**. Never commit keys.
- **Human decision:** the app can record a repair plan only after the owner
  approves. The schedule shown is explicitly labelled demo schedule data.

## Phase 2 evaluation (20 synthetic seeds)

The committed Phase 2 evaluation is a historical multi-unit benchmark; its
protocol and results remain unchanged by the single-pump app presentation.
It regenerated the synthetic fleet and redid its stratified split
for every seed from 2026 through 2045. Each row below gives the mean and
min–max range across the 20 seed-level values. False alarms are counted out
of 8 test machines per seed; missed failures are out of 3 fault test machines.
Warning days are the mean and range of the per-seed median warning days.

| Method | Baseline | False alarms / 8 (mean, range) | Missed failures / 3 (mean, range) | Median warning days (mean, range) |
|---|---|---:|---:|---:|
| Dhwani | Score-gated, 14-day lag | 1.15 (0–3) | 0.00 (0–0) | 20.65 (20–21) |
| RMS | Score-gated, 14-day lag | 1.25 (0–3) | 0.00 (0–0) | 14.15 (12–16) |
| Dhwani | Frozen baseline ablation | 1.25 (0–3) | 0.00 (0–0) | 20.35 (19–21) |
| RMS | Frozen baseline ablation | 1.30 (0–3) | 0.00 (0–0) | 12.85 (11–14) |

By the committed protocol's rule, Dhwani beats RMS in both synthetic
baseline comparisons. These numbers do not reproduce the deck's “1 of 20 vs.
6 of 20” claim and do not establish performance on real pumps. The
autoencoder convergence warning and metric limitations remain documented;
read the complete
[Phase 2 results](docs/results/phase2_summary.md).

## Evaluation and limitations

- [Evaluation protocol](docs/EVALUATION_PROTOCOL.md)
- [Deck claim comparison](docs/DECK_DIFF.md)
- [Limitations](docs/LIMITATIONS.md)
- [Pump-set failure-mode analysis](docs/MACHINE_FMEA.md)
- [Three-minute demo instructions](docs/DEMO_SCRIPT.md)
- [Phase 4 demo video script](docs/DEMO_VIDEO_SCRIPT.md)
- [Deployment steps](docs/DEPLOY.md)
