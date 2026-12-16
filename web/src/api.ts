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
  source: string; created: string; updated: string; supersedes: string[]; supersededBy: string; body: string;
  scope: 'repo' | 'global'; file: string;
}

export interface MemoriesResponse { repo: { root: string; name: string }; warnings: string[]; memories: Memory[] }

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
  memories: (repo: string) => request<MemoriesResponse>(`/api/memories?repo=${encodeURIComponent(repo)}`),
  setStatus: (repo: string, id: string, status: string) => post<{ id: string; status: string }>('/api/memories/status', { repo, id, status }),
  generate: (body: { envs: string[]; packs: string[]; scope: string; dir?: string; name: string; tone: string; clean?: boolean }) =>
    post<{ agents: string[]; skillRoots: string[]; subagentsDir: string | null; removed: string[] }>('/api/generate', body),
  uninstall: (body: { scope: string; dir?: string; legacyOnly?: boolean }) => post<{ removed: string[] }>('/api/uninstall', body)
};
