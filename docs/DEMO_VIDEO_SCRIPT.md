# Dhwani parts dashboard — timed three-minute recording

## Before recording

Start the API and app with the Windows commands in the root
[README](../README.md). Open `http://127.0.0.1:5173`. The header must show
**Manual / simulated input. No live sensors connected.**, the observed API
mode, and the simulated day. If the API is unavailable, the page must say so;
do not describe unavailable values as measurements.

## Recording timeline (3:00)

| Time | Screen action / click | Spoken line |
|---|---|---|
| 0:00–0:20 | Show **Centrifugal pump set**, the seven illustrated cards, and the persistent header. | “This is Dhwani’s single centrifugal-pump-set dashboard. These are manual or illustrative values; no live sensors are connected.” |
| 0:20–0:35 | In **Run simulation**, select **Seal leak**, set speed to **2.0×**, and click **Play**. | “The scenario is deterministic and interpolates from the saved baseline. The readings are illustrative, not measured.” |
| 0:35–0:55 | Show the live trend chart and timeline, then the red Mechanical seal card and alert banner as it changes. | “The rules show a possibility, not a confirmed failure. The red status is a demonstration label, not a safety alarm.” |
| 0:55–1:15 | Open the Mechanical seal card; point to likely fault, why, typical fix, root-cause note, safety reminder, and source. | “The details show which inputs triggered the rule and what a technician might check. Always verify before acting.” |
| 1:15–1:35 | Open **Advanced: edit readings by hand (for testing)** and show the saved-baseline buttons. | “These controls stand in for sensor readings. Their baseline affects only the browser rule engine, not the ML model.” |
| 1:35–1:55 | Open **Sources and reference information** and point to the source links and caveats. | “This is a secondary summary that must be checked against the originals. It is not field-verified, and no technician interview has been done.” |
| 1:55–2:15 | Return to the dashboard. In Bearings, show **Model evidence (simulated, bearings only)** if the API is reachable. | “This separate score comes from the unchanged synthetic bearing model. It does not use these manual values or prove a part has failed.” |
| 2:15–2:35 | Expand **Simulated time (advanced)**. If API is reachable, reset, inject the synthetic bearing change, and step to the advisory. | “This advanced section operates only the existing synthetic API stream. The app does not control or stop a pump.” |
| 2:35–2:52 | Show advisory language/evidence; click **Later** or **Yes, plan it**, then point to the audit log. | “The advisory uses the configured mode. Owner approval records a decision only; it does not dispatch work or operate the pump.” |
| 2:52–3:00 | Leave the disclosure and dashboard visible. | “No real-data scoring or field validation is complete. An unmodified simulated unit can also alert around day 41.” |

## Presenter checks

- The API stream's exact seed and day-19 outcome are documented in
  [DEMO_SCRIPT.md](./DEMO_SCRIPT.md); the stream is optional and separate from
  the manual dashboard.
- Keep the exact no-live-sensors statement visible. Say the mode actually
  shown; do not claim Template if the header says Lyzr or Unavailable.
- The unmodified simulated unit's day-41 alert is a limitation of the
  synthetic API demo, not a claim about a real pump.
- The dashboard's scenario values, part labels, and source summaries are
  illustrative reference information, not verified diagnoses.
- The browser simulation uses the displayed 20-second duration at 1.0×;
  selected speed changes the playback rate. It does not alter API simulation
  time or Phase 2 evaluation data.
