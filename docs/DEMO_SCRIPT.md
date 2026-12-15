# Dhwani parts dashboard — three-minute demo

The app's persistent data label is **Manual / simulated input. No live sensors
connected.** The controls accept manual values; scenario selections create
illustrative scenario values. Neither is sensor data. The diagnostic
possibilities and linked sources are secondary reference information, not
field-verified.

## Before the demo

Start the API from the repository root:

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

Open `http://127.0.0.1:5173`. Without Lyzr credentials, the API reports
`Mode: template`. The manual parts dashboard works locally even when the API
is unavailable; in that case model evidence and owner records are explicitly
unavailable.

## Exact run and clicks

1. **Introduce the scope (0:00–0:25).** Point to the persistent
   **Manual / simulated input. No live sensors connected.** label and the
   heading **Centrifugal pump set**. Say: “This is a frontend demonstration
   driven by manual or illustrative values. No live sensors are connected.”
2. **Run an illustrative case (0:25–1:10).** In **Run simulation**, choose
   **Seal leak**, set the speed to **2.0×**, and click **Play**. Point to the
   progress bar, shared reading history, and status timeline. Then point out
   the compact chart on each part card: it contains only the readings used by
   that part's rule, with a dashed baseline and a status-change marker. The
   animation lasts about half the displayed 20-second duration at that speed.
   Values interpolate deterministically from the saved baseline; no
   randomness is used.
3. **Open the fault details (1:10–1:40).** Click the **Mechanical seal** card
   summary if it is closed. Point to its leakage and bearing-temperature
   trend, the point where its status changed, likely fault, reading evidence,
   typical fix, root-cause note, safety line, and supporting source. Say:
   “This is a diagnostic possibility, not a confirmed failure.”
4. **Show the manual controls (1:40–2:00).** Open
   **Advanced: edit readings by hand (for testing)**. Point to the exact
   no-sensor explanation and the baseline buttons. Explain that this baseline
   affects only the browser's transparent rules, not the ML model.
5. **Show source notes (2:00–2:15).** Open **Sources and reference
   information**. Point out the warning that this is a secondary summary to
   check against originals and is not field-verified.
6. **Optionally show the separate API path (2:15–3:00).** Return to the
   dashboard. Expand **Simulated time (advanced)**, click **Reset simulated
   time**, then **Inject synthetic bearing change**. Step the existing API
   stream to its alert. The seed-2026 demo's alert is on simulated day 19;
   this is not a physical warning lead time. Show **Model evidence (simulated,
   bearings only)** in Bearings and the separate API advisory. The advisory
   uses the configured mode; owner approval records a decision only.

If the API stream is already advanced, reset it before the optional model
walkthrough. Manual **Reset** resets only the manual values and their baseline;
**Reset simulated time** is separate and appears only in the advanced section.

## Honest interpretation

- The dashboard's manual rules are not the Phase 2 ML scorer and are not
  validated against field data.
- The existing model evidence is generated from synthetic vibration only and
  concerns bearing-like change only. It remains separate from the
  rule-based reading trends on each part card.
- An API alert does not confirm that a part has failed or predict a real
  breakdown date.
- The FMEA and source page are secondary reference information, not
  field-verified; consult original sources, manufacturer guidance, and a
  qualified technician.
- Owner approval creates a record only. There is no machine-control path.
