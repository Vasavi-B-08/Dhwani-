# Dhwani centrifugal-pump-set FMEA

**Reference information, not field-verified.** This is a secondary summary of
five public sources and is a discussion aid, not a diagnosis or engineering
approval. Check the original sources and verify the table with a pump
technician before use. No owner or technician interview has been done.

The table describes one single-phase motor-driven centrifugal pump set. Its
symptoms are possibilities; manual inputs do not prove a component has
failed. Temperature, flow, leakage, and motor current are included as
**general condition-monitoring practice**, not attributed to Emerson alone.
The Emerson reference is specifically cited for vibration and pressure as
cavitation signals.

| Part | Failure mode | Possible cause | What may change: vibration / sound / motor current / temperature / pressure / flow / leakage | Candidate sensor or manual input | Possible feature or comparison | How to investigate / confirm | Supporting source |
|---|---|---|---|---|---|---|---|
| Bearings | Wear, lubrication loss, contamination, or race damage | Lubricant condition, contamination, excessive load, poor fit, or fatigue | Vibration or noise may change; temperature may rise; current and flow/pressure may change with load or friction | Housing accelerometer, microphone, temperature and motor-current sensors; manual readings in this prototype | Vibration RMS and change from the pump's baseline; compare temperature, current, and noise with the saved baseline | Inspect lubricant and bearing condition after isolation; check installation and operating causes. A score or symptom alone cannot confirm bearing failure. | PSG troubleshooting guide; McKee et al. categories; general condition-monitoring practice |
| Shaft and coupling | Imbalance, misalignment, looseness | Deposits, material loss, bent shaft, installation error, soft foot, foundation movement, worn coupling, or loosened fasteners | Vibration may rise or change direction; sound may hum or knock; current or temperature may rise; pressure may fluctuate | Radial/axial accelerometers, microphone, current and temperature sensors; manual readings in this prototype | Vibration RMS and trend; compare temperature/current/noise to the saved baseline | After safe isolation, inspect coupling and fasteners and have a technician check alignment, runout, soft foot, and balance. | PSG troubleshooting guide; Pumps & Systems root-cause discussion; McKee et al. categories |
| Impeller | Erosion, damage, blockage, looseness, or rubbing | Debris, abrasive/corrosive fluid, hydraulic damage, foreign object, or damaged attachment | Vibration and sound may change; flow or pressure may fall or fluctuate; current may change with hydraulic load; temperature may rise with rubbing | Pump accelerometer, microphone, pressure and flow sensors; manual readings in this prototype | Compare flow, suction/discharge pressure, vibration, and sound with baseline | Isolate and inspect impeller and casing for blockage, erosion, cracks, rubbing, and attachment damage; verify hydraulic performance with a technician. | PSG troubleshooting guide; McKee et al. hydraulic/mechanical categories; general condition-monitoring practice |
| Mechanical seal | Leakage, face wear, or seal damage | Dry contact, contamination, poor installation, shaft motion, incompatible material, or operating conditions | Leakage may rise; sound, vibration, temperature, pressure, or current may change depending on the cause | Leak observation, seal-area sensor, temperature and pressure sensors; manual leakage choice in this prototype | Compare leakage state and other readings with the saved baseline | Check the leak source and seal installation after isolation. Check the root cause, not just the part: alignment, vibration, operating conditions, and installation can contribute. | Pumps & Systems root-cause discussion; McKee et al. mechanical category; general condition-monitoring practice |
| Motor (electrical) | Electrical supply, connection, capacitor, winding, or overload issue | Supply or connection problem, insulation degradation, capacitor deterioration, or excessive load | Motor current or power may change; sound, vibration, and temperature may change; pump pressure/flow may change if output is affected | Qualified electrical current/voltage measurement, motor temperature sensor; manual nameplate and current entries in this prototype | Compare current with the entered nameplate rated current; compare other signals to saved baseline | Qualified personnel check supply, connections, capacitor, insulation, winding, and load using appropriate electrical procedures. | McKee et al. other-failure category; general condition-monitoring practice |
| Suction and cavitation | Inadequate suction, vapor-bubble formation/collapse, unstable hydraulic operation | Suction restriction, insufficient suction pressure, air ingress, fluid condition, or unsuitable operating point | Vibration and pressure may change; noise may become crackling/gravel-like; flow may fall or fluctuate; current and temperature may also change | Suction/discharge pressure sensors, flow sensor, accelerometer and microphone; manual readings in this prototype | Compare suction pressure and vibration with the saved baseline; consider pressure/flow together | Check suction supply, restrictions, air ingress, liquid availability, and operating conditions; confirm with pressure, vibration, and inspection by a technician. | Emerson pumps reference for vibration and pressure in cavitation monitoring; PSG troubleshooting guide; McKee et al. hydraulic category |
| Dry running | Loss of prime or inadequate liquid while operating | Empty source, failed prime, suction leak, blocked inlet, or insufficient liquid supply | Flow and pressure may fall; motor current may drop or fluctuate; temperature, vibration, and sound may change | Flow/liquid-presence and pressure sensors, current and temperature sensors; manual readings in this prototype | Compare current, temperature, flow, pressure, vibration, and sound with baseline | Check liquid availability, prime, suction path, and flow. Verify independent protective measures with a technician; this dashboard is not a safety control. | PSG troubleshooting guide; general condition-monitoring practice |

## What the prototype covers today

The preserved Phase 2 ML score covers only an outer-race-bearing-like
vibration change in synthetic data. The manual dashboard accepts typed or
slider-based inputs and evaluates the transparent rules described on screen;
those entries are not sensor measurements. The other component diagnoses
remain reference-based possibilities, not validated detection.

## Safety and next steps

- Isolate power and relieve pressure before any inspection.
- Verify this secondary summary against the linked originals and with a pump
  technician.
- Test sensing and diagnostic ideas on real recordings before making
  component-specific claims.
- No app action controls or stops a pump.
