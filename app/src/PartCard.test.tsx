import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PartCard } from "./PartCard";
import {
  createBaseline,
  DEFAULT_MARGIN_PERCENT,
  DEFAULT_READINGS,
  evaluatePump,
  PUMP_PARTS,
  scenarioReadings,
} from "./pumpRules";
import { PART_PRESENTATION, shouldPulseFault } from "./partPresentation";
import {
  buildPartTrendSeries,
} from "./PartReadingTrend";
import type { SimulationSample } from "./simulation";

const baseline = createBaseline(DEFAULT_READINGS);

function renderCard(
  assessment: ReturnType<typeof evaluatePump>[number],
) {
  return renderToStaticMarkup(
    createElement(PartCard, {
      assessment,
      readings: DEFAULT_READINGS,
      baseline,
      readingSamples: [
        { elapsedMs: 0, readings: DEFAULT_READINGS },
        { elapsedMs: 20_000, readings: DEFAULT_READINGS },
      ],
      timeline: [],
      machine: null,
      history: [],
      alertLine: null,
      mode: "Mode: template",
      online: false,
      prefersReducedMotion: false,
    }),
  );
}

describe("part card presentation", () => {
  it("renders an original illustration, description, and status for every part", () => {
    const assessments = evaluatePump({
      readings: DEFAULT_READINGS,
      baseline,
      group: "group2",
      marginPercent: DEFAULT_MARGIN_PERCENT,
    });

    for (const part of PUMP_PARTS) {
      const assessment = assessments.find((item) => item.id === part.id);
      if (!assessment) throw new Error(`Missing assessment for ${part.id}`);
      expect(assessment.status).toBe("OK");
      const markup = renderCard(assessment);
      expect(markup).toContain(`<svg`);
      expect(markup).toContain(PART_PRESENTATION[part.id].description);
      expect(markup).toContain(`Status: OK`);
      expect(markup).toContain(PART_PRESENTATION[part.id].label);
    }
  });

  it("renders the selected fault scenario with a Fault status chip", () => {
    const readings = scenarioReadings(
      "Seal leak",
      baseline,
      "group2",
      DEFAULT_MARGIN_PERCENT,
      DEFAULT_READINGS,
    );
    const assessment = evaluatePump({
      readings,
      baseline,
      group: "group2",
      marginPercent: DEFAULT_MARGIN_PERCENT,
    }).find((part) => part.id === "mechanical-seal");

    if (!assessment) throw new Error("Missing mechanical seal assessment");
    expect(assessment.status).toBe("Fault");
    expect(renderCard(assessment)).toContain("Status: Fault");
  });

  it("renders a reading trend on every part card and model evidence only on Bearings", () => {
    const assessments = evaluatePump({
      readings: DEFAULT_READINGS,
      baseline,
      group: "group2",
      marginPercent: DEFAULT_MARGIN_PERCENT,
    });

    for (const part of PUMP_PARTS) {
      const assessment = assessments.find((item) => item.id === part.id);
      if (!assessment) throw new Error(`Missing assessment for ${part.id}`);
      const markup = renderCard(assessment);
      expect(markup).toContain("Reading trend (simulated, rule-based)");
      expect(markup).toContain(`${assessment.name} reading trend`);
      expect(markup.includes("Model evidence (simulated, bearings only)")).toBe(
        part.id === "bearings",
      );
    }
  });

  it("uses only the readings that drive each part rule", () => {
    const assessments = evaluatePump({
      readings: DEFAULT_READINGS,
      baseline,
      group: "group2",
      marginPercent: DEFAULT_MARGIN_PERCENT,
    });
    const expectedSignals: Record<string, string[]> = {
      bearings: ["Vibration", "Bearing temp"],
      "shaft-coupling": ["Vibration"],
      impeller: ["Flow rate", "Discharge pressure"],
      "mechanical-seal": ["Leakage", "Bearing temp"],
      "motor-electrical": ["Motor current", "Rated current"],
      "suction-cavitation": ["Suction pressure", "Vibration"],
      "dry-running": ["Motor current", "Bearing temp"],
    };

    for (const part of PUMP_PARTS) {
      const assessment = assessments.find((item) => item.id === part.id);
      if (!assessment) throw new Error(`Missing assessment for ${part.id}`);
      const markup = renderCard(assessment);
      for (const signal of expectedSignals[part.id]) {
        expect(markup, `${part.id} should chart ${signal}`).toContain(signal);
      }
      if (part.id === "motor-electrical") {
        expect(markup).toContain("part-reading-rated");
      }
    }
  });

  it("keeps all Normal chart series flat at their saved baselines", () => {
    const samples: SimulationSample[] = [
      { elapsedMs: 0, readings: DEFAULT_READINGS },
      { elapsedMs: 10_000, readings: DEFAULT_READINGS },
      { elapsedMs: 20_000, readings: DEFAULT_READINGS },
    ];

    for (const part of PUMP_PARTS) {
      const series = buildPartTrendSeries(
        part.id,
        samples,
        baseline,
        DEFAULT_READINGS,
      );
      for (const signal of series) {
        expect(signal.values).toEqual([
          signal.baseline,
          signal.baseline,
          signal.baseline,
        ]);
      }
    }
  });

  it("does not pulse fault cards when reduced motion is preferred", () => {
    expect(shouldPulseFault("Fault", true)).toBe(false);
    expect(shouldPulseFault("Fault", false)).toBe(true);
    expect(shouldPulseFault("Watch", false)).toBe(false);
  });
});
