import type { ChartDatum, Machine } from "./types";

export type MachineStatus = "learning" | "ok" | "watch" | "alert";

export const PRIMARY_PUMP_ID = "Machine 01";

export interface PumpPart {
  id: string;
  name: string;
  signal: string;
  sensor: string;
}

export const PUMP_PARTS: PumpPart[] = [
  {
    id: "bearings",
    name: "Bearings",
    signal: "Vibration (synthetic vibration windows in this prototype)",
    sensor: "Housing accelerometer; the simulator supplies synthetic vibration",
  },
  {
    id: "shaft-coupling",
    name: "Shaft/coupling (imbalance, misalignment)",
    signal: "Vibration, sound, motor current, temperature, pressure",
    sensor:
      "Radial/axial accelerometers, microphone, current and temperature sensors, pressure sensor",
  },
  {
    id: "impeller",
    name: "Impeller",
    signal: "Vibration, sound, motor current, temperature, pressure, flow",
    sensor:
      "Pump accelerometer, microphone, current and temperature sensors, pressure sensors, optional flow sensor",
  },
  {
    id: "mechanical-seal",
    name: "Mechanical seal",
    signal: "Vibration, sound, motor current, temperature, pressure, leakage",
    sensor:
      "Seal-area vibration sensor or microphone, temperature and pressure sensors, leak observation",
  },
  {
    id: "motor-electrical",
    name: "Motor electrical",
    signal: "Motor current and voltage, vibration, sound, temperature",
    sensor:
      "Current and voltage sensors, motor accelerometer, microphone, temperature sensor",
  },
  {
    id: "cavitation",
    name: "Cavitation",
    signal: "Vibration, sound, motor current, temperature, suction/discharge pressure, flow",
    sensor:
      "Pump accelerometer, microphone, current and temperature sensors, pressure sensors, flow sensor",
  },
  {
    id: "dry-running",
    name: "Dry running",
    signal:
      "Vibration, sound, motor current, temperature, suction/discharge pressure, flow or liquid presence",
    sensor:
      "Accelerometer, microphone, current and temperature sensors, pressure sensors, flow or liquid-presence sensor",
  },
];

export function displayMachineName(machineId: string): string {
  return machineId.startsWith("Machine ")
    ? `Pump ${machineId.slice("Machine ".length)}`
    : machineId;
}

export function pumpFacingText(text: string): string {
  return text.replace(/\bmachine\b/gi, "pump");
}

export function visibleMachines(
  machines: Machine[],
  showOtherUnits: boolean,
): Machine[] {
  if (showOtherUnits) return machines;
  const primary = machines.find(
    (machine) => machine.machine_id === PRIMARY_PUMP_ID,
  );
  return primary ? [primary] : [];
}

export function machineStatus(machine: Machine): MachineStatus {
  if (machine.latest_score === null || machine.latest_day < 15) {
    return "learning";
  }
  if (machine.alerted) return "alert";
  if (machine.latest_score >= 1) return "watch";
  return "ok";
}

export function learningMessage(machine: Machine): string | null {
  return machine.latest_day < 15 || machine.latest_score === null
    ? "Learning this pump's normal"
    : null;
}

export function mapChartData(
  history: Array<{
    day: number;
    score: number | null;
    alert_line: number;
    alerted: boolean;
  }>,
): ChartDatum[] {
  return history.map((point) => ({
    day: point.day,
    score: point.score,
    alert: point.alerted,
    alertLine: point.alert_line,
  }));
}

export function emptyStateMessage(items: unknown[] | null): string | null {
  return items?.length ? null : "Nothing recorded yet.";
}
