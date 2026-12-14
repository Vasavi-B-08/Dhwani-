import { useEffect, useMemo, useState } from "react";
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
  classifyVibration,
  createBaseline,
  DEFAULT_MARGIN_PERCENT,
  DEFAULT_READINGS,
  evaluatePump,
  scenarioReadings,
  type MachineGroup,
  type PumpBaseline,
  type PumpReadings,
} from "./pumpRules";
import { REFERENCE_SOURCES } from "./referenceSources";
import {
  emptyStateMessage,
  hasModelScore,
  mapChartData,
} from "./viewModels";

type Page = "dashboard" | "sources";
type Scenario =
  | ""
  | "Normal"
  | "Bearing wear"
  | "Cavitation"
  | "Clogged impeller"
  | "Seal leak"
  | "Misalignment"
  | "Lubrication failure"
  | "Dry running";
type NumericKey =
  | "vibrationRms"
  | "bearingTemperature"
  | "motorCurrent"
  | "suctionPressure"
  | "dischargePressure"
  | "flowRate"
  | "noiseLevel";

const PUMP_API_ID = "Machine 01";
const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: "en", label: "English" },
  { value: "kn", label: "ಕನ್ನಡ" },
  { value: "hi", label: "हिन्दी" },
];
const NUMERIC_CONTROLS: Array<{
  key: NumericKey;
  label: string;
  unit: string;
  sliderMax: number;
  step: number;
}> = [
  { key: "vibrationRms", label: "Vibration", unit: "mm/s RMS", sliderMax: 12, step: 0.1 },
  { key: "bearingTemperature", label: "Bearing temperature", unit: "°C", sliderMax: 120, step: 0.1 },
  { key: "motorCurrent", label: "Motor current", unit: "A", sliderMax: 50, step: 0.1 },
  { key: "suctionPressure", label: "Suction pressure", unit: "bar", sliderMax: 20, step: 0.1 },
  { key: "dischargePressure", label: "Discharge pressure", unit: "bar", sliderMax: 20, step: 0.1 },
  { key: "flowRate", label: "Flow rate", unit: "flow units", sliderMax: 100, step: 0.1 },
  { key: "noiseLevel", label: "Noise level", unit: "dB", sliderMax: 140, step: 0.1 },
];
const SCENARIOS: Exclude<Scenario, "">[] = [
  "Normal",
  "Bearing wear",
  "Cavitation",
  "Clogged impeller",
  "Seal leak",
  "Misalignment",
  "Lubrication failure",
  "Dry running",
];
const SOURCE_BY_ID = new Map(REFERENCE_SOURCES.map((source) => [source.id, source]));

