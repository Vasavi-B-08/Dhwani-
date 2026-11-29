# Dhwani Phase 1 — Simulator

## What this phase builds

This phase creates a reproducible **synthetic** fleet of bearing vibration
signals and two plots. The fleet contains healthy, ageing, and fault cohorts.
The ageing cohort gradually changes over the simulated run. The fault cohort
develops an outer-race fault starting on day 35 and reaches its simulated
failure condition on day 60. Healthy machines provide a comparison group.
These are illustrative signals, not measurements from real machines.

The simulator currently summarizes vibration with RMS to make the fleet trends
easy to inspect. RMS is a plot summary here, not a diagnosis or a claim that the
machine's true health is known. Later phases will extract additional features
and evaluate an alerting rule.

## Architecture

```text
Fixed random seed
       |
       v
simulator/generate.py -- synthetic signals and daily RMS
       |                                  |
       v                                  v
fleet_waterfall.png              machine_20_health.png
       ^
       |
tests/test_simulator.py -- reproducibility and event checks
```

## Files and why they exist

- `simulator/__init__.py`: marks the simulator as an importable Python package.
- `simulator/generate.py`: contains the seeded signal generator, the two plot
  functions, and the command-line entry point. Running it writes plots under
  `simulator/outputs/`.
- `tests/test_simulator.py`: checks that the generated fleet is repeatable,
  fault vibration increases by the simulated failure day, and invalid machine
  selections produce a clear error.
- `requirements.txt`: lists NumPy for signal generation and calculations,
  Matplotlib for plots, and pytest for tests.

## Run and verify

From the repository root, install the listed packages if needed, then run:

```powershell
python -m simulator.generate
python -m pytest -q
```

The first command reports the generated fleet size and saves both plots. They
are labeled `SYNTHETIC DATA`. The second command runs the simulator tests.

## Glossary

- **Amplitude**: how large a vibration is.
- **Bearing**: a machine part that supports a rotating shaft.
- **Cohort**: a group of machines following the same simulated condition.
- **Deterministic / reproducible**: using the same fixed seed produces the same
  simulated signals each time.
- **Failure day**: the day the simulation marks a faulted machine as failed; it
  is not a real-world prediction.
- **Harmonic**: a repeating vibration component at a multiple of another
  vibration frequency.
- **Healthy**: a simulated comparison condition with no added ageing or fault.
- **Noise**: small random variation added to make signals less idealized.
- **Outer-race fault**: simulated damage on the stationary outer ring of a
  bearing.
- **RMS (root mean square)**: one number summarizing the overall size of a
  signal; larger RMS means stronger vibration in this simulation.
- **Sample**: one measured or simulated value in a signal.
- **Seed**: a starting value for the random-number generator that makes random
  data repeatable.
- **Signal**: a sequence of values representing vibration over time.
- **Synthetic data**: computer-generated data that is not collected from a
  physical machine.
- **Vibration**: repeated movement around a resting position.
- **Waterfall plot**: a plot that stacks one trend per machine so fleet changes
  can be compared over time.
