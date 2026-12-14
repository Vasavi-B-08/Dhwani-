import type { DiagnosticStatus, PumpPartId } from "./pumpRules";

export const PART_PRESENTATION: Record<
  PumpPartId,
  { description: string; label: string }
> = {
  bearings: {
    label: "Bearings",
    description:
      "Bearings support the spinning shaft and let it turn smoothly.",
  },
  "shaft-coupling": {
    label: "Shaft and coupling",
    description:
      "The shaft and coupling transfer motor rotation to the impeller.",
  },
  impeller: {
    label: "Impeller",
    description: "The impeller moves liquid through the pump.",
  },
  "mechanical-seal": {
    label: "Mechanical seal",
    description:
      "The mechanical seal limits leakage where the shaft enters the pump.",
  },
  "motor-electrical": {
    label: "Motor (electrical)",
    description: "The motor supplies rotation to the pump through the shaft.",
  },
  "suction-cavitation": {
    label: "Suction and cavitation",
    description:
      "The suction path feeds liquid into the pump; cavitation can damage internal surfaces.",
  },
  "dry-running": {
    label: "Dry running",
    description:
      "Dry running means the pump operates without enough liquid.",
  },
};

export function shouldPulseFault(
  status: DiagnosticStatus,
  prefersReducedMotion: boolean,
): boolean {
  return status === "Fault" && !prefersReducedMotion;
}
