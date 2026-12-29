"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.hookEvents = hookEvents;
exports.runHook = runHook;
exports.importTranscripts = importTranscripts;
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const readline = __importStar(require("readline"));
const packs_1 = require("../../packs");
const activity_1 = require("../../server/activity");
const config_1 = require("../config");
const extract_1 = require("../extract");
const inbox_1 = require("../inbox");
const journal_1 = require("../journal");
const redact_1 = require("../redact");
/**
 * Adapter do Claude Code. Duas entradas, mesmo contrato:
 * - hook: os hooks oficiais chamam `agentwsmmga capture hook` com o JSON do evento no stdin;
 * - transcript: importa dos logs JSONL (backfill e sessões sem hook).
 * Ids derivados do tool_use_id ou do texto fazem o mesmo evento das duas fontes virar um só.
 */
const TOOL = 'claude-code';
const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
function projectOf(cwd) {
    if (!cwd)
        return '';
    const root = (0, activity_1.projectRoot)(cwd);
    return (0, activity_1.isAppScratch)(root) ? activity_1.APP_SCRATCH_PROJECT : root;
}
function hash(text) {
    return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}
function make(base, kind, key, time, data, adapter, extra = {}) {
    return {
        v: 1,
        id: (0, journal_1.eventId)(TOOL, base.session, kind, key),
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
        actor: base.agentType ? { type: 'subagent', name: base.agentType, pack: (0, packs_1.packOf)(base.agentType) ?? '' } : { type: 'agent' },
        data,
        sourceRef: {},
        ...extra
    };
}
function relative(file, cwd) {
    if (!file)
        return '';
    const rel = cwd && path.isAbsolute(file) ? path.relative(cwd, file) : file;
    return rel.startsWith('..') ? path.basename(file) : rel;
}
function commitSubject(command) {
    const match = /-m\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+))/.exec(command);
    const raw = match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';
    return (0, redact_1.safeExcerpt)(raw.split('\n')[0], 120).text;
}
/** Evento de uma chamada de ferramenta (comum ao hook e ao transcript). */
function toolEvent(base, name, input, toolUseId, time, adapter) {
    input = input ?? {};
    if (name === 'Skill' && input.skill) {
        const skill = String(input.skill);
        return make(base, 'skill.invoke', toolUseId, time, { skill, pack: (0, packs_1.packOf)(skill) ?? '' }, adapter, { actor: { type: 'agent', name: skill, pack: (0, packs_1.packOf)(skill) ?? '' } });
    }
    if ((name === 'Agent' || name === 'Task') && input.subagent_type) {
        const agentType = String(input.subagent_type);
        return make(base, 'subagent.start', toolUseId, time, {
            agentType,
            pack: (0, packs_1.packOf)(agentType) ?? '',
            description: (0, redact_1.safeExcerpt)(String(input.description ?? ''), 120).text,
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
function textOf(content) {
    if (typeof content === 'string')
        return content;
    if (!Array.isArray(content))
        return '';
    if (content.some(p => p?.type === 'tool_result'))
        return '';
    return content.filter(p => p?.type === 'text').map(p => String(p.text ?? '')).join('\n');
}
function lastPack(session) {
    const [captured] = (0, journal_1.readSessions)({ days: 30, session, maxEvents: 500 });
    const skill = captured?.events.filter(e => e.kind === 'skill.invoke' && e.data.pack).pop();
    return skill ? String(skill.data.pack) : '';
}
/**
 * Skill nossa chamada por comando digitado (/agent-wsmmga-...). O Claude Code carrega a skill direto, sem passar
 * pela ferramenta Skill, então o único sinal é o próprio pedido: texto cru no hook, tags <command-*> no transcript.
 */
function typedSkill(text) {
    const tagged = /^\s*<command-(?:message|name)>/.test(text)
        ? /<command-name>\/?((?:agent-)?wsmmga-[a-z0-9-]+)<\/command-name>/.exec(text)
        : null;
    if (tagged)
        return { skill: tagged[1], args: (/<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? '').trim() };
    const raw = /^\s*\/((?:agent-)?wsmmga-[a-z0-9-]+)(?=\s|$)([\s\S]*)$/.exec(text);
    return raw ? { skill: raw[1], args: raw[2].trim() } : undefined;
}
function typedSkillEvent(base, text, time, adapter) {
    const typed = typedSkill(text);
    if (!typed)
        return undefined;
    const pack = (0, packs_1.packOf)(typed.skill) ?? '';
    // Chave pelo conteúdo (sem gravar os argumentos): o mesmo comando visto pelo hook e pelo transcript vira um evento só.
    return make(base, 'skill.invoke', `comando:${hash(`${typed.skill}\n${typed.args}`)}`, time, { skill: typed.skill, pack, via: 'comando' }, adapter, { actor: { type: 'agent', name: typed.skill, pack } });
}
function promptEvents(base, text, time, adapter, options) {
    const event = make(base, 'prompt.user', hash(text.slice(0, 2000)), time, { chars: text.length }, adapter, { actor: { type: 'user' } });
    if (options.excerpts) {
        const excerpt = (0, redact_1.safeExcerpt)(text);
        event.excerpt = excerpt.text;
        if (excerpt.count)
            event.redactions = excerpt.count;
    }
    if (options.extract) {
        const found = (0, extract_1.extractFromPrompt)(text);
        if (found.length) {
            const created = (0, inbox_1.addCandidates)(found, event, (0, packs_1.packOf)(typedSkill(text)?.skill ?? '') ?? lastPack(base.session));
            event.data.candidates = created.length;
        }
    }
    return event;
}
/* ---------- hook ---------- */
/** Traduz o JSON de um hook do Claude Code. Eventos sem interesse devolvem lista vazia. */
function hookEvents(payload, options) {
    const name = String(payload?.hook_event_name ?? '');
    const session = String(payload?.session_id ?? '');
    if (!name || !session)
        throw new Error('payload de hook sem hook_event_name ou session_id');
    const time = options.now ?? new Date().toISOString();
    const base = {
        session,
        cwd: String(payload.cwd ?? ''),
        title: payload.session_title ? (0, redact_1.safeExcerpt)(String(payload.session_title), 80).text : undefined,
        agentType: payload.agent_type && payload.agent_id ? String(payload.agent_type) : undefined
    };
    const ref = { hook: name, ...(payload.transcript_path ? { file: String(payload.transcript_path) } : {}) };
    const withRef = (e) => (e ? [{ ...e, sourceRef: ref }] : []);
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
            if (!wanted.includes(tool))
                return [];
            return withRef(toolEvent(base, tool, payload.tool_input, String(payload.tool_use_id ?? time), time, 'hook'));
        }
        case 'SubagentStop':
            return withRef(make({ ...base, agentType: undefined }, 'subagent.stop', String(payload.agent_id ?? time), time, {
                agentType: String(payload.agent_type ?? ''),
                pack: (0, packs_1.packOf)(String(payload.agent_type ?? '')) ?? '',
                agentId: String(payload.agent_id ?? '')
            }, 'hook'));
        case 'PreCompact':
            return withRef(make(base, 'context.compact', time.slice(0, 16), time, { trigger: String(payload.trigger ?? 'auto') }, 'hook'));
        case 'Stop': {
            const text = String(payload.last_assistant_message ?? '');
            const event = make(base, 'response.agent', hash(text.slice(0, 2000)) + time, time, { chars: text.length }, 'hook');
            if (options.excerpts && text) {
                const excerpt = (0, redact_1.safeExcerpt)(text);
                event.excerpt = excerpt.text;
                if (excerpt.count)
                    event.redactions = excerpt.count;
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
function runHook(stdin) {
    let payload;
    try {
        payload = JSON.parse(stdin || '{}');
    }
    catch (err) {
        (0, journal_1.recordError)('hook:json', err, { tool: TOOL });
        return 0;
    }
    try {
        const settings = (0, config_1.resolveCapture)(String(payload.cwd ?? '') || undefined);
        if (!settings.enabled)
            return 0;
        const events = hookEvents(payload, { excerpts: settings.excerpts });
        if (events.length)
            (0, journal_1.appendEvents)(events);
        if (payload.hook_event_name === 'SessionStart')
            (0, journal_1.pruneJournal)(settings.retentionDays);
        return events.length;
    }
    catch (err) {
        (0, journal_1.recordError)(`hook:${payload?.hook_event_name ?? '?'}`, err, { tool: TOOL, session: payload?.session_id });
        return 0;
    }
}
async function importFile(file, options) {
    const events = [];
    let base;
    let title = '';
    let lineNo = 0;
    const stream = fs.createReadStream(file, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
        lineNo++;
        if (!line.includes('"sessionId"') && !line.includes('custom-title'))
            continue;
        let entry;
        try {
            entry = JSON.parse(line);
        }
        catch {
            continue;
        }
        if (entry.type === 'custom-title' && entry.customTitle)
            title = (0, redact_1.safeExcerpt)(String(entry.customTitle), 80).text;
        if (!entry.sessionId || !entry.timestamp)
            continue;
        if (!base) {
            base = { session: String(entry.sessionId), cwd: String(entry.cwd ?? '') };
            if (!(0, config_1.resolveCapture)(base.cwd || undefined).enabled)
                return { events: [], skipped: true };
            events.push(make(base, 'session.start', '', entry.timestamp, { source: 'transcript' }, 'transcript'));
        }
        if (entry.cwd)
            base.cwd = String(entry.cwd);
        const time = String(entry.timestamp);
        const ref = { file, line: lineNo, ...(entry.uuid ? { uuid: String(entry.uuid) } : {}) };
        if (entry.type === 'system' && entry.subtype === 'compact_boundary') {
            const e = make(base, 'context.compact', time.slice(0, 16), time, { trigger: String(entry.compactMetadata?.trigger ?? 'auto') }, 'transcript');
            events.push({ ...e, sourceRef: ref });
        }
        else if (entry.type === 'user' && !entry.isMeta && !entry.isCompactSummary) {
            const text = textOf(entry.message?.content);
            if (text && !/^\s*</.test(text))
                events.push({ ...promptEvents(base, text, time, 'transcript', options), sourceRef: ref });
            const typed = typedSkillEvent(base, text, time, 'transcript');
            if (typed)
                events.push({ ...typed, sourceRef: ref });
        }
        else if (entry.type === 'assistant' && Array.isArray(entry.message?.content)) {
            for (const part of entry.message.content) {
                if (part?.type !== 'tool_use')
                    continue;
                const e = toolEvent(base, String(part.name ?? ''), part.input, String(part.id ?? `${time}`), time, 'transcript');
                if (e)
                    events.push({ ...e, sourceRef: ref });
            }
        }
    }
    if (title)
        events.forEach(e => (e.session.title = title));
    return { events, skipped: false };
}
/** Importa as sessões dos logs do Claude Code para o journal. Idempotente. */
async function importTranscripts(options) {
    const since = (options.now ?? Date.now()) - (options.days ?? 7) * 86_400_000;
    const result = { files: 0, sessions: 0, events: 0, skipped: 0, errors: 0 };
    const projectsDir = path.join(options.claudeHome, 'projects');
    let dirs = [];
    try {
        dirs = fs.readdirSync(projectsDir);
    }
    catch {
        return result;
    }
    const settings = (0, config_1.resolveCapture)();
    for (const dir of dirs) {
        let entries = [];
        try {
            entries = fs.readdirSync(path.join(projectsDir, dir)).filter(e => e.endsWith('.jsonl'));
        }
        catch {
            continue;
        }
        for (const entry of entries) {
            const file = path.join(projectsDir, dir, entry);
            if (fs.statSync(file).mtimeMs < since)
                continue;
            result.files++;
            try {
                const { events, skipped } = await importFile(file, { excerpts: settings.excerpts, extract: options.extract === true });
                if (skipped) {
                    result.skipped++;
                    continue;
                }
                if (!events.length)
                    continue;
                result.sessions++;
                result.events += (0, journal_1.appendEvents)(events);
            }
            catch (err) {
                result.errors++;
                (0, journal_1.recordError)('transcript', err, { tool: TOOL, session: entry.replace(/\.jsonl$/, '') });
            }
        }
    }
    return result;
}
