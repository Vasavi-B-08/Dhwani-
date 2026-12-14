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

const baseline = createBaseline(DEFAULT_READINGS);

function renderCard(
  assessment: ReturnType<typeof evaluatePump>[number],
) {
  return renderToStaticMarkup(
    createElement(PartCard, {
      assessment,
      readings: DEFAULT_READINGS,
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

  it("does not pulse fault cards when reduced motion is preferred", () => {
    expect(shouldPulseFault("Fault", true)).toBe(false);
    expect(shouldPulseFault("Fault", false)).toBe(true);
    expect(shouldPulseFault("Watch", false)).toBe(false);
  });
});
