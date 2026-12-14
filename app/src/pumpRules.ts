export type LeakageLevel = "None" | "Minor" | "Heavy";
export type MachineGroup = "group1" | "group2";
export type DiagnosticStatus = "OK" | "Watch" | "Fault";
export type DevelopmentTag = "Sudden" | "Gradual" | "Could be either";

export interface PumpReadings {
  vibrationRms: number;
  bearingTemperature: number;
  motorCurrent: number;
  suctionPressure: number;
  dischargePressure: number;
  flowRate: number;
  noiseLevel: number;
  leakage: LeakageLevel;
  ratedCurrent: number;
  pumpPowerKw: number;
}

export type PumpBaseline = Omit<PumpReadings, "ratedCurrent" | "pumpPowerKw">;

export interface VibrationBoundaries {
  ab: number;
  bc: number;
  cd: number;
}

export interface RuleContext {
  readings: PumpReadings;
  baseline: PumpBaseline;
  group: MachineGroup;
  marginPercent: number;
}

export interface RuleDefinition {
  id: string;
  parts: string[];
  likelyFault: string;
  why: (context: RuleContext) => string;
  typicalFix: string;
  sourceId: string;
  development: DevelopmentTag;
  matches: (context: RuleContext) => boolean;
  status: "Watch" | "Fault";
}

export interface DiagnosticFinding {
  ruleId: string;
  likelyFault: string;
  why: string;
  typicalFix: string;
  sourceId: string;
  development: DevelopmentTag;
  status: "Watch" | "Fault";
}

export interface PartAssessment {
  id: PumpPartId;
  name: string;
  status: DiagnosticStatus;
  findings: DiagnosticFinding[];
}

export const DEFAULT_READINGS: PumpReadings = {
  vibrationRms: 1.2,
  bearingTemperature: 42,
  motorCurrent: 3.2,
  suctionPressure: 1.1,
  dischargePressure: 2.4,
  flowRate: 4.8,
  noiseLevel: 54,
  leakage: "None",
  ratedCurrent: 5,
  pumpPowerKw: 0.75,
};

export const DEFAULT_MARGIN_PERCENT = 20;

export const MACHINE_GROUPS: Record<MachineGroup, VibrationBoundaries> = {
  group1: { ab: 2.3, bc: 4.5, cd: 7.1 },
  group2: { ab: 1.4, bc: 2.8, cd: 4.5 },
};

export const PUMP_PARTS = [
  { id: "bearings", name: "Bearings" },
  { id: "shaft-coupling", name: "Shaft and coupling" },
  { id: "impeller", name: "Impeller" },
  { id: "mechanical-seal", name: "Mechanical seal" },
  { id: "motor-electrical", name: "Motor (electrical)" },
  { id: "suction-cavitation", name: "Suction and cavitation" },
  { id: "dry-running", name: "Dry running" },
] as const;

export type PumpPartId = (typeof PUMP_PARTS)[number]["id"];

