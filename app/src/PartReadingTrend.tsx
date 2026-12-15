import type { PartAssessment, PumpBaseline, PumpPartId, PumpReadings } from "./pumpRules";
import { SIMULATION_DURATION_MS, type PartStatusEvent, type SimulationSample } from "./simulation";

type TrendKey =
  | "vibrationRms"
  | "bearingTemperature"
  | "motorCurrent"
  | "suctionPressure"
  | "dischargePressure"
  | "flowRate"
  | "leakage";

interface TrendSignal {
  key: TrendKey;
  label: string;
  unit: string;
}

export interface PartTrendSeries extends TrendSignal {
  baseline: number;
  current: number;
  values: number[];
  ratedCurrent?: number;
}

const PART_SIGNALS: Record<PumpPartId, TrendSignal[]> = {
  bearings: [
    { key: "vibrationRms", label: "Vibration", unit: "mm/s RMS" },
    { key: "bearingTemperature", label: "Bearing temp", unit: "°C" },
  ],
  "shaft-coupling": [
    { key: "vibrationRms", label: "Vibration", unit: "mm/s RMS" },
  ],
  impeller: [
    { key: "flowRate", label: "Flow rate", unit: "flow units" },
    { key: "dischargePressure", label: "Discharge pressure", unit: "bar" },
  ],
  "mechanical-seal": [
    { key: "leakage", label: "Leakage", unit: "level" },
    { key: "bearingTemperature", label: "Bearing temp", unit: "°C" },
  ],
  "motor-electrical": [
    { key: "motorCurrent", label: "Motor current", unit: "A" },
  ],
  "suction-cavitation": [
    { key: "suctionPressure", label: "Suction pressure", unit: "bar" },
    { key: "vibrationRms", label: "Vibration", unit: "mm/s RMS" },
  ],
  "dry-running": [
    { key: "motorCurrent", label: "Motor current", unit: "A" },
    { key: "bearingTemperature", label: "Bearing temp", unit: "°C" },
  ],
};

const LEAKAGE_VALUES: Record<PumpReadings["leakage"], number> = {
  None: 0,
  Minor: 1,
  Heavy: 2,
};

const LEAKAGE_LABELS = ["None", "Minor", "Heavy"];

function valueFor(readings: PumpReadings | PumpBaseline, key: TrendKey): number {
  return key === "leakage" ? LEAKAGE_VALUES[readings.leakage] : readings[key];
}

export function buildPartTrendSeries(
  partId: PumpPartId,
  samples: SimulationSample[],
  baseline: PumpBaseline,
  currentReadings: PumpReadings,
): PartTrendSeries[] {
  return PART_SIGNALS[partId].map((signal) => ({
    ...signal,
    baseline: valueFor(baseline, signal.key),
    current: valueFor(currentReadings, signal.key),
    values:
      samples.length > 0
        ? samples.map((sample) => valueFor(sample.readings, signal.key))
        : [valueFor(currentReadings, signal.key)],
    ...(partId === "motor-electrical"
      ? { ratedCurrent: currentReadings.ratedCurrent }
      : {}),
  }));
}

function formatValue(value: number, key: TrendKey): string {
  if (key === "leakage") return LEAKAGE_LABELS[value] ?? "Unknown";
  return value.toFixed(1);
}

function buildPath(
  key: TrendKey,
  values: number[],
  min: number,
  max: number,
  yTop: number,
  rowHeight: number,
  sampleTimes: number[],
): string {
  const padding = Math.max((max - min) * 0.15, 0.5);
  const low = min - padding;
  const span = max - min + padding * 2;
  const plotLeft = 100;
  const plotWidth = 210;
  const points = values.map((value, index) => {
    const time = sampleTimes[index] ?? 0;
    const x =
      values.length === 1
        ? plotLeft + plotWidth
        : plotLeft + (time / SIMULATION_DURATION_MS) * plotWidth;
    const y = yTop + (1 - (value - low) / span) * (rowHeight - 14) + 4;
    return { x, y };
  });
  if (points.length === 1) {
    return `M${plotLeft},${points[0].y.toFixed(1)} L${plotLeft + plotWidth},${points[0].y.toFixed(1)}`;
  }
  return points
    .map((point, index) => {
      if (index === 0) return `M${point.x.toFixed(1)},${point.y.toFixed(1)}`;
      if (key === "leakage") {
        return `H${point.x.toFixed(1)} V${point.y.toFixed(1)}`;
      }
      return `L${point.x.toFixed(1)},${point.y.toFixed(1)}`;
    })
    .join(" ");
}

function timeForStatus(
  partId: PumpPartId,
  events: PartStatusEvent[],
  assessment: PartAssessment,
  samples: SimulationSample[],
): number | null {
  const event = events.find(
    (item) => item.partId === partId && item.status !== "OK",
  );
  if (event) return event.elapsedMs;
  if (assessment.status === "OK") return null;
  return samples[samples.length - 1]?.elapsedMs ?? 0;
}