function App() {
  const [page, setPage] = useState<Page>("dashboard");
  const [readings, setReadings] = useState<PumpReadings>({ ...DEFAULT_READINGS });
  const [baseline, setBaseline] = useState<PumpBaseline>(
    createBaseline(DEFAULT_READINGS),
  );
  const [scenario, setScenario] = useState<Scenario>("Normal");
  const [group, setGroup] = useState<MachineGroup>("group2");
  const [marginPercent, setMarginPercent] = useState(DEFAULT_MARGIN_PERCENT);
  const [notice, setNotice] = useState("");

  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [mode, setMode] = useState("Mode unavailable");
  const [machine, setMachine] = useState<Machine | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [history, setHistory] = useState<HealthPoint[]>([]);
  const [advisory, setAdvisory] = useState<Advisory | null>(null);
  const [repairs, setRepairs] = useState<RepairEntry[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState<Language>("en");
  const [repairNote, setRepairNote] = useState("");

  const assessments = useMemo(
    () => evaluatePump({ readings, baseline, group, marginPercent }),
    [readings, baseline, group, marginPercent],
  );
  const vibrationZone = classifyVibration(readings.vibrationRms, group);
  const activeAlerts = alerts.filter(
    (alert) => alert.machine_id === PUMP_API_ID,
  );

  async function loadPumpDetails() {
    const [healthData, advisoryData, repairData, auditData] = await Promise.all([
      api.history(PUMP_API_ID),
      api.advisory(PUMP_API_ID),
      api.repairLog(PUMP_API_ID),
      api.auditLog(),
    ]);
    setHistory(healthData.history);
    setAdvisory(advisoryData.advisory);
    if (advisoryData.advisory) setLanguage(advisoryData.advisory.language);
    setRepairs(repairData.entries);
    setAudit(
      auditData.events
        .filter(
          (event) =>
            event.machine_id === PUMP_API_ID || event.machine_id === null,
        )
        .slice(0, 10),
    );
  }

  async function refreshApi() {
    try {
      const [healthData, modeData, machinesData, alertsData, auditData] =
        await Promise.all([
          api.health(),
          api.mode(),
          api.machines(),
          api.alerts(),
          api.auditLog(),
        ]);
      setHealth(healthData);
      setMode(modeData.mode_label);
      setMachine(
        machinesData.machines.find(
          (item) => item.machine_id === PUMP_API_ID,
        ) ?? null,
      );
      setAlerts(alertsData.alerts);
      setAudit(
        auditData.events
          .filter(
            (event) =>
              event.machine_id === PUMP_API_ID || event.machine_id === null,
          )
          .slice(0, 10),
      );
      await loadPumpDetails();
      setOnline(true);
    } catch (error) {
      setOnline(false);
      setNotice(
        error instanceof Error ? error.message : "The API could not be reached.",
      );
    }
  }

  useEffect(() => {
    void refreshApi();
  }, []);

  function updateReading(key: NumericKey, value: number) {
    setReadings((current) => ({ ...current, [key]: value }));
    setScenario((current) => (current === "Normal" ? "" : current));
  }

  function updateNameplate(
    key: "ratedCurrent" | "pumpPowerKw",
    value: number,
  ) {
    setReadings((current) => ({ ...current, [key]: value }));
    setScenario((current) => (current === "Normal" ? "" : current));
  }

  function updateLeakage(leakage: PumpReadings["leakage"]) {
    setReadings((current) => ({ ...current, leakage }));
    setScenario((current) => (current === "Normal" ? "" : current));
  }

  function chooseScenario(nextScenario: Scenario) {
    setScenario(nextScenario);
    if (!nextScenario) return;
    setReadings(
      scenarioReadings(
        nextScenario,
        baseline,
        group,
        marginPercent,
        readings,
      ),
    );
  }

  function saveBaseline() {
    setBaseline(createBaseline(readings));
    setScenario("");
    setNotice("Current manual values saved as the normal baseline.");
  }

  function resetManualValues() {
    setReadings({ ...DEFAULT_READINGS });
    setBaseline(createBaseline(DEFAULT_READINGS));
    setScenario("Normal");
    setGroup("group2");
    setMarginPercent(DEFAULT_MARGIN_PERCENT);
    setNotice("Manual values and baseline returned to the starting values.");
  }

  async function runApiAction(
    action: () => Promise<unknown>,
    successMessage: string,
  ) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      await refreshApi();
      setNotice(successMessage);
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
    if (!advisory) return;
    await runApiAction(async () => {
      const response = await api.draftAdvisory(PUMP_API_ID, nextLanguage);
      setAdvisory(response.advisory);
    }, "Advisory language updated.");
  }

  async function approveAdvisory() {
    if (!advisory) return;
    await runApiAction(async () => {
      const response = await api.approve(advisory.advisory_id);
      setAdvisory(response.advisory);
    }, "Plan recorded");
  }

  async function addRepairNote() {
    const note = repairNote.trim();
    if (!note) return;
    await runApiAction(async () => {
      await api.addRepairNote(PUMP_API_ID, note);
      setRepairNote("");
    }, "Repair note recorded.");
  }

  async function advanceSimulation(days: number) {
    await runApiAction(async () => {
      for (let day = 0; day < days; day += 1) await api.step();
    }, `Advanced simulated time by ${days} day${days === 1 ? "" : "s"}.`);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          className="brand"
          onClick={() => setPage("dashboard")}
          aria-label="Dhwani dashboard"
        >
          <span className="brand-mark" aria-hidden="true">D</span>
          <span>
            <strong>Dhwani</strong>
            <small>pump condition dashboard</small>
          </span>
        </button>
        <div className="sensor-disclaimer" role="status">
          Manual / simulated input. No live sensors connected.
          <small>
            Mode: {formatMode(mode)} · Simulated day:{" "}
            {health?.current_day ?? "Unavailable"}
          </small>
        </div>
      </header>

      {notice && (
        <div className="notice" role="status">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
      {!online && (
        <div className="offline-banner" role="status">
          Offline: API not reachable. Manual diagnostics remain local; model
          evidence and owner records are unavailable.
        </div>
      )}

      <nav className="main-nav" aria-label="Main navigation">
        <button
          className={page === "dashboard" ? "nav-link active" : "nav-link"}
          onClick={() => setPage("dashboard")}
        >
          Pump dashboard
        </button>
        <button
          className={page === "sources" ? "nav-link active" : "nav-link"}
          onClick={() => setPage("sources")}
        >
          Sources and reference information
        </button>
      </nav>

      {page === "dashboard" ? (
        <DashboardPage
          readings={readings}
          baseline={baseline}
          scenario={scenario}
          group={group}
          marginPercent={marginPercent}
          assessments={assessments}
          vibrationZone={vibrationZone}
          machine={machine}
          history={history}
          health={health}
          mode={mode}
          advisory={advisory}
          alerts={activeAlerts}
          repairs={repairs}
          audit={audit}
          language={language}
          busy={busy}
          online={online}
          repairNote={repairNote}
          onReading={updateReading}
          onLeakage={updateLeakage}
          onNameplate={updateNameplate}
          onScenario={chooseScenario}
          onGroup={setGroup}
          onMargin={setMarginPercent}
          onSaveBaseline={saveBaseline}
          onResetManual={resetManualValues}
          onRefresh={() => void refreshApi()}
          onStep={(days) => void advanceSimulation(days)}
          onResetSimulation={() =>
            void runApiAction(api.reset, "Simulated time reset.")
          }
          onInjectFault={() =>
            void runApiAction(
              () => api.injectFault(PUMP_API_ID),
              "Synthetic bearing input scheduled in the API stream.",
            )
          }
          onLanguage={(value) => void changeLanguage(value)}
          onApprove={() => void approveAdvisory()}
          onLater={() =>
            advisory &&
            void runApiAction(
              () => api.later(advisory.advisory_id),
              "Owner deferral recorded.",
            )
          }
          onSoundsOdd={() =>
            void runApiAction(
              () => api.soundsOdd(PUMP_API_ID),
              "Owner observation recorded.",
            )
          }
          onRepairNote={setRepairNote}
          onAddRepair={() => void addRepairNote()}
        />
      ) : (
        <SourcesPage />
      )}

      <footer className="footer-note">
        Diagnostic possibilities, not definitive fault identification. Isolate
        power and relieve pressure before any inspection. No app action controls
        or stops a pump. Local demo records may reset on restart.
      </footer>
    </div>
  );
}

interface DashboardProps {
  readings: PumpReadings;
  baseline: PumpBaseline;
  scenario: Scenario;
  group: MachineGroup;
  marginPercent: number;
  assessments: ReturnType<typeof evaluatePump>;
  vibrationZone: ReturnType<typeof classifyVibration>;
  machine: Machine | null;
  history: HealthPoint[];
  health: ApiHealth | null;
  mode: string;
  advisory: Advisory | null;
  alerts: Alert[];
  repairs: RepairEntry[];
  audit: AuditEvent[];
  language: Language;
  busy: boolean;
  online: boolean;
  repairNote: string;
  onReading: (key: NumericKey, value: number) => void;
  onLeakage: (leakage: PumpReadings["leakage"]) => void;
  onNameplate: (
    key: "ratedCurrent" | "pumpPowerKw",
    value: number,
  ) => void;
  onScenario: (scenario: Scenario) => void;
  onGroup: (group: MachineGroup) => void;
  onMargin: (margin: number) => void;
  onSaveBaseline: () => void;
  onResetManual: () => void;
  onRefresh: () => void;
  onStep: (days: number) => void;
  onResetSimulation: () => void;
  onInjectFault: () => void;
  onLanguage: (language: Language) => void;
  onApprove: () => void;
  onLater: () => void;
  onSoundsOdd: () => void;
  onRepairNote: (value: string) => void;
  onAddRepair: () => void;
}

function DashboardPage(props: DashboardProps) {
  return (
    <main>
      <section className="screen-heading">
        <div>
          <p className="eyebrow">REFERENCE INFORMATION, NOT FIELD-VERIFIED</p>
          <h1>Centrifugal pump set</h1>
          <p className="page-intro">
            Manual readings are compared with the baseline you save. These
            diagnostic possibilities are not definitive fault identification.
          </p>
        </div>
        <span className="mode-chip">Mode: {formatMode(props.mode)}</span>
      </section>

      <ControlsPanel {...props} />

      <section className="panel parts-dashboard" aria-labelledby="parts-title">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">SEVEN PARTS · MANUAL DIAGNOSTIC POSSIBILITIES</p>
            <h2 id="parts-title">Parts dashboard</h2>
          </div>
          <span className="reference-tag">Reference information, not field-verified</span>
        </div>
        <p className="diagnostic-caveat">
          Readings are manual / simulated input only. These rules suggest
          diagnostic possibilities, not definitive fault identification.
        </p>
        <div className="parts-grid">
          {props.assessments.map((assessment) => (
            <PartCard
              key={assessment.id}
              assessment={assessment}
              readings={props.readings}
              machine={assessment.id === "bearings" ? props.machine : null}
              history={assessment.id === "bearings" ? props.history : []}
              alertLine={props.health?.alert_line ?? null}
              mode={props.mode}
              online={props.online}
            />
          ))}
        </div>
      </section>

      <AdvisoryPanel
        advisory={props.advisory}
        mode={props.mode}
        alerts={props.alerts}
        language={props.language}
        busy={props.busy}
        repairs={props.repairs}
        audit={props.audit}
        repairNote={props.repairNote}
        onLanguage={props.onLanguage}
        onApprove={props.onApprove}
        onLater={props.onLater}
        onSoundsOdd={props.onSoundsOdd}
        onRepairNote={props.onRepairNote}
        onAddRepair={props.onAddRepair}
      />

      <details className="advanced-panel">
        <summary>Simulated time (advanced)</summary>
        <p>
          This advances the existing synthetic API stream only. It is separate
          from these manual input controls and is not connected to live sensors.
        </p>
        <div className="advanced-status">
          <span>Simulated day: {props.health?.current_day ?? "Unavailable"}</span>
          <span>API mode: {formatMode(props.mode)}</span>
          <span>Manual / simulated input. No live sensors connected.</span>
        </div>
        <div className="control-actions">
          <button
            className="button-primary"
            disabled={props.busy || !props.online}
            onClick={() => props.onStep(1)}
          >
            Step one day
          </button>
          <button
            className="button-secondary"
            disabled={props.busy || !props.online}
            onClick={() => props.onStep(5)}
          >
            Step 5 days
          </button>
          <button
            className="button-quiet"
            disabled={props.busy || !props.online}
            onClick={props.onResetSimulation}
          >
            Reset simulated time
          </button>
          <button
            className="button-danger"
            disabled={props.busy || !props.online}
            onClick={props.onInjectFault}
          >
            Inject synthetic bearing change
          </button>
          <button
            className="button-quiet"
            disabled={props.busy}
            onClick={props.onRefresh}
          >
            Refresh API values
          </button>
        </div>
      </details>
    </main>
  );
}

function ControlsPanel({
  readings,
  scenario,
  group,
  marginPercent,
  vibrationZone,
  onReading,
  onLeakage,
  onNameplate,
  onScenario,
  onGroup,
  onMargin,
  onSaveBaseline,
  onResetManual,
}: DashboardProps) {
  return (
    <section className="panel controls-panel" aria-labelledby="controls-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">OPERABLE MANUAL INPUTS</p>
          <h2 id="controls-title">Current operating values</h2>
        </div>
        <span className="zone-chip">Vibration reference · Zone {vibrationZone}</span>
      </div>
      <p className="controls-disclaimer">
        Manual / simulated input. No live sensors connected. Slider spans are
        UI controls, not alarm limits; numeric entries can be changed directly.
      </p>

      <div className="control-grid">
        {NUMERIC_CONTROLS.map((control) => (
          <NumericControl
            key={control.key}
            label={control.label}
            unit={control.unit}
            value={readings[control.key]}
            step={control.step}
            sliderMax={control.sliderMax}
            onChange={(value) => onReading(control.key, value)}
          />
        ))}
        <label className="field-control">
          <span>Leakage</span>
          <select
            value={readings.leakage}
            onChange={(event) =>
              onLeakage(event.target.value as PumpReadings["leakage"])
            }
          >
            <option>None</option>
            <option>Minor</option>
            <option>Heavy</option>
          </select>
        </label>
      </div>
      <NameplateInputs readings={readings} onNameplate={onNameplate} />

      <div className="control-options">
        <label className="field-control">
          <span>Vibration group (rigid support reference)</span>
          <select
            value={group}
            onChange={(event) => onGroup(event.target.value as MachineGroup)}
          >
            <option value="group1">Group 1</option>
            <option value="group2">Group 2</option>
          </select>
        </label>
        <label className="field-control">
          <span>
            Shared baseline margin (%) · adjustable default, not a standard
          </span>
          <input
            type="number"
            min="0"
            max="200"
            step="1"
            value={marginPercent}
            onChange={(event) => onMargin(Number(event.target.value))}
          />
        </label>
        <label className="field-control scenario-control">
          <span>Scenario</span>
          <select
            value={scenario}
            onChange={(event) =>
              onScenario(event.target.value as Scenario)
            }
          >
            <option value="">Manual values</option>
            {SCENARIOS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="scenario-note">
        Scenario selection sets illustrative scenario values based on the saved
        baseline. These are not measurements or source-derived limits.
        {scenario && scenario !== "Normal" && (
          <strong> Current values: illustrative scenario values.</strong>
        )}
      </p>

      <div className="zone-reference">
        <div>
          <strong>ISO 20816 vibration zone reference · rigid support · mm/s RMS</strong>
          <span>
            Group 1: 2.3 / 4.5 / 7.1 · Group 2: 1.4 / 2.8 / 4.5
          </span>
        </div>
        <p>
          Values are not universal; ISO 20816-3 covers machines of 15 kW and
          above; for smaller pumps use the manufacturer&apos;s limits.
        </p>
        <p>
          Fabrico&apos;s reference heuristic treats a vibration step change
          above 25% of the selected Zone B/C boundary as significant. This is
          reference information, not field-verified.
        </p>
      </div>
      <p className="baseline-rule-note">
        Temperature, current, pressure, flow, and noise are compared only with
        your saved baseline using the adjustable margin. Motor current is also
        compared with the entered nameplate rated current; no fixed absolute
        limits are used for the other readings.
      </p>
      <div className="baseline-actions">
        <button className="button-primary" onClick={onSaveBaseline}>
          Set current values as baseline (normal)
        </button>
        <button className="button-secondary" onClick={onResetManual}>
          Reset
        </button>
      </div>
    </section>
  );
}

function NumericControl({
  label,
  unit,
  value,
  step,
  sliderMax,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  step: number;
  sliderMax: number;
  onChange: (value: number) => void;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <div className="field-control numeric-control">
      <div className="field-label-row">
        <label htmlFor={`${id}-number`}>{label}</label>
        <span>{unit}</span>
      </div>
      <input
        aria-label={`${label} slider`}
        type="range"
        min="0"
        max={Math.max(sliderMax, value * 1.25)}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <div className="number-entry">
        <input
          id={`${id}-number`}
          type="number"
          min="0"
          step={step}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(next);
          }}
        />
        <span>{unit}</span>
      </div>
    </div>
  );
}

function NameplateInputs({
  readings,
  onNameplate,
}: {
  readings: PumpReadings;
  onNameplate: (
    key: "ratedCurrent" | "pumpPowerKw",
    value: number,
  ) => void;
}) {
  return (
    <fieldset className="nameplate-fields">
      <legend>Nameplate values (manual entry)</legend>
      <label className="field-control">
        <span>Rated current (A)</span>
        <input
          type="number"
          min="0"
          step="0.1"
          value={readings.ratedCurrent}
          onChange={(event) => onNameplate("ratedCurrent", Number(event.target.value))}
        />
      </label>
      <label className="field-control">
        <span>Pump power (kW)</span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={readings.pumpPowerKw}
          onChange={(event) => onNameplate("pumpPowerKw", Number(event.target.value))}
        />
      </label>
    </fieldset>
  );
}

function PartCard({
  assessment,
  readings,
  machine,
  history,
  alertLine,
  mode,
  online,
}: {
  assessment: ReturnType<typeof evaluatePump>[number];
  readings: PumpReadings;
  machine: Machine | null;
  history: HealthPoint[];
  alertLine: number | null;
  mode: string;
  online: boolean;
}) {
  return (
    <article className={`part-card part-status-${assessment.status.toLowerCase()}`}>
      <div className="part-title-row">
        <h3>{assessment.name}</h3>
        <span className={`status-tag ${assessment.status.toLowerCase()}`}>
          <i aria-hidden="true" />
          {assessment.status}
        </span>
      </div>
      {assessment.findings.length === 0 ? (
        <p className="part-ok-copy">
          No rule triggered for these manual values against the saved baseline.
        </p>
      ) : (
        <div className="finding-list">
          {assessment.findings.map((finding) => {
            const source = SOURCE_BY_ID.get(finding.sourceId);
            return (
              <section className="finding" key={finding.ruleId}>
                <dl>
                  <div>
                    <dt>Part</dt>
                    <dd>{assessment.name}</dd>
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
                        <a href={source.url} target="_blank" rel="noreferrer">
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
                  Isolate power and relieve pressure before any inspection.
                </p>
              </section>
            );
          })}
        </div>
      )}
      {assessment.id === "motor-electrical" && (
        <p className="nameplate-note">
          Entered pump nameplate power: {readings.pumpPowerKw.toFixed(2)} kW.
        </p>
      )}
      {assessment.id === "bearings" && (
        <div className="model-evidence">
          <div className="model-evidence-heading">
            <h4>Model evidence (simulated, bearings only)</h4>
            <span>{formatMode(mode)}</span>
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
              {history.length > 0 && (
                <HealthChart history={history} />
              )}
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
    <div className="chart-wrap" role="img" aria-label="Simulated bearing model score history">
      <svg viewBox={`0 0 ${width} ${height}`} className="health-chart">
        <line x1={left} y1={height - bottom} x2={width - right} y2={height - bottom} className="axis-line" />
        <line x1={left} y1={top} x2={left} y2={height - bottom} className="axis-line" />
        <line x1={left} y1={y(line)} x2={width - right} y2={y(line)} className="threshold-line" />
        <text x={left} y={height - 8} className="axis-text">Day 1</text>
        <text x={width - right} y={height - 8} className="axis-text" textAnchor="end">
          Day {maxDay}
        </text>
        <path d={path} className="score-path" />
        {data.filter((point) => point.alert).map((point) => (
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

function AdvisoryPanel({
  advisory,
  mode,
  alerts,
  language,
  busy,
  repairs,
  audit,
  repairNote,
  onLanguage,
  onApprove,
  onLater,
  onSoundsOdd,
  onRepairNote,
  onAddRepair,
}: {
  advisory: Advisory | null;
  mode: string;
  alerts: Alert[];
  language: Language;
  busy: boolean;
  repairs: RepairEntry[];
  audit: AuditEvent[];
  repairNote: string;
  onLanguage: (language: Language) => void;
  onApprove: () => void;
  onLater: () => void;
  onSoundsOdd: () => void;
  onRepairNote: (value: string) => void;
  onAddRepair: () => void;
}) {
  return (
    <section className="panel advisory-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">OWNER-APPROVED API ADVISORY</p>
          <h2>Advisory and owner records</h2>
        </div>
        <span className="mode-chip">Mode: {formatMode(mode)}</span>
      </div>
      {!advisory ? (
        <p className="part-ok-copy">
          {alerts.length
            ? "An API alert exists, but no advisory is available."
            : "No API advisory recorded. Manual diagnostic possibilities above are separate from the simulated model."}
        </p>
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
            {formatAdvisoryMessage(advisory)}
          </blockquote>
          <div className="evidence-box">
            <div className="evidence-title">
              <span>Diagnostician evidence · reference information, not field-verified</span>
              <span className="weak-badge">Weak evidence</span>
            </div>
            <p>{pumpNameText(advisory.diagnosis.explanation)}</p>
            {advisory.diagnosis.supporting_feature && (
              <dl className="advisory-feature">
                <div>
                  <dt>{advisory.diagnosis.supporting_feature.name}</dt>
                  <dd>
                    {advisory.diagnosis.supporting_feature.value?.toFixed(3) ??
                      "Unavailable"}
                  </dd>
                </div>
              </dl>
            )}
          </div>
          <p className="schedule-note">
            {formatScheduleNote(advisory)}
          </p>
          {advisory.status === "approved" ? (
            <div className="approved-banner" role="status">
              Plan recorded · owner approved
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
        Sounds odd
      </button>
      <LogsPanel
        repairs={repairs}
        audit={audit}
        repairNote={repairNote}
        onRepairNote={onRepairNote}
        onAddRepair={onAddRepair}
      />
    </section>
  );
}

function LogsPanel({
  repairs,
  audit,
  repairNote,
  onRepairNote,
  onAddRepair,
}: {
  repairs: RepairEntry[];
  audit: AuditEvent[];
  repairNote: string;
  onRepairNote: (value: string) => void;
  onAddRepair: () => void;
}) {
  return (
    <div className="logs-panel">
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
            placeholder="Owner-entered note"
            maxLength={1000}
          />
          <button className="button-secondary" disabled={!repairNote.trim()}>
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
          title="Latest audit events"
          items={audit.map((entry) => ({
            id: String(entry.id),
            label: `${entry.machine_id ? "Centrifugal pump set" : "System"} · ${humanize(entry.event_type)}`,
            meta: formatTimestamp(entry.created_at),
          }))}
        />
      </div>
    </div>
  );
}

function LogList({
  title,
  items,
}: {
  title: string;
  items: Array<{ id: string; label: string; meta: string }>;
}) {
  const emptyMessage = emptyStateMessage(items);
  return (
    <section className="log-list">
      <h3>{title}</h3>
      {emptyMessage ? (
        <p className="empty-copy">{emptyMessage}</p>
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

function SourcesPage() {
  return (
    <main className="sources-page">
      <section className="screen-heading">
        <div>
          <p className="eyebrow">SECONDARY SUMMARY</p>
          <h1>Sources and reference information</h1>
        </div>
        <span className="reference-tag">Reference information, not field-verified</span>
      </section>
      <div className="reference-warning">
        This is a secondary summary of public sources and the supplied notes.
        It must be checked against the originals. It is not field-verified, is
        not engineering approval, and does not replace manufacturer limits or
        technician review.
      </div>
      <p className="source-attribution-note">
        Temperature, flow, leakage, and motor current are included here as
        general condition-monitoring practice, not attributed to Emerson
        alone. Vibration and pressure as cavitation signals are attributed to
        the Emerson reference.
      </p>
      <section className="sources-list">
        {REFERENCE_SOURCES.map((source) => (
          <article className="panel source-card" key={source.id}>
            <h2>{source.title}</h2>
            <p>{source.use}</p>
            <a href={source.url} target="_blank" rel="noreferrer">
              Open source
            </a>
          </article>
        ))}
      </section>
      <section className="panel source-notes">
        <h2>How to read these references</h2>
        <ul>
          <li>
            McKee et al. (2011) is summarized only as hydraulic, mechanical,
            and other failure categories; no count of failure problems is
            claimed.
          </li>
          <li>
            Vibration-zone numbers are the rigid-support examples summarized
            from Fabrico, not universal pump limits.
          </li>
          <li>
            The manual rule engine is transparent guidance for discussion. It
            does not identify a confirmed component fault or control equipment.
          </li>
        </ul>
      </section>
    </main>
  );
}

function formatMode(value: string): string {
  if (/lyzr/i.test(value)) return "Lyzr";
  if (/template/i.test(value)) return "Template";
  return "Unavailable";
}

function pumpNameText(value: string): string {
  return value
    .replace(/Pump\s*\d+/gi, "Centrifugal pump set")
    .replace(/Machine\s*\d+/gi, "Centrifugal pump set")
    .replace(/\bmachine\b/gi, "pump");
}

function formatAdvisoryMessage(advisory: Advisory): string {
  return pumpNameText(advisory.message)
    .replace(
      /\s*Proposed idle window:[\s\S]*?(?=\s+Evidence is weak|$)/i,
      "",
    )
    .replace(/\.{2,}/g, ".");
}

function formatScheduleNote(advisory: Advisory): string {
  const windowText = advisory.repair_window_text
    .replace(/\s*\(demo schedule data\)\.?$/i, "")
    .replace(/[. ]+$/, "");
  return `${advisory.schedule_label}: ${windowText}`;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString();
}

function humanize(value: string): string {
  return value.replace(/_/g, " ");
}

export default App;
