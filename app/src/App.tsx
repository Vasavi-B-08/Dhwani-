import { useEffect, useState } from "react";
import { api } from "./api";
import type {
  Advisory,
  ApiHealth,
  AuditEvent,
  Alert,
  HealthPoint,
  Language,
  Machine,
  RepairEntry,
} from "./types";
import {
  displayMachineName,
  emptyStateMessage,
  learningMessage,
  machineStatus,
  mapChartData,
  PRIMARY_PUMP_ID,
  PUMP_PARTS,
  pumpFacingText,
  visibleMachines,
} from "./viewModels";

type Screen = "fleet" | "machine" | "logs";

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: "en", label: "English" },
  { value: "kn", label: "ಕನ್ನಡ" },
  { value: "hi", label: "हिन्दी" },
];

function App() {
  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [mode, setMode] = useState("Mode unavailable");
  const [machines, setMachines] = useState<Machine[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [screen, setScreen] = useState<Screen>("fleet");
  const [history, setHistory] = useState<HealthPoint[]>([]);
  const [alertLine, setAlertLine] = useState<number | null>(null);
  const [advisory, setAdvisory] = useState<Advisory | null>(null);
  const [repairs, setRepairs] = useState<RepairEntry[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [faultMachineId, setFaultMachineId] = useState("");
  const [repairNote, setRepairNote] = useState("");
  const [showOtherUnits, setShowOtherUnits] = useState(false);

  const currentDay = health?.current_day;
  const primaryPump = machines.find(
    (machine) => machine.machine_id === PRIMARY_PUMP_ID,
  );
  const displayedMachines = visibleMachines(machines, showOtherUnits);
  const selected = displayedMachines.find(
    (machine) => machine.machine_id === selectedId,
  );
  const machineAlerts = alerts.filter(
    (alert) => alert.machine_id === selectedId,
  );

  async function loadSelected(machineId: string) {
    if (!machineId) {
      setHistory([]);
      setAlertLine(null);
      setAdvisory(null);
      setRepairs([]);
      return;
    }
    const [healthData, advisoryData, repairData, auditData] = await Promise.all([
      api.history(machineId),
      api.advisory(machineId),
      api.repairLog(machineId),
      api.auditLog(),
    ]);
    setHistory(healthData.history);
    setAlertLine(healthData.alert_line);
    setAdvisory(advisoryData.advisory);
    if (advisoryData.advisory) {
      setLanguage(advisoryData.advisory.language);
    }
    setRepairs(repairData.entries);
    setAudit(auditData.events);
  }

  async function refreshAll(preferredId = selectedId) {
    setBusy(true);
    try {
      const [healthData, modeData, machineData, alertData, auditData] =
        await Promise.all([
          api.health(),
          api.mode(),
          api.machines(),
          api.alerts(),
          api.auditLog(),
        ]);
      const nextMachines = machineData.machines;
      const nextId =
        nextMachines.find((machine) => machine.machine_id === preferredId)
          ?.machine_id ??
        nextMachines.find((machine) => machine.machine_id === PRIMARY_PUMP_ID)
          ?.machine_id ??
        "";
      setHealth(healthData);
      setMode(modeData.mode_label);
      setMachines(nextMachines);
      setAlerts(alertData.alerts);
      setAudit(auditData.events);
      setSelectedId(nextId);
      setFaultMachineId((previous) =>
        visibleMachines(nextMachines, showOtherUnits).some(
          (machine) => machine.machine_id === previous,
        )
          ? previous
          : nextId,
      );
      if (nextId) {
        await loadSelected(nextId);
      } else {
        setHistory([]);
        setAlertLine(null);
        setAdvisory(null);
        setRepairs([]);
      }
      setOnline(true);
    } catch (error) {
      setOnline(!(error instanceof TypeError));
      setNotice(
        error instanceof Error ? error.message : "The API could not be reached.",
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void refreshAll("");
    // Load the API snapshot once when the app opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function chooseMachine(machineId: string) {
    setSelectedId(machineId);
    setScreen("machine");
    try {
      await loadSelected(machineId);
      setOnline(true);
    } catch (error) {
      setOnline(!(error instanceof TypeError));
      setNotice(
        error instanceof Error ? error.message : "The API could not be reached.",
      );
    }
  }

  async function runAction(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      await refreshAll(selectedId);
      setNotice(message);
      setOnline(true);
    } catch (error) {
      setOnline(!(error instanceof TypeError));
      setNotice(
        error instanceof Error ? error.message : "The API could not be reached.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeLanguage(nextLanguage: Language) {
    setLanguage(nextLanguage);
    if (!selectedId || !advisory) return;
    await runAction(
      async () => {
        const result = await api.draftAdvisory(selectedId, nextLanguage);
        setAdvisory(result.advisory);
      },
      "Advisory language updated.",
    );
  }

  async function approveAdvisory() {
    if (!advisory) return;
    await runAction(async () => {
      const result = await api.approve(advisory.advisory_id);
      setAdvisory(result.advisory);
    }, "Plan recorded");
  }

  async function recordRepair() {
    if (!selectedId || !repairNote.trim()) return;
    const note = repairNote.trim();
    await runAction(async () => {
      await api.addRepairNote(selectedId, note);
      setRepairNote("");
    }, "Repair note recorded.");
  }

  async function injectFault() {
    if (!faultMachineId) return;
    await runAction(
      () => api.injectFault(faultMachineId),
      "Synthetic fault input queued for this demo.",
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="brand"
          onClick={() => setScreen("fleet")}
          aria-label="Dhwani pump overview"
        >
          <span className="brand-mark" aria-hidden="true">
            D
          </span>
          <span>
            <strong>Dhwani</strong>
            <small>pump health</small>
          </span>
        </button>
        <div className="demo-meta" aria-label="Demo status">
          <span className="demo-pill">Demo data</span>
          <span>{mode}</span>
          <span>Day {currentDay ?? "—"}</span>
        </div>
      </header>

      <main>
        {!online && (
          <div className="offline-banner" role="status">
            Offline: API not reachable. The app shell is available; live data
            and actions need the API.
          </div>
        )}
        {notice && online && (
          <div className="notice" role="status">
            {notice}
            <button onClick={() => setNotice("")} aria-label="Dismiss message">
              ×
            </button>
          </div>
        )}

        <nav className="main-nav" aria-label="Main navigation">
          <button
            className={screen === "fleet" ? "nav-link active" : "nav-link"}
            onClick={() => setScreen("fleet")}
          >
            Pump overview
          </button>
          <button
            className={screen === "machine" ? "nav-link active" : "nav-link"}
            onClick={() => setScreen("machine")}
            disabled={!selectedId}
          >
            Pump detail
          </button>
          <button
            className={screen === "logs" ? "nav-link active" : "nav-link"}
            onClick={() => setScreen("logs")}
          >
            Logs
          </button>
        </nav>

        <section className="screen-heading">
          <div>
            <p className="eyebrow">OFFLINE EDGE MONITORING · SYNTHETIC DEMO</p>
            <h1>
              {screen === "fleet"
                ? (primaryPump
                    ? displayMachineName(primaryPump.machine_id)
                    : "Pump overview")
                : screen === "machine"
                  ? (selectedId && displayMachineName(selectedId)) || "Pump detail"
                  : "Activity log"}
            </h1>
          </div>
          <span className="seed-label">
            {health ? `Seed ${health.seed}` : "Waiting for API"}
          </span>
        </section>

        {screen === "fleet" && (
          <FleetScreen
            machines={displayedMachines}
            alerts={alerts}
            onSelect={(machineId) => void chooseMachine(machineId)}
            showOtherUnits={showOtherUnits}
            hasOtherUnits={machines.length > 1}
            onShowOtherUnits={(show) => {
              setShowOtherUnits(show);
              if (!show && selectedId !== PRIMARY_PUMP_ID && primaryPump) {
                setSelectedId(primaryPump.machine_id);
                void loadSelected(primaryPump.machine_id).catch((error: unknown) => {
                  setOnline(!(error instanceof TypeError));
                  setNotice(
                    error instanceof Error
                      ? error.message
                      : "The API could not be reached.",
                  );
                });
              }
            }}
          />
        )}
        {screen === "machine" && (
          <MachineScreen
            machine={selected}
            history={history}
            alertLine={alertLine}
            alerts={machineAlerts}
            advisory={advisory}
            language={language}
            repairs={repairs}
            audit={audit.filter((event) => event.machine_id === selectedId)}
            repairNote={repairNote}
            busy={busy}
            onLanguage={(value) => void changeLanguage(value)}
            onApprove={() => void approveAdvisory()}
            onLater={() =>
              advisory && void runAction(
                () => api.later(advisory.advisory_id),
                "We'll revisit this advisory later.",
              )
            }
            onSoundsOdd={() =>
              void runAction(
                () => api.soundsOdd(selectedId),
                "Your observation was recorded.",
              )
            }
            onRepairNote={setRepairNote}
            onAddRepair={() => void recordRepair()}
          />
        )}
        {screen === "logs" && (
          <LogsScreen
            repairs={repairs}
            audit={audit}
            machineId={selectedId}
            onRepairNote={setRepairNote}
            repairNote={repairNote}
            onAddRepair={() => void recordRepair()}
          />
        )}

        <DemoControls
          machines={displayedMachines}
          selectedMachineId={faultMachineId}
          busy={busy}
          day={currentDay}
          onMachine={setFaultMachineId}
          onStep={(days) =>
            void runAction(async () => {
              for (let index = 0; index < days; index += 1) {
                await api.step();
              }
            }, days === 1 ? "Advanced one demo day." : "Advanced five demo days.")
          }
          onReset={() =>
            void runAction(() => api.reset(), "Demo simulation reset.")
          }
          onInject={() => void injectFault()}
          onRefresh={() => void refreshAll(selectedId)}
        />
        <footer className="footer-note">
          Owner decides. Dhwani records a plan only after approval; it never
          controls or stops a pump. On free hosting, the demo resets on
          restart.
        </footer>
      </main>
    </div>
  );
}

function FleetScreen({
  machines,
  alerts,
  onSelect,
  showOtherUnits,
  hasOtherUnits,
  onShowOtherUnits,
}: {
  machines: Machine[];
  alerts: Alert[];
  onSelect: (machineId: string) => void;
  showOtherUnits: boolean;
  hasOtherUnits: boolean;
  onShowOtherUnits: (show: boolean) => void;
}) {
  const empty = emptyStateMessage(machines);
  if (empty) {
    return <EmptyState title="No pump data available" detail={empty} />;
  }
  return (
    <>
      {hasOtherUnits && (
        <div className="unit-toggle-row">
          <button
            className="unit-toggle"
            type="button"
            aria-pressed={showOtherUnits}
            onClick={() => onShowOtherUnits(!showOtherUnits)}
          >
            <span className="toggle-indicator" aria-hidden="true">
              {showOtherUnits ? "✓" : ""}
            </span>
            Show other simulated units (demo)
          </button>
        </div>
      )}
      <section aria-label="Pump overview" className="fleet-grid">
        {machines.map((machine) => {
          const status = machineStatus(machine);
          const learning = learningMessage(machine);
          const machineAlerts = alerts.filter(
            (alert) => alert.machine_id === machine.machine_id,
          );
          const latestAlert = machineAlerts[machineAlerts.length - 1];
          return (
            <button
              className={`machine-card status-${status}`}
              key={machine.machine_id}
              onClick={() => onSelect(machine.machine_id)}
              aria-label={`Open ${displayMachineName(machine.machine_id)}, ${status}`}
            >
              <span className="card-topline">
                <span className={`status-tag ${status}`}>
                  <i aria-hidden="true" />
                  {statusLabel(status)}
                </span>
                <span className="card-arrow" aria-hidden="true">
                  ↗
                </span>
              </span>
              <strong className="machine-name">
                {displayMachineName(machine.machine_id)}
              </strong>
              {learning ? (
                <span className="machine-learning">{learning}</span>
              ) : (
                <span className="machine-score">
                  Health score{" "}
                  <b>{machine.latest_score?.toFixed(3) ?? "—"}</b>
                </span>
              )}
              <span className="machine-card-foot">
                {latestAlert
                  ? `Alert · Day ${latestAlert.day}`
                  : machine.latest_day < 15
                    ? "Learning this pump's normal"
                    : "No recorded alerts"}
              </span>
            </button>
          );
        })}
      </section>
    </>
  );
}

function MachineScreen({
  machine,
  history,
  alertLine,
  alerts,
  advisory,
  language,
  repairs,
  audit,
  repairNote,
  busy,
  onLanguage,
  onApprove,
  onLater,
  onSoundsOdd,
  onRepairNote,
  onAddRepair,
}: {
  machine: Machine | undefined;
  history: HealthPoint[];
  alertLine: number | null;
  alerts: Alert[];
  advisory: Advisory | null;
  language: Language;
  repairs: RepairEntry[];
  audit: AuditEvent[];
  repairNote: string;
  busy: boolean;
  onLanguage: (language: Language) => void;
  onApprove: () => void;
  onLater: () => void;
  onSoundsOdd: () => void;
  onRepairNote: (value: string) => void;
  onAddRepair: () => void;
}) {
  if (!machine) {
    return (
      <EmptyState
        title="Pump not selected"
        detail="Choose a pump from the overview to inspect its history."
      />
    );
  }

  const learning = learningMessage(machine);
  return (
    <div className="content-stack">
      <section className="panel health-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">HEALTH HISTORY</p>
            <h2>{learning ?? "Health score"}</h2>
          </div>
          <span className={`status-tag ${machineStatus(machine)}`}>
            <i aria-hidden="true" />
            {statusLabel(machineStatus(machine))}
          </span>
        </div>
        {learning ? (
          <div className="learning-block">
            <span className="learning-orbit" aria-hidden="true" />
            <p>Learning this pump's normal</p>
            <small>Scores appear after the first 14 days.</small>
          </div>
        ) : (
          <HealthChart history={history} />
        )}
        <div className="chart-caption">
          <span><i className="legend-score" />Health score</span>
          <span><i className="legend-line" />Alert line · {alertLine?.toFixed(1) ?? "—"}</span>
          <span><i className="legend-alert" />Alert</span>
        </div>
      </section>

      <section className="panel parts-panel" aria-label="Pump parts">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">PUMP COMPONENTS</p>
            <h2>Parts</h2>
          </div>
          <span className="demo-pill">Demo data</span>
        </div>
        <div className="parts-list">
          {PUMP_PARTS.map((part) => {
            if (part.id === "bearings") {
              return (
                <article className="part-card part-monitored" key={part.id}>
                  <div className="part-title-row">
                    <h3>{part.name} · vibration</h3>
                    <span className={`status-tag ${machineStatus(machine)}`}>
                      <i aria-hidden="true" />
                      {statusLabel(machineStatus(machine))}
                    </span>
                  </div>
                  <p className="part-monitoring-status">
                    {learning ??
                      `Health score ${machine.latest_score?.toFixed(3) ?? "Unavailable"}`}
                  </p>
                  <dl className="part-telemetry">
                    <div>
                      <dt>Alert line (API)</dt>
                      <dd>{alertLine?.toFixed(1) ?? "Unavailable"}</dd>
                    </div>
                    <div>
                      <dt>Signal</dt>
                      <dd>{part.signal}</dd>
                    </div>
                    <div>
                      <dt>Sensor</dt>
                      <dd>{part.sensor}</dd>
                    </div>
                  </dl>
                </article>
              );
            }
            return (
              <article className="part-card part-planned" key={part.id}>
                <div className="part-title-row">
                  <h3>{part.name}</h3>
                  <span className="planned-tag">Planned</span>
                </div>
                <p className="part-monitoring-status">
                  Not monitored in this prototype (planned)
                </p>
                <dl className="part-telemetry">
                  <div>
                    <dt>Signal</dt>
                    <dd>{part.signal}</dd>
                  </div>
                  <div>
                    <dt>Sensor</dt>
                    <dd>{part.sensor}</dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      </section>

      <section className="panel advisory-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">OWNER ADVISORY</p>
            <h2>Review before planning</h2>
          </div>
          <span className="mode-chip">
            {advisory?.mode_label ?? "Mode unavailable"}
          </span>
        </div>
        {!advisory ? (
          <EmptyState
            title="No advisory yet"
            detail={
              alerts.length
                ? "There is an alert, but no advisory is available."
                : "An advisory appears if the API records an alert."
            }
          />
        ) : (
          <>
            <div className="language-switch" role="group" aria-label="Advisory language">
              {LANGUAGES.map((option) => (
                <button
                  key={option.value}
                  className={language === option.value ? "selected" : ""}
                  aria-pressed={language === option.value}
                  onClick={() => onLanguage(option.value)}
                  disabled={busy}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <blockquote className="advisory-message" lang={language}>
              {pumpFacingText(advisory.message)}
            </blockquote>
            <div className="evidence-box">
              <div className="evidence-title">
                <span>Diagnostician evidence</span>
                <span className="weak-badge">Weak evidence</span>
              </div>
              <p>{pumpFacingText(advisory.diagnosis.explanation)}</p>
              {advisory.diagnosis.supporting_feature && (
                <dl>
                  <div>
                    <dt>{advisory.diagnosis.supporting_feature.name}</dt>
                    <dd>
                      {advisory.diagnosis.supporting_feature.value?.toFixed(3) ??
                        "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt>Own baseline mean</dt>
                    <dd>
                      {advisory.diagnosis.supporting_feature.baseline_mean?.toFixed(
                        3,
                      ) ?? "Unavailable"}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
            <p className="schedule-note">
              {advisory.schedule_label}: {advisory.repair_window_text}
            </p>
            {advisory.status === "approved" ? (
              <div className="approved-banner" role="status">
                ✓ Plan recorded · owner approved
              </div>
            ) : advisory.status === "pending" ? (
              <div className="approval-actions">
                <button
                  className="button-primary"
                  onClick={onApprove}
                  disabled={busy}
                >
                  Yes, plan it
                </button>
                <button
                  className="button-secondary"
                  onClick={onLater}
                  disabled={busy}
                >
                  Later
                </button>
              </div>
            ) : (
              <div className="closed-advisory">
                Owner decision recorded: {advisory.status}
              </div>
            )}
          </>
        )}
        <button
          className="button-quiet sounds-button"
          onClick={onSoundsOdd}
          disabled={busy}
        >
          <span aria-hidden="true">◉</span> Sounds odd
        </button>
      </section>

      <LogsPanel
        repairs={repairs}
        audit={audit}
        machineId={machine.machine_id}
        repairNote={repairNote}
        onRepairNote={onRepairNote}
        onAddRepair={onAddRepair}
      />
    </div>
  );
}

function HealthChart({ history }: { history: HealthPoint[] }) {
  const data = mapChartData(history).filter((point) => point.score !== null);
  if (!data.length) {
    return (
      <div className="chart-empty">
        <span className="chart-empty-mark" aria-hidden="true">⌁</span>
        <p>No scored health history yet.</p>
        <small>Scores start after the first 14 days.</small>
      </div>
    );
  }
  const width = 720;
  const height = 250;
  const left = 44;
  const right = 18;
  const top = 18;
  const bottom = 34;
  const maxDay = Math.max(...data.map((point) => point.day), 1);
  const line = data[0].alertLine || 1;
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
  const alertY = y(line);

  return (
    <div className="chart-wrap" role="img" aria-label="Health score line chart with alert line at 1.0">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="health-chart"
      >
        <line x1={left} y1={height - bottom} x2={width - right} y2={height - bottom} className="axis-line" />
        <line x1={left} y1={top} x2={left} y2={height - bottom} className="axis-line" />
        <line x1={left} y1={alertY} x2={width - right} y2={alertY} className="threshold-line" />
        <text x={left - 8} y={alertY - 7} className="threshold-text" textAnchor="end">
          1.0
        </text>
        <text x={left} y={height - 10} className="axis-text">Day 1</text>
        <text x={width - right} y={height - 10} className="axis-text" textAnchor="end">
          Day {maxDay}
        </text>
        <path d={path} className="score-path" />
        {data.filter((point) => point.alert).map((point) => (
          <g key={`alert-${point.day}`}>
            <circle cx={x(point.day)} cy={y(point.score ?? 0)} r="7" className="alert-halo" />
            <circle cx={x(point.day)} cy={y(point.score ?? 0)} r="4" className="alert-dot" />
          </g>
        ))}
        {data.length === 1 && (
          <circle cx={x(data[0].day)} cy={y(data[0].score ?? 0)} r="4" className="score-dot" />
        )}
      </svg>
    </div>
  );
}

function LogsScreen({
  repairs,
  audit,
  machineId,
  repairNote,
  onRepairNote,
  onAddRepair,
}: {
  repairs: RepairEntry[];
  audit: AuditEvent[];
  machineId: string;
  repairNote: string;
  onRepairNote: (value: string) => void;
  onAddRepair: () => void;
}) {
  return (
    <LogsPanel
      repairs={repairs}
      audit={audit}
      machineId={machineId}
      repairNote={repairNote}
      onRepairNote={onRepairNote}
      onAddRepair={onAddRepair}
    />
  );
}

function LogsPanel({
  repairs,
  audit,
  machineId,
  repairNote,
  onRepairNote,
  onAddRepair,
}: {
  repairs: RepairEntry[];
  audit: AuditEvent[];
  machineId: string;
  repairNote: string;
  onRepairNote: (value: string) => void;
  onAddRepair: () => void;
}) {
  return (
    <section className="panel logs-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">OWNER RECORDS</p>
          <h2>Repair &amp; audit log</h2>
        </div>
      </div>
      <form
        className="repair-form"
        onSubmit={(event) => {
          event.preventDefault();
          onAddRepair();
        }}
      >
        <label htmlFor="repair-note">Add a repair outcome note</label>
        <div className="form-row">
          <input
            id="repair-note"
            value={repairNote}
            onChange={(event) => onRepairNote(event.target.value)}
            placeholder="Owner-entered demo note"
            maxLength={1000}
            disabled={!machineId}
          />
          <button
            className="button-secondary"
            disabled={!machineId || !repairNote.trim()}
          >
            Save note
          </button>
        </div>
      </form>
      <div className="log-columns">
        <LogList
          title="Repair log"
          items={repairs.map((entry) => ({
            id: String(entry.repair_log_id),
            label: entry.note,
            meta: formatTimestamp(entry.created_at),
          }))}
        />
        <LogList
          title="Audit log"
          items={audit.map((entry) => ({
            id: String(entry.id),
            label: `${entry.machine_id ? displayMachineName(entry.machine_id) : "Demo"} · ${humanize(entry.event_type)}`,
            meta: formatTimestamp(entry.created_at),
          }))}
        />
      </div>
    </section>
  );
}

function LogList({
  title,
  items,
}: {
  title: string;
  items: Array<{ id: string; label: string; meta: string }>;
}) {
  const empty = emptyStateMessage(items);
  return (
    <section className="log-list">
      <h3>{title}</h3>
      {empty ? (
        <p className="empty-copy">{empty}</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <span>{item.label}</span>
              <small>{item.meta}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DemoControls({
  machines,
  selectedMachineId,
  busy,
  day,
  onMachine,
  onStep,
  onReset,
  onInject,
  onRefresh,
}: {
  machines: Machine[];
  selectedMachineId: string;
  busy: boolean;
  day: number | undefined;
  onMachine: (id: string) => void;
  onStep: (days: number) => void;
  onReset: () => void;
  onInject: () => void;
  onRefresh: () => void;
}) {
  return (
    <section className="demo-controls" aria-label="Demo controls">
      <div className="controls-heading">
        <div>
          <p className="eyebrow">SYNTHETIC SENSOR STREAM</p>
          <h2>Demo controls</h2>
        </div>
        <span className="day-counter">Day {day ?? "—"}</span>
      </div>
      <div className="control-actions">
        <button className="button-primary" onClick={() => onStep(1)} disabled={busy}>
          Step one day
        </button>
        <button className="button-secondary" onClick={() => onStep(5)} disabled={busy}>
          Step 5 days
        </button>
        <button className="button-quiet" onClick={onReset} disabled={busy}>
          Reset
        </button>
        <button className="button-quiet refresh-button" onClick={onRefresh} disabled={busy}>
          Refresh
        </button>
      </div>
      <div className="fault-control">
        <label htmlFor="fault-machine">Inject fault on a simulated pump</label>
        <div className="form-row">
          <select
            id="fault-machine"
            value={selectedMachineId}
            onChange={(event) => onMachine(event.target.value)}
            disabled={!machines.length || busy}
          >
            {machines.map((machine) => (
              <option key={machine.machine_id} value={machine.machine_id}>
                {displayMachineName(machine.machine_id)}
              </option>
            ))}
          </select>
          <button className="button-danger" onClick={onInject} disabled={!selectedMachineId || busy}>
            Inject fault
          </button>
        </div>
        <small>Demo input only. This does not affect a real pump.</small>
      </div>
    </section>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty-state">
      <span className="empty-symbol" aria-hidden="true">⌁</span>
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
  );
}

function statusLabel(status: ReturnType<typeof machineStatus>): string {
  if (status === "learning") return "Learning";
  if (status === "alert") return "Alert";
  if (status === "watch") return "Watch";
  return "OK";
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString();
}

function humanize(value: string): string {
  return value.replace(/_/g, " ");
}

export default App;
