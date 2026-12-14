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

1. **Introduce the scope (0:00–0:25).** Point to the persistent no-live-sensor
   label and the page heading **Centrifugal pump set**. Say: “This is a
   manual-input prototype. No live sensors are connected, and these source
   summaries have not been field-verified.”
2. **Demonstrate the rules (0:25–1:20).** In **Current operating values**,
   select **Group 2**, then choose **Bearing wear**. Point to the text
   **illustrative scenario values** and the bearing/shaft cards. Explain that
   the rules compare the displayed manual values to the saved manual baseline
   and show possibilities rather than confirmed failures. Change one number
   input to demonstrate the live response.
3. **Show the baseline (1:20–1:40).** Click **Set current values as baseline
   (normal)**. Explain that saving the current manual entries changes the
   comparison baseline; it does not train or change the ML model.
4. **Show source notes (1:40–2:00).** Open **Sources and reference
   information**. Point out the warning that this is a secondary summary that
   must be checked against the originals. Do not describe the source table as
   a field-verified pump diagnosis.
5. **Optionally show the separate simulated model/API path (2:00–3:00).**
   Return to the dashboard. Expand **Simulated time (advanced)**, click
   **Reset simulated time**, then **Inject synthetic bearing change**. Step
   through the existing API stream until it records an alert. The API test
   scenario's first alert is on simulated day 19; this is a synthetic model
   result, not a physical warning lead time. Look for **Model evidence
   (simulated, bearings only)** inside the Bearings card. The advisory uses
   the API's English, Kannada, or Hindi template. Show **Weak evidence**,
   then click **Later** or **Yes, plan it** to record an owner decision.
   The audit log records the action; no app action stops or controls a pump.

If the API stream is already advanced, reset it before the optional model
walkthrough. Manual **Reset** resets only the manual values and their baseline;
**Reset simulated time** is separate and appears only in the advanced section.

## Honest interpretation

- The dashboard's manual rules are not the Phase 2 ML scorer and are not
  validated against field data.
- The existing model evidence is generated from synthetic vibration only and
  concerns bearing-like change only.
- An API alert does not confirm that a part has failed or predict a real
  breakdown date.
- The FMEA and source page are secondary reference information, not
  field-verified; consult original sources, manufacturer guidance, and a
  qualified technician.
- Owner approval creates a record only. There is no machine-control path.
