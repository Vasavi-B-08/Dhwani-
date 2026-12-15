# Dhwani Phase 1 — Synthetic bearing simulator

## What this phase builds

Phase 1 generates raw vibration windows for a seeded fleet of **synthetic**
machines. Each machine has a window for every simulated operating day. The
fleet contains 6 healthy machines, 7 ageing machines, and 7 fault machines,
generated with seed 2026. These are computer-generated signals, not
measurements from real machines or a claim of field performance.

The simulator distinguishes operating variation from damage:

- Healthy machines switch between light and heavy loads. The modes change both
  shaft speed and signal amplitude, so normal shifts can look different.
- Ageing machines gradually gain vibration at shaft rotation frequency. They
  have no simulated bearing impacts.
- Fault machines receive repeating impacts at BPFO, beginning on day 35 and
  growing non-linearly to the simulated failure day, day 60. The early impacts
  are intentionally small enough to overlap normal BPFO-band energy.

The signal assumptions are intentionally visible in `simulator/generate.py`.
The simulated bearing has eight rolling elements, a ball-to-pitch-diameter
ratio of 0.25, and a zero-degree contact angle. That geometry makes BPFO three
times shaft speed. Light and heavy modes use shaft speeds of 18 Hz and 24 Hz.
The impact ring-down is centered at 700 Hz. These are chosen simulation
parameters, not measurements of a particular pump or bearing.

Each machine has a distinct seeded baseline and broadband noise level. Windows
also include shaft harmonics and a varying, non-fault periodic modulation near
BPFO. That modulation represents nuisance vibration such as gear mesh or
looseness; it is a smooth oscillation, not an injected bearing impact. These
nuisance signals make healthy BPFO-band energy small, non-zero, and variable,
so a future scorer cannot get a perfect result by treating any BPFO energy as a
fault.

**Only the vibration channel is simulated**, sampled at 4096 Hz. The separate
16 kHz microphone/audio channel from the product concept is not simulated.

## Architecture

```text
Fixed seed and synthetic machine profiles
                  |
                  v
simulator/generate.py -- raw daily windows + operating metadata
          |                 |                      |
          v                 v                      v
  Fleet RMS plot     One-machine RMS plot    Envelope spectrum waterfall
          |
          v
SyntheticSensorAdapter -- SensorWindow stream for later feature extraction
          ^
          |
tests/test_simulator.py -- reproducibility, operating modes, fault physics
```

The adapter exposes samples, machine/day identity, sample rate, load mode,
shaft speed, and BPFO. It deliberately does not expose the synthetic cohort or
fault severity, so a later scorer can consume observations without being
handed the answer. A future CWRU, MIMII, or IMS adapter can implement the same
`iter_windows()` contract. Those real-data adapters are not part of this phase.

## Files and outputs

- `simulator/__init__.py`: marks the simulator as an importable Python package.
- `simulator/generate.py`: defines seeded machine profiles, load modes, bearing
  geometry, raw windows, nuisance signals, fault impacts, the common
  sensor-adapter interface, envelope analysis, and plot functions. Running it
  writes three plots under `simulator/outputs/`.
- `simulator/outputs/fleet_waterfall.png`: one daily RMS trace per machine.
- `simulator/outputs/machine_20_health.png`: one fault-cohort machine's RMS
  trend, with fault-start and simulated-failure markers.
- `simulator/outputs/machine_20_envelope_waterfall.png`: one faulted machine's
  envelope-spectrum magnitude by day. The overlay labels 1x, 2x, and 3x BPFO.
- `tests/test_simulator.py`: checks seeded and distinct machine profiles,
  load-mode variation, gradual ageing, small overlapping early fault energy,
  BPFO energy variability and growth, adapter output, and plot validation.
- `requirements.txt`: lists NumPy for signal generation and FFTs, Matplotlib
  for plots, and pytest for tests. The envelope calculation uses NumPy's FFT,
  so it does not need SciPy.
- `.gitignore`: keeps Python cache files out of Git.

## Run and verify

From the repository root, install the listed packages if needed, then run:

```powershell
python -m simulator.generate
python -m pytest -q
```