export const RULE_TABLE: RuleDefinition[] = [
  {
    id: "high-vibration-zone",
    parts: ["bearings", "shaft-coupling"],
    likelyFault: "Elevated vibration; bearing, shaft/coupling, or hydraulic causes are possibilities",
    why: ({ readings, baseline, group }) => {
      const zone = classifyVibration(readings.vibrationRms, group);
      const rise = readings.vibrationRms - baseline.vibrationRms;
      return `Vibration is ${readings.vibrationRms.toFixed(2)} mm/s RMS (Zone ${zone}); baseline is ${baseline.vibrationRms.toFixed(2)} mm/s RMS and the increase is ${rise.toFixed(2)} mm/s.`;
    },
    typicalFix:
      "Check the operating condition and inspect vibration sources; verify the cause with a qualified technician before repair.",
    sourceId: "psg",
    development: "Could be either",
    matches: ({ readings, baseline, group }) => {
      const zone = classifyVibration(readings.vibrationRms, group);
      const boundary = MACHINE_GROUPS[group].bc;
      const significantRise =
        readings.vibrationRms - baseline.vibrationRms > boundary * 0.25;
      return zone === "C" || zone === "D" || significantRise;
    },
    status: "Watch",
  },
  {
    id: "mechanical-vibration-temperature",
    parts: ["bearings", "shaft-coupling"],
    likelyFault: "Mechanical problem; bearing or shaft/coupling are candidates",
    why: ({ readings, baseline, marginPercent }) =>
      `Vibration is elevated and bearing temperature is ${readings.bearingTemperature.toFixed(1)} °C versus the saved baseline ${baseline.bearingTemperature.toFixed(1)} °C (adjustable margin ${marginPercent}%).`,
    typicalFix:
      "Inspect bearing condition, alignment, balance, and operating conditions; confirm the root cause with a technician.",
    sourceId: "psg",
    development: "Could be either",
    matches: (context) =>
      isElevatedVibration(context) &&
      isAboveMargin(
        context.readings.bearingTemperature,
        context.baseline.bearingTemperature,
        context.marginPercent,
      ),
    status: "Fault",
  },
  {
    id: "bearing-lubrication",
    parts: ["bearings"],
    likelyFault: "Bearing wear or lubrication problem is a possibility",
    why: ({ readings, baseline, marginPercent }) =>
      `Vibration has risen from ${baseline.vibrationRms.toFixed(2)} to ${readings.vibrationRms.toFixed(2)} mm/s RMS, while temperature or noise is above its saved baseline margin (${marginPercent}%).`,
    typicalFix:
      "Check lubricant condition and bearing installation; have a technician verify the cause rather than replacing a part by assumption.",
    sourceId: "mckee",
    development: "Gradual",
    matches: (context) =>
      hasSignificantVibrationRise(context) &&
      (isAboveMargin(
        context.readings.bearingTemperature,
        context.baseline.bearingTemperature,
        context.marginPercent,
      ) ||
        isAboveMargin(
          context.readings.noiseLevel,
          context.baseline.noiseLevel,
          context.marginPercent,
        )),
    status: "Fault",
  },
  {
    id: "cavitation-signature",
    parts: ["suction-cavitation"],
    likelyFault: "Cavitation is a possibility",
    why: ({ readings, baseline, marginPercent }) =>
      `Suction pressure is ${readings.suctionPressure.toFixed(2)} bar versus baseline ${baseline.suctionPressure.toFixed(2)} bar, with vibration increased by ${(
        readings.vibrationRms - baseline.vibrationRms
      ).toFixed(2)} mm/s RMS (adjustable margin ${marginPercent}%).`,
    typicalFix:
      "Check suction supply, restrictions, air ingress, and operating conditions; confirm pressure and vibration with a technician.",
    sourceId: "emerson",
    development: "Could be either",
    matches: (context) =>
      isBelowMargin(
        context.readings.suctionPressure,
        context.baseline.suctionPressure,
        context.marginPercent,
      ) && hasSignificantVibrationRise(context),
    status: "Fault",
  },
  {
    id: "flow-pressure-change",
    parts: ["impeller"],
    likelyFault: "Clogged, damaged, or restricted impeller/flow path is a possibility",
    why: ({ readings, baseline, marginPercent }) =>
      `Flow is ${readings.flowRate.toFixed(2)} versus baseline ${baseline.flowRate.toFixed(2)} and pressure changed from its saved baseline (adjustable margin ${marginPercent}%).`,
    typicalFix:
      "Check for suction/discharge restrictions and inspect the impeller after safe isolation; confirm flow and pressure conditions with a technician.",
    sourceId: "psg",
    development: "Sudden",
    matches: (context) =>
      isBelowMargin(
        context.readings.flowRate,
        context.baseline.flowRate,
        context.marginPercent,
      ) && pressureChanged(context),
    status: "Fault",
  },
  {
    id: "seal-leakage",
    parts: ["mechanical-seal"],
    likelyFault: "Mechanical-seal deterioration or a related leak is a possibility",
    why: ({ readings, baseline }) =>
      `Leakage input changed from ${baseline.leakage} at baseline to ${readings.leakage}.`,
    typicalFix:
      "Check the leak source and seal installation; investigate alignment, vibration, operating conditions, and installation before replacing the seal.",
    sourceId: "pumps-systems",
    development: "Gradual",
    matches: ({ readings, baseline }) =>
      leakageRank(readings.leakage) > leakageRank(baseline.leakage),
    status: "Fault",
  },
  {
    id: "dry-running-signature",
    parts: ["dry-running"],
    likelyFault: "Dry running or loss of prime is a possibility",
    why: ({ readings, baseline, marginPercent }) =>
      `Motor current fell from ${baseline.motorCurrent.toFixed(2)} to ${readings.motorCurrent.toFixed(2)} A while bearing temperature rose above its saved baseline margin (${marginPercent}%).`,
    typicalFix:
      "Check liquid availability, priming, suction path, and flow; verify the condition and any protection requirements with a technician.",
    sourceId: "psg",
    development: "Sudden",
    matches: (context) =>
      isBelowMargin(
        context.readings.motorCurrent,
        context.baseline.motorCurrent,
        context.marginPercent,
      ) &&
      isAboveMargin(
        context.readings.bearingTemperature,
        context.baseline.bearingTemperature,
        context.marginPercent,
      ),
    status: "Fault",
  },
  {
    id: "motor-nameplate-current",
    parts: ["motor-electrical"],
    likelyFault: "Motor/electrical overload or abnormal operating load is a possibility",
    why: ({ readings }) =>
      `Motor current ${readings.motorCurrent.toFixed(2)} A is above the user-entered nameplate rated current ${readings.ratedCurrent.toFixed(2)} A.`,
    typicalFix:
      "Check the electrical supply and operating load; have qualified personnel verify current and nameplate details.",
    sourceId: "general-monitoring",
    development: "Could be either",
    matches: ({ readings }) => readings.motorCurrent > readings.ratedCurrent,
    status: "Watch",
  },
];

