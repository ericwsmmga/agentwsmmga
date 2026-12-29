import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { packOf } from '../../packs';
import { APP_SCRATCH_PROJECT, isAppScratch, projectRoot } from '../../server/activity';
import { resolveCapture } from '../config';
import { extractFromPrompt } from '../extract';
import { addCandidates } from '../inbox';
import { appendEvents, eventId, pruneJournal, readSessions, recordError } from '../journal';
import { safeExcerpt } from '../redact';
import { CaptureData, CaptureEvent, CaptureKind } from '../types';

/**
 * Adapter do Claude Code. Duas entradas, mesmo contrato:
 * - hook: os hooks oficiais chamam `agentwsmmga capture hook` com o JSON do evento no stdin;
 * - transcript: importa dos logs JSONL (backfill e sessões sem hook).
 * Ids derivados do tool_use_id ou do texto fazem o mesmo evento das duas fontes virar um só.
 */

const TOOL = 'claude-code';
const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];

interface Base {
  session: string;
  cwd: string;
  title?: string;
  parent?: { session: string; toolUseId?: string };
  agentType?: string;
}

function projectOf(cwd: string): string {
  if (!cwd) return '';
  const root = projectRoot(cwd);
  return isAppScratch(root) ? APP_SCRATCH_PROJECT : root;
}

function hash(text: string) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

function make(base: Base, kind: CaptureKind, key: string, time: string, data: CaptureData, adapter: 'hook' | 'transcript', extra: Partial<CaptureEvent> = {}): CaptureEvent {
  return {
    v: 1,
    id: eventId(TOOL, base.session, kind, key),
    tool: TOOL,
    adapter,
    kind,
    time,
    session: {
      id: base.session,
      project: projectOf(base.cwd),
      ...(base.cwd ? { cwd: base.cwd } : {}),
      ...(base.title ? { title: base.title } : {}),
      ...(base.parent ? { parent: base.parent } : {})
    },
    actor: base.agentType ? { type: 'subagent', name: base.agentType, pack: packOf(base.agentType) ?? '' } : { type: 'agent' },
    data,
    sourceRef: {},
    ...extra
  };
}

function relative(file: string, cwd: string): string {
  if (!file) return '';
  const rel = cwd && path.isAbsolute(file) ? path.relative(cwd, file) : file;
  return rel.startsWith('..') ? path.basename(file) : rel;
}

function commitSubject(command: string): string {
  const match = /-m\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+))/.exec(command);
  const raw = match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';
  return safeExcerpt(raw.split('\n')[0], 120).text;
}

/** Evento de uma chamada de ferramenta (comum ao hook e ao transcript). */
function toolEvent(base: Base, name: string, input: any, toolUseId: string, time: string, adapter: 'hook' | 'transcript'): CaptureEvent | undefined {
  input = input ?? {};
  if (name === 'Skill' && input.skill) {
    const skill = String(input.skill);
    return make(base, 'skill.invoke', toolUseId, time, { skill, pack: packOf(skill) ?? '' }, adapter, { actor: { type: 'agent', name: skill, pack: packOf(skill) ?? '' } });
  }
  if ((name === 'Agent' || name === 'Task') && input.subagent_type) {
    const agentType = String(input.subagent_type);
    return make(base, 'subagent.start', toolUseId, time, {
      agentType,
      pack: packOf(agentType) ?? '',
      description: safeExcerpt(String(input.description ?? ''), 120).text,
      toolUseId
    }, adapter);
  }
  if (EDIT_TOOLS.includes(name)) {
    const file = relative(String(input.file_path ?? input.notebook_path ?? ''), base.cwd);
    return file ? make(base, 'change.files', toolUseId, time, { tool: name, files: [file] }, adapter) : undefined;
  }
  if (name === 'Bash' && /\bgit\s+(?:-C\s+\S+\s+)?commit\b/.test(String(input.command ?? ''))) {
    return make(base, 'change.commit', toolUseId, time, { subject: commitSubject(String(input.command)) }, adapter);
  }
  return undefined;
}

function textOf(content: any): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  if (content.some(p => p?.type === 'tool_result')) return '';
  return content.filter(p => p?.type === 'text').map(p => String(p.text ?? '')).join('\n');
}

function lastPack(session: string): string {
  const [captured] = readSessions({ days: 30, session, maxEvents: 500 });
  const skill = captured?.events.filter(e => e.kind === 'skill.invoke' && e.data.pack).pop();
  return skill ? String(skill.data.pack) : '';
}

/**
 * Skill nossa chamada por comando digitado (/agent-wsmmga-...). O Claude Code carrega a skill direto, sem passar
 * pela ferramenta Skill, então o único sinal é o próprio pedido: texto cru no hook, tags <command-*> no transcript.
 */
