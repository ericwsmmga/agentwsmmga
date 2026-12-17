import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { packOf } from '../packs';

/** Uma chamada de skill ou subagente do agentwsmmga encontrada nos logs locais do Claude Code. */
export interface ActivityEvent {
  time: string;
  sessionId: string;
  project: string;
  kind: 'skill' | 'subagent' | 'comando';
  name: string;
  pack: string;
}

export type NodeStatus = 'trabalhando' | 'concluido' | 'parado';

export interface WorktreeInfo {
  path: string;
  branch: string;
  /** A pasta ainda existe (o Claude Code apaga worktrees sem alterações). */
  exists: boolean;
  /** Arquivos alterados na worktree (git status, no máximo 12). */
  changes: string[];
}

/** Um nó da árvore de uma sessão: skill (ou comando) e os subagentes que ela chamou. */
export interface TreeNode {
  id: string;
  kind: ActivityEvent['kind'];
  name: string;
  pack: string;
  time: string;
  status: NodeStatus;
  /** Descrição da tarefa passada ao subagente. */
  description?: string;
  /** Última ferramenta usada (ex.: "Edit · GameScene.ts"). */
  lastAction?: string;
  lastActionAt?: string;
  worktree?: WorktreeInfo;
  children: TreeNode[];
}

export interface SessionSummary {
  sessionId: string;
  project: string;
  /** Título da conversa, quando o app deu um. */
  title: string;
  lastActivity: string;
  /** Log alterado há pouco: a sessão provavelmente está rodando agora. */
  active: boolean;
  agents: string[];
  /** Última ferramenta usada pelo chat principal. */
  lastAction?: string;
  tree: TreeNode[];
}

/** Resumo de um projeto: quantas sessões e chamadas, quem está rodando e quais packs usou. */
export interface ProjectSummary {
  project: string;
  name: string;
  sessions: number;
  activeSessions: number;
  events: number;
  /** Skills e subagentes trabalhando agora. */
  working: number;
  lastActivity: string;
  packs: string[];
}

export interface ActivityResult {
  events: ActivityEvent[];
  sessions: SessionSummary[];
  /** Projetos que usaram o agentwsmmga no período, os com sessão rodando primeiro. */
  byProject: ProjectSummary[];
  /** Pastas de projeto vistas nos logs (todas, não só as que usaram o agentwsmmga). */
  projects: string[];
  scannedFiles: number;
}

export interface ActivityOptions {
  /** Pasta do Claude Code (padrão: ~/.claude). */
  claudeHome: string;
  days?: number;
  maxFiles?: number;
  /** Janela, em ms, para considerar a sessão ativa. */
  activeWindowMs?: number;
  now?: number;
  /** Consulta o git das worktrees dos subagentes (arquivos alterados). Padrão: false. */
  worktreeChanges?: boolean;
}

interface RawEvent extends Omit<ActivityEvent, 'pack'> {
  toolUseId?: string;
  description?: string;
}

/** Por quanto tempo depois de chamada uma skill conta como "trabalhando" numa sessão ativa. */
const SKILL_WINDOW_MS = 60 * 60_000;

const OURS = /^(?:agent-)?wsmmga-[a-z0-9-]+$/;
const SLASH = /<command-name>\/?((?:agent-)?wsmmga-[a-z0-9-]+)<\/command-name>/;

function eventsFromLine(line: string): RawEvent[] {
  let obj: any;
  try {
    obj = JSON.parse(line);
  } catch {
    return [];
  }
  const base = { time: String(obj.timestamp ?? ''), sessionId: String(obj.sessionId ?? ''), project: String(obj.cwd ?? '') };
  const out: RawEvent[] = [];
  const content = obj.message?.content;

  if (obj.type === 'assistant' && Array.isArray(content)) {
    for (const part of content) {
      if (part?.type !== 'tool_use') continue;
      if (part.name === 'Skill' && OURS.test(String(part.input?.skill ?? ''))) {
        out.push({ ...base, kind: 'skill', name: part.input.skill });
      }
      if ((part.name === 'Agent' || part.name === 'Task') && OURS.test(String(part.input?.subagent_type ?? ''))) {
        out.push({
          ...base, kind: 'subagent', name: part.input.subagent_type,
          toolUseId: typeof part.id === 'string' ? part.id : undefined,
          description: typeof part.input.description === 'string' ? part.input.description : undefined
        });
      }
    }
  }
  if (obj.type === 'user') {
    const text = typeof content === 'string' ? content
      : Array.isArray(content) ? content.map((c: any) => (typeof c?.text === 'string' ? c.text : '')).join('\n') : '';
    const match = SLASH.exec(text);
    if (match) out.push({ ...base, kind: 'comando', name: match[1] });
  }
  return out;
}