The generator prints the fleet size, cohort split, fixed seed, and plot paths.
All three plots say `SYNTHETIC DATA`. The tests check that healthy BPFO energy
is non-zero and variable, early fault energy overlaps the healthy range, later
fault energy rises, and ageing drift does not create BPFO impacts or meaningful
BPFO-band growth.

This phase does not train a model, issue alerts, calculate warning days, or
report false-alarm rates. Those are evaluation questions for Phase 2; no result
is inferred from these plots.

## Phase 2 — ML scoring and evaluation

The Phase 2 scorer is one fixed pipeline applied to the synthetic raw windows.
`ml/features.py` extracts seven values from each window: RMS, peak, crest
factor, excess kurtosis, two broad frequency-band energies, and combined
envelope energy near the first three BPFO harmonics. Its public feature
function accepts samples, sample rate, and BPFO metadata—not cohort labels or
day numbers. `ml/evaluate.py` obtains each window through the sensor adapter,
keeps labels on the evaluation side, and estimates shaft speed from the raw
signal.

`ml/evaluate.py` creates a fresh stratified calibration/test split for each
seed. The load-state model is fitted from calibration machines' first 14 days
of estimated shaft speed only. Each machine's first 14 feature windows set
its own mean and spread. After that normalization, each state model is fitted
on 84 calibration windows with seven features. Test machines never fit the
pooled models or choose thresholds.

`ml/scoring.py` fits one Ledoit-Wolf covariance model and one small
autoencoder for each inferred state. Their scaled scores are averaged into a
single Dhwani score. The comparator uses only the normalized RMS feature.
Thresholds are selected independently for each method and baseline policy,
using calibration machines and the same false-alarm budget. The emitted
alert requires two consecutive daily scores strictly above the normalized
line at 1.0.

The headline baseline slowly updates from a window 14 days old, and only
while no alert has fired during the most recent 14 positions. The predeclared
frozen-baseline comparison never updates after the first 14 windows. This
score-gated update cannot know whether an unseen sub-threshold change is a
fault; it can absorb slow changes, so its warning-time impact must be reported.

`docs/EVALUATION_PROTOCOL.md` defines the complete experiment before results
are run. Once the code and tests are committed, `python -m ml.evaluate` runs
seeds 2026–2045 and writes a CSV table and a score plot under
`docs/results/`. These are synthetic results, not evidence from real machines.
The evaluation summary must report means and ranges across all 20 regenerated
fleets, and keep seed 2026 as an example rather than the headline.

### Phase 2 files

- `ml/__init__.py`: marks the scoring code as an importable Python package.
- `ml/features.py`: turns one adapter-provided vibration window into the
  seven protocol-defined numeric features and estimates shaft frequency for
  load-state grouping.
- `ml/scoring.py`: owns per-machine standardization, pooled state models,
  score fusion, the plain-RMS comparator, and the two-consecutive-day alert
  rule.
- `ml/evaluate.py`: performs reproducible stratified splits, fits only from
  calibration data, selects thresholds only on calibration data, evaluates
  held-out test machines, and creates the required table and plot.
- `tests/test_ml.py`: checks feature shape and values, training eligibility
  and per-state sample counts, the alert boundary, label isolation, split
  stratification, and calibration-only threshold selection.
- `requirements.txt`: includes scikit-learn for covariance shrinkage,
  K-means state grouping, and the small autoencoder.

Run the focused checks before evaluating:

```powershell
python -m pytest tests/test_ml.py -q
```

Only after the implementation commit, run the predeclared evaluation:

```powershell
python -m ml.evaluate
```

## Phase 2 glossary additions

- **Anomaly score**: one value summarizing how unusual a window looks
  compared with that machine's own baseline and the pooled model.
- **Autoencoder**: a small neural network trained to reconstruct normal input;
  unusual input is expected to reconstruct less accurately.
- **Calibration set**: the machines allowed to fit states, pooled models,
  component scales, and alert thresholds.
- **Covariance**: a matrix describing how feature values vary and move
  together in normal examples.
- **Excess kurtosis**: a measure of how strongly a signal has unusually large
  peaks compared with a normal-shaped distribution.
- **False alarm**: an alert on a healthy or ageing machine, or on a fault
  machine before its simulated fault begins.
- **K-means**: a method that groups similar numeric observations around a
  chosen number of centers; here it separates two speed/load states.
