import { computeAccuracy } from '../stats/accuracy';
import { approvePlanDecisions, buildDecisionsView, replaceDecision } from '../decisions/view';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { ALL_ENVS, Scope, generate, isEnvironment, uninstall } from '../generate';
import { importTranscripts } from '../capture/adapters/claude-code';
import { readGlobalCapture, writeGlobalCapture } from '../capture/config';
import { discardCandidate, listCandidates, promoteCandidate } from '../capture/inbox';
import { hooksStatus, installHooks, uninstallHooks } from '../capture/install';
import { captureDir, readErrors, readSessions, recordMemoryEvent } from '../capture/journal';
import { DuplicateMemoryError, findSimilar, loadMemories, resolveRepo, setMemoryStatus, writeIndex } from '../memory/store';
import { MEMORY_STATUSES, MEMORY_TYPES, TYPE_LABELS, isMemoryStatus } from '../memory/types';
import { PACKS, isPack } from '../packs';
import { PACK_LABELS, buildAgents } from '../personas';
import { readActivity } from './activity';
import { environmentLabels, scanInstalled } from './scan';

export interface AppOptions {
  /** Diretório do usuário (skills globais). */
  home: string;
  /** Pasta do Claude Code, onde ficam os logs das sessões. */
  claudeHome: string;
  /** Build do front-end (dist/web). */
  staticDir: string;
  /** Projeto aberto por padrão (pasta onde o painel foi iniciado). */
  defaultProject: string;
  version: string;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MAX_BODY = 64 * 1024;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8'
};

/** Impede que outro site abra o painel num iframe (clique induzido) e que o navegador adivinhe o tipo do conteúdo. */
const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff'
};

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req: http.IncomingMessage): Promise<any> {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    throw new HttpError(415, 'Envie o corpo como application/json.');
  }
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Corpo grande demais.');
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}

/** Só aceita pastas absolutas que existem: o painel nunca cria nem adivinha caminhos. */
function existingDir(value: unknown, field: string): string {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new HttpError(400, `${field} deve ser um caminho absoluto.`);
  const resolved = path.resolve(value);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) throw new HttpError(400, `Pasta não encontrada: ${resolved}`);
  return resolved;
}

/**
 * Proteção para um servidor que só escuta em 127.0.0.1: recusa Host de outro domínio (DNS rebinding)
 * e Origin de outro site (requisições forjadas a partir do navegador).
 */
function trustedRequest(req: http.IncomingMessage, port: number): boolean {
  const allowed = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!allowed.includes(String(req.headers.host ?? ''))) return false;
  const origin = req.headers.origin;
  return origin === undefined || allowed.some(a => origin === `http://${a}`);
}

