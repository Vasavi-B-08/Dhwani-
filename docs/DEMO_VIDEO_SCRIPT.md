# Dhwani submission video — timed three-minute script

## Before recording (not part of the three minutes)

Start the API and app using the commands in the root [README](../README.md).
Open `http://127.0.0.1:5173`, confirm the header says **Mode: template**, and
use a wide enough browser window to show the app clearly. The local demo uses
seed 2026. Start the recording on the fleet screen.

The visible app names are Pump 01, etc.; the API retains its internal IDs
(`Machine 01`, etc.). No demo schedule needs to be entered. Keep the synthetic
data label visible in the recording.

## Recording timeline (exactly 3:00)

| Time | Screen action / click | Spoken line |
|---|---|---|
| 0:00–0:20 | Show the fleet page and its **Demo data** / **Mode: template** header. | “This is Dhwani, a pump-health prototype. This is synthetic vibration data, not a live pump. There has been no real-data validation or pump field interview.” |
| 0:20–0:35 | Point out the chosen target: a single-phase motor-driven centrifugal pump set. | “We chose one single-phase motor-driven centrifugal pump set. The failure-mode table is a literature-based starting point and still needs review by a pump technician.” |
| 0:35–0:50 | Click **Reset** in Demo controls. Wait for the day indicator to show day 0 and the cards to show learning. | “Reset returns the simulation to its initial day. During the first 14 days the app shows that it is learning each pump's own normal instead of inventing a health score.” |
| 0:50–1:05 | In **Inject fault on a chosen machine**, select **Pump 01**, then click **Inject fault**. | “I am injecting a synthetic sensor change into Pump 01. The change starts after the baseline period; it does not operate or stop any real equipment.” |
| 1:05–1:35 | Click **Step 5 days** three times. Wait for the day display to reach day 15. | “Each step processes a day of simulated vibration windows. The scorer sees the vibration features, not the hidden fault label. The first score is allowed after the 14-day baseline.” |
| 1:35–1:50 | Click **Step one day** four times, reaching day 19. | “Dhwani requires two consecutive scores above its alert line. In this fixed seed and fault injection, Pump 01 alerts on day 19.” |
| 1:50–2:10 | Click the **Pump 01** alert card. Show its health chart, alert marker, and dashed 1.0 line. | “This is the stored health history and alert marker. The score is a synthetic anomaly score, not a probability or confirmed diagnosis.” |
| 2:10–2:30 | Scroll to the advisory. Point out “Weak evidence,” the BPFO feature, and the mode. Optionally click **ಕನ್ನಡ** and return to **English**. | “The message comes from the fixed local template. The evidence is explicitly weak: the scorer detects a change from its learned normal; it cannot prove the failed part.” |
| 2:30–2:45 | Click **Yes, plan it** and wait for **Plan recorded**. | “This button records an owner-approved plan in SQLite. It does not call a mechanic or control the pump. The shown schedule is demo schedule data, not a real booking.” |
| 2:45–3:00 | End on the advisory and persistent demo label. | “All sensor data is synthetic. NASA IMS Set 2 was too short for our 14-day protocol, so no real-data scoring was completed. If the run continues, an unmodified pump also alerts around day 41; that nuisance alert is disclosed in our demo notes.” |

## Presenter checks

- The exact demo outcome is documented in [DEMO_SCRIPT.md](./DEMO_SCRIPT.md):
  Pump 01 alerts on day 19 after its input is changed; an unmodified Pump 10
  also alerts around day 41 if the run continues.
- Keep **Demo data** and **Mode: template** visible in the capture. If Lyzr
  credentials are configured, the mode may instead show Lyzr; this script's
  spoken line must then say the observed mode, not claim template output.
- Do not describe a proposed idle window as a maintenance recommendation. It
  is absent unless a user has explicitly entered demo schedule data.
- The FMEA and all fault labels are hypotheses, not field-verified diagnoses.