- **Mahalanobis distance**: a distance from normal that accounts for feature
  scales and correlations instead of treating every feature independently.
- **Population standard deviation**: the typical spread of all baseline
  windows, calculated without a sample-size correction.
- **RMS baseline**: the machine's typical RMS level, used by the simple
  comparator to measure how far a later RMS value has risen.
- **Shrinkage**: a statistical adjustment that stabilizes a covariance
  estimate when the training sample is small or features are correlated.
- **Standardization**: subtracting a machine's baseline mean and dividing by
  its baseline spread so its features are compared on a common scale.
- **Test set**: held-out machines used only to measure performance after all
  model and threshold choices are fixed.
- **Threshold**: the calibrated boundary above which a score counts as
  unusual; the final normalized alert line is 1.0.
- **Warning days**: simulated days from the first qualifying fault alert to
  the failure day, according to the committed evaluation definition.

## Phase 2 evaluation snapshot

Across seeds 2026–2045, the score-gated Dhwani pipeline averaged 1.15 false
alarms out of 8 test machines, zero missed failures out of 3 fault test
machines, and a 20.65-day mean of per-seed median warning days. The RMS
comparator averaged 1.25, zero, and 14.15 days respectively. The frozen
baseline ablation is reported separately. By the committed decision rule,
Dhwani beats RMS in both baseline comparisons. These numbers come only from
the seeded synthetic simulator; they do not reproduce the deck's false-alarm
denominator or establish real-world performance. Multiple autoencoder fits
emitted LBFGS convergence warnings, which are documented with the metrics in
[`phase2_summary.md`](./results/phase2_summary.md). No model settings were
changed after observing the results.

## Glossary

- **Ageing drift**: a slow change in a machine's baseline vibration, modeled
  here as a gradual increase at shaft rotation frequency without fault impacts.
- **Amplitude**: how large a vibration is.
- **Analytic signal / envelope**: a mathematical way to estimate how the
  strength of a vibration changes over time.
- **Bearing**: a machine part that supports a rotating shaft.
- **Broadband noise**: small random vibration spread over many frequencies.
- **BPFO (ball-pass frequency, outer race)**: the rate at which rolling
  elements pass a defect on a bearing's stationary outer ring. In this
  simulator it is calculated from shaft speed and the stated bearing geometry.
- **Cohort**: a group of synthetic machines following the same condition:
  healthy, ageing, or fault.
- **Deterministic / reproducible**: using the same fixed seed produces the same
  generated windows.
- **Envelope spectrum**: a frequency summary of the vibration envelope. A
  bearing impact that repeats at BPFO can create peaks at BPFO and its integer
  multiples.
- **FFT (Fast Fourier Transform)**: a calculation that expresses a sampled
  signal as its component frequencies.
- **Failure day**: the final simulated day for the fault progression; it is
  not a real-world prediction.
- **Harmonic / 1x, 2x, 3x**: a frequency at one, two, or three times a base
  frequency. Here the base is BPFO.
- **Load mode**: the simulated light or heavy operating condition, each with a
  different shaft speed and vibration amplitude.
- **Modulation**: a repeating change in the strength of a signal. Here a
  non-fault modulation can create energy near BPFO without bearing impacts.
- **Outer-race fault**: simulated damage on the stationary outer ring of a
  bearing.
- **Periodic impact**: a repeated short vibration pulse. The simulator spaces
  fault impacts according to BPFO and gives each a decaying high-frequency
  ring-down.
- **RMS (root mean square)**: one number summarizing the overall size of a
  vibration window; a larger value means stronger vibration in that window.
- **Resonance band**: a frequency range where a structure vibrates strongly
  after an impact. The simulator uses a band around its modeled ring-down.
- **Sample rate**: how many signal values are recorded per second.
- **Sensor adapter**: a small interface that provides machine vibration
  windows in a consistent shape, regardless of whether they come from this
  simulator or a later dataset reader.
- **Seed**: a starting value for the random-number generator that makes
  generated sensor noise repeatable.
- **Synthetic data**: computer-generated data that was not collected from a
  physical machine.
- **Waterfall plot**: a plot that stacks vibration information by machine or
  day so changes can be compared over time.

## Phase 4a — Local API and owner-controlled demo

