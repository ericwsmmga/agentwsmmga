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
exports.createApp = createApp;
const accuracy_1 = require("../stats/accuracy");
const view_1 = require("../decisions/view");
const fs = __importStar(require("fs"));
const http = __importStar(require("http"));
const path = __importStar(require("path"));
const generate_1 = require("../generate");
const claude_code_1 = require("../capture/adapters/claude-code");
const config_1 = require("../capture/config");
const inbox_1 = require("../capture/inbox");
const install_1 = require("../capture/install");
const journal_1 = require("../capture/journal");
const store_1 = require("../memory/store");
const types_1 = require("../memory/types");
const packs_1 = require("../packs");
const personas_1 = require("../personas");
const activity_1 = require("./activity");
const scan_1 = require("./scan");
class HttpError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
const MAX_BODY = 64 * 1024;
const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.json': 'application/json; charset=utf-8'
};
/** Impede que outro site abra o painel num iframe (clique induzido) e que o navegador adivinhe o tipo do conteúdo. */
const SECURITY_HEADERS = {
    'Content-Security-Policy': "frame-ancestors 'none'",
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff'
};
function send(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
}
async function readJson(req) {
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
        throw new HttpError(415, 'Envie o corpo como application/json.');
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY)
            throw new HttpError(413, 'Corpo grande demais.');
        chunks.push(chunk);
    }
    try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    }
    catch {
        throw new HttpError(400, 'JSON inválido.');
    }
}
/** Só aceita pastas absolutas que existem: o painel nunca cria nem adivinha caminhos. */
function existingDir(value, field) {
    if (typeof value !== 'string' || !path.isAbsolute(value))
        throw new HttpError(400, `${field} deve ser um caminho absoluto.`);
    const resolved = path.resolve(value);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory())
        throw new HttpError(400, `Pasta não encontrada: ${resolved}`);
    return resolved;
}
/**
 * Proteção para um servidor que só escuta em 127.0.0.1: recusa Host de outro domínio (DNS rebinding)
 * e Origin de outro site (requisições forjadas a partir do navegador).
 */
