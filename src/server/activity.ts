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

export interface SessionSummary {
  sessionId: string;
  project: string;
  lastActivity: string;
  /** Log alterado há pouco: a sessão provavelmente está rodando agora. */
  active: boolean;
  agents: string[];
}

export interface ActivityResult {
  events: ActivityEvent[];
  sessions: SessionSummary[];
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
}

const OURS = /^(?:agent-)?wsmmga-[a-z0-9-]+$/;
const SLASH = /<command-name>\/?((?:agent-)?wsmmga-[a-z0-9-]+)<\/command-name>/;

function eventsFromLine(line: string): Omit<ActivityEvent, 'pack'>[] {
  let obj: any;
  try {
    obj = JSON.parse(line);
  } catch {
    return [];
  }
  const base = { time: String(obj.timestamp ?? ''), sessionId: String(obj.sessionId ?? ''), project: String(obj.cwd ?? '') };
  const out: Omit<ActivityEvent, 'pack'>[] = [];
  const content = obj.message?.content;

  if (obj.type === 'assistant' && Array.isArray(content)) {
    for (const part of content) {
      if (part?.type !== 'tool_use') continue;
      if (part.name === 'Skill' && OURS.test(String(part.input?.skill ?? ''))) {
        out.push({ ...base, kind: 'skill', name: part.input.skill });
      }
      if ((part.name === 'Agent' || part.name === 'Task') && OURS.test(String(part.input?.subagent_type ?? ''))) {
        out.push({ ...base, kind: 'subagent', name: part.input.subagent_type });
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

/** Pastas temporárias de sessão do app desktop não são projetos do usuário. */
function isAppScratch(dir: string): boolean {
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
    return { events: [], sessions: [], projects: [], scannedFiles: 0 };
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
    const found: ActivityEvent[] = [];
    const stream = fs.createReadStream(file, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
      // Filtro barato antes do JSON.parse: a maioria das linhas não fala do agentwsmmga.
      if (!line.includes('wsmmga-')) continue;
      for (const ev of eventsFromLine(line)) found.push({ ...ev, pack: packOf(ev.name) ?? '' });
    }
    const project = found.find(e => e.project)?.project || await firstCwd(file);
    if (project && !isAppScratch(project)) projects.add(project);
    if (!found.length) continue;

    const sessionId = found[0].sessionId || path.basename(file, '.jsonl');
    found.forEach(e => {
      e.project = e.project || project;
      e.sessionId = e.sessionId || sessionId;
    });
    events.push(...found);
    sessions.push({
      sessionId,
      project,
      lastActivity: new Date(mtime).toISOString(),
      active: now - mtime <= activeWindow,
      agents: [...new Set(found.map(e => e.name))]
    });
  }

  events.sort((a, b) => b.time.localeCompare(a.time));
  return { events, sessions, projects: [...projects].sort(), scannedFiles: selected.length };
}