/** Projeto das conversas abertas fora de um projeto (pastas temporárias do app desktop). */
export const APP_SCRATCH_PROJECT = 'app:avulsas';
const APP_SCRATCH_NAME = 'Conversas avulsas do app';

/**
 * Uma worktree do Claude Code (<projeto>/.claude/worktrees/<nome>) conta como o próprio projeto,
 * e um symlink (ex.: ~/Development/app -> software/app) vira o caminho real, para não duplicar projetos.
 */
export function projectRoot(dir: string): string {
  const marker = `${path.sep}.claude${path.sep}worktrees${path.sep}`;
  const index = dir.indexOf(marker);
  const root = index >= 0 ? dir.slice(0, index) : dir;
  try {
    return fs.realpathSync(root);
  } catch {
    return root;
  }
}

function countWorking(nodes: TreeNode[]): number {
  return nodes.reduce((n, node) => n + Number(node.status === 'trabalhando') + countWorking(node.children), 0);
}

/** Agrupa sessões e chamadas por projeto. */
export function summarizeProjects(sessions: SessionSummary[], events: ActivityEvent[]): ProjectSummary[] {
  const map = new Map<string, ProjectSummary>();
  const get = (project: string) => {
    let summary = map.get(project);
    if (!summary) {
      const name = project === APP_SCRATCH_PROJECT ? APP_SCRATCH_NAME : path.basename(project) || project;
      summary = { project, name, sessions: 0, activeSessions: 0, events: 0, working: 0, lastActivity: '', packs: [] };
      map.set(project, summary);
    }
    return summary;
  };
  for (const s of sessions) {
    const summary = get(s.project);
    summary.sessions++;
    summary.activeSessions += Number(s.active);
    summary.working += countWorking(s.tree);
    if (s.lastActivity > summary.lastActivity) summary.lastActivity = s.lastActivity;
  }
  for (const e of events) {
    const summary = get(e.project);
    summary.events++;
    if (e.pack && !summary.packs.includes(e.pack)) summary.packs.push(e.pack);
  }
  return [...map.values()]
    .map(p => ({ ...p, packs: p.packs.sort() }))
    .sort((a, b) => b.activeSessions - a.activeSessions || b.lastActivity.localeCompare(a.lastActivity));
}

/** Pastas temporárias de sessão do app desktop não são projetos do usuário. */
export function isAppScratch(dir: string): boolean {
  return dir.includes(`${path.sep}scratch-workspaces${path.sep}`);
}

async function firstCwd(file: string): Promise<string> {
  const stream = fs.createReadStream(file, { encoding: 'utf8', end: 64 * 1024 });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      const match = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(line);
      if (match) return JSON.parse(`"${match[1]}"`);
    }
  } finally {
    rl.close();
    stream.destroy();
  }
  return '';
}

/** Resume uma chamada de ferramenta em poucas palavras, sem expor conteúdo de arquivos. */
export function describeToolUse(part: any): string {
  const name = String(part?.name ?? '');
  const input = part?.input ?? {};
  const short = (text: string, max = 60) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
  const target = typeof input.file_path === 'string' ? path.basename(input.file_path)
    : typeof input.notebook_path === 'string' ? path.basename(input.notebook_path)
    : typeof input.command === 'string' ? short(input.command.split('\n')[0])
    : typeof input.pattern === 'string' ? short(input.pattern)
    : typeof input.skill === 'string' ? input.skill
    : typeof input.subagent_type === 'string' ? input.subagent_type
    : typeof input.description === 'string' ? short(input.description)
    : typeof input.url === 'string' ? short(input.url)
    : typeof input.query === 'string' ? short(input.query)
    : '';
  return target ? `${name} · ${target}` : name;
}

/** Última chamada de ferramenta de uma linha do log, se houver. */
function lastToolUse(line: string): { action: string; time: string } | null {
  let obj: any;
  try {
    obj = JSON.parse(line);
  } catch {
    return null;
  }
  const content = obj.message?.content;
  if (obj.type !== 'assistant' || !Array.isArray(content)) return null;
  // SubagentHandback é só o subagente devolvendo o relatório: não diz o que ele fez.
  const tools = content.filter((c: any) => c?.type === 'tool_use' && c.name !== 'SubagentHandback');
  return tools.length ? { action: describeToolUse(tools[tools.length - 1]), time: String(obj.timestamp ?? '') } : null;
}