function typedSkill(text: string): { skill: string; args: string } | undefined {
  const tagged = /^\s*<command-(?:message|name)>/.test(text)
    ? /<command-name>\/?((?:agent-)?wsmmga-[a-z0-9-]+)<\/command-name>/.exec(text)
    : null;
  if (tagged) return { skill: tagged[1], args: (/<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? '').trim() };
  const raw = /^\s*\/((?:agent-)?wsmmga-[a-z0-9-]+)(?=\s|$)([\s\S]*)$/.exec(text);
  return raw ? { skill: raw[1], args: raw[2].trim() } : undefined;
}

function typedSkillEvent(base: Base, text: string, time: string, adapter: 'hook' | 'transcript'): CaptureEvent | undefined {
  const typed = typedSkill(text);
  if (!typed) return undefined;
  const pack = packOf(typed.skill) ?? '';
  // Chave pelo conteúdo (sem gravar os argumentos): o mesmo comando visto pelo hook e pelo transcript vira um evento só.
  return make(base, 'skill.invoke', `comando:${hash(`${typed.skill}\n${typed.args}`)}`, time, { skill: typed.skill, pack, via: 'comando' }, adapter,
    { actor: { type: 'agent', name: typed.skill, pack } });
}

function promptEvents(base: Base, text: string, time: string, adapter: 'hook' | 'transcript', options: { excerpts: boolean; extract: boolean }): CaptureEvent {
  const event = make(base, 'prompt.user', hash(text.slice(0, 2000)), time, { chars: text.length }, adapter, { actor: { type: 'user' } });
  if (options.excerpts) {
    const excerpt = safeExcerpt(text);
    event.excerpt = excerpt.text;
    if (excerpt.count) event.redactions = excerpt.count;
  }
  if (options.extract) {
    const found = extractFromPrompt(text);
    if (found.length) {
      const created = addCandidates(found, event, packOf(typedSkill(text)?.skill ?? '') ?? lastPack(base.session));
      event.data.candidates = created.length;
    }
  }
  return event;
}

/* ---------- hook ---------- */

/** Traduz o JSON de um hook do Claude Code. Eventos sem interesse devolvem lista vazia. */
export function hookEvents(payload: any, options: { excerpts: boolean; extract?: boolean; now?: string }): CaptureEvent[] {
  const name = String(payload?.hook_event_name ?? '');
  const session = String(payload?.session_id ?? '');
  if (!name || !session) throw new Error('payload de hook sem hook_event_name ou session_id');
  const time = options.now ?? new Date().toISOString();
  const base: Base = {
    session,
    cwd: String(payload.cwd ?? ''),
    title: payload.session_title ? safeExcerpt(String(payload.session_title), 80).text : undefined,
    agentType: payload.agent_type && payload.agent_id ? String(payload.agent_type) : undefined
  };
  const ref = { hook: name, ...(payload.transcript_path ? { file: String(payload.transcript_path) } : {}) };
  const withRef = (e: CaptureEvent | undefined) => (e ? [{ ...e, sourceRef: ref }] : []);

  switch (name) {
    case 'SessionStart': {
      const source = String(payload.source ?? 'startup');
      return withRef(make(base, 'session.start', source === 'startup' ? '' : `${source}:${time}`, time, { source, ...(payload.model ? { model: String(payload.model) } : {}) }, 'hook'));
    }
    case 'SessionEnd':
      return withRef(make(base, 'session.end', time, time, { reason: String(payload.reason ?? 'other') }, 'hook'));
    case 'UserPromptSubmit':
      return [
        ...withRef(promptEvents(base, String(payload.prompt ?? ''), time, 'hook', { excerpts: options.excerpts, extract: options.extract ?? true })),
        ...withRef(typedSkillEvent(base, String(payload.prompt ?? ''), time, 'hook'))
      ];
    case 'PreToolUse':
    case 'PostToolUse': {
      const tool = String(payload.tool_name ?? '');
      // Skill e delegação contam na hora da chamada; alteração só depois que deu certo.
      const wanted = name === 'PreToolUse' ? ['Skill', 'Agent', 'Task'] : [...EDIT_TOOLS, 'Bash'];
      if (!wanted.includes(tool)) return [];
      return withRef(toolEvent(base, tool, payload.tool_input, String(payload.tool_use_id ?? time), time, 'hook'));
    }
    case 'SubagentStop':
      return withRef(make({ ...base, agentType: undefined }, 'subagent.stop', String(payload.agent_id ?? time), time, {
        agentType: String(payload.agent_type ?? ''),
        pack: packOf(String(payload.agent_type ?? '')) ?? '',
        agentId: String(payload.agent_id ?? '')
      }, 'hook'));
    case 'PreCompact':
      return withRef(make(base, 'context.compact', time.slice(0, 16), time, { trigger: String(payload.trigger ?? 'auto') }, 'hook'));
    case 'Stop': {
      const text = String(payload.last_assistant_message ?? '');
      const event = make(base, 'response.agent', hash(text.slice(0, 2000)) + time, time, { chars: text.length }, 'hook');
      if (options.excerpts && text) {
        const excerpt = safeExcerpt(text);
        event.excerpt = excerpt.text;
        if (excerpt.count) event.redactions = excerpt.count;
      }
      return withRef(event);
    }
    default:
      return [];
  }
}

