import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { PartCard } from "./PartCard";
import { RunSimulationPanel } from "./RunSimulationPanel";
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
import { emptyStateMessage } from "./viewModels";
import {
  interpolateReadings,
  SIMULATION_DURATION_MS,
  type PartStatusEvent,
  type Scenario,
  type SimulationSample,
} from "./simulation";

type Page = "dashboard" | "sources";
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
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [samples, setSamples] = useState<SimulationSample[]>([
    { elapsedMs: 0, readings: { ...DEFAULT_READINGS } },
  ]);
  const [timeline, setTimeline] = useState<PartStatusEvent[]>([]);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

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
  const elapsedMsRef = useRef(0);
  const sampledSecondRef = useRef(0);
  const speedRef = useRef(speed);
  const simulationStartRef = useRef({ ...DEFAULT_READINGS });
  const simulationTargetRef = useRef({ ...DEFAULT_READINGS });
  const statusRef = useRef(
    new Map(assessments.map((assessment) => [assessment.id, assessment.status])),
  );
  speedRef.current = speed;

  function applyAuditEvents(events: AuditEvent[]) {
    setAudit(
      events
        .filter(
          (event) =>
            event.machine_id === PUMP_API_ID || event.machine_id === null,
        )
        .slice(0, 10),
    );
  }

  async function refreshApi() {
    try {
      const [
        healthData,
        modeData,
        machinesData,
        alertsData,
        historyData,
        advisoryData,
        repairData,
        auditData,
      ] = await Promise.all([
        api.health(),
        api.mode(),
        api.machines(),
        api.alerts(),
        api.history(PUMP_API_ID),
        api.advisory(PUMP_API_ID),
        api.repairLog(PUMP_API_ID),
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
      setHistory(historyData.history);
      setAdvisory(advisoryData.advisory);
      if (advisoryData.advisory) setLanguage(advisoryData.advisory.language);
      setRepairs(repairData.entries);
      applyAuditEvents(auditData.events);
      setOnline(true);
    } catch (error) {
      setOnline(false);
      setNotice(
        error instanceof Error ? error.message : "The API could not be reached.",
      );
    }
  }

  async function refreshSimulationData() {
    const [
      healthData,
      machinesData,
      alertsData,
      historyData,
      advisoryData,
      auditData,
    ] = await Promise.all([
      api.health(),
      api.machines(),
      api.alerts(),
      api.history(PUMP_API_ID),
      api.advisory(PUMP_API_ID),
      api.auditLog(),
    ]);
    setHealth(healthData);
    setMachine(
      machinesData.machines.find(
        (item) => item.machine_id === PUMP_API_ID,
      ) ?? null,
    );
    setAlerts(alertsData.alerts);
    setHistory(historyData.history);
    setAdvisory(advisoryData.advisory);
    if (advisoryData.advisory) setLanguage(advisoryData.advisory.language);
    applyAuditEvents(auditData.events);
    setOnline(true);
  }

  async function refreshAdvisoryAndAudit() {
    const [advisoryData, auditData] = await Promise.all([
      api.advisory(PUMP_API_ID),
      api.auditLog(),
    ]);
    setAdvisory(advisoryData.advisory);
    if (advisoryData.advisory) setLanguage(advisoryData.advisory.language);
    applyAuditEvents(auditData.events);
    setOnline(true);
  }

  async function refreshRepairAndAudit() {
    const [repairData, auditData] = await Promise.all([
      api.repairLog(PUMP_API_ID),
      api.auditLog(),
    ]);
    setRepairs(repairData.entries);
    applyAuditEvents(auditData.events);
    setOnline(true);
  }

  async function refreshAuditLog() {
    const auditData = await api.auditLog();
    applyAuditEvents(auditData.events);
    setOnline(true);
  }

  useEffect(() => {
    void refreshApi();
  }, []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frameId = 0;
    let previousFrame: number | null = null;

    const animate = (frameTime: number) => {
      if (previousFrame !== null) {
        elapsedMsRef.current +=
          (frameTime - previousFrame) * speedRef.current;
      }
      previousFrame = frameTime;
      const elapsedMs = Math.min(
        elapsedMsRef.current,
        SIMULATION_DURATION_MS,
      );
      const nextProgress = elapsedMs / SIMULATION_DURATION_MS;
      const nextReadings = interpolateReadings(
        simulationStartRef.current,
        simulationTargetRef.current,
        nextProgress,
      );
      setReadings(nextReadings);
      setProgress(nextProgress);

      const nextAssessments = evaluatePump({
        readings: nextReadings,
        baseline,
        group,
        marginPercent,
      });
      const changedParts: PartStatusEvent[] = [];
      for (const assessment of nextAssessments) {
        const previousStatus = statusRef.current.get(assessment.id);
        if (previousStatus && previousStatus !== assessment.status) {
          changedParts.push({
            elapsedMs,
            partId: assessment.id,
            partName: assessment.name,
            status: assessment.status,
          });
          statusRef.current.set(assessment.id, assessment.status);
        }
      }
      if (changedParts.length > 0) {
        setTimeline((current) => [...current, ...changedParts]);
      }

      const elapsedSecond = Math.floor(elapsedMs / 1000);
      if (elapsedSecond > sampledSecondRef.current || nextProgress === 1) {
        sampledSecondRef.current = elapsedSecond;
        setSamples((current) => [
          ...current,
          { elapsedMs, readings: nextReadings },
        ]);
      }

      if (nextProgress < 1) {
        frameId = requestAnimationFrame(animate);
      } else {
        setPlaying(false);
      }
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [playing, baseline, group, marginPercent]);

  function readingsFromBaseline(
    savedBaseline = baseline,
    nameplate = readings,
  ): PumpReadings {
    return {
      ...savedBaseline,
      ratedCurrent: nameplate.ratedCurrent,
      pumpPowerKw: nameplate.pumpPowerKw,
    };
  }

  function resetSimulationToBaseline(
    savedBaseline = baseline,
    nameplate = readings,
  ) {
    const startingReadings = readingsFromBaseline(savedBaseline, nameplate);
    const startingAssessments = evaluatePump({
      readings: startingReadings,
      baseline: savedBaseline,
      group,
      marginPercent,
    });
    setPlaying(false);
    elapsedMsRef.current = 0;
    sampledSecondRef.current = 0;
    simulationStartRef.current = startingReadings;
    simulationTargetRef.current = startingReadings;
    statusRef.current = new Map(
      startingAssessments.map((assessment) => [
        assessment.id,
        assessment.status,
      ]),
    );
    setProgress(0);
    setReadings(startingReadings);
    setSamples([{ elapsedMs: 0, readings: startingReadings }]);
    setTimeline([]);
  }

  function selectScenario(nextScenario: Scenario) {
    setScenario(nextScenario);
    resetSimulationToBaseline();
  }

  function playSimulation() {
    if (progress === 1 || elapsedMsRef.current === 0) {
      const startingReadings = readingsFromBaseline();
      const targetReadings = scenarioReadings(
        scenario,
        baseline,
        group,
        marginPercent,
        readings,
      );
      const startingAssessments = evaluatePump({
        readings: startingReadings,
        baseline,
        group,
        marginPercent,
      });
      elapsedMsRef.current = 0;
      sampledSecondRef.current = 0;
      simulationStartRef.current = startingReadings;
      simulationTargetRef.current = targetReadings;
      statusRef.current = new Map(
        startingAssessments.map((assessment) => [
          assessment.id,
          assessment.status,
        ]),
      );
      setProgress(0);
      setReadings(startingReadings);
      setSamples([{ elapsedMs: 0, readings: startingReadings }]);
      setTimeline([]);
    }
    setPlaying(true);
  }

  function recordManualEdit(nextReadings: PumpReadings) {
    setPlaying(false);
    elapsedMsRef.current = 0;
    sampledSecondRef.current = 0;
    setProgress(0);
    setScenario("");
    setReadings(nextReadings);
    setSamples([{ elapsedMs: 0, readings: nextReadings }]);
    setTimeline([]);
  }

  function updateReading(key: NumericKey, value: number) {
    recordManualEdit({ ...readings, [key]: value });
  }

  function updateNameplate(
    key: "ratedCurrent" | "pumpPowerKw",
    value: number,
  ) {
    recordManualEdit({ ...readings, [key]: value });
  }

  function updateLeakage(leakage: PumpReadings["leakage"]) {
    recordManualEdit({ ...readings, leakage });
  }

  function saveBaseline() {
    const nextBaseline = createBaseline(readings);
    setBaseline(nextBaseline);
    setScenario("Normal");
    resetSimulationToBaseline(nextBaseline, readings);
    setNotice("Current manual values saved as the normal baseline.");
  }

  function resetManualValues() {
    const defaultBaseline = createBaseline(DEFAULT_READINGS);
    setBaseline(defaultBaseline);
    setScenario("Normal");
    setGroup("group2");
    setMarginPercent(DEFAULT_MARGIN_PERCENT);
    resetSimulationToBaseline(defaultBaseline, DEFAULT_READINGS);
    setNotice("Manual values and baseline returned to the starting values.");
  }

  async function runApiAction(
    action: () => Promise<unknown>,
    successMessage: string,
    refresh: () => Promise<void>,
  ) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      await refresh();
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
    }, "Advisory language updated.", refreshAuditLog);
  }

  async function approveAdvisory() {
    if (!advisory) return;
    await runApiAction(async () => {
      const response = await api.approve(advisory.advisory_id);
      setAdvisory(response.advisory);
    }, "Plan recorded", refreshAuditLog);
  }

  async function addRepairNote() {
    const note = repairNote.trim();
    if (!note) return;
    await runApiAction(async () => {
      await api.addRepairNote(PUMP_API_ID, note);
      setRepairNote("");
    }, "Repair note recorded.", refreshRepairAndAudit);
  }

  async function advanceSimulation(days: number) {
    const successMessage =
      `Advanced simulated time by ${days} day${days === 1 ? "" : "s"}.`;
    await runApiAction(async () => {
      for (let day = 0; day < days; day += 1) await api.step();
    }, successMessage, refreshSimulationData);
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
          playing={playing}
          speed={speed}
          progress={progress}
          samples={samples}
          timeline={timeline}
          prefersReducedMotion={prefersReducedMotion}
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
          onScenario={selectScenario}
          onPlay={playSimulation}
          onPause={() => setPlaying(false)}
          onSimulationReset={() => resetSimulationToBaseline()}
          onSpeed={setSpeed}
          onGroup={setGroup}
          onMargin={setMarginPercent}
          onSaveBaseline={saveBaseline}
          onResetManual={resetManualValues}
          onRefresh={() => void refreshApi()}
          onStep={(days) => void advanceSimulation(days)}
          onResetSimulation={() =>
            void runApiAction(
              api.reset,
              "Simulated time reset.",
              refreshSimulationData,
            )
          }
          onInjectFault={() =>
            void runApiAction(
              () => api.injectFault(PUMP_API_ID),
              "Synthetic bearing input scheduled in the API stream.",
              refreshAuditLog,
            )
          }
          onLanguage={(value) => void changeLanguage(value)}
          onApprove={() => void approveAdvisory()}
          onLater={() =>
            advisory &&
            void runApiAction(
              () => api.later(advisory.advisory_id),
              "Owner deferral recorded.",
              refreshAdvisoryAndAudit,
            )
          }
          onSoundsOdd={() =>
            void runApiAction(
              () => api.soundsOdd(PUMP_API_ID),
              "Owner observation recorded.",
              refreshAuditLog,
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
  playing: boolean;
  speed: number;
  progress: number;
  samples: SimulationSample[];
  timeline: PartStatusEvent[];
  prefersReducedMotion: boolean;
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
  onPlay: () => void;
  onPause: () => void;
  onSimulationReset: () => void;
  onSpeed: (speed: number) => void;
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
  const faultedParts = props.assessments.filter(
    (assessment) => assessment.status === "Fault",
  );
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

      {faultedParts.length > 0 && (
        <div className="fault-alert-banner" role="alert">
          <strong>ALERT</strong>
          {faultedParts.map((assessment) => (
            <p key={assessment.id}>
              ALERT: {assessment.name} likely{" "}
              {assessment.findings.map((finding) => finding.likelyFault).join("; ")}
            </p>
          ))}
          <small>Diagnostic possibilities, not confirmed failures.</small>
        </div>
      )}

      <RunSimulationPanel
        scenario={props.scenario}
        playing={props.playing}
        speed={props.speed}
        progress={props.progress}
        samples={props.samples}
        timeline={props.timeline}
        onScenario={props.onScenario}
        onPlay={props.onPlay}
        onPause={props.onPause}
        onReset={props.onSimulationReset}
        onSpeed={props.onSpeed}
      />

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
              baseline={props.baseline}
              readingSamples={props.samples}
              timeline={props.timeline}
              machine={assessment.id === "bearings" ? props.machine : null}
              history={assessment.id === "bearings" ? props.history : []}
              alertLine={props.health?.alert_line ?? null}
              mode={props.mode}
              online={props.online}
              prefersReducedMotion={props.prefersReducedMotion}
            />
          ))}
        </div>
      </section>

      <details className="manual-controls">
        <summary>Advanced: edit readings by hand (for testing)</summary>
        <p>
          No sensors are connected, so these boxes stand in for sensor readings.
        </p>
        <ControlsPanel {...props} />
      </details>

      <details className="advanced-panel" aria-busy={props.busy}>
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
        {props.busy && (
          <p className="advanced-loading" role="status" aria-live="polite">
            Updating simulated time and API records…
          </p>
        )}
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
    </main>
  );
}

function ControlsPanel({
  readings,
  group,
  marginPercent,
  vibrationZone,
  onReading,
  onLeakage,
  onNameplate,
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
      </div>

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
