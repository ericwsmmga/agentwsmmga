import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { globalBaseDir } from '../memory/store';
import { Memory } from '../memory/types';
import { resolveCapture } from './config';
import { CaptureEvent, CaptureKind, CaptureTool } from './types';

/**
 * Journal local da captura: um arquivo JSONL por sessão em ~/.agentwsmmga/capture/sessions,
 * fora de qualquer repositório. Só metadados e trechos já filtrados; o log original da ferramenta
 * nunca é alterado (o evento guarda só a referência).
 */

export function captureDir(): string {
  return path.join(globalBaseDir(), 'capture');
}

function sessionsDir() {
  return path.join(captureDir(), 'sessions');
}

function errorsFile() {
  return path.join(captureDir(), 'errors.jsonl');
}

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

export function eventId(...parts: (string | number | undefined)[]): string {
  return crypto.createHash('sha1').update(parts.map(p => String(p ?? '')).join('\u0000')).digest('hex').slice(0, 20);
}

function safeName(value: string) {
  return value.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
}

function sessionFile(tool: CaptureTool, session: string) {
  return path.join(sessionsDir(), `${tool}__${safeName(session)}.jsonl`);
}

function readLines(file: string): any[] {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const result: any[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      result.push(JSON.parse(line));
    } catch {
      // linha cortada (gravação interrompida): ignora
    }
  }
  return result;
}

/** Grava os eventos novos (ignorando ids repetidos) e devolve quantos entraram. */
export function appendEvents(events: CaptureEvent[]): number {
  const byFile = new Map<string, CaptureEvent[]>();
  for (const event of events) {
    const file = sessionFile(event.tool, event.session.id);
    byFile.set(file, [...(byFile.get(file) ?? []), event]);
  }
  let added = 0;
  for (const [file, list] of byFile) {
    const known = new Set(readLines(file).map(e => e.id));
    const fresh = list.filter(e => !known.has(e.id) && (known.add(e.id), true));
    if (!fresh.length) continue;
    ensureDir(path.dirname(file));
    // Cada sessão tem o próprio arquivo e cada evento é uma linha: sessões paralelas não se misturam.
    fs.appendFileSync(file, fresh.map(e => JSON.stringify(e)).join('\n') + '\n', { mode: 0o600 });
    added += fresh.length;
  }
  return added;
}

export interface CaptureErrorEntry {
  time: string;
  stage: string;
  message: string;
  tool?: string;
  session?: string;
}

/** Falha de captura: registrada para aparecer no painel, nunca propagada para a ferramenta. */
export function recordError(stage: string, error: unknown, context: { tool?: string; session?: string } = {}) {
  try {
    ensureDir(captureDir());
    const entry: CaptureErrorEntry = {
      time: new Date().toISOString(),
      stage,
      message: (error instanceof Error ? error.message : String(error)).slice(0, 300),
      ...context
    };
    fs.appendFileSync(errorsFile(), JSON.stringify(entry) + '\n', { mode: 0o600 });
  } catch {
    // sem disco: não há o que fazer sem atrapalhar a sessão
  }
}

export function readErrors(limit = 20): CaptureErrorEntry[] {
  return readLines(errorsFile()).slice(-limit).reverse();
}

export interface CapturedSession {
  tool: CaptureTool;
  session: string;
  project: string;
  title: string;
  first: string;
  last: string;
  counts: Partial<Record<CaptureKind, number>>;
  /** Skills e subagentes do agentwsmmga usados na sessão. Vazio = quem respondeu foi a ferramenta, sem persona. */
  agents: string[];
  events: CaptureEvent[];
}

function agentsOf(events: CaptureEvent[]): string[] {
  const names = events.map(e => String((e.kind === 'skill.invoke' ? e.data.skill : e.kind === 'subagent.start' ? e.data.agentType : '') ?? ''));
  return [...new Set(names.filter(n => /^(?:agent-)?wsmmga-/.test(n)))].sort();
}

