import { describe, expect, it } from "vitest";
import {
  createBaseline,
  DEFAULT_MARGIN_PERCENT,
  DEFAULT_READINGS,
  evaluatePump,
  scenarioReadings,
} from "./pumpRules";
import { interpolateReadings } from "./simulation";

const baseline = createBaseline(DEFAULT_READINGS);

describe("illustrative simulation", () => {
  it("moves readings deterministically from the baseline toward a scenario", () => {
    const target = scenarioReadings(
      "Bearing wear",
      baseline,
      "group2",
      DEFAULT_MARGIN_PERCENT,
      DEFAULT_READINGS,
    );
    const halfway = interpolateReadings(DEFAULT_READINGS, target, 0.75);

    expect(halfway).toEqual(
      interpolateReadings(DEFAULT_READINGS, target, 0.75),
    );
    expect(halfway.vibrationRms).toBeGreaterThan(DEFAULT_READINGS.vibrationRms);
    expect(halfway.vibrationRms).toBeLessThan(target.vibrationRms);
    expect(interpolateReadings(DEFAULT_READINGS, target, 1)).toEqual(target);
  });

  it("runs the existing rules against the animated intermediate readings", () => {
    const target = scenarioReadings(
      "Cavitation",
      baseline,
      "group2",
      DEFAULT_MARGIN_PERCENT,
      DEFAULT_READINGS,
    );
    const halfway = interpolateReadings(DEFAULT_READINGS, target, 0.75);
    const assessment = evaluatePump({
      readings: halfway,
      baseline,
      group: "group2",
      marginPercent: DEFAULT_MARGIN_PERCENT,
    });

    expect(
      assessment.find((part) => part.id === "suction-cavitation")?.status,
    ).toBe("Fault");
  });
});