/** Lê só o fim de um arquivo (logs de subagente podem ser grandes). */
function readTail(file: string, bytes = 256 * 1024): string[] {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buffer = Buffer.alloc(size - start);
    fs.readSync(fd, buffer, 0, buffer.length, start);
    const lines = buffer.toString('utf8').split('\n');
    if (start > 0) lines.shift();
    return lines;
  } finally {
    fs.closeSync(fd);
  }
}

function readJson(file: string): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

interface SubagentRun {
  agentId: string;
  finished: boolean;
  description: string;
  worktreePath: string;
  worktreeBranch: string;
  mtime: number;
  lastAction?: { action: string; time: string };
}

/** Metadados que o Claude Code grava por subagente: <sessão>/subagents/agent-<id>.meta.json. */
function readSubagentRuns(sessionDir: string): Map<string, SubagentRun> {
  const runs = new Map<string, SubagentRun>();
  const dir = path.join(sessionDir, 'subagents');
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return runs;
  }
  for (const entry of entries) {
    if (!entry.endsWith('.meta.json')) continue;
    const meta = readJson(path.join(dir, entry));
    if (!meta || typeof meta.toolUseId !== 'string' || !OURS.test(String(meta.agentType ?? ''))) continue;
    const agentId = entry.replace(/^agent-/, '').replace(/\.meta\.json$/, '');
    const log = path.join(dir, `agent-${agentId}.jsonl`);
    let mtime = 0;
    let lastAction: SubagentRun['lastAction'];
    try {
      mtime = fs.statSync(log).mtimeMs;
      const lines = readTail(log);
      for (let i = lines.length - 1; i >= 0 && !lastAction; i--) {
        if (lines[i].includes('"tool_use"')) lastAction = lastToolUse(lines[i]) ?? undefined;
      }
    } catch {
      // Sem log do subagente: fica só com o meta.
    }
    runs.set(meta.toolUseId, {
      agentId,
      finished: meta.finished === true,
      description: String(meta.description ?? ''),
      worktreePath: typeof meta.worktreePath === 'string' ? meta.worktreePath : '',
      worktreeBranch: typeof meta.worktreeBranch === 'string' ? meta.worktreeBranch : '',
      mtime,
      lastAction
    });
  }
  return runs;
}

function worktreeChanges(dir: string): string[] {
  try {
    const out = execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').filter(Boolean).slice(0, 12).map(l => l.trim());
  } catch {
    return [];
  }
}

interface TreeInput {
  found: (ActivityEvent & RawEvent)[];
  runs: Map<string, SubagentRun>;
  sessionActive: boolean;
  now: number;
  activeWindow: number;
  withChanges: boolean;
}

/** Monta a árvore chat → skill → subagente na ordem em que aparecem no log. */
export function buildTree({ found, runs, sessionActive, now, activeWindow, withChanges }: TreeInput): TreeNode[] {
  const roots: TreeNode[] = [];
  let current: TreeNode | null = null;
  found.forEach((ev, index) => {
    const node: TreeNode = {
      id: `${ev.kind}-${index}`, kind: ev.kind, name: ev.name, pack: ev.pack, time: ev.time,
      status: 'concluido', children: []
    };
    if (ev.kind !== 'subagent') {
      roots.push(node);
      current = node;
      return;
    }
    const run = ev.toolUseId ? runs.get(ev.toolUseId) : undefined;
    node.description = run?.description || ev.description;
    if (run) {
      node.id = run.agentId;
      node.status = run.finished ? 'concluido' : now - run.mtime <= Math.max(activeWindow, 10 * 60_000) ? 'trabalhando' : 'parado';
      node.lastAction = run.lastAction?.action;
      node.lastActionAt = run.lastAction?.time;
      if (run.worktreePath) {
        const exists = fs.existsSync(run.worktreePath);
        node.worktree = {
          path: run.worktreePath,
          branch: run.worktreeBranch,
          exists,
          changes: exists && withChanges ? worktreeChanges(run.worktreePath) : []
        };
      }
    } else if (sessionActive && index === found.length - 1) {
      node.status = 'trabalhando';
    }
    if (current) current.children.push(node);
    else roots.push(node);
  });
  // A skill mais recente de uma sessão ativa está trabalhando se foi chamada há pouco ou tem subagente rodando.
  const lastRoot = roots[roots.length - 1];
  const recent = lastRoot && now - Date.parse(lastRoot.time) <= SKILL_WINDOW_MS;
  const busyKids = lastRoot?.children.some(c => c.status === 'trabalhando');
  if (sessionActive && lastRoot && lastRoot.kind !== 'subagent' && (recent || busyKids)) lastRoot.status = 'trabalhando';
  return roots;
}