export function classifyVibration(
  value: number,
  group: MachineGroup,
): "A" | "B" | "C" | "D" {
  const { ab, bc, cd } = MACHINE_GROUPS[group];
  if (value < ab) return "A";
  if (value < bc) return "B";
  if (value < cd) return "C";
  return "D";
}

export function evaluatePump(context: RuleContext): PartAssessment[] {
  const findings = RULE_TABLE.filter((rule) => rule.matches(context)).map(
    (rule) => ({
      ruleId: rule.id,
      likelyFault: rule.likelyFault,
      why: rule.why(context),
      typicalFix: rule.typicalFix,
      sourceId: rule.sourceId,
      development: rule.development,
      status: rule.status,
    }),
  );

  return PUMP_PARTS.map((part) => {
    const partFindings = findings.filter((finding) =>
      RULE_TABLE.find((rule) => rule.id === finding.ruleId)?.parts.includes(
        part.id,
      ),
    );
    return {
      id: part.id,
      name: part.name,
      status: partFindings.some((finding) => finding.status === "Fault")
        ? "Fault"
        : partFindings.length
          ? "Watch"
          : "OK",
      findings: partFindings,
    };
  });
}

export function createBaseline(readings: PumpReadings): PumpBaseline {
  const { ratedCurrent: _ratedCurrent, pumpPowerKw: _pumpPowerKw, ...baseline } =
    readings;
  return baseline;
}

