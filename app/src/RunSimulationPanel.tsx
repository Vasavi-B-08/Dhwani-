import type { PumpReadings } from "./pumpRules";
import type { PartStatusEvent, Scenario, SimulationSample } from "./simulation";
import { SIMULATION_DURATION_MS, SIMULATION_SCENARIOS } from "./simulation";

type ChartKey =
  | "vibrationRms"
  | "bearingTemperature"
  | "motorCurrent"
  | "suctionPressure"
  | "flowRate"
  | "leakage";

const CHART_SIGNALS: Array<{
  key: ChartKey;
  label: string;
  unit: string;
}> = [
  { key: "vibrationRms", label: "Vibration", unit: "mm/s RMS" },
  { key: "bearingTemperature", label: "Bearing temp", unit: "°C" },
  { key: "motorCurrent", label: "Motor current", unit: "A" },
  { key: "suctionPressure", label: "Suction pressure", unit: "bar" },
  { key: "flowRate", label: "Flow rate", unit: "flow units" },
  { key: "leakage", label: "Leakage", unit: "state" },
];

function chartValue(readings: PumpReadings, key: ChartKey): number {
  if (key === "leakage") {
    return { None: 0, Minor: 1, Heavy: 2 }[readings.leakage];
  }
  return readings[key];
}

export function RunSimulationPanel({
  scenario,
  playing,
  speed,
  progress,
  samples,
  timeline,
  onScenario,
  onPlay,
  onPause,
  onReset,
  onSpeed,
}: {
  scenario: Scenario;
  playing: boolean;
  speed: number;
  progress: number;
  samples: SimulationSample[];
  timeline: PartStatusEvent[];
  onScenario: (scenario: Scenario) => void;
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onSpeed: (speed: number) => void;
}) {
  return (
    <section className="panel run-simulation" aria-labelledby="run-simulation-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">DETERMINISTIC FRONTEND DEMO</p>
          <h2 id="run-simulation-title">Run simulation</h2>
        </div>
        <span className="illustrative-tag">
          Simulated scenario values (illustrative), not measured
        </span>
      </div>
      <div className="simulation-controls">
        <label className="field-control simulation-scenario">
          <span>Scenario</span>
          <select
            value={scenario}
            onChange={(event) => onScenario(event.target.value as Scenario)}
          >
            <option value="">Choose a scenario</option>
            {SIMULATION_SCENARIOS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <div className="simulation-buttons" aria-label="Simulation controls">
          <button
            className="button-primary"
            disabled={!scenario || playing}
            onClick={onPlay}
          >
            Play
          </button>
          <button
            className="button-secondary"
            disabled={!playing}
            onClick={onPause}
          >
            Pause
          </button>
          <button className="button-quiet" onClick={onReset}>
            Reset
          </button>
        </div>
        <label className="field-control speed-control">
          <span>
            Speed <output>{speed.toFixed(1)}×</output>
          </span>
          <input
            aria-label="Simulation speed"
            type="range"
            min="0.5"
            max="2"
            step="0.5"
            value={speed}
            onChange={(event) => onSpeed(Number(event.target.value))}
          />
        </label>
      </div>
      <div className="simulation-progress">
        <progress value={progress} max="1" aria-label="Simulation progress" />
        <span>
          {(progress * SIMULATION_DURATION_MS / 1000).toFixed(1)} /{" "}
          {(SIMULATION_DURATION_MS / 1000).toFixed(0)} simulated seconds
        </span>
      </div>
      <div className="simulation-visuals">
        <div className="simulation-chart">
          <h3>Live reading trends</h3>
          <ReadingChart samples={samples} />
        </div>
        <div className="simulation-timeline">
          <h3>Part status timeline</h3>
          {timeline.length === 0 ? (
            <p className="empty-copy">No part status changes yet.</p>
          ) : (
            <ol>
              {timeline.map((event, index) => (
                <li key={`${event.partId}-${event.elapsedMs}-${index}`}>
                  <span className={`timeline-dot ${event.status.toLowerCase()}`} />
                  <span>
                    <strong>{event.partName}</strong> · {event.status}
                    <small>
                      {(event.elapsedMs / 1000).toFixed(1)} simulated seconds
                    </small>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}

function ReadingChart({ samples }: { samples: SimulationSample[] }) {
  const width = 480;
  const rowHeight = 32;
  const height = CHART_SIGNALS.length * rowHeight + 10;
  const left = 140;
  const right = 12;

  const signalPath = (key: ChartKey, row: number) => {
    const values = samples.map((sample) => chartValue(sample.readings, key));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const points = samples.map((sample, index) => ({
      x:
        left +
        (index / Math.max(samples.length - 1, 1)) * (width - left - right),
      y:
        row * rowHeight +
        8 +
        (1 - (chartValue(sample.readings, key) - min) / span) * 14,
    }));
    return points
      .map((point, index) => {
        if (index === 0) return `M${point.x.toFixed(1)},${point.y.toFixed(1)}`;
        const command = key === "leakage" ? "H" : "L";
        const horizontal = `${command}${point.x.toFixed(1)}`;
        return key === "leakage"
          ? `${horizontal} V${point.y.toFixed(1)}`
          : `${horizontal},${point.y.toFixed(1)}`;
      })
      .join(" ");
  };

  return (
    <>
      <svg
        className="reading-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Illustrative vibration, temperature, current, suction pressure, flow, and leakage trends"
      >
        {CHART_SIGNALS.map((signal, row) => (
          <g key={signal.key}>
            <text
              x="0"
              y={row * rowHeight + 17}
              className="reading-chart-label"
            >
              {signal.label}
            </text>
            <text
              x="0"
              y={row * rowHeight + 28}
              className="reading-chart-unit"
            >
              {signal.unit}
            </text>
            <line
              x1={left}
              y1={row * rowHeight + 24}
              x2={width - right}
              y2={row * rowHeight + 24}
              className="reading-chart-guide"
            />
            <path
              d={signalPath(signal.key, row)}
              className="reading-chart-line"
            />
          </g>
        ))}
      </svg>
      <p className="reading-chart-note">
        Leakage is categorical: None → Minor → Heavy.
      </p>
    </>
  );
}
