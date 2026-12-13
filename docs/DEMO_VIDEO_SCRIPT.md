# Dhwani submission video — timed three-minute script

## Before recording (not part of the three minutes)

Start the API and app using the commands in the root [README](../README.md).
Open `http://127.0.0.1:5173`, confirm the header says **Mode: template**, and
use a wide enough browser window to show the app clearly. The local demo uses
seed 2026. Start the recording on the pump overview; the app defaults to
Pump 01, with other simulated units behind the demo toggle.

The API retains internal IDs such as `Machine 01`, displayed as Pump 01. No
demo schedule needs to be entered. Keep the synthetic data label visible in
the recording.

## Recording timeline (exactly 3:00)

| Time | Screen action / click | Spoken line |
|---|---|---|
| 0:00–0:20 | Show the Pump 01 overview and its **Demo data** / **Mode: template** header. | “This is Dhwani, a pump-health prototype. This is synthetic vibration data, not a live pump. There has been no real-data validation or pump field interview.” |
| 0:20–0:35 | Point out the chosen target: a single-phase motor-driven centrifugal pump set. | “We chose one single-phase motor-driven centrifugal pump set. The failure-mode table is a literature-based starting point and still needs review by a pump technician.” |
| 0:35–0:50 | Click **Reset** in Demo controls. Wait for the day indicator to show day 0 and Pump 01 to show learning. | “Reset returns the simulation to its initial day. During the first 14 days the app shows that it is learning Pump 01's own normal instead of inventing a health score.” |
| 0:50–1:05 | In **Inject fault on a simulated pump**, select **Pump 01**, then click **Inject fault**. | “I am injecting a synthetic sensor change into Pump 01. The change starts after the baseline period; it does not operate or stop any real equipment.” |
| 1:05–1:35 | Click **Step 5 days** three times. Wait for the day display to reach day 15. | “Each step processes a day of simulated vibration windows. The scorer sees the vibration features, not the hidden fault label. The first score is allowed after the 14-day baseline.” |
| 1:35–1:50 | Click **Step one day** four times, reaching day 19. | “Dhwani requires two consecutive scores above its alert line. In this fixed seed and fault injection, Pump 01 alerts on day 19.” |
| 1:50–2:10 | Click the **Pump 01** alert card. Show its health chart, alert marker, and dashed 1.0 line. | “This is the stored health history and alert marker. The score is a synthetic anomaly score, not a probability or confirmed diagnosis.” |
| 2:10–2:30 | Scroll through the **Parts** panel, then to the advisory. Point out the monitored bearing score, planned/not-monitored parts, “Weak evidence,” and the mode. Optionally click **ಕನ್ನಡ** and return to **English**. | “Only bearing-like vibration change is scored, on synthetic data. The other parts are planned, not monitored. This template's evidence is explicitly weak: the scorer detects a change from learned normal; it cannot prove the failed part.” |
| 2:30–2:45 | Click **Yes, plan it** and wait for **Plan recorded**. | “This button records an owner-approved plan in SQLite. It does not call a mechanic or control the pump. The shown schedule is demo schedule data, not a real booking.” |
| 2:45–3:00 | End on the advisory and persistent demo label. | “All sensor data is synthetic. NASA IMS Set 2 was too short for our 14-day protocol, so no real-data scoring was completed. If the run continues, the unmodified simulated unit Pump 10 also alerts around day 41; it is hidden unless the demo-units toggle is enabled, and that nuisance alert is disclosed.” |

## Presenter checks

- The exact demo outcome is documented in [DEMO_SCRIPT.md](./DEMO_SCRIPT.md):
  Pump 01 alerts on day 19 after its input is changed; an unmodified
  simulated unit Pump 10 also alerts around day 41 if the run continues.
- Keep **Demo data** and **Mode: template** visible in the capture. If Lyzr
  credentials are configured, the mode may instead show Lyzr; this script's
  spoken line must then say the observed mode, not claim template output.
- Do not describe a proposed idle window as a maintenance recommendation. It
  is absent unless a user has explicitly entered demo schedule data.
- The FMEA and all fault labels are hypotheses, not field-verified diagnoses.
