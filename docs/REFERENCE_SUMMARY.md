# Secondary summary of pump references

> **This is a secondary summary that must be checked against the originals.**
> It is reference information, not field-verified. It is not a pump-specific
> engineering review, a confirmed diagnosis, or a substitute for manufacturer
> limits and technician review. The dashboard has no live sensors; all
> operating values are manual / simulated input.

This note organizes the user-provided summary of five public references for a
single centrifugal pump set. It does not claim that every statement below has
been independently checked against the full source text.

## Summary by source

### PSG Dover — Centrifugal Pump Troubleshooting Guide

The supplied summary describes common troubleshooting symptoms and possible
causes: no start, no delivery, low flow or discharge pressure, excessive
noise or vibration, leakage, and overheating. It links cavitation with
crackling or gravel-like sound, increased vibration, reduced flow, and
possible impeller surface damage. Suction conditions, restrictions, liquid
supply, and operating conditions are listed as checks.

Source: [PSG Dover — Centrifugal Pump Troubleshooting Guide](https://www.psgdover.com/blackmer/news/article/2022/05/04/centrifugal-pump-troubleshooting-guide)

### Emerson — Pumps

For cavitation monitoring, this summary attributes **vibration and pressure**
to the Emerson reference. Temperature, flow, leakage, and motor current are
shown on the dashboard as **general condition-monitoring practice**, not as
an Emerson-only table or claim.

Source: [Emerson — Pumps](https://www.emerson.com/en-us/industries/automation/chemical/pumps)

### Pumps & Systems — Pump Troubleshooting: Problems and Failures

The supplied summary emphasizes investigating root causes rather than
replacing only the visibly damaged part. It describes failures as either
sudden (for example, abrupt blockage or incorrect operation) or gradual
(wear and deterioration), and lists temperature, pressure, flow, vibration,
and power consumption as useful measurements.

Source: [Pumps & Systems — Pump Troubleshooting: Problems and Failures](https://www.pumpsandsystems.com/pump-troubleshooting-problems-and-failures)

### McKee et al. (2011) — A Review of Major Centrifugal Pump Failure Modes

This note uses only the paper's failure categories as provided in the
secondary summary: **hydraulic, mechanical, and other failures**. No number
of failure problems is claimed. The supplied notes mention examples within
those categories, including cavitation and pressure/flow effects, bearing and
seal issues, lubrication, vibration, erosion/corrosion, and power use; check
the paper before attributing any detailed example to it.

Source: [McKee et al. (2011), Curtin University](https://espace.curtin.edu.au/bitstream/handle/20.500.11937/28560/159989_38214_icoms%20-%20paper%2032%20-%20k%20mckee.pdf?sequence=2)

### Fabrico — ISO 20816 Vibration Severity Zones

The supplied summary gives rigid-support RMS-velocity zone boundaries in
mm/s:

| Group | A/B | B/C | C/D |
|---|---:|---:|---:|
| Group 1 | 2.3 | 4.5 | 7.1 |
| Group 2 | 1.4 | 2.8 | 4.5 |

These are reference examples, not universal pump limits. The supplied notes
state that ISO 20816-3 covers machines of 15 kW and above and that smaller
pumps should use the manufacturer's limits. The supplied notes also describe
a baseline-change heuristic: a vibration step change above 25% of the Zone
B/C boundary is significant. Verify the article and applicable standard
before operational use.

Source: [Fabrico — ISO 20816 Vibration Severity Zones](https://www.fabrico.io/blog/iso-20816-vibration-severity-zones/)

## Combined diagnostic framing

The dashboard combines manual inputs only to show possibilities:

- High vibration plus high temperature can suggest a mechanical problem.
- Low suction pressure plus rising vibration can suggest cavitation.
- Increased leakage can suggest seal deterioration.
- Low flow plus pressure change can suggest blockage or impeller damage.
- A current drop plus temperature rise can suggest dry running.
- Current above the user's entered nameplate current can suggest motor or
  electrical overload.

These are **diagnostic possibilities, not definitive fault identification**.
The manual rule engine is not an empirically validated model. The only model
score remains the existing simulated bearing-only ML output, shown separately
inside the Bearings card. None of the manual entries are sent to the API or
used to alter that score, its thresholds, or Phase 2 results.
