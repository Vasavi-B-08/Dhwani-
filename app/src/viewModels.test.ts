import { describe, expect, it } from "vitest";
import {
  emptyStateMessage,
  hasModelScore,
  mapChartData,
} from "./viewModels";

describe("chart view model", () => {
  it("maps score points, alert markers, and the API alert line", () => {
    expect(
      mapChartData([
        {
          machine_id: "internal-unit",
          day: 15,
          score: 0.7,
          alert_line: 1,
          alerted: false,
        },
        {
          machine_id: "internal-unit",
          day: 16,
          score: 1.2,
          alert_line: 1,
          alerted: true,
        },
      ]),
    ).toEqual([
      { day: 15, score: 0.7, alertLine: 1, alert: false },
      { day: 16, score: 1.2, alertLine: 1, alert: true },
    ]);
  });

  it("keeps the first 14 days in learning and waits for a score", () => {
    const machine = {
      machine_id: "internal-unit",
      latest_day: 14,
      latest_score: null,
      alerted: false,
    };

    expect(hasModelScore(machine)).toBe(false);
    expect(hasModelScore({ ...machine, latest_day: 15 })).toBe(false);
    expect(
      hasModelScore({ ...machine, latest_day: 15, latest_score: 0.8 }),
    ).toBe(true);
  });

  it("uses an explicit empty state when a log has no entries", () => {
    expect(emptyStateMessage([])).toBe("Nothing recorded yet.");
    expect(emptyStateMessage(null)).toBe("Nothing recorded yet.");
    expect(emptyStateMessage([{ id: "present" }])).toBeNull();
  });
});