export function PartReadingTrend({
  assessment,
  readings,
  baseline,
  samples,
  timeline,
}: {
  assessment: PartAssessment;
  readings: PumpReadings;
  baseline: PumpBaseline;
  samples: SimulationSample[];
  timeline: PartStatusEvent[];
}) {
  const series = buildPartTrendSeries(
    assessment.id,
    samples,
    baseline,
    readings,
  );
  const statusTime = timeForStatus(
    assessment.id,
    timeline,
    assessment,
    samples,
  );
  const plotLeft = 100;
  const plotWidth = 210;
  const rowHeight = 42;
  const height = series.length * rowHeight + 20;
  const sampleTimes = samples.map((sample) => sample.elapsedMs);
  const statusX =
    statusTime === null
      ? null
      : samples.length > 1
        ? plotLeft + (statusTime / SIMULATION_DURATION_MS) * plotWidth
        : plotLeft + plotWidth;
  const statusColor =
    assessment.status === "Fault"
      ? "var(--red)"
      : assessment.status === "Watch"
        ? "var(--amber)"
        : "var(--teal)";

  const description = series
    .map(
      (item) =>
        `${item.label} ${formatValue(item.current, item.key)} ${item.unit}; baseline ${formatValue(item.baseline, item.key)} ${item.unit}`,
    )
    .join(". ");
  const statusDescription =
    statusTime === null
      ? ""
      : ` Status changed to ${assessment.status} at ${(statusTime / 1000).toFixed(1)} simulated seconds.`;

  return (
    <figure className="part-reading-trend">
      <figcaption>Reading trend (simulated, rule-based)</figcaption>
      <div
        className="part-reading-chart-wrap"
        role="img"
        aria-label={`${assessment.name} reading trend. ${description}.${statusDescription}`}
      >
        <svg
          className="part-reading-chart"
          viewBox={`0 0 320 ${height}`}
          aria-hidden="true"
        >
          {series.map((item, index) => {
            const yTop = index * rowHeight + 3;
            const values = [
              ...item.values,
              item.baseline,
              ...(item.ratedCurrent === undefined ? [] : [item.ratedCurrent]),
            ];
            const min = Math.min(...values);
            const max = Math.max(...values);
            const padding = Math.max((max - min) * 0.15, 0.5);
            const low = min - padding;
            const span = max - min + padding * 2;
            const yFor = (value: number) =>
              yTop + (1 - (value - low) / span) * (rowHeight - 14) + 4;
            const path = buildPath(
              item.key,
              item.values,
              min,
              max,
              yTop,
              rowHeight,
              sampleTimes,
            );
            const latestX =
              item.values.length === 1
                ? plotLeft + plotWidth
                : plotLeft +
                  ((sampleTimes[sampleTimes.length - 1] ?? 0) /
                    SIMULATION_DURATION_MS) *
                    plotWidth;
            const latestY = yFor(item.current);

            return (
              <g key={item.key}>
                <text x="0" y={yTop + 12} className="part-reading-label">
                  {item.label}
                </text>
                <text x="0" y={yTop + 25} className="part-reading-value">
                  {formatValue(item.current, item.key)} {item.unit}
                </text>
                {statusX !== null && (
                  <rect
                    x={statusX}
                    y={yTop}
                    width={Math.max(0, plotLeft + plotWidth - statusX)}
                    height={rowHeight - 9}
                    fill={statusColor}
                    opacity="0.08"
                  />
                )}
                <line
                  x1={plotLeft}
                  y1={yFor(item.baseline)}
                  x2={plotLeft + plotWidth}
                  y2={yFor(item.baseline)}
                  className="part-reading-baseline"
                />
                {item.ratedCurrent !== undefined && (
                  <line
                    x1={plotLeft}
                    y1={yFor(item.ratedCurrent)}
                    x2={plotLeft + plotWidth}
                    y2={yFor(item.ratedCurrent)}
                    className="part-reading-rated"
                  />
                )}
                <path d={path} className="part-reading-path" />
                <circle
                  cx={latestX}
                  cy={latestY}
                  r="2.8"
                  className="part-reading-point"
                />
                {statusX !== null && (
                  <line
                    x1={statusX}
                    y1={yTop}
                    x2={statusX}
                    y2={yTop + rowHeight - 9}
                    stroke={statusColor}
                    className="part-reading-status-marker"
                  />
                )}
              </g>
            );
          })}
          <text x={plotLeft} y={height - 2} className="part-reading-axis">
            History
          </text>
          <text
            x={plotLeft + plotWidth}
            y={height - 2}
            textAnchor="end"
            className="part-reading-axis"
          >
            Now
          </text>
        </svg>
      </div>
      <div className="part-reading-legend" aria-hidden="true">
        <span><i className="legend-baseline" />Saved baseline</span>
        <span><i className="legend-current" />Current reading</span>
        {assessment.id === "motor-electrical" && (
          <span><i className="legend-rated" />Rated current</span>
        )}
        {statusTime !== null && (
          <span>
            <i className={`legend-status ${assessment.status.toLowerCase()}`} />
            {assessment.status} point
          </span>
        )}
      </div>
    </figure>
  );
}
