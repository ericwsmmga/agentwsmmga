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
exports.readActivity = readActivity;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const readline = __importStar(require("readline"));
const packs_1 = require("../packs");
const OURS = /^(?:agent-)?wsmmga-[a-z0-9-]+$/;
const SLASH = /<command-name>\/?((?:agent-)?wsmmga-[a-z0-9-]+)<\/command-name>/;
function eventsFromLine(line) {
    let obj;
    try {
        obj = JSON.parse(line);
    }
    catch {
        return [];
    }
    const base = { time: String(obj.timestamp ?? ''), sessionId: String(obj.sessionId ?? ''), project: String(obj.cwd ?? '') };
    const out = [];
    const content = obj.message?.content;
    if (obj.type === 'assistant' && Array.isArray(content)) {
        for (const part of content) {
            if (part?.type !== 'tool_use')
                continue;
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
            : Array.isArray(content) ? content.map((c) => (typeof c?.text === 'string' ? c.text : '')).join('\n') : '';
        const match = SLASH.exec(text);
        if (match)
            out.push({ ...base, kind: 'comando', name: match[1] });
    }
    return out;
}
/** Pastas temporárias de sessão do app desktop não são projetos do usuário. */
function isAppScratch(dir) {
    return dir.includes(`${path.sep}scratch-workspaces${path.sep}`);
}
async function firstCwd(file) {
    const stream = fs.createReadStream(file, { encoding: 'utf8', end: 64 * 1024 });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    try {
        for await (const line of rl) {
            const match = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(line);
            if (match)
                return JSON.parse(`"${match[1]}"`);
        }
    }
    finally {
        rl.close();
        stream.destroy();
    }
    return '';
}
/**
 * Lê os logs locais do Claude Code (~/.claude/projects/<projeto>/<sessão>.jsonl) e extrai só as chamadas
 * de skills e subagentes do agentwsmmga. Somente leitura; nada sai da máquina.
 */
async function readActivity(options) {
    const now = options.now ?? Date.now();
    const since = now - (options.days ?? 7) * 86_400_000;
    const activeWindow = options.activeWindowMs ?? 2 * 60_000;
    const projectsDir = path.join(options.claudeHome, 'projects');
    const files = [];
    let dirs = [];
    try {
        dirs = fs.readdirSync(projectsDir);
    }
    catch {
        return { events: [], sessions: [], projects: [], scannedFiles: 0 };
    }
    for (const dir of dirs) {
        const full = path.join(projectsDir, dir);
        let entries;
        try {
            entries = fs.readdirSync(full);
        }
        catch {
            continue;
        }
        for (const entry of entries) {
            if (!entry.endsWith('.jsonl'))
                continue;
            const file = path.join(full, entry);
            const mtime = fs.statSync(file).mtimeMs;
            if (mtime >= since)
                files.push({ file, mtime });
        }
    }
    files.sort((a, b) => b.mtime - a.mtime);
    const selected = files.slice(0, options.maxFiles ?? 200);
    const events = [];
    const sessions = [];
    const projects = new Set();
    for (const { file, mtime } of selected) {
        const found = [];
        const stream = fs.createReadStream(file, { encoding: 'utf8' });
        const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
        for await (const line of rl) {
            // Filtro barato antes do JSON.parse: a maioria das linhas não fala do agentwsmmga.
            if (!line.includes('wsmmga-'))
                continue;
            for (const ev of eventsFromLine(line))
                found.push({ ...ev, pack: (0, packs_1.packOf)(ev.name) ?? '' });
        }
        const project = found.find(e => e.project)?.project || await firstCwd(file);
        if (project && !isAppScratch(project))
            projects.add(project);
        if (!found.length)
            continue;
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
