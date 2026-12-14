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
| 0:00–0:20 | Show **Centrifugal pump set**, all seven part cards, and the persistent header. | “This is Dhwani’s single centrifugal-pump-set dashboard. These are manual or simulated inputs; no live sensors are connected.” |
| 0:20–0:40 | In **Current operating values**, show the group selector and baseline, then select **Bearing wear**. | “The displayed scenario values are illustrative, not readings. The rules compare them with the baseline I saved; they suggest possibilities, not confirmed failures.” |
| 0:40–1:00 | Point to the Bearings and Shaft and coupling cards; call out the vibration zone and the adjustable baseline margin. | “The vibration zone is a reference example, not a universal pump limit. Other signals are judged against the user’s own baseline, except current can also be compared with the entered nameplate rating.” |
| 1:00–1:20 | Open **Sources and reference information** and point to the source links and caveats. | “This is a secondary summary that must be checked against the originals. It is not field-verified, and no technician interview has been done.” |
| 1:20–1:40 | Return to **Pump dashboard**. In the Bearings card, show **Model evidence (simulated, bearings only)** and the chart if available. | “This separate score comes from the unchanged synthetic bearing model. It does not use these manual values, and it cannot prove which part has failed.” |
| 1:40–2:00 | Expand **Simulated time (advanced)**. Show the day, mode, and controls. If API is reachable, click **Reset simulated time**, then **Inject synthetic bearing change**. | “This advanced section operates only the existing synthetic API stream. The app does not control or stop a pump.” |
| 2:00–2:20 | Click **Step 5 days** three times, then **Step one day** four times; point to Bearings after the stored alert appears. | “With seed 2026 and this injection, the synthetic stream alerts on day 19 after the baseline period. That is not a real breakdown prediction or field lead time.” |
| 2:20–2:40 | Scroll to **Advisory and owner records**. Show the language buttons, evidence, and advisory. | “The advisory is a template unless Lyzr credentials are configured. Its evidence is weak and limited to a bearing-like change.” |
| 2:40–2:52 | Click **Yes, plan it**, then point to **Plan recorded** and the audit log. | “This records the owner’s approval and audit event only. It does not dispatch a mechanic or operate the pump.” |
| 2:52–3:00 | Leave the dashboard and disclosure visible. | “No real-data scoring or field validation is complete. An unmodified simulated unit can also alert around day 41.” |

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