/** Sessões com eventos nos últimos `days` dias, da mais recente para a mais antiga. */
export function readSessions(options: { days?: number; session?: string; maxEvents?: number } = {}): CapturedSession[] {
  const since = Date.now() - (options.days ?? 7) * 86_400_000;
  let files: string[];
  try {
    files = fs.readdirSync(sessionsDir()).filter(f => f.endsWith('.jsonl'));
  } catch {
    return [];
  }
  const result: CapturedSession[] = [];
  for (const name of files) {
    const file = path.join(sessionsDir(), name);
    if (fs.statSync(file).mtimeMs < since) continue;
    const events = (readLines(file) as CaptureEvent[]).sort((a, b) => a.time.localeCompare(b.time));
    if (!events.length) continue;
    const head = events[0];
    if (options.session && head.session.id !== options.session) continue;
    const counts: Partial<Record<CaptureKind, number>> = {};
    events.forEach(e => (counts[e.kind] = (counts[e.kind] ?? 0) + 1));
    result.push({
      tool: head.tool,
      session: head.session.id,
      project: [...events].reverse().find(e => e.session.project)?.session.project ?? '',
      title: [...events].reverse().find(e => e.session.title)?.session.title ?? '',
      first: head.time,
      last: events[events.length - 1].time,
      counts,
      agents: agentsOf(events),
      events: events.slice(-(options.maxEvents ?? 200))
    });
  }
  return result.sort((a, b) => b.last.localeCompare(a.last));
}

/** Apaga sessões sem eventos novos há mais de `days` dias. */
export function pruneJournal(days: number): number {
  const limit = Date.now() - days * 86_400_000;
  let removed = 0;
  try {
    for (const name of fs.readdirSync(sessionsDir())) {
      const file = path.join(sessionsDir(), name);
      if (fs.statSync(file).mtimeMs < limit) {
        fs.rmSync(file);
        removed++;
      }
    }
  } catch {
    // pasta ainda não existe
  }
  return removed;
}

/** Proposta e aprovação de memória feitas pela CLI ou pelo painel: a fonte mais confiável de "quem decidiu". */
export function recordMemoryEvent(kind: 'memory.proposed' | 'memory.decided', memory: Memory, repoRoot: string) {
  try {
    if (!resolveCapture(repoRoot).enabled) return;
    const time = new Date().toISOString();
    const session = `cli-${time.slice(0, 10)}`;
    appendEvents([{
      v: 1,
      id: eventId('agentwsmmga', kind, memory.id, memory.status, time),
      tool: 'agentwsmmga',
      adapter: 'cli',
      kind,
      time,
      session: { id: session, project: repoRoot, title: 'Memórias (CLI e painel)' },
      actor: { type: 'user' },
      data: { memoryId: memory.id, type: memory.type, status: memory.status, pack: memory.pack, scope: memory.scope, title: memory.title.slice(0, 120) },
      sourceRef: { file: memory.file }
    }]);
  } catch (err) {
    recordError('memory-event', err);
  }
}

/** Veredito do usuário numa parada do modo autônomo: alimenta a taxa de acerto das personas. */
export function recordPlanVerdictEvent(plan: { id: string; title: string; pack: string; author: string; file: string }, stop: string, result: string, repoRoot: string) {
  try {
    if (!resolveCapture(repoRoot).enabled) return;
    const time = new Date().toISOString();
    appendEvents([{
      v: 1,
      id: eventId('agentwsmmga', 'plan.verdict', plan.id, stop, result, time),
      tool: 'agentwsmmga',
      adapter: 'cli',
      kind: 'plan.verdict',
      time,
      session: { id: `cli-${time.slice(0, 10)}`, project: repoRoot, title: 'Memórias (CLI e painel)' },
      actor: { type: 'user' },
      data: { planId: plan.id, stop, result, author: plan.author, pack: plan.pack, title: plan.title.slice(0, 120) },
      sourceRef: { file: plan.file }
    }]);
  } catch (err) {
    recordError('plan-verdict', err);
  }
}
