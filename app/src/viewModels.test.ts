import { describe, expect, it } from "vitest";
import {
  emptyStateMessage,
  displayMachineName,
  learningMessage,
  machineStatus,
  mapChartData,
  PUMP_PARTS,
  pumpFacingText,
  visibleMachines,
} from "./viewModels";
import type { Machine } from "./types";

describe("app view models", () => {
  it("uses pump wording for demo machine IDs without changing their API IDs", () => {
    expect(displayMachineName("Machine 01")).toBe("Pump 01");
    expect(displayMachineName("unknown")).toBe("unknown");
    expect(pumpFacingText("this machine's own baseline")).toBe(
      "this pump's own baseline",
    );
  });

  it("maps score points, alert markers, and the API alert line", () => {
    expect(
      mapChartData([
        { day: 15, score: 0.7, alert_line: 1, alerted: false },
        { day: 16, score: 1.2, alert_line: 1, alerted: true },
      ]),
    ).toEqual([
      { day: 15, score: 0.7, alertLine: 1, alert: false },
      { day: 16, score: 1.2, alertLine: 1, alert: true },
    ]);
  });

  it("shows learning during the first 14 days and scores from day 15", () => {
    const day14: Machine = {
      machine_id: "Machine 01",
      latest_day: 14,
      latest_score: null,
      alerted: false,
    };
    const day15: Machine = { ...day14, latest_day: 15, latest_score: 0.7 };

    expect(learningMessage(day14)).toBe("Learning this pump's normal");
    expect(machineStatus(day14)).toBe("learning");
    expect(learningMessage(day15)).toBeNull();
    expect(machineStatus(day15)).toBe("ok");
  });

  it("returns an explicit empty state only when there are no items", () => {
    expect(emptyStateMessage([])).toBe("Nothing recorded yet.");
    expect(emptyStateMessage(null)).toBe("Nothing recorded yet.");
    expect(emptyStateMessage([{ id: "present" }])).toBeNull();
  });

  it("shows Pump 01 by default and exposes other demo units only on request", () => {
    const pump01: Machine = {
      machine_id: "Machine 01",
      latest_day: 14,
      latest_score: null,
      alerted: false,
    };
    const pump02: Machine = { ...pump01, machine_id: "Machine 02" };
    const machines = [pump01, pump02];

    expect(visibleMachines(machines, false)).toEqual([pump01]);
    expect(visibleMachines(machines, true)).toEqual(machines);
    expect(visibleMachines([pump02], false)).toEqual([]);
  });

  it("lists the seven pump parts with only bearing vibration marked monitored", () => {
    expect(PUMP_PARTS.map((part) => part.name)).toEqual([
      "Bearings",
      "Shaft/coupling (imbalance, misalignment)",
      "Impeller",
      "Mechanical seal",
      "Motor electrical",
      "Cavitation",
      "Dry running",
    ]);
    expect(PUMP_PARTS.filter((part) => part.id === "bearings")).toHaveLength(1);
    expect(PUMP_PARTS.slice(1).every((part) => part.signal && part.sensor)).toBe(
      true,
    );
  });
});