Phase 4a adds a local FastAPI service backed by SQLite. It reuses the Phase 2
feature extractor, pooled scorer, per-machine baseline rules, and two-day alert
rule without changing their code or thresholds. At startup, the service
rebuilds the seed-2026 model from the fixed 12-machine calibration set and its
first 14 raw windows, then loads the already committed score-gated Dhwani
threshold from `docs/results/phase2_runs.csv`. Each state fit is checked to
contain 84 calibration windows and seven features. Only the separate eight
held-out machines are exposed by the API.

The demo runtime gets sensor windows through `SyntheticSensorAdapter`. It
streams one window per served machine for each day-step. During the first 14
steps, each served machine builds its own baseline; scores start on day 15.
Speed is estimated from the vibration samples and assigned to one of the
calibration-fitted load states. No cohort label or known fault-day value is
passed into feature extraction or scoring. The API's interactive fault action
uses the simulator's physical outer-race impact injector to change only the
selected machine's future sensor samples. The service uses a simulator run
without its preassigned fault injections so that this manual action is clear.

SQLite stores machine status, health history, alerts, advisory proposals,
owner decisions, repair notes, and an append-only audit log. An alert proposal
does not schedule work or control a machine. Approving or declining it records
the owner's choice only. Reset restarts the seeded simulation and clears its
current health, alert, and advisory state; audit history and repair notes are
retained. If the API process restarts, it replays the saved number of day-steps
and any queued sensor-input changes from the fixed seed, avoiding duplicate
health-history rows while preserving the same sequence.

The routes are `GET /api/machines`, `GET /api/machines/{id}/health`,
`GET /api/alerts`, `GET /api/machines/{id}/advisory`,
`POST /api/advisories/{id}/approve`, `POST /api/advisories/{id}/decline`,
`POST /api/machines/{id}/sounds-odd`,
`GET /api/machines/{id}/repair-log`, `POST /api/machines/{id}/repair-log`,
`POST /api/simulation/step`,
`POST /api/simulation/fault`, `POST /api/simulation/reset`, and
`GET /api/audit-log`. `GET /api/health` reports the seed, split sizes, model
threshold, and current simulation day.

Phase 4b adds:

- `GET /api/agents/mode`
- `POST /api/machines/{id}/advisory/draft`
- `POST /api/advisories/{id}/later`
- `GET /api/machines/{id}/demo-schedule`
- `POST /api/machines/{id}/demo-schedule`
- `GET /api/plans`

The schedule write endpoint accepts only an explicitly entered idle-window
string and always labels it `demo schedule data`.

### Phase 4a files

- `api/__init__.py`: marks the API package for Python imports.
- `api/demo.py`: rebuilds the fixed calibration model, loads its committed
  threshold, creates per-machine baselines from streamed windows, and applies
  the existing lagged update and two-consecutive-day rules.
- `api/database.py`: creates the SQLite tables and persists health, alerts,
  advisory proposals, owner actions, repair notes, and audit events.
- Runtime `api/dhwani.sqlite3`: created locally for SQLite persistence; it is
  ignored by Git and is not a checked-in dataset.
- `api/main.py`: defines the FastAPI endpoints, local React development CORS,
  request validation, and owner-approval routes. There is no machine-control
  endpoint.
- `simulator/generate.py`: adds a reusable copy-on-inject outer-race fault
  generator and an option for the API demo to suppress automatic cohort fault
  injection. The simulator's existing default generation remains unchanged.
- `tests/test_api.py`: checks the held-out serving split, persisted alert
  behavior, owner actions, simulated sensor injection, reset reproducibility,
  and rejection of calibration machines.
- `requirements.txt`: lists FastAPI, Uvicorn, and HTTPX alongside the existing
  ML and test packages.

### Run the Phase 4a API

Install dependencies if needed, then from the repository root run:

```powershell
python -m uvicorn api.main:app --reload
```

The first startup fits the deterministic calibration model. The API is then
available at `http://127.0.0.1:8000`; its interactive endpoint list is at
`http://127.0.0.1:8000/docs`. Example requests:

```powershell
curl.exe http://127.0.0.1:8000/api/health
curl.exe http://127.0.0.1:8000/api/machines
curl.exe -X POST http://127.0.0.1:8000/api/simulation/step
```

