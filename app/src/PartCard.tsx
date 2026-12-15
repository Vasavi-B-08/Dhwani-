import { useEffect, useState } from "react";
import type { HealthPoint, Machine } from "./types";
import type { PartAssessment, PumpBaseline, PumpReadings } from "./pumpRules";
import { hasModelScore, mapChartData } from "./viewModels";
import { PART_PRESENTATION, shouldPulseFault } from "./partPresentation";
import { PartIllustration } from "./PartIllustration";
import { PartReadingTrend } from "./PartReadingTrend";
import { REFERENCE_SOURCES } from "./referenceSources";
import type { PartStatusEvent, SimulationSample } from "./simulation";

const SOURCE_BY_ID = new Map(REFERENCE_SOURCES.map((source) => [source.id, source]));

export function PartCard({
  assessment,
  readings,
  baseline,
  readingSamples,
  timeline,
  machine,
  history,
  alertLine,
  mode,
  online,
  prefersReducedMotion,
}: {
  assessment: PartAssessment;
  readings: PumpReadings;
  baseline: PumpBaseline;
  readingSamples: SimulationSample[];
  timeline: PartStatusEvent[];
  machine: Machine | null;
  history: HealthPoint[];
  alertLine: number | null;
  mode: string;
  online: boolean;
  prefersReducedMotion: boolean;
}) {
  const [expanded, setExpanded] = useState(assessment.status === "Fault");

  useEffect(() => {
    if (assessment.status === "Fault") setExpanded(true);
  }, [assessment.status]);

  const presentation = PART_PRESENTATION[assessment.id];
  const pulse = shouldPulseFault(assessment.status, prefersReducedMotion);
  const displayMode = mode.replace(/^Mode:\s*/, "");

  return (
    <article
      className={[
        "part-card",
        `part-status-${assessment.status.toLowerCase()}`,
        pulse ? "fault-pulse" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <details
        id={`part-${assessment.id}`}
        className="part-card-details"
        open={expanded}
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary className="part-card-summary">
          <PartIllustration partId={assessment.id} />
          <span className="part-card-copy">
            <span className="part-title-row">
              <span className="part-card-name">{presentation.label}</span>
              <span
                className={`status-tag ${assessment.status.toLowerCase()}`}
                aria-label={`Status: ${assessment.status}`}
              >
                <i aria-hidden="true" />
                {assessment.status}
              </span>
            </span>
            <span className="part-description">
              {presentation.description}
            </span>
          </span>
        </summary>
        <div className="part-card-details-content">
          {assessment.findings.length === 0 ? (
            <p className="part-ok-copy">
              No rule triggered for these manual values against the saved
              baseline.
            </p>
          ) : (
            <>
              <p className="diagnostic-possibility">
                Diagnostic possibility, not confirmed.
              </p>
              <div className="finding-list">
                {assessment.findings.map((finding) => {
                  const source = SOURCE_BY_ID.get(finding.sourceId);
                  return (
                    <section className="finding" key={finding.ruleId}>
                      <dl>
                        <div>
                          <dt>Part</dt>
                          <dd>{presentation.label}</dd>
                        </div>
                        <div>
                          <dt>Likely fault</dt>
                          <dd>{finding.likelyFault}</dd>
                        </div>
                        <div>
                          <dt>Why</dt>
                          <dd>{finding.why}</dd>
                        </div>
                        <div>
                          <dt>Typical fix</dt>
                          <dd>{finding.typicalFix}</dd>
                        </div>
                        <div>
                          <dt>Supporting source</dt>
                          <dd>
                            {source ? (
                              <a
                                href={source.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {source.title}
                              </a>
                            ) : (
                              "Reference information"
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>Sudden vs gradual</dt>
                          <dd>
                            <span className="development-tag">
                              {finding.development}
                            </span>
                            <small>
                              Classification framing:{" "}
                              <a
                                href="https://www.pumpsandsystems.com/pump-troubleshooting-problems-and-failures"
                                target="_blank"
                                rel="noreferrer"
                              >
                                Pumps &amp; Systems
                              </a>
                            </small>
                          </dd>
                        </div>
                      </dl>
                      {assessment.id === "bearings" ||
                      assessment.id === "mechanical-seal" ? (
                        <p className="root-cause-note">
                          Check the root cause, not just the part (for example
                          misalignment, vibration, wrong operating conditions,
                          installation).
                        </p>
                      ) : null}
                      <p className="safety-note">
                        Isolate power and relieve pressure before any
                        inspection.
                      </p>
                    </section>
                  );
                })}
              </div>
            </>
          )}
          {assessment.id === "motor-electrical" && (
            <p className="nameplate-note">
              Entered pump nameplate power: {readings.pumpPowerKw.toFixed(2)} kW.
            </p>
          )}
        </div>
      </details>

      <PartReadingTrend
        assessment={assessment}
        readings={readings}
        baseline={baseline}
        samples={readingSamples}
        timeline={timeline}
      />

      {assessment.id === "bearings" && (
        <div className="model-evidence">
          <div className="model-evidence-heading">
            <h4>Model evidence (simulated, bearings only)</h4>
            <span>{displayMode}</span>
          </div>
          {!online ? (
            <p>Unavailable: API not reachable. No model measurement is shown.</p>
          ) : !machine ? (
            <p>Nothing recorded yet. No model evidence is available.</p>
          ) : (
            <>
              {!hasModelScore(machine) ? (
                <p>Learning this pump&apos;s normal; model score not available yet.</p>
              ) : (
                <p className="model-score">
                  Score: <strong>{machine.latest_score.toFixed(3)}</strong>
                  {machine.alerted ? (
                    <span className="model-alert">Alert recorded</span>
                  ) : null}
                </p>
              )}
              {history.length > 0 && (
                <div className="model-chart-caption">
                  Alert line from API: {alertLine?.toFixed(1) ?? "Unavailable"}
                </div>
              )}
              {history.length > 0 && <HealthChart history={history} />}
            </>
          )}
        </div>
      )}
    </article>
  );
}

function HealthChart({ history }: { history: HealthPoint[] }) {
  const data = mapChartData(history).filter((point) => point.score !== null);
  if (!data.length) return <p>No model history recorded.</p>;
  const width = 680;
  const height = 190;
  const left = 40;
  const right = 10;
  const top = 14;
  const bottom = 28;
  const line = data[0].alertLine;
  const maxDay = Math.max(...data.map((point) => point.day), 1);
  const maxScore = Math.max(line * 1.4, ...data.map((point) => point.score ?? 0));
  const x = (day: number) =>
    left + ((day - 1) / Math.max(maxDay - 1, 1)) * (width - left - right);
  const y = (score: number) =>
    top + (1 - score / maxScore) * (height - top - bottom);
  const path = data
    .map((point, index) => {
      const command = index === 0 ? "M" : "L";
      return `${command}${x(point.day).toFixed(1)},${y(point.score ?? 0).toFixed(1)}`;
    })
    .join(" ");
  return (
    <div
      className="chart-wrap"
      role="img"
      aria-label="Simulated bearing model score history"
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="health-chart">
        <line
          x1={left}
          y1={height - bottom}
          x2={width - right}
          y2={height - bottom}
          className="axis-line"
        />
        <line
          x1={left}
          y1={top}
          x2={left}
          y2={height - bottom}
          className="axis-line"
        />
        <line
          x1={left}
          y1={y(line)}
          x2={width - right}
          y2={y(line)}
          className="threshold-line"
        />
        <text x={left} y={height - 8} className="axis-text">
          Day 1
        </text>
        <text
          x={width - right}
          y={height - 8}
          className="axis-text"
          textAnchor="end"
        >
          Day {maxDay}
        </text>
        <path d={path} className="score-path" />
        {data
          .filter((point) => point.alert)
          .map((point) => (
            <circle
              key={`model-alert-${point.day}`}
              cx={x(point.day)}
              cy={y(point.score ?? 0)}
              r="4"
              className="alert-dot"
            />
          ))}
      </svg>
    </div>
  );
}