/**
 * Ponto de entrada do `agentwsmmga capture hook`. Nunca lança erro nem escreve no stdout:
 * no UserPromptSubmit e no SessionStart, o que sai no stdout vira contexto do Claude.
 */
export function runHook(stdin: string): number {
  let payload: any;
  try {
    payload = JSON.parse(stdin || '{}');
  } catch (err) {
    recordError('hook:json', err, { tool: TOOL });
    return 0;
  }
  try {
    const settings = resolveCapture(String(payload.cwd ?? '') || undefined);
    if (!settings.enabled) return 0;
    const events = hookEvents(payload, { excerpts: settings.excerpts });
    if (events.length) appendEvents(events);
    if (payload.hook_event_name === 'SessionStart') pruneJournal(settings.retentionDays);
    return events.length;
  } catch (err) {
    recordError(`hook:${payload?.hook_event_name ?? '?'}`, err, { tool: TOOL, session: payload?.session_id });
    return 0;
  }
}

/* ---------- transcript ---------- */

export interface ImportOptions {
  claudeHome: string;
  days?: number;
  /** Também roda os extractors nos pedidos antigos (padrão: não). */
  extract?: boolean;
  now?: number;
}

export interface ImportResult {
  files: number;
  sessions: number;
  events: number;
  skipped: number;
  errors: number;
}

async function importFile(file: string, options: { excerpts: boolean; extract: boolean }): Promise<{ events: CaptureEvent[]; skipped: boolean }> {
  const events: CaptureEvent[] = [];
  let base: Base | undefined;
  let title = '';
  let lineNo = 0;
  const stream = fs.createReadStream(file, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) {
    lineNo++;
    if (!line.includes('"sessionId"') && !line.includes('custom-title')) continue;
    let entry: any;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.type === 'custom-title' && entry.customTitle) title = safeExcerpt(String(entry.customTitle), 80).text;
    if (!entry.sessionId || !entry.timestamp) continue;
    if (!base) {
      base = { session: String(entry.sessionId), cwd: String(entry.cwd ?? '') };
      if (!resolveCapture(base.cwd || undefined).enabled) return { events: [], skipped: true };
      events.push(make(base, 'session.start', '', entry.timestamp, { source: 'transcript' }, 'transcript'));
    }
    if (entry.cwd) base.cwd = String(entry.cwd);
    const time = String(entry.timestamp);
    const ref = { file, line: lineNo, ...(entry.uuid ? { uuid: String(entry.uuid) } : {}) };

    if (entry.type === 'system' && entry.subtype === 'compact_boundary') {
      const e = make(base, 'context.compact', time.slice(0, 16), time, { trigger: String(entry.compactMetadata?.trigger ?? 'auto') }, 'transcript');
      events.push({ ...e, sourceRef: ref });
    } else if (entry.type === 'user' && !entry.isMeta && !entry.isCompactSummary) {
      const text = textOf(entry.message?.content);
      if (text && !/^\s*</.test(text)) events.push({ ...promptEvents(base, text, time, 'transcript', options), sourceRef: ref });
      const typed = typedSkillEvent(base, text, time, 'transcript');
      if (typed) events.push({ ...typed, sourceRef: ref });
    } else if (entry.type === 'assistant' && Array.isArray(entry.message?.content)) {
      for (const part of entry.message.content) {
        if (part?.type !== 'tool_use') continue;
        const e = toolEvent(base, String(part.name ?? ''), part.input, String(part.id ?? `${time}`), time, 'transcript');
        if (e) events.push({ ...e, sourceRef: ref });
      }
    }
  }
  if (title) events.forEach(e => (e.session.title = title));
  return { events, skipped: false };
}

/** Importa as sessões dos logs do Claude Code para o journal. Idempotente. */
export async function importTranscripts(options: ImportOptions): Promise<ImportResult> {
  const since = (options.now ?? Date.now()) - (options.days ?? 7) * 86_400_000;
  const result: ImportResult = { files: 0, sessions: 0, events: 0, skipped: 0, errors: 0 };
  const projectsDir = path.join(options.claudeHome, 'projects');
  let dirs: string[] = [];
  try {
    dirs = fs.readdirSync(projectsDir);
  } catch {
    return result;
  }
  const settings = resolveCapture();
  for (const dir of dirs) {
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(path.join(projectsDir, dir)).filter(e => e.endsWith('.jsonl'));
    } catch {
      continue;
    }
    for (const entry of entries) {
      const file = path.join(projectsDir, dir, entry);
      if (fs.statSync(file).mtimeMs < since) continue;
      result.files++;
      try {
        const { events, skipped } = await importFile(file, { excerpts: settings.excerpts, extract: options.extract === true });
        if (skipped) {
          result.skipped++;
          continue;
        }
        if (!events.length) continue;
        result.sessions++;
        result.events += appendEvents(events);
      } catch (err) {
        result.errors++;
        recordError('transcript', err, { tool: TOOL, session: entry.replace(/\.jsonl$/, '') });
      }
    }
  }
  return result;
}