export function scenarioReadings(
  scenario: string,
  baseline: PumpBaseline,
  group: MachineGroup,
  marginPercent: number,
  nameplate: Pick<PumpReadings, "ratedCurrent" | "pumpPowerKw"> =
    DEFAULT_READINGS,
): PumpReadings {
  const readings: PumpReadings = {
    ...baseline,
    ...nameplate,
  };
  const { bc } = MACHINE_GROUPS[group];
  const margin = marginPercent / 100;
  const changedBy = (value: number, factor: number) =>
    value === 0 ? factor : value * factor;

  switch (scenario) {
    case "Bearing wear":
      readings.vibrationRms += bc * 0.8;
      readings.bearingTemperature += changedBy(
        baseline.bearingTemperature,
        margin * 2,
      );
      readings.noiseLevel += changedBy(baseline.noiseLevel, margin * 2);
      break;
    case "Cavitation":
      readings.suctionPressure *= Math.max(0, 1 - margin * 2);
      readings.vibrationRms += bc * 0.8;
      readings.flowRate *= Math.max(0, 1 - margin * 1.5);
      break;
    case "Clogged impeller":
      readings.flowRate *= Math.max(0, 1 - margin * 2);
      readings.dischargePressure *= Math.max(0, 1 - margin * 2);
      readings.vibrationRms += bc * 0.4;
      break;
    case "Seal leak":
      readings.leakage = "Heavy";
      break;
    case "Misalignment":
      readings.vibrationRms += bc * 0.8;
      readings.bearingTemperature += changedBy(
        baseline.bearingTemperature,
        margin * 2,
      );
      readings.motorCurrent *= 1 + margin;
      break;
    case "Lubrication failure":
      readings.vibrationRms += bc * 0.6;
      readings.bearingTemperature += changedBy(
        baseline.bearingTemperature,
        margin * 2,
      );
      readings.noiseLevel += changedBy(baseline.noiseLevel, margin * 2);
      break;
    case "Dry running":
      readings.motorCurrent *= Math.max(0, 1 - margin * 2);
      readings.bearingTemperature += changedBy(
        baseline.bearingTemperature,
        margin * 2,
      );
      readings.flowRate *= Math.max(0, 1 - margin * 2);
      break;
    default:
      break;
  }
  if (scenario && scenario !== "Normal") {
    for (const key of [
      "vibrationRms",
      "bearingTemperature",
      "motorCurrent",
      "suctionPressure",
      "dischargePressure",
      "flowRate",
      "noiseLevel",
    ] as const) {
      readings[key] = Number(readings[key].toFixed(2));
    }
  }
  return readings;
}

function hasSignificantVibrationRise(context: RuleContext): boolean {
  return (
    context.readings.vibrationRms - context.baseline.vibrationRms >
    MACHINE_GROUPS[context.group].bc * 0.25
  );
}

function isElevatedVibration(context: RuleContext): boolean {
  const zone = classifyVibration(context.readings.vibrationRms, context.group);
  return (
    zone === "C" ||
    zone === "D" ||
    hasSignificantVibrationRise(context)
  );
}

function isAboveMargin(value: number, baseline: number, margin: number): boolean {
  if (baseline === 0) return value > 0;
  return value - baseline > Math.abs(baseline) * (margin / 100);
}

function isBelowMargin(value: number, baseline: number, margin: number): boolean {
  if (baseline === 0) return value < 0;
  return baseline - value > Math.abs(baseline) * (margin / 100);
}

function pressureChanged(context: RuleContext): boolean {
  return (
    isAboveMargin(
      context.readings.suctionPressure,
      context.baseline.suctionPressure,
      context.marginPercent,
    ) ||
    isBelowMargin(
      context.readings.suctionPressure,
      context.baseline.suctionPressure,
      context.marginPercent,
    ) ||
    isAboveMargin(
      context.readings.dischargePressure,
      context.baseline.dischargePressure,
      context.marginPercent,
    ) ||
    isBelowMargin(
      context.readings.dischargePressure,
      context.baseline.dischargePressure,
      context.marginPercent,
    )
  );
}

function leakageRank(level: LeakageLevel): number {
  return { None: 0, Minor: 1, Heavy: 2 }[level];
}
