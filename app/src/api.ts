import type {
  Advisory,
  ApiHealth,
  AuditEvent,
  Alert,
  HealthPoint,
  Language,
  Machine,
  ModeInfo,
  RepairEntry,
} from "./types";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new Error(body?.detail ?? `API request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export const api = {
  health: () => request<{ data_label: string } & ApiHealth>("/api/health"),
  mode: () => request<{ data_label: string } & ModeInfo>("/api/agents/mode"),
  machines: () =>
    request<{ machines: Machine[]; current_day: number }>("/api/machines"),
  alerts: () => request<{ alerts: Alert[] }>("/api/alerts"),
  history: (machineId: string) =>
    request<{ history: HealthPoint[]; alert_line: number }>(
      `/api/machines/${encodeURIComponent(machineId)}/health`,
    ),
  advisory: (machineId: string) =>
    request<{ advisory: Advisory | null }>(
      `/api/machines/${encodeURIComponent(machineId)}/advisory`,
    ),
  draftAdvisory: (machineId: string, language: Language) =>
    request<{ advisory: Advisory }>(
      `/api/machines/${encodeURIComponent(machineId)}/advisory/draft`,
      { method: "POST", body: JSON.stringify({ language }) },
    ),
  approve: (advisoryId: number) =>
    request<{ advisory: Advisory; plan: unknown }>(
      `/api/advisories/${advisoryId}/approve`,
      { method: "POST" },
    ),
  later: (advisoryId: number) =>
    request(`/api/advisories/${advisoryId}/later`, { method: "POST" }),
  soundsOdd: (machineId: string) =>
    request(`/api/machines/${encodeURIComponent(machineId)}/sounds-odd`, {
      method: "POST",
    }),
  repairLog: (machineId: string) =>
    request<{ entries: RepairEntry[] }>(
      `/api/machines/${encodeURIComponent(machineId)}/repair-log`,
    ),
  addRepairNote: (machineId: string, note: string) =>
    request<{ entry: RepairEntry }>(
      `/api/machines/${encodeURIComponent(machineId)}/repair-log`,
      { method: "POST", body: JSON.stringify({ note }) },
    ),
  auditLog: () =>
    request<{ events: AuditEvent[] }>("/api/audit-log?limit=100"),
  step: () =>
    request<{ day: number; alerts: Alert[] }>("/api/simulation/step", {
      method: "POST",
    }),
  reset: () =>
    request<{ current_day: number }>("/api/simulation/reset", {
      method: "POST",
    }),
  injectFault: (machineId: string) =>
    request<{ first_affected_day: number }>("/api/simulation/fault", {
      method: "POST",
      body: JSON.stringify({ machine_id: machineId }),
    }),
};
