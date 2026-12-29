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
exports.captureDir = captureDir;
exports.eventId = eventId;
exports.appendEvents = appendEvents;
exports.recordError = recordError;
exports.readErrors = readErrors;
exports.readSessions = readSessions;
exports.pruneJournal = pruneJournal;
exports.recordMemoryEvent = recordMemoryEvent;
exports.recordPlanVerdictEvent = recordPlanVerdictEvent;
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const store_1 = require("../memory/store");
const config_1 = require("./config");
/**
 * Journal local da captura: um arquivo JSONL por sessão em ~/.agentwsmmga/capture/sessions,
 * fora de qualquer repositório. Só metadados e trechos já filtrados; o log original da ferramenta
 * nunca é alterado (o evento guarda só a referência).
 */
function captureDir() {
    return path.join((0, store_1.globalBaseDir)(), 'capture');
}
function sessionsDir() {
    return path.join(captureDir(), 'sessions');
}
function errorsFile() {
    return path.join(captureDir(), 'errors.jsonl');
}
function ensureDir(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}
function eventId(...parts) {
    return crypto.createHash('sha1').update(parts.map(p => String(p ?? '')).join('\u0000')).digest('hex').slice(0, 20);
}
function safeName(value) {
    return value.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
}
function sessionFile(tool, session) {
    return path.join(sessionsDir(), `${tool}__${safeName(session)}.jsonl`);
}
function readLines(file) {
    let text;
    try {
        text = fs.readFileSync(file, 'utf8');
    }
    catch {
        return [];
    }
    const result = [];
    for (const line of text.split('\n')) {
        if (!line.trim())
            continue;
        try {
            result.push(JSON.parse(line));
        }
        catch {
            // linha cortada (gravação interrompida): ignora
        }
    }
    return result;
}
/** Grava os eventos novos (ignorando ids repetidos) e devolve quantos entraram. */
function appendEvents(events) {
    const byFile = new Map();
    for (const event of events) {
        const file = sessionFile(event.tool, event.session.id);
        byFile.set(file, [...(byFile.get(file) ?? []), event]);
    }
    let added = 0;
    for (const [file, list] of byFile) {
        const known = new Set(readLines(file).map(e => e.id));
        const fresh = list.filter(e => !known.has(e.id) && (known.add(e.id), true));
        if (!fresh.length)
            continue;
        ensureDir(path.dirname(file));
        // Cada sessão tem o próprio arquivo e cada evento é uma linha: sessões paralelas não se misturam.
        fs.appendFileSync(file, fresh.map(e => JSON.stringify(e)).join('\n') + '\n', { mode: 0o600 });
        added += fresh.length;
    }
    return added;
}
/** Falha de captura: registrada para aparecer no painel, nunca propagada para a ferramenta. */
function recordError(stage, error, context = {}) {
    try {
        ensureDir(captureDir());
        const entry = {
            time: new Date().toISOString(),
            stage,
            message: (error instanceof Error ? error.message : String(error)).slice(0, 300),
            ...context
        };
        fs.appendFileSync(errorsFile(), JSON.stringify(entry) + '\n', { mode: 0o600 });
    }
    catch {
        // sem disco: não há o que fazer sem atrapalhar a sessão
    }
}
function readErrors(limit = 20) {
    return readLines(errorsFile()).slice(-limit).reverse();
}
function agentsOf(events) {
    const names = events.map(e => String((e.kind === 'skill.invoke' ? e.data.skill : e.kind === 'subagent.start' ? e.data.agentType : '') ?? ''));
    return [...new Set(names.filter(n => /^(?:agent-)?wsmmga-/.test(n)))].sort();
}
/** Sessões com eventos nos últimos `days` dias, da mais recente para a mais antiga. */
function readSessions(options = {}) {
    const since = Date.now() - (options.days ?? 7) * 86_400_000;
    let files;
    try {
        files = fs.readdirSync(sessionsDir()).filter(f => f.endsWith('.jsonl'));
    }
    catch {
        return [];
    }
    const result = [];
    for (const name of files) {
        const file = path.join(sessionsDir(), name);
        if (fs.statSync(file).mtimeMs < since)
            continue;
        const events = readLines(file).sort((a, b) => a.time.localeCompare(b.time));
        if (!events.length)
            continue;
        const head = events[0];
        if (options.session && head.session.id !== options.session)
            continue;
        const counts = {};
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
function pruneJournal(days) {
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
    }
    catch {
        // pasta ainda não existe
    }
    return removed;
}
/** Proposta e aprovação de memória feitas pela CLI ou pelo painel: a fonte mais confiável de "quem decidiu". */
function recordMemoryEvent(kind, memory, repoRoot) {
    try {
        if (!(0, config_1.resolveCapture)(repoRoot).enabled)
            return;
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
    }
    catch (err) {
        recordError('memory-event', err);
    }
}
/** Veredito do usuário numa parada do modo autônomo: alimenta a taxa de acerto das personas. */
function recordPlanVerdictEvent(plan, stop, result, repoRoot) {
    try {
        if (!(0, config_1.resolveCapture)(repoRoot).enabled)
            return;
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
    }
    catch (err) {
        recordError('plan-verdict', err);
    }
}