function trustedRequest(req, port) {
    const allowed = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!allowed.includes(String(req.headers.host ?? '')))
        return false;
    const origin = req.headers.origin;
    return origin === undefined || allowed.some(a => origin === `http://${a}`);
}
function serveStatic(staticDir, urlPath, res) {
    const root = path.resolve(staticDir);
    const index = path.join(root, 'index.html');
    let file = path.resolve(root, '.' + decodeURIComponent(urlPath));
    if (!file.startsWith(root + path.sep) && file !== root)
        file = index;
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory())
        file = index;
    if (!fs.existsSync(file)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Front-end não encontrado. Rode "npm run build:web" no repositório do agentwsmmga.');
        return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
}
function createApp(options) {
    let port = 0;
    async function knownProjects() {
        const activity = await (0, activity_1.readActivity)({ claudeHome: options.claudeHome, days: 30 });
        return [...new Set([options.defaultProject, ...activity.projects])].filter(p => fs.existsSync(p));
    }
    async function route(req, res) {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const method = req.method ?? 'GET';
        if (!url.pathname.startsWith('/api/')) {
            if (method !== 'GET')
                throw new HttpError(405, 'Método não permitido.');
            return serveStatic(options.staticDir, url.pathname, res);
        }
        if (method === 'GET' && url.pathname === '/api/meta') {
            return send(res, 200, {
                version: options.version,
                home: options.home,
                defaultProject: options.defaultProject,
                packs: packs_1.PACKS.map(id => ({ id, label: personas_1.PACK_LABELS[id], agents: (0, personas_1.buildAgents)('', '', [id]).map(a => a.id) })),
                envs: generate_1.ALL_ENVS.map(id => ({ id, label: (0, scan_1.environmentLabels)()[id] })),
                types: types_1.MEMORY_TYPES.map(id => ({ id, label: types_1.TYPE_LABELS[id] })),
                statuses: types_1.MEMORY_STATUSES
            });
        }
        if (method === 'GET' && url.pathname === '/api/activity') {
            const days = Math.min(Math.max(Number(url.searchParams.get('days') ?? 7) || 7, 1), 90);
            return send(res, 200, await (0, activity_1.readActivity)({ claudeHome: options.claudeHome, days, worktreeChanges: true }));
        }
        if (method === 'GET' && url.pathname === '/api/projects') {
            const projects = await knownProjects();
            return send(res, 200, projects.map(dir => ({
                dir,
                name: path.basename(dir),
                hasMemory: fs.existsSync(path.join(dir, '.agentwsmmga', 'memory'))
            })));
        }
        if (method === 'GET' && url.pathname === '/api/agents') {
            const extra = url.searchParams.get('project');
            const projects = await knownProjects();
            if (extra)
                projects.push(existingDir(extra, 'project'));
            return send(res, 200, (0, scan_1.scanInstalled)(options.home, projects));
        }
        if (method === 'GET' && url.pathname === '/api/memories') {
            const repo = (0, store_1.resolveRepo)(existingDir(url.searchParams.get('repo') ?? options.defaultProject, 'repo'));
            const { memories, warnings } = (0, store_1.loadMemories)(repo);
            return send(res, 200, {
                repo,
                warnings,
                memories: memories
                    .map(m => ({ ...m, file: m.scope === 'repo' ? path.relative(repo.root, m.file) : m.file }))
                    .sort((a, b) => b.updated.localeCompare(a.updated))
            });
        }
        if (method === 'GET' && url.pathname === '/api/decisions') {
            const repo = (0, store_1.resolveRepo)(existingDir(url.searchParams.get('repo') ?? options.defaultProject, 'repo'));
            return send(res, 200, { repo, ...(0, view_1.buildDecisionsView)(repo) });
        }
        if (method === 'POST' && url.pathname === '/api/plans/approve') {
            const body = await readJson(req);
            const repo = (0, store_1.resolveRepo)(existingDir(body.repo, 'repo'));
            const { plan, approved } = (0, view_1.approvePlanDecisions)(repo, String(body.plan ?? ''));
            for (const memory of approved)
                (0, journal_1.recordMemoryEvent)('memory.decided', memory, repo.root);
            return send(res, 200, { plan: plan.id, approved: approved.map(m => m.id) });
        }
        if (method === 'POST' && url.pathname === '/api/memories/replace') {
            const body = await readJson(req);
            const title = String(body.title ?? '').trim();
            const text = String(body.body ?? '').trim();
            if (!title || !text)
                throw new HttpError(400, 'Informe o título e o texto da nova decisão.');
            const repo = (0, store_1.resolveRepo)(existingDir(body.repo, 'repo'));
            const memory = (0, view_1.replaceDecision)(repo, String(body.id ?? ''), title, text);
            (0, journal_1.recordMemoryEvent)('memory.decided', memory, repo.root);
            return send(res, 200, { id: memory.id, supersedes: memory.supersedes });
        }
        if (method === 'GET' && url.pathname === '/api/accuracy') {
            const repo = (0, store_1.resolveRepo)(existingDir(url.searchParams.get('repo') ?? options.defaultProject, 'repo'));
            return send(res, 200, { repo, ...(0, accuracy_1.computeAccuracy)(repo) });
        }
        if (method === 'POST' && url.pathname === '/api/memories/status') {
            const body = await readJson(req);
            if (!(0, types_1.isMemoryStatus)(String(body.status)))
                throw new HttpError(400, `Status inválido. Use: ${types_1.MEMORY_STATUSES.join(', ')}`);
            const repo = (0, store_1.resolveRepo)(existingDir(body.repo, 'repo'));
            const memory = (0, store_1.setMemoryStatus)(repo, String(body.id ?? ''), body.status, body.by || undefined);
            (0, journal_1.recordMemoryEvent)('memory.decided', memory, repo.root);
            return send(res, 200, { id: memory.id, status: memory.status });
        }
        if (method === 'POST' && url.pathname === '/api/memories/index') {
            const body = await readJson(req);
            const file = (0, store_1.writeIndex)((0, store_1.resolveRepo)(existingDir(body.repo, 'repo')));
            return send(res, 200, { file });
        }
        if (method === 'POST' && url.pathname === '/api/generate') {
            const body = await readJson(req);
            const envs = Array.isArray(body.envs) ? body.envs.map(String) : [];
            const packs = Array.isArray(body.packs) ? body.packs.map(String) : [];
            if (!envs.length || envs.some((e) => !(0, generate_1.isEnvironment)(e)))
                throw new HttpError(400, `Ambientes inválidos. Use: ${generate_1.ALL_ENVS.join(', ')}`);
            if (!packs.length || packs.some((p) => !(0, packs_1.isPack)(p)))
                throw new HttpError(400, `Packs inválidos. Use: ${packs_1.PACKS.join(', ')}`);
            const scope = body.scope === 'global' ? 'global' : 'project';
            const result = (0, generate_1.generate)({
                envs,
                packs,
                scope,
                name: String(body.name ?? '').slice(0, 80),
                tone: String(body.tone ?? '').slice(0, 80),
                dir: scope === 'project' ? existingDir(body.dir, 'dir') : undefined,
                home: options.home,
                clean: body.clean === true,
                autonomy: body.autonomy === 'guiada' ? 'guiada' : 'autonoma'
            });
            return send(res, 200, {
                agents: result.agents.map(a => a.id),
                skillRoots: [...result.skillRoots.keys()],
                subagentsDir: result.subagentsDir ?? null,
                removed: result.removed
            });
        }
        if (method === 'POST' && url.pathname === '/api/uninstall') {
            const body = await readJson(req);
            const scope = body.scope === 'global' ? 'global' : 'project';
            const removed = (0, generate_1.uninstall)({
                scope,
                dir: scope === 'project' ? existingDir(body.dir, 'dir') : undefined,
                home: options.home,
                legacyOnly: body.legacyOnly === true
            });
            return send(res, 200, { removed });
        }
        /* ---------- captura de sessões ---------- */
        if (method === 'GET' && url.pathname === '/api/capture') {
            const projects = await knownProjects();
            return send(res, 200, {
                settings: (0, config_1.readGlobalCapture)(),
                journal: (0, journal_1.captureDir)(),
                hooks: [
                    (0, install_1.hooksStatus)({ scope: 'global', home: options.home }),
                    ...projects.filter(p => p !== options.home).map(dir => (0, install_1.hooksStatus)({ scope: 'project', dir }))
                ],
                sessions: (0, journal_1.readSessions)({ days: 7, maxEvents: 0 }).length,
                pending: (0, inbox_1.listCandidates)('pending').length,
                errors: (0, journal_1.readErrors)(20)
            });
        }
        if (method === 'POST' && url.pathname === '/api/capture/settings') {
            const body = await readJson(req);
            const patch = {};
            if (typeof body.enabled === 'boolean')
                patch.enabled = body.enabled;
            if (typeof body.excerpts === 'boolean')
                patch.excerpts = body.excerpts;
            if (!Object.keys(patch).length)
                throw new HttpError(400, 'Envie enabled e/ou excerpts (true ou false).');
            return send(res, 200, (0, config_1.writeGlobalCapture)(patch));
        }
        if (method === 'POST' && url.pathname === '/api/capture/hooks') {
            const body = await readJson(req);
            const scope = body.scope === 'global' ? 'global' : 'project';
            const target = { scope, dir: scope === 'project' ? existingDir(body.dir, 'dir') : undefined, home: options.home };
            if (body.action === 'install')
                return send(res, 200, (0, install_1.installHooks)(target));
            if (body.action === 'uninstall')
                return send(res, 200, (0, install_1.uninstallHooks)(target));
            throw new HttpError(400, 'action deve ser install ou uninstall.');
        }
        if (method === 'POST' && url.pathname === '/api/capture/import') {
            const body = await readJson(req);
            if (!(0, config_1.readGlobalCapture)().enabled)
                throw new HttpError(409, 'A captura está desligada.');
            const days = Math.min(Math.max(Number(body.days ?? 7) || 7, 1), 90);
            return send(res, 200, await (0, claude_code_1.importTranscripts)({ claudeHome: options.claudeHome, days }));
        }
        if (method === 'GET' && url.pathname === '/api/capture/sessions') {
            const days = Math.min(Math.max(Number(url.searchParams.get('days') ?? 7) || 7, 1), 90);
            return send(res, 200, (0, journal_1.readSessions)({ days, maxEvents: 100 }));
        }
        if (method === 'GET' && url.pathname === '/api/capture/inbox') {
            const list = (0, inbox_1.listCandidates)(url.searchParams.get('all') ? undefined : 'pending');
            const cache = new Map();
            return send(res, 200, list.map(c => {
                let memories = cache.get(c.project);
                if (!memories) {
                    memories = path.isAbsolute(c.project) && fs.existsSync(c.project) ? (0, store_1.loadMemories)((0, store_1.resolveRepo)(c.project)).memories : [];
                    cache.set(c.project, memories);
                }
                const similar = c.status === 'pending'
                    ? (0, store_1.findSimilar)(memories, c.title, c.body, 0.4).slice(0, 3).map(s => ({ id: s.memory.id, title: s.memory.title, status: s.memory.status, score: Math.round(s.score * 100) }))
                    : [];
                return { ...c, projectExists: memories.length > 0 || (path.isAbsolute(c.project) && fs.existsSync(c.project)), similar };
            }));
        }
        if (method === 'POST' && url.pathname === '/api/capture/inbox/promote') {
            const body = await readJson(req);
            const scope = body.scope === 'global' ? 'global' : body.scope === 'repo' ? 'repo' : undefined;
            try {
                const { memory } = (0, inbox_1.promoteCandidate)(String(body.id ?? ''), {
                    type: body.type ? String(body.type) : undefined,
                    title: body.title ? String(body.title).slice(0, 200) : undefined,
                    body: body.body ? String(body.body).slice(0, 4000) : undefined,
                    scope,
                    allowDuplicate: body.allowDuplicate === true
                });
                return send(res, 200, { id: memory.id, status: memory.status, scope: memory.scope, file: memory.file });
            }
            catch (err) {
                if (err instanceof store_1.DuplicateMemoryError)
                    throw new HttpError(409, err.message);
                throw err;
            }
        }
        if (method === 'POST' && url.pathname === '/api/capture/inbox/discard') {
            const body = await readJson(req);
            return send(res, 200, (0, inbox_1.discardCandidate)(String(body.id ?? '')));
        }
        throw new HttpError(404, 'Rota não encontrada.');
    }
    const server = http.createServer((req, res) => {
        for (const [name, value] of Object.entries(SECURITY_HEADERS))
            res.setHeader(name, value);
        if (!trustedRequest(req, port)) {
            send(res, 403, { error: 'Requisição recusada: o painel só atende 127.0.0.1/localhost.' });
            return;
        }
        route(req, res).catch(err => {
            const status = err instanceof HttpError ? err.status : 400;
            send(res, status, { error: err instanceof Error ? err.message : String(err) });
        });
    });
    return {
        server,
        listen(requestedPort) {
            return new Promise((resolve, reject) => {
                server.once('error', reject);
                server.listen(requestedPort, '127.0.0.1', () => {
                    const address = server.address();
                    port = typeof address === 'object' && address ? address.port : requestedPort;
                    resolve(port);
                });
            });
        },
        close() {
            return new Promise(resolve => server.close(() => resolve()));
        }
    };
}
