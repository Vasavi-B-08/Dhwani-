import type { ChartDatum, Machine } from "./types";

export type MachineStatus = "learning" | "ok" | "watch" | "alert";

export function displayMachineName(machineId: string): string {
  return machineId.startsWith("Machine ")
    ? `Pump ${machineId.slice("Machine ".length)}`
    : machineId;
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
    ? "Learning this machine's normal"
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
