# Dhwani Phase 1 — Synthetic bearing simulator

## What this phase builds

Phase 1 generates raw vibration windows for a seeded fleet of **synthetic**
machines. Each machine has a window for every simulated operating day. The
fleet has healthy, gradually ageing, and outer-race fault examples. These are
computer-generated signals, not measurements from real machines or a claim of
field performance.

The simulator distinguishes operating variation from damage:

- Healthy machines switch between light and heavy loads. The modes change both
  shaft speed and signal amplitude, so normal shifts can look different.
- Ageing machines gradually gain vibration at shaft rotation frequency. They
  have no simulated bearing impacts.
- Fault machines receive repeating impacts at BPFO, beginning on day 35 and
  growing to the simulated failure day, day 60.

The signal assumptions are intentionally visible in `simulator/generate.py`.
The simulated bearing has eight rolling elements, a ball-to-pitch-diameter
ratio of 0.25, and a zero-degree contact angle. That geometry makes BPFO three
times shaft speed. Light and heavy modes use shaft speeds of 18 Hz and 24 Hz.
The impact ring-down is centered at 700 Hz. These are chosen simulation
parameters, not measurements of a particular loom or bearing.

The seeded background sensor-noise pattern is low-pass and repeats for each
machine. That makes load changes, ageing, and injected impacts separately
inspectable. It is not intended to reproduce every source of real sensor noise.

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
- `simulator/generate.py`: defines the seeded fleet, load modes, bearing
  geometry, raw windows, common sensor-adapter interface, envelope analysis,
  and plot functions. Running it writes three plots under
  `simulator/outputs/`.
- `simulator/outputs/fleet_waterfall.png`: one daily RMS trace per machine.
- `simulator/outputs/machine_20_health.png`: one fault-cohort machine's RMS
  trend, with fault-start and simulated-failure markers.
- `simulator/outputs/machine_20_envelope_waterfall.png`: one faulted machine's
  envelope-spectrum magnitude by day. The overlay labels 1x, 2x, and 3x BPFO.
- `tests/test_simulator.py`: checks seeded raw windows, load-mode variation,
  gradual ageing, fault progression, BPFO energy separation, adapter output,
  and plot validation.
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

The generator prints the fleet size, simulated duration, fixed seed, and plot
paths. All three plots say `SYNTHETIC DATA`. The test suite checks that the
envelope energy near 1x, 2x, and 3x BPFO rises for fault machines after fault
onset, while healthy and ageing profiles remain at the numerical noise floor.

This phase does not train a model, issue alerts, calculate warning days, or
report false-alarm rates. Those are evaluation questions for Phase 2; no result
is inferred from these plots.

## Glossary

- **Ageing drift**: a slow change in a machine's baseline vibration, modeled
  here as a gradual increase at shaft rotation frequency without fault impacts.
- **Amplitude**: how large a vibration is.
- **Analytic signal / envelope**: a mathematical way to estimate how the
  strength of a vibration changes over time.
- **Bearing**: a machine part that supports a rotating shaft.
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
