import type {
  DiagnosticStatus,
  PumpPartId,
  PumpReadings,
} from "./pumpRules";

export const SIMULATION_DURATION_MS = 20_000;

export type Scenario =
  | ""
  | "Normal"
  | "Bearing wear"
  | "Cavitation"
  | "Clogged impeller"
  | "Seal leak"
  | "Misalignment"
  | "Lubrication failure"
  | "Dry running";

export const SIMULATION_SCENARIOS: Exclude<Scenario, "">[] = [
  "Normal",
  "Bearing wear",
  "Cavitation",
  "Clogged impeller",
  "Seal leak",
  "Misalignment",
  "Lubrication failure",
  "Dry running",
];

export interface SimulationSample {
  elapsedMs: number;
  readings: PumpReadings;
}

export interface PartStatusEvent {
  elapsedMs: number;
  partId: PumpPartId;
  partName: string;
  status: DiagnosticStatus;
}

const NUMERIC_READING_KEYS = [
  "vibrationRms",
  "bearingTemperature",
  "motorCurrent",
  "suctionPressure",
  "dischargePressure",
  "flowRate",
  "noiseLevel",
  "ratedCurrent",
  "pumpPowerKw",
] as const;

export function interpolateReadings(
  start: PumpReadings,
  target: PumpReadings,
  progress: number,
): PumpReadings {
  const ratio = Math.max(0, Math.min(1, progress));
  if (ratio === 0) return { ...start };
  if (ratio === 1) return { ...target };
  const readings = { ...start };
  for (const key of NUMERIC_READING_KEYS) {
    readings[key] = start[key] + (target[key] - start[key]) * ratio;
  }
  readings.leakage = ratio === 1 ? target.leakage : start.leakage;
  return readings;
}

