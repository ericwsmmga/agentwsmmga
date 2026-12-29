export interface Meta {
  version: string;
  home: string;
  defaultProject: string;
  packs: { id: string; label: string; agents: string[] }[];
  envs: { id: string; label: string }[];
  types: { id: string; label: string }[];
  statuses: string[];
}

export interface ActivityEvent { time: string; sessionId: string; project: string; kind: string; name: string; pack: string }
export type NodeStatus = 'trabalhando' | 'concluido' | 'parado';
export interface WorktreeInfo { path: string; branch: string; exists: boolean; changes: string[] }
export interface TreeNode {
  id: string; kind: string; name: string; pack: string; time: string; status: NodeStatus;
  description?: string; lastAction?: string; lastActionAt?: string; worktree?: WorktreeInfo; children: TreeNode[];
}
export interface SessionSummary {
  sessionId: string; project: string; title: string; lastActivity: string; active: boolean; agents: string[];
  lastAction?: string; tree: TreeNode[];
}
export interface ProjectSummary {
  project: string; name: string; sessions: number; activeSessions: number; events: number; working: number; lastActivity: string; packs: string[];
}
export interface Activity { events: ActivityEvent[]; sessions: SessionSummary[]; byProject: ProjectSummary[]; projects: string[]; scannedFiles: number }

export interface InstalledAgent {
  id: string; kind: 'skill' | 'subagent'; pack: string; description: string; scope: 'global' | 'project';
  location: string; envs: string[]; file: string; legacy: boolean; updated: string;
}

/** Destino pré-preenchido na aba Gerar (botão Reinstalar da aba Agentes). */
export interface GeneratePreset { scope: 'global' | 'project'; dir: string; envs: string[]; packs: string[]; clean: boolean }

export interface Project { dir: string; name: string; hasMemory: boolean }

export interface Memory {
  id: string; type: string; status: string; title: string; tags: string[]; pack: string; agents: string[];
  source: string; origin?: string; created: string; updated: string; supersedes: string[]; supersededBy: string; body: string;
  scope: 'repo' | 'global'; file: string;
}

export interface AccuracyRow {
  agent: string; label: string; pack: string;
  decisions: { approved: number; rejected: number; changed: number; pending: number };
  stops: { approved: number; adjusted: number; rejected: number };
  answered: number; rate: number | null; decisionRate: number | null; stopRate: number | null;
}
export interface AccuracyReport {
  total: AccuracyRow; agents: AccuracyRow[]; plans: number;
  recent: { planId: string; title: string; agent: string; stop: string; result: 'aprovado' | 'ajustado' | 'rejeitado'; date: string; first: boolean }[];
}

export interface DecisionItem {
  id: string; title: string; body: string; type: string; status: string; pack: string; tags: string[];
  origin: 'auto' | 'usuario'; agent: string; agentLabel: string; planId: string; source: string;
  created: string; updated: string; supersededBy: string; file: string;
}
export interface PlanSummary {
  id: string; title: string; pack: string; phase: string; author: string; created: string; updated: string; body: string;
  verdicts: { stop: string; result: 'aprovado' | 'ajustado' | 'rejeitado'; date: string }[];
  decisions: { total: number; proposed: number; approved: number; rejected: number; superseded: number };
}
export interface DecisionsView {
  plans: PlanSummary[]; decisions: DecisionItem[];
  standards: { theme: string; items: DecisionItem[] }[];
  conflicts: { decision: DecisionItem; standard: DecisionItem; score: number }[];
}

export interface MemoriesResponse { repo: { root: string; name: string }; warnings: string[]; memories: Memory[] }

export interface CaptureSettings { enabled: boolean; excerpts: boolean; retentionDays: number }
export interface HookStatus { scope: 'global' | 'project'; location: string; file: string; events: string[]; disabled: boolean; error?: string }
export interface CaptureErrorEntry { time: string; stage: string; message: string; tool?: string; session?: string }
export interface CaptureStatus { settings: CaptureSettings; journal: string; hooks: HookStatus[]; sessions: number; pending: number; errors: CaptureErrorEntry[] }
export interface CaptureEvent {
  id: string; tool: string; adapter: string; kind: string; time: string;
  session: { id: string; project: string; title?: string };
  actor?: { type: string; name?: string; pack?: string };
  data: Record<string, string | number | boolean | string[]>; excerpt?: string; redactions?: number;
}
export interface CapturedSession {
  tool: string; session: string; project: string; title: string; first: string; last: string;
  counts: Record<string, number>; agents: string[]; events: CaptureEvent[];
}
export interface Candidate {
  id: string; status: string; created: string; type: string; title: string; body: string; pack: string; project: string; reason: string;
  origin: { tool: string; session: string; event: string; time: string; sessionTitle?: string };
  memoryId?: string; projectExists: boolean; similar: { id: string; title: string; status: string; score: number }[];
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Erro ${res.status}`);
  return data as T;
}

const post = <T,>(url: string, body: unknown) =>
  request<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const api = {
  meta: () => request<Meta>('/api/meta'),
  activity: (days: number) => request<Activity>(`/api/activity?days=${days}`),
  projects: () => request<Project[]>('/api/projects'),
  agents: () => request<InstalledAgent[]>('/api/agents'),
  decisions: (repo: string) => request<DecisionsView>(`/api/decisions?repo=${encodeURIComponent(repo)}`),
  approvePlan: (repo: string, plan: string) => post<{ plan: string; approved: string[] }>('/api/plans/approve', { repo, plan }),
  replaceDecision: (repo: string, id: string, title: string, body: string) => post<{ id: string }>('/api/memories/replace', { repo, id, title, body }),
  accuracy: (repo: string) => request<AccuracyReport>(`/api/accuracy?repo=${encodeURIComponent(repo)}`),
  memories: (repo: string) => request<MemoriesResponse>(`/api/memories?repo=${encodeURIComponent(repo)}`),
  setStatus: (repo: string, id: string, status: string) => post<{ id: string; status: string }>('/api/memories/status', { repo, id, status }),
  generate: (body: { envs: string[]; packs: string[]; scope: string; dir?: string; name: string; tone: string; clean?: boolean; autonomy?: 'autonoma' | 'guiada' }) =>
    post<{ agents: string[]; skillRoots: string[]; subagentsDir: string | null; removed: string[] }>('/api/generate', body),
  capture: () => request<CaptureStatus>('/api/capture'),
  captureSettings: (body: Partial<CaptureSettings>) => post<CaptureSettings>('/api/capture/settings', body),
  captureHooks: (body: { action: 'install' | 'uninstall'; scope: string; dir?: string }) => post<{ file: string }>('/api/capture/hooks', body),
  captureImport: (days: number) => post<{ files: number; sessions: number; events: number; skipped: number; errors: number }>('/api/capture/import', { days }),
  captureSessions: (days: number) => request<CapturedSession[]>(`/api/capture/sessions?days=${days}`),
  inbox: () => request<Candidate[]>('/api/capture/inbox'),
  promote: (body: { id: string; type?: string; title?: string; body?: string; scope?: string; allowDuplicate?: boolean }) =>
    post<{ id: string; status: string; scope: string; file: string }>('/api/capture/inbox/promote', body),
  discard: (id: string) => post<Candidate>('/api/capture/inbox/discard', { id }),
  uninstall: (body: { scope: string; dir?: string; legacyOnly?: boolean }) => post<{ removed: string[] }>('/api/uninstall', body)
};
