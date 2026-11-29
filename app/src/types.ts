export type Language = "en" | "kn" | "hi";

export interface Machine {
  machine_id: string;
  latest_day: number;
  latest_score: number | null;
  alerted: boolean;
}

export interface HealthPoint {
  machine_id: string;
  day: number;
  score: number | null;
  alert_line: number;
  alerted: boolean;
}

export interface Alert {
  alert_id: number;
  machine_id: string;
  day: number;
  score: number;
  advisory_id: number | null;
  advisory_status: string | null;
}

export interface SupportingFeature {
  name: string;
  value: number | null;
  baseline_mean: number | null;
  change_from_baseline: number | null;
}

export interface Diagnosis {
  likely_fault: string;
  evidence_strength: string;
  supporting_feature: SupportingFeature | null;
  explanation: string;
}

export interface Advisory {
  advisory_id: number;
  machine_id: string;
  message: string;
  status: string;
  language: Language;
  mode_label: string;
  repair_window_text: string;
  schedule_label: string;
  diagnosis: Diagnosis;
  plan?: { status: string } | null;
}

export interface RepairEntry {
  repair_log_id: number;
  machine_id: string;
  note: string;
  created_at: string;
}

export interface AuditEvent {
  id: number;
  machine_id: string | null;
  event_type: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ApiHealth {
  seed: number;
  current_day: number;
  total_days: number;
  alert_line: number;
  data_label: string;
}

export interface ModeInfo {
  mode_label: string;
}

export interface ChartDatum {
  day: number;
  score: number | null;
  alert: boolean;
  alertLine: number;
}
