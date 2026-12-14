import { describe, expect, it } from "vitest";
import {
  classifyVibration,
  createBaseline,
  DEFAULT_MARGIN_PERCENT,
  DEFAULT_READINGS,
  evaluatePump,
  scenarioReadings,
} from "./pumpRules";

const baseline = createBaseline(DEFAULT_READINGS);
const contextFor = (
  readings = DEFAULT_READINGS,
  savedBaseline = baseline,
) => ({
  readings,
  baseline: savedBaseline,
  group: "group2" as const,
  marginPercent: DEFAULT_MARGIN_PERCENT,
});

describe("pump diagnostic rules", () => {
  it("does not flag the starting values as a fault", () => {
    expect(
      evaluatePump(contextFor()).every((part) => part.status === "OK"),
    ).toBe(true);
  });

  it("does not flag the Normal scenario", () => {
    const readings = scenarioReadings(
      "Normal",
      baseline,
      "group2",
      DEFAULT_MARGIN_PERCENT,
    );
    expect(
      evaluatePump(contextFor(readings)).every((part) => part.status === "OK"),
    ).toBe(true);
  });

  it("maps 3.5 mm/s RMS in the Group 2 rigid reference to Zone C", () => {
    expect(classifyVibration(3.5, "group2")).toBe("C");
  });

  it("flags the expected part for each illustrative scenario", () => {
    const expectedParts: Record<string, string> = {
      "Bearing wear": "bearings",
      Cavitation: "suction-cavitation",
      "Clogged impeller": "impeller",
      "Seal leak": "mechanical-seal",
      Misalignment: "shaft-coupling",
      "Lubrication failure": "bearings",
      "Dry running": "dry-running",
    };

    for (const [scenario, expectedPart] of Object.entries(expectedParts)) {
      const readings = scenarioReadings(
        scenario,
        baseline,
        "group2",
        DEFAULT_MARGIN_PERCENT,
      );
      const flagged = evaluatePump(contextFor(readings)).filter(
        (part) => part.status !== "OK",
      );
      expect(
        flagged.find((part) => part.id === expectedPart)?.status,
        scenario,
      ).toBe("Fault");
    }
  });

  it("changes vibration findings when the owner saves a new baseline", () => {
    const readings = { ...DEFAULT_READINGS, vibrationRms: 2 };
    const raisedFromOldBaseline = evaluatePump(contextFor(readings));
    const savedBaseline = createBaseline(readings);
    const savedAsNormal = evaluatePump(contextFor(readings, savedBaseline));

    expect(
      raisedFromOldBaseline.find((part) => part.id === "bearings")?.status,
    ).toBe("Watch");
    expect(savedAsNormal.every((part) => part.status === "OK")).toBe(true);
  });

  it("uses a strict 25-percent Zone B/C boundary rise over baseline", () => {
    const atMargin = { ...DEFAULT_READINGS, vibrationRms: 1.9 };
    const aboveMargin = { ...DEFAULT_READINGS, vibrationRms: 1.91 };

    expect(
      evaluatePump(contextFor(atMargin)).find((part) => part.id === "bearings")
        ?.status,
    ).toBe("OK");
    expect(
      evaluatePump(contextFor(aboveMargin)).find(
        (part) => part.id === "bearings",
      )?.status,
    ).toBe("Watch");
  });

  it("does not apply absolute temperature, current, pressure, flow, or noise limits", () => {
    const highButBaselineValues = {
      vibrationRms: 1.2,
      bearingTemperature: 999,
      motorCurrent: 100,
      suctionPressure: 999,
      dischargePressure: 999,
      flowRate: 9999,
      noiseLevel: 200,
      leakage: "None" as const,
      ratedCurrent: 100,
      pumpPowerKw: 1000,
    };
    const ownBaseline = createBaseline(highButBaselineValues);

    expect(
      evaluatePump(contextFor(highButBaselineValues, ownBaseline)).every(
        (part) => part.status === "OK",
      ),
    ).toBe(true);
  });

  it("flags current above the user-entered nameplate rating as a possibility", () => {
    const readings = { ...DEFAULT_READINGS, motorCurrent: 5.1 };
    expect(
      evaluatePump(contextFor(readings)).find(
        (part) => part.id === "motor-electrical",
      )?.status,
    ).toBe("Watch");
  });
});