function serveStatic(staticDir: string, urlPath: string, res: http.ServerResponse) {
  const root = path.resolve(staticDir);
  const index = path.join(root, 'index.html');
  let file = path.resolve(root, '.' + decodeURIComponent(urlPath));
  if (!file.startsWith(root + path.sep) && file !== root) file = index;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = index;
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Front-end não encontrado. Rode "npm run build:web" no repositório do agentwsmmga.');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

export function createApp(options: AppOptions) {
  let port = 0;

  async function knownProjects(): Promise<string[]> {
    const activity = await readActivity({ claudeHome: options.claudeHome, days: 30 });
    return [...new Set([options.defaultProject, ...activity.projects])].filter(p => fs.existsSync(p));
  }

  async function route(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const method = req.method ?? 'GET';

    if (!url.pathname.startsWith('/api/')) {
      if (method !== 'GET') throw new HttpError(405, 'Método não permitido.');
      return serveStatic(options.staticDir, url.pathname, res);
    }

    if (method === 'GET' && url.pathname === '/api/meta') {
      return send(res, 200, {
        version: options.version,
        home: options.home,
        defaultProject: options.defaultProject,
        packs: PACKS.map(id => ({ id, label: PACK_LABELS[id], agents: buildAgents('', '', [id]).map(a => a.id) })),
        envs: ALL_ENVS.map(id => ({ id, label: environmentLabels()[id] })),
        types: MEMORY_TYPES.map(id => ({ id, label: TYPE_LABELS[id] })),
        statuses: MEMORY_STATUSES
      });
    }

    if (method === 'GET' && url.pathname === '/api/activity') {
      const days = Math.min(Math.max(Number(url.searchParams.get('days') ?? 7) || 7, 1), 90);
      return send(res, 200, await readActivity({ claudeHome: options.claudeHome, days, worktreeChanges: true }));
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
      if (extra) projects.push(existingDir(extra, 'project'));
      return send(res, 200, scanInstalled(options.home, projects));
    }

    if (method === 'GET' && url.pathname === '/api/memories') {
      const repo = resolveRepo(existingDir(url.searchParams.get('repo') ?? options.defaultProject, 'repo'));
      const { memories, warnings } = loadMemories(repo);
      return send(res, 200, {
        repo,
        warnings,
        memories: memories
          .map(m => ({ ...m, file: m.scope === 'repo' ? path.relative(repo.root, m.file) : m.file }))
          .sort((a, b) => b.updated.localeCompare(a.updated))
      });
    }

    if (method === 'GET' && url.pathname === '/api/decisions') {
      const repo = resolveRepo(existingDir(url.searchParams.get('repo') ?? options.defaultProject, 'repo'));
      return send(res, 200, { repo, ...buildDecisionsView(repo) });
    }

    if (method === 'POST' && url.pathname === '/api/plans/approve') {
      const body = await readJson(req);
      const repo = resolveRepo(existingDir(body.repo, 'repo'));
      const { plan, approved } = approvePlanDecisions(repo, String(body.plan ?? ''));
      for (const memory of approved) recordMemoryEvent('memory.decided', memory, repo.root);
      return send(res, 200, { plan: plan.id, approved: approved.map(m => m.id) });
    }

    if (method === 'POST' && url.pathname === '/api/memories/replace') {
      const body = await readJson(req);
      const title = String(body.title ?? '').trim();
      const text = String(body.body ?? '').trim();
      if (!title || !text) throw new HttpError(400, 'Informe o título e o texto da nova decisão.');
      const repo = resolveRepo(existingDir(body.repo, 'repo'));
      const memory = replaceDecision(repo, String(body.id ?? ''), title, text);
      recordMemoryEvent('memory.decided', memory, repo.root);
      return send(res, 200, { id: memory.id, supersedes: memory.supersedes });
    }

    if (method === 'GET' && url.pathname === '/api/accuracy') {
      const repo = resolveRepo(existingDir(url.searchParams.get('repo') ?? options.defaultProject, 'repo'));
      return send(res, 200, { repo, ...computeAccuracy(repo) });
    }

    if (method === 'POST' && url.pathname === '/api/memories/status') {
      const body = await readJson(req);
      if (!isMemoryStatus(String(body.status))) throw new HttpError(400, `Status inválido. Use: ${MEMORY_STATUSES.join(', ')}`);
      const repo = resolveRepo(existingDir(body.repo, 'repo'));
      const memory = setMemoryStatus(repo, String(body.id ?? ''), body.status, body.by || undefined);
      recordMemoryEvent('memory.decided', memory, repo.root);
      return send(res, 200, { id: memory.id, status: memory.status });
    }

    if (method === 'POST' && url.pathname === '/api/memories/index') {
      const body = await readJson(req);
      const file = writeIndex(resolveRepo(existingDir(body.repo, 'repo')));
      return send(res, 200, { file });
    }

    if (method === 'POST' && url.pathname === '/api/generate') {
      const body = await readJson(req);
      const envs = Array.isArray(body.envs) ? body.envs.map(String) : [];
      const packs = Array.isArray(body.packs) ? body.packs.map(String) : [];
      if (!envs.length || envs.some((e: string) => !isEnvironment(e))) throw new HttpError(400, `Ambientes inválidos. Use: ${ALL_ENVS.join(', ')}`);
      if (!packs.length || packs.some((p: string) => !isPack(p))) throw new HttpError(400, `Packs inválidos. Use: ${PACKS.join(', ')}`);
      const scope: Scope = body.scope === 'global' ? 'global' : 'project';
      const result = generate({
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
      const scope: Scope = body.scope === 'global' ? 'global' : 'project';
      const removed = uninstall({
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
        settings: readGlobalCapture(),
        journal: captureDir(),
        hooks: [
          hooksStatus({ scope: 'global', home: options.home }),
          ...projects.filter(p => p !== options.home).map(dir => hooksStatus({ scope: 'project', dir }))
        ],
        sessions: readSessions({ days: 7, maxEvents: 0 }).length,
        pending: listCandidates('pending').length,
        errors: readErrors(20)
      });
    }

    if (method === 'POST' && url.pathname === '/api/capture/settings') {
      const body = await readJson(req);
      const patch: { enabled?: boolean; excerpts?: boolean } = {};
      if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
      if (typeof body.excerpts === 'boolean') patch.excerpts = body.excerpts;
      if (!Object.keys(patch).length) throw new HttpError(400, 'Envie enabled e/ou excerpts (true ou false).');
      return send(res, 200, writeGlobalCapture(patch));
    }

    if (method === 'POST' && url.pathname === '/api/capture/hooks') {
      const body = await readJson(req);
      const scope = body.scope === 'global' ? 'global' : 'project';
      const target = { scope, dir: scope === 'project' ? existingDir(body.dir, 'dir') : undefined, home: options.home } as const;
      if (body.action === 'install') return send(res, 200, installHooks(target));
      if (body.action === 'uninstall') return send(res, 200, uninstallHooks(target));
      throw new HttpError(400, 'action deve ser install ou uninstall.');
    }

    if (method === 'POST' && url.pathname === '/api/capture/import') {
      const body = await readJson(req);
      if (!readGlobalCapture().enabled) throw new HttpError(409, 'A captura está desligada.');
      const days = Math.min(Math.max(Number(body.days ?? 7) || 7, 1), 90);
      return send(res, 200, await importTranscripts({ claudeHome: options.claudeHome, days }));
    }

    if (method === 'GET' && url.pathname === '/api/capture/sessions') {
      const days = Math.min(Math.max(Number(url.searchParams.get('days') ?? 7) || 7, 1), 90);
      return send(res, 200, readSessions({ days, maxEvents: 100 }));
    }

    if (method === 'GET' && url.pathname === '/api/capture/inbox') {
      const list = listCandidates(url.searchParams.get('all') ? undefined : 'pending');
      const cache = new Map<string, ReturnType<typeof loadMemories>['memories']>();
      return send(res, 200, list.map(c => {
        let memories = cache.get(c.project);
        if (!memories) {
          memories = path.isAbsolute(c.project) && fs.existsSync(c.project) ? loadMemories(resolveRepo(c.project)).memories : [];
          cache.set(c.project, memories);
        }
        const similar = c.status === 'pending'
          ? findSimilar(memories, c.title, c.body, 0.4).slice(0, 3).map(s => ({ id: s.memory.id, title: s.memory.title, status: s.memory.status, score: Math.round(s.score * 100) }))
          : [];
        return { ...c, projectExists: memories.length > 0 || (path.isAbsolute(c.project) && fs.existsSync(c.project)), similar };
      }));
    }

    if (method === 'POST' && url.pathname === '/api/capture/inbox/promote') {
      const body = await readJson(req);
      const scope = body.scope === 'global' ? 'global' : body.scope === 'repo' ? 'repo' : undefined;
      try {
        const { memory } = promoteCandidate(String(body.id ?? ''), {
          type: body.type ? String(body.type) : undefined,
          title: body.title ? String(body.title).slice(0, 200) : undefined,
          body: body.body ? String(body.body).slice(0, 4000) : undefined,
          scope,
          allowDuplicate: body.allowDuplicate === true
        });
        return send(res, 200, { id: memory.id, status: memory.status, scope: memory.scope, file: memory.file });
      } catch (err) {
        if (err instanceof DuplicateMemoryError) throw new HttpError(409, err.message);
        throw err;
      }
    }

    if (method === 'POST' && url.pathname === '/api/capture/inbox/discard') {
      const body = await readJson(req);
      return send(res, 200, discardCandidate(String(body.id ?? '')));
    }

    throw new HttpError(404, 'Rota não encontrada.');
  }

  const server = http.createServer((req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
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
    listen(requestedPort: number): Promise<number> {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(requestedPort, '127.0.0.1', () => {
          const address = server.address();
          port = typeof address === 'object' && address ? address.port : requestedPort;
          resolve(port);
        });
      });
    },
    close(): Promise<void> {
      return new Promise(resolve => server.close(() => resolve()));
    }
  };
}