/**
 * Lê os logs locais do Claude Code (~/.claude/projects/<projeto>/<sessão>.jsonl) e extrai só as chamadas
 * de skills e subagentes do agentwsmmga. Somente leitura; nada sai da máquina.
 */
export async function readActivity(options: ActivityOptions): Promise<ActivityResult> {
  const now = options.now ?? Date.now();
  const since = now - (options.days ?? 7) * 86_400_000;
  const activeWindow = options.activeWindowMs ?? 2 * 60_000;
  const projectsDir = path.join(options.claudeHome, 'projects');

  const files: { file: string; mtime: number }[] = [];
  let dirs: string[] = [];
  try {
    dirs = fs.readdirSync(projectsDir);
  } catch {
    return { events: [], sessions: [], byProject: [], projects: [], scannedFiles: 0 };
  }
  for (const dir of dirs) {
    const full = path.join(projectsDir, dir);
    let entries: string[];
    try {
      entries = fs.readdirSync(full);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.endsWith('.jsonl')) continue;
      const file = path.join(full, entry);
      const mtime = fs.statSync(file).mtimeMs;
      if (mtime >= since) files.push({ file, mtime });
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  const selected = files.slice(0, options.maxFiles ?? 200);

  const events: ActivityEvent[] = [];
  const sessions: SessionSummary[] = [];
  const projects = new Set<string>();

  for (const { file, mtime } of selected) {
    const found: (ActivityEvent & RawEvent)[] = [];
    let lastToolLine = '';
    const stream = fs.createReadStream(file, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
      if (line.includes('"tool_use"') && line.includes('"type":"assistant"')) lastToolLine = line;
      // Filtro barato antes do JSON.parse: a maioria das linhas não fala do agentwsmmga.
      if (!line.includes('wsmmga-')) continue;
      for (const ev of eventsFromLine(line)) found.push({ ...ev, pack: packOf(ev.name) ?? '' });
    }
    // O último diretório real da sessão (ela pode ter começado numa pasta temporária do app).
    found.forEach(e => { if (e.project) e.project = projectRoot(e.project); });
    const project = projectRoot([...found].reverse().find(e => e.project && !isAppScratch(e.project))?.project
      || found.find(e => e.project)?.project || await firstCwd(file));
    if (project && !isAppScratch(project)) projects.add(project);
    if (!found.length) continue;
    // Todas as chamadas de uma sessão contam para o projeto dela; conversas avulsas do app ficam juntas.
    const sessionProject = isAppScratch(project) ? APP_SCRATCH_PROJECT : project;

    const sessionId = found[0].sessionId || path.basename(file, '.jsonl');
    found.forEach(e => {
      e.project = sessionProject;
      e.sessionId = e.sessionId || sessionId;
    });
    const active = now - mtime <= activeWindow;
    const sessionDir = path.join(path.dirname(file), path.basename(file, '.jsonl'));
    const tree = buildTree({
      found, runs: readSubagentRuns(sessionDir), sessionActive: active, now, activeWindow,
      withChanges: options.worktreeChanges === true
    });
    events.push(...found.map(({ toolUseId: _id, description: _desc, ...ev }) => ev));
    sessions.push({
      sessionId,
      project: sessionProject,
      title: String(readJson(path.join(sessionDir, 'custom-title.json'))?.customTitle ?? ''),
      lastActivity: new Date(mtime).toISOString(),
      active,
      agents: [...new Set(found.map(e => e.name))],
      lastAction: lastToolLine ? lastToolUse(lastToolLine)?.action ?? undefined : undefined,
      tree
    });
  }

  events.sort((a, b) => b.time.localeCompare(a.time));
  return { events, sessions, byProject: summarizeProjects(sessions, events), projects: [...projects].sort(), scannedFiles: selected.length };
}