The health response reports its legacy internal `data_label`, seed 2026, the
frozen calibration threshold, 12 calibration machines, eight served
machines, and 84 training windows per state. The user-facing app instead
shows **Manual / simulated input. No live sensors connected.** The first 14
day-step responses show no score while each served machine's baseline is
learned. Later responses contain normalized scores, the 1.0 alert line, and
any newly persisted alerts.
The frozen autoencoder settings can still produce the Phase 2 LBFGS
convergence warning during startup; this phase does not retune the model.

### Phase 4a glossary additions

- **API (application programming interface)**: a set of named requests that
  lets the web app ask the backend for data or submit an owner action.
- **Endpoint**: one specific API address and operation, such as requesting
  pump health history.
- **FastAPI**: a Python framework used here to define the local HTTP API.
- **SQLite**: a small database stored in one local file; this prototype uses
  it for health history and audit records.
- **Audit log**: a time-stamped history of proposals and owner actions that is
  retained when the demo simulation is reset.

## Phase 4b — Owner-gated agents

Phase 4b adds five plain-Python agents that read or record API data; none
controls a machine. `Sentinel` reads the persisted health score and alerts.
`Diagnostician` reports the exact cautious label **“likely bearing-related
change (outer-race pattern)”**, the stored log envelope-energy feature at BPFO
harmonics, and its difference from that machine's own first-14-day feature
baseline when that feature rises above its baseline. If the feature is missing
or does not rise, it says a bearing cause is not supported. In either case,
the evidence is explicitly marked weak: one feature is not a confirmed bearing
diagnosis. Existing rows without the new feature value are reported as
unavailable rather than filled with invented evidence.

`Planner` reads an idle window only after it has been entered through the API.
It stores the value as **demo schedule data**. If no schedule was entered, it
says so instead of guessing. `Dispatcher` drafts English, Kannada, or Hindi
messages. A draft stays pending; `Later` records an audit event and leaves it
pending, while only the owner's `Yes, plan it` approval creates a repair-plan
record. Approval does not dispatch a worker or control a machine. Proposals,
redrafts, schedule entries, deferrals, approvals, and declines are timestamped
in SQLite's append-only audit log.

`Learner` records “sounds odd” taps and owner-entered repair outcomes only.
It intentionally does **not** update model parameters, features, scores, or
thresholds, so the evaluated Phase 2 scoring system remains unchanged.

The optional `LyzrClient` uses only the Lyzr Agent Studio REST endpoint. The
API reads `LYZR_API_KEY` and `LYZR_AGENT_ID` from the ignored root `.env`; if
either is absent, it uses the local templates. Lyzr receives only the health
score, likely-fault label, repair-window text, and language (plus a fixed
session identifier). It never receives raw vibration samples or feature
vectors. The reply is checked against the numbers in those approved inputs;
an unsupported number or failed request falls back to the fixed template.
`/api/agents/mode` and each draft report `Mode: template` or `Mode: Lyzr`.

### Phase 4b files

- `agents/__init__.py`: marks the agent modules as a Python package.
- `agents/sentinel.py`: reads the latest persisted score and alert.
- `agents/diagnostician.py`: explains the stored BPFO feature against the
  machine's own baseline and always discloses weak evidence.
- `agents/planner.py`: reads the machine's explicitly stored demo idle window;
  it does not invent a schedule.
- `agents/dispatcher.py`: formats localized owner messages, persists each
  pending proposal or redraft, and delegates optional wording to Lyzr.
- `agents/learner.py`: records owner taps and repair notes without adapting
  the model or thresholds.
- `agents/lyzr.py`: makes the optional REST call and rejects replies containing
  unsupported numeric values or additions such as invented prices, mechanics,
  parts, distances, or changed repair-window text.
- `.env.example`: shows the two optional Lyzr variable names with empty values;
  copy it to `.env` and add keys locally. The real `.env` is ignored.
- `api/database.py`: stores BPFO feature values, demo schedules, localized
  drafts, owner decisions, approved repair plans, and audit events. It
  migrates prior SQLite files when adding fields.
- `api/demo.py`: writes the already-extracted BPFO log-energy value alongside
  each stored score; no Phase 2 scoring rule is changed.
