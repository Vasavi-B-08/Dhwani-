import type { ChartDatum, HealthPoint, Machine } from "./types";

export function mapChartData(points: HealthPoint[]): ChartDatum[] {
  return points.map((point) => ({
    day: point.day,
    score: point.score,
    alertLine: point.alert_line,
    alert: point.alerted,
  }));
}

export function hasModelScore(
  machine: Machine,
): machine is Machine & { latest_score: number } {
  return machine.latest_day >= 15 && machine.latest_score !== null;
}

export function emptyStateMessage<T>(items: readonly T[] | null): string | null {
  return items?.length ? null : "Nothing recorded yet.";
}
