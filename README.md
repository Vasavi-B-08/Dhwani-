# Dhwani

Dhwani is a mobile-first pump condition dashboard with a transparent rule engine that compares manually entered readings with an owner-saved baseline. It has no live sensors; the existing simulated bearing model, API advisory, and owner-approval flow are kept separate from those manual inputs.

> **Manual / simulated input. No live sensors connected.** The pump-failure rules and source notes are reference information, not field-verified.

## Screenshots

The dashboard opens directly on the single centrifugal pump set. Its controls
and scenarios use illustrative/manual values; the Bearings card separately
shows the existing model evidence only when the API is reachable.

| Pump dashboard with per-part trends and a simulated alert | Fault details and trend open |
|---|---|
| ![Pump dashboard with per-part reading trends and an illustrative seal alert](docs/screenshots/dashboard-fault.png) | ![Mechanical seal fault details and reading trend](docs/screenshots/part-details-fault.png) |

| Advisory and owner records | Sources and reference information |
|---|---|
| ![Advisory](docs/screenshots/advisory.png) | ![Sources page](docs/screenshots/sources.png) |

## Chosen equipment and references

The dashboard describes one single-phase motor-driven centrifugal pump set.
See [docs/MACHINE_FMEA.md](docs/MACHINE_FMEA.md) for the part-by-part
possibilities and
[docs/REFERENCE_SUMMARY.md](docs/REFERENCE_SUMMARY.md) for the secondary
summary of public sources. The summary must be checked against the originals;
it is not field-verified and no technician interview has been done.

## Three-minute demo

Follow [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). In brief:

1. Start the API and frontend using the commands below.
2. Read the persistent label: **Manual / simulated input. No live sensors connected.**
3. In **Run simulation**, choose **Seal leak**, then press **Play**. Watch the
   illustrative readings, timeline, and Mechanical seal card update. Each
   part card has its own compact trend for the readings used by its rules.
4. Open the Mechanical seal card to show the likely-fault details, evidence,
   charted leakage and bearing temperature against the saved baseline, the
   status-change marker, safety reminder, and possibility-not-confirmation
   caveat.
5. Open **Advanced: edit readings by hand (for testing)** to inspect the
   manual controls and baseline actions. These do not connect to sensors.
6. Open **Sources and reference information** and note the secondary-summary
   and field-verification caveats.
7. Optionally use **Simulated time (advanced)** to step the separate API
   stream and view the simulated, bearing-only model evidence and its owner
   advisory. Approval only records the owner's decision.

## Run on Windows

From the repository root, install Python dependencies and start the API:

```powershell
python -m pip install -r requirements.txt
python -m uvicorn api.main:app --reload
```

In another PowerShell terminal:

```powershell
Set-Location .\app
npm.cmd ci
npm.cmd run dev
```

Open `http://127.0.0.1:5173`. If `npm.cmd ci` reports that no lockfile is
available, use `npm.cmd install` instead. Run frontend checks from `app`:

```powershell
npm.cmd test
npm.cmd run build
```

With no Lyzr credentials configured, the existing API advisory uses its local
template and reports **Mode: template**. Optional credentials belong only in
the ignored local `.env` or the hosting provider's secret settings.

## Architecture

```mermaid
flowchart LR
    U[Manual input or deterministic illustrative scenario] --> R[Pure TypeScript baseline rules]
    R --> P[Seven-part diagnostic possibilities]
    R --> V[Live trend chart and status timeline]
    S[Separate synthetic vibration stream] --> A[Existing FastAPI and SQLite]
    A --> M[Frozen Phase 2 ML scorer]
    M --> B[Simulated bearing-only model evidence]
    A --> G[Existing advisory and owner approval]
    G --> L[Audit and repair records]
    X[Public reference summary] --> R
```

Manual values do not enter the API or ML scorer. The app does not control or
stop a pump. Owner approval records a plan only.

## What is real and what is simulated

- **No live sensors are connected.** All values in the controls are manual
  entries or explicitly labelled illustrative scenario values.
- **Rule engine:** the browser compares those entries with the baseline the
  user saves, plus the displayed vibration-zone reference and entered current
  nameplate value. These are diagnostic possibilities, not definitive fault
  identification.
- **Run simulation:** the selected illustrative scenario interpolates from
  the saved baseline over the displayed simulation duration. The trend chart
  and status timeline are generated in the browser. Each part card reuses
  that same readings history to chart only its rule inputs, with a dashed
  saved-baseline reference and a marker when its status changes. These charts
  do not add thresholds or change the backend or Phase 2 ML scorer.
- **Model evidence:** the existing ML pipeline uses synthetic vibration
  windows and appears only inside the Bearings card. The manual inputs do not
  alter its model, thresholds, or evaluation.
- **Sources:** the FMEA and source page are secondary reference information,
  not field-verified. Check originals and manufacturer limits; no owner or
  technician interview has been done.
- **Real software:** local FastAPI endpoints, SQLite persistence, React
  interface, browser rule engine, audit log, and tests.
- **Optional wording service:** Lyzr runs through its REST API only when both
  `LYZR_API_KEY` and `LYZR_AGENT_ID` are configured. Otherwise the app uses
  fixed local templates. Never commit keys.
- **Human decision:** only owner approval records a repair plan. The dashboard
  does not dispatch work or control equipment.

## Frozen Phase 2 evaluation (20 synthetic seeds)

The numbers below remain the committed historical multi-machine evaluation;
the new single-pump manual dashboard does not change or reproduce that test.
The evaluation regenerated its synthetic fleet and stratified split for each
seed from 2026 through 2045. Values are the mean and min–max range across
seed-level metrics. False alarms are out of 8 held-out machines per seed;
missed failures are out of 3 fault test machines. Warning days are the mean
and range of per-seed median warning days.

| Method | Baseline | False alarms / 8 (mean, range) | Missed failures / 3 (mean, range) | Median warning days (mean, range) |
|---|---|---:|---:|---:|
| Dhwani | Score-gated, 14-day lag | 1.15 (0–3) | 0.00 (0–0) | 20.65 (20–21) |
| RMS | Score-gated, 14-day lag | 1.25 (0–3) | 0.00 (0–0) | 14.15 (12–16) |
| Dhwani | Frozen baseline ablation | 1.25 (0–3) | 0.00 (0–0) | 20.35 (19–21) |
| RMS | Frozen baseline ablation | 1.30 (0–3) | 0.00 (0–0) | 12.85 (11–14) |

By the committed protocol's rule, Dhwani beats RMS in both synthetic baseline
comparisons. The results are not field evidence and do not reproduce the
deck's “1 of 20 vs. 6 of 20” claim. Read the full
[Phase 2 results](docs/results/phase2_summary.md) and
[limitations](docs/LIMITATIONS.md).

## Further reading

- [Reference summary](docs/REFERENCE_SUMMARY.md)
- [Pump-set FMEA](docs/MACHINE_FMEA.md)
- [Evaluation protocol](docs/EVALUATION_PROTOCOL.md)
- [Deck claim comparison](docs/DECK_DIFF.md)
- [Limitations](docs/LIMITATIONS.md)
- [Three-minute demo instructions](docs/DEMO_SCRIPT.md)
- [Deployment steps](docs/DEPLOY.md)