- `api/main.py`: exposes agent mode, localized draft, demo-schedule, plan,
  and owner deferral routes, and connects agent modules to the API.
- `tests/test_agents.py`: tests cautious diagnosis, stored schedules, the
  approval gate, localization, mocked Lyzr requests, numeric fallback,
  learner isolation, and the lack of machine-control routes.
- `tests/test_api.py`: checks the agent routes through FastAPI and confirms a
  deferral leaves the proposal pending without creating a plan.
- `requirements.txt`: adds `python-dotenv` for optional local `.env` loading.
- `docs/DEMO_SCRIPT.md`: gives the exact seed, steps, API clicks, and measured
  alert outcomes for the three-minute presentation.

### Run and verify Phase 4b

```powershell
python -m pip install -r requirements.txt
python -m uvicorn api.main:app --reload
```

Use `http://127.0.0.1:8000/docs` to try the agent endpoints. To run every
simulator, ML, API, and agent test:

```powershell
python -m pytest -q
```

The fixed synthetic API demonstration is documented in
[`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md). Its internal machine IDs remain in the
API, but the rebuilt home screen presents one generic pump set and keeps this
stream in the advanced panel. For seed 2026, an injected fault on the first
internal unit alerts on day 19; an unmodified simulated unit also alerts
around day 41. This is a simulator demonstration, not field validation.

### Phase 4b glossary additions

- **Agent**: a small program with one named job; these agents read stored API
  records or save owner input rather than controlling equipment.
- **Weak evidence**: a feature pattern that can support an alert explanation
  but is not enough to confirm the physical cause.
- **Demo schedule data**: an idle window explicitly entered for the prototype;
  it is not a verified maintenance schedule.
- **Owner approval gate**: the rule that creates a plan only after the owner
  approves a pending proposal.
- **REST API**: a web request/response interface; the optional Lyzr connection
  sends a small JSON message and receives text.
- **Lyzr mode**: the mode label indicates whether a draft came from the
  configured Lyzr REST call or the local fixed template.

### Single-pump dashboard naming

The existing API keeps its internal identifier for the separate synthetic
stream. The user-facing app does not show unit identifiers or fleet cards;
its default page is titled **Centrifugal pump set**. This presentation change
does not rename API records or alter the frozen ML system.

## Parts dashboard — manual inputs and rule engine

The current React + TypeScript app is a single-pump parts dashboard. Every
screen says **“Manual / simulated input. No live sensors connected.”** The
sliders, numeric entries, leakage choice, nameplate values, and selected
scenario exist only in browser state. Choosing a scenario sets illustrative
values derived from the saved manual baseline; those values are labelled
illustrative, not measured.

`app/src/pumpRules.ts` is the pure TypeScript rule engine. A readable rule
table maps combined signals to diagnostic possibilities for bearings, shaft
and coupling, impeller, mechanical seal, motor electrical, suction/cavitation,
and dry running. Temperature, current, pressure, flow, and noise use the
owner's saved baseline and an adjustable default margin, not absolute
thresholds. Motor-current comparison also uses the manually entered rated
current. Vibration shows the rigid-support example zones summarized from
Fabrico and compares a step rise with 25% of the selected Zone B/C boundary.
These are secondary-reference heuristics, not field-verified limits or
confirmed fault identification.

The existing API and Phase 2 ML system are separate and unchanged. Its
synthetic health score, history, and alert line appear only inside Bearings,
under **“Model evidence (simulated, bearings only)”**. Manual values are never
sent to the API or passed to the ML scorer. The advisory, English/Kannada/
Hindi selection, owner approval, repair log, and audit log remain API-backed.
The API day-step, reset, and synthetic injection controls are inside
**“Simulated time (advanced)”**.

The **Sources and reference information** page and
[`REFERENCE_SUMMARY.md`](./REFERENCE_SUMMARY.md) present a secondary summary
of five public references. Temperature, flow, leakage, and motor current are
attributed to general condition-monitoring practice; vibration and pressure
for cavitation monitoring are attributed to the Emerson reference. McKee et
al. is summarized only with hydraulic, mechanical, and other failure
categories. Check the original sources before reuse.

The service worker still caches the app shell and static files only. It does
not fabricate sensor values, cache API results, or queue offline actions.

### Current dashboard files

- `app/package.json`, `app/package-lock.json`, `app/vite.config.ts`, and
  `app/tsconfig*.json`: define the React, TypeScript, Vite, and Vitest setup.
- `app/src/App.tsx`: simulation playback state, manual controls, seven part
  cards, API advisory/approval, audit and repair records, sources page, and
  advanced API simulation section.
- `app/src/simulation.ts` and `app/src/RunSimulationPanel.tsx`: deterministic
  20-second interpolation, playback controls, speed, trend chart, and
  per-part status timeline. This frontend demo is separate from API time.
- `app/src/PartCard.tsx`, `app/src/PartIllustration.tsx`, and
  `app/src/partPresentation.ts`: reusable part cards, original inline SVG
  drawings, plain-English descriptions, details, and reduced-motion behavior.
- `app/src/PartReadingTrend.tsx`: compact rule-input trends on all seven cards.
  It reuses the Run simulation reading history, draws the saved baseline, and
  marks the first Watch/Fault status change. The motor card also shows its
  nameplate rated-current reference; only the separate Bearings model chart
  has an alert line or model score.
- `app/src/simulation.test.ts` and `app/src/PartCard.test.tsx`: deterministic
  playback, scenario rule outcomes, status labels, illustrations, and
  reduced-motion and per-card trend checks.
- `app/src/pumpRules.ts`: typed input/baseline structures, default manual
  entries, vibration-zone reference boundaries, diagnostic rule table,
  baseline creation, and illustrative scenario generation.
- `app/src/pumpRules.test.ts`: tests normal values, all scenarios, baseline
  changes, the Group 2 Zone C example, the baseline-change boundary, and the
  absence of absolute limits for non-vibration readings.
- `app/src/viewModels.ts` and `app/src/viewModels.test.ts`: map health history
  into chart points, preserve the first-14-day learning state, and test empty
  log messages.
- `app/src/referenceSources.ts`: the five source titles, URLs, and
  attribution notes displayed by the app.
- `app/src/types.ts` and `app/src/api.ts`: API response shapes and calls to
  existing API routes only.
- `app/src/styles.css`: mobile-first dark dashboard, controls, cards, and
  accessible focus states.
- `app/src/main.tsx` and `app/public/sw.js`: app startup and shell-only
  offline cache; no API response caching or write queue.
- `docs/MACHINE_FMEA.md`: seven pump-set parts with a source column.
- `docs/REFERENCE_SUMMARY.md`: secondary source summary and caveats.
- `docs/DEMO_SCRIPT.md`: operating steps and separate API demonstration.
- `docs/screenshots/`: refreshed dashboard, controls, advisory, and
  source-page captures.

### Run and verify Phase 4c

From the repository root, start the API in one terminal:

```powershell
python -m pip install -r requirements.txt
python -m uvicorn api.main:app --reload
```

In another terminal, start the app:

```powershell
Set-Location .\app
npm.cmd ci
npm.cmd run dev
npm.cmd test
npm.cmd run build
```

The dashboard opens at **Centrifugal pump set** and displays the persistent
no-live-sensor label. Manual rule results respond to the controls; API model
evidence appears only in the Bearings card. Sources are marked reference
information, not field-verified.

### Current dashboard glossary

- **Baseline**: manual operating values the owner saves as a comparison point.
- **Illustrative scenario values**: generated example entries used to
  demonstrate the rules; they are not sensor readings.
- **ISO vibration zone**: the cited vibration-severity example for a selected
  machine group and rigid support; it is not a universal pump alarm limit.
- **Baseline margin**: a user-adjustable comparison amount, explicitly not a
  standard.
- **Diagnostic possibility**: a rule-based explanation of which parts may be
  worth checking; it is not proof of failure.
- **Model evidence**: the separate existing anomaly score produced from
  synthetic vibration windows and displayed only in the Bearings card.
- **Deterministic simulation**: the same chosen scenario and starting
  baseline always produce the same illustrative readings.
- **Interpolation**: the gradual calculation that moves numeric inputs from
  the saved starting values toward the selected scenario values.
- **Status timeline**: a record of when a part's OK, Watch, or Fault label
  changes during the browser simulation.
