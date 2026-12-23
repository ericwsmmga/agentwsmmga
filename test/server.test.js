const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const { createApp } = require('../dist/server/app');
const { readActivity } = require('../dist/server/activity');
const { scanInstalled } = require('../dist/server/scan');
const { runUi } = require('../dist/server/command');
const { addMemory, resolveRepo } = require('../dist/memory/store');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-server-'));

let base, home, claudeHome, project, staticDir, app, port;

function writeSession(projectDir, sessionId, lines, mtime) {
  const dir = path.join(claudeHome, 'projects', projectDir.replace(/[\\/]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${sessionId}.jsonl`);
  fs.writeFileSync(file, lines.map(l => JSON.stringify(l)).join('\n') + '\n');
  if (mtime) fs.utimesSync(file, mtime / 1000, mtime / 1000);
  return file;
}

function call(method, urlPath, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, method, path: urlPath,
      headers: { host: `127.0.0.1:${port}`, ...(data ? { 'content-type': 'application/json' } : {}), ...headers }
    }, res => {
      let text = '';
      res.on('data', c => (text += c));
      res.on('end', () => {
        let json;
        try { json = JSON.parse(text); } catch { json = undefined; }
        resolve({ status: res.statusCode, json, text, type: res.headers['content-type'], headers: res.headers });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

before(async () => {
  base = fs.realpathSync(tmp());
  home = path.join(base, 'home');
  claudeHome = path.join(home, '.claude');
  project = path.join(base, 'jogo');
  staticDir = path.join(base, 'web');
  fs.mkdirSync(path.join(project, '.git'), { recursive: true });
  fs.mkdirSync(path.join(staticDir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<html>painel</html>');
  fs.writeFileSync(path.join(staticDir, 'assets', 'app.js'), 'console.log(1)');
  process.env.AGENTWSMMGA_HOME = path.join(base, 'agentwsmmga-home');

  const now = Date.now();
  const ago = ms => new Date(now - ms).toISOString();
  writeSession(project, 'sessao-ativa', [
    { type: 'user', cwd: project, sessionId: 'sessao-ativa', timestamp: ago(180_000), message: { content: '<command-name>/agent-wsmmga-games-gd</command-name>' } },
    { type: 'assistant', cwd: project, sessionId: 'sessao-ativa', timestamp: ago(120_000), message: { content: [
      { type: 'tool_use', id: 'toolu_1', name: 'Agent', input: { subagent_type: 'wsmmga-games-researcher', description: 'Pesquisar referências' } },
      { type: 'tool_use', name: 'Skill', input: { skill: 'outra-skill' } }
    ] } },
    { type: 'assistant', cwd: project, sessionId: 'sessao-ativa', timestamp: ago(60_000), message: { content: [
      { type: 'tool_use', name: 'Read', input: { file_path: '/x/design/pillars.md' } }
    ] } },
    'linha que não é json wsmmga-'
  ], now);
  const subDir = path.join(claudeHome, 'projects', project.replace(/[\\/]/g, '-'), 'sessao-ativa', 'subagents');
  fs.mkdirSync(subDir, { recursive: true });
  fs.writeFileSync(path.join(subDir, 'agent-abc.meta.json'), JSON.stringify({
    agentType: 'wsmmga-games-researcher', toolUseId: 'toolu_1', description: 'Pesquisar referências',
    worktreePath: path.join(project, '.claude', 'worktrees', 'agent-abc'), worktreeBranch: 'worktree-agent-abc', finished: false
  }));
  fs.writeFileSync(path.join(subDir, 'agent-outro.meta.json'), JSON.stringify({ agentType: 'general-purpose', toolUseId: 'toolu_9' }));
  fs.writeFileSync(path.join(subDir, 'agent-abc.jsonl'), [
    { type: 'assistant', timestamp: '2026-12-16T10:01:30.000Z', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test\nexit' } }] } },
    { type: 'assistant', timestamp: '2026-12-16T10:01:40.000Z', message: { content: [{ type: 'tool_use', name: 'SubagentHandback', input: {} }] } }
  ].map(l => JSON.stringify(l)).join('\n'));
  fs.writeFileSync(path.join(path.dirname(subDir), 'custom-title.json'), JSON.stringify({ customTitle: 'Jogo novo' }));
  writeSession('/outro/projeto', 'sessao-antiga', [
    { type: 'assistant', cwd: '/outro/projeto', sessionId: 'sessao-antiga', timestamp: '2026-12-15T10:00:00.000Z', message: { content: [
      { type: 'tool_use', name: 'Skill', input: { skill: 'agent-wsmmga-dev' } }
    ] } }
  ], now - 3600_000);
  writeSession('/projeto/sem-agentes', 'sem-uso', [{ type: 'user', cwd: '/projeto/sem-agentes', message: { content: 'oi' } }], now);
  writeSession('/velho', 'velho', [{ type: 'assistant', cwd: '/velho', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'agent-wsmmga-po' } }] } }], now - 40 * 86_400_000);

  app = createApp({ home, claudeHome, staticDir, defaultProject: project, version: '9.9.9' });
  port = await app.listen(0);
});

after(() => app.close());

test('readActivity extrai só chamadas do agentwsmmga, com pack, sessão ativa e projetos', async () => {
  const result = await readActivity({ claudeHome, days: 7 });
  assert.equal(result.scannedFiles, 3);
  assert.deepEqual(result.events.map(e => [e.kind, e.name, e.pack]), [
    ['subagent', 'wsmmga-games-researcher', 'games'],
    ['comando', 'agent-wsmmga-games-gd', 'games'],
    ['skill', 'agent-wsmmga-dev', 'software']
  ]);
  const ativa = result.sessions.find(s => s.sessionId === 'sessao-ativa');
  assert.equal(ativa.active, true);
  assert.equal(ativa.project, project);
  assert.equal(ativa.title, 'Jogo novo');
  assert.equal(ativa.lastAction, 'Read · pillars.md');
  assert.equal(ativa.tree.length, 1);
  const [gd] = ativa.tree;
  assert.equal(gd.name, 'agent-wsmmga-games-gd');
  assert.equal(gd.status, 'trabalhando');
  assert.equal(gd.children.length, 1);
  const [sub] = gd.children;
  assert.equal(sub.id, 'abc');
  assert.equal(sub.status, 'trabalhando');
  assert.equal(sub.description, 'Pesquisar referências');
  assert.equal(sub.lastAction, 'Bash · npm test');
  assert.deepEqual(sub.worktree, { path: path.join(project, '.claude', 'worktrees', 'agent-abc'), branch: 'worktree-agent-abc', exists: false, changes: [] });
  assert.equal(result.events[0].toolUseId, undefined);
  assert.deepEqual(result.byProject.map(p => [p.project, p.sessions, p.activeSessions, p.events, p.working, p.packs]), [
    [project, 1, 1, 2, 2, ['games']],
    ['/outro/projeto', 1, 0, 1, 0, ['software']]
  ]);
  assert.equal(result.byProject[0].name, 'jogo');
  const antiga = result.sessions.find(s => s.sessionId === 'sessao-antiga');
  assert.equal(antiga.active, false);
  assert.equal(antiga.title, '');
  assert.equal(antiga.tree[0].status, 'concluido');
  assert.ok(result.projects.includes('/projeto/sem-agentes'));
  assert.ok(!result.projects.includes('/velho'));
  assert.deepEqual(await readActivity({ claudeHome: path.join(base, 'nada') }), { events: [], sessions: [], byProject: [], projects: [], scannedFiles: 0 });
});

test('scanInstalled lista skills e subagentes por escopo, pack e ambiente, marcando nomes antigos', async () => {
  const gen = await call('POST', '/api/generate', { body: { envs: ['claude-code', 'codex'], packs: ['games'], scope: 'project', dir: project, name: 'Eric', tone: 'direto' } });
  assert.equal(gen.status, 200, gen.text);
  assert.equal(gen.json.agents.length, 16);
  assert.equal(gen.json.subagentsDir, path.join(project, '.claude', 'agents'));

  const legacy = path.join(home, '.claude', 'skills', 'agent-wsmmga-dev');
  fs.mkdirSync(legacy, { recursive: true });
  fs.writeFileSync(path.join(legacy, 'SKILL.md'), '---\nname: agent-wsmmga-dev\ndescription: antiga\n---\n');
  fs.mkdirSync(path.join(home, '.claude', 'skills', 'outra-skill'), { recursive: true });

  const found = scanInstalled(home, [project]);
  const gd = found.find(a => a.id === 'agent-wsmmga-games-gd');
  assert.equal(gd.scope, 'project');
  assert.equal(gd.pack, 'games');
  assert.deepEqual(gd.envs, ['claude-code']);
  assert.equal(found.filter(a => a.kind === 'subagent').length, 11);
  const old = found.find(a => a.id === 'agent-wsmmga-dev');
  assert.equal(old.legacy, true);
  assert.equal(old.scope, 'global');
  assert.ok(!found.some(a => a.id === 'outra-skill'));
});

test('GET /api/meta, /api/projects, /api/agents e /api/activity', async () => {
  const meta = await call('GET', '/api/meta');
  assert.equal(meta.json.version, '9.9.9');
  assert.deepEqual(meta.json.packs.map(p => p.id), ['software', 'games']);
  assert.equal(meta.json.packs[1].agents.length, 16);

  const projects = await call('GET', '/api/projects');
  assert.ok(projects.json.some(p => p.dir === project));

  const agents = await call('GET', `/api/agents?project=${encodeURIComponent(project)}`);
  assert.ok(agents.json.some(a => a.id === 'wsmmga-games-researcher'));

  const activity = await call('GET', '/api/activity?days=500');
  assert.equal(activity.json.events.length, 4);
});

test('memórias: listar, aprovar pelo painel e regerar o índice', async () => {
  const repo = resolveRepo(project);
  const mem = addMemory(repo, { type: 'game-design', title: 'Pilar exploração', body: 'Explorar compensa.' });

  const list = await call('GET', `/api/memories?repo=${encodeURIComponent(project)}`);
  assert.equal(list.status, 200);
  const item = list.json.memories.find(m => m.id === mem.id);
  assert.equal(item.pack, 'games');
  assert.equal(item.file, path.join('.agentwsmmga', 'memory', `${mem.id}.md`));

  const ok = await call('POST', '/api/memories/status', { body: { repo: project, id: mem.id, status: 'approved' } });
  assert.deepEqual(ok.json, { id: mem.id, status: 'approved' });
  assert.doesNotMatch(fs.readFileSync(path.join(project, '.agentwsmmga', 'INDEX.md'), 'utf8'), /\[proposta\] Pilar/);

  const bad = await call('POST', '/api/memories/status', { body: { repo: project, id: mem.id, status: 'talvez' } });
  assert.equal(bad.status, 400);
  const missing = await call('POST', '/api/memories/status', { body: { repo: project, id: 'nao-existe', status: 'approved' } });
  assert.match(missing.json.error, /não encontrada/);

  const index = await call('POST', '/api/memories/index', { body: { repo: project } });
  assert.equal(index.json.file, path.join(project, '.agentwsmmga', 'INDEX.md'));
});

test('validação de entrada: caminhos, packs, ambientes e corpo', async () => {
  const relative = await call('GET', '/api/memories?repo=relativo');
  assert.equal(relative.status, 400);
  assert.match(relative.json.error, /absoluto/);
  const absent = await call('GET', `/api/memories?repo=${encodeURIComponent(path.join(base, 'nao-existe'))}`);
  assert.match(absent.json.error, /não encontrada/);

  const badPack = await call('POST', '/api/generate', { body: { envs: ['claude-code'], packs: ['viagens'], scope: 'global' } });
  assert.match(badPack.json.error, /Packs inválidos/);
  const badEnv = await call('POST', '/api/generate', { body: { envs: ['vim'], packs: ['software'], scope: 'global' } });
  assert.match(badEnv.json.error, /Ambientes inválidos/);
  const noDir = await call('POST', '/api/generate', { body: { envs: ['claude-code'], packs: ['software'], scope: 'project' } });
  assert.match(noDir.json.error, /dir/);

  const global = await call('POST', '/api/generate', { body: { envs: ['gemini'], packs: ['software'], scope: 'global' } });
  assert.equal(global.status, 200);
  assert.ok(fs.existsSync(path.join(home, '.gemini', 'skills', 'agent-wsmmga-software-po', 'SKILL.md')));

  const notJson = await call('POST', '/api/generate', { headers: { 'content-type': 'text/plain' } });
  assert.equal(notJson.status, 415);
  const broken = await new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/generate', headers: { host: `127.0.0.1:${port}`, 'content-type': 'application/json' } }, res => resolve(res.statusCode));
    req.end('{quebrado');
  });
  assert.equal(broken, 400);
  const big = await call('POST', '/api/generate', { body: { lixo: 'x'.repeat(70 * 1024) } });
  assert.equal(big.status, 413);

  assert.equal((await call('GET', '/api/nada')).status, 404);
  assert.equal((await call('DELETE', '/qualquer')).status, 405);
});

test('POST /api/uninstall limpa nomes antigos ou tudo do destino', async () => {
  const dir = fs.mkdtempSync(path.join(base, 'limpar-'));
  const old = path.join(dir, '.agents', 'skills', 'agent-wsmmga-db');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'SKILL.md'), '---\nname: agent-wsmmga-db\n---\n');
  const gen = await call('POST', '/api/generate', { body: { envs: ['claude-code'], packs: ['software'], scope: 'project', dir, name: 'Eric', tone: 'direto', clean: true } });
  assert.equal(gen.status, 200);
  assert.equal(gen.json.removed.length, 1);

  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'SKILL.md'), '---\nname: agent-wsmmga-db\n---\n');
  const legacy = await call('POST', '/api/uninstall', { body: { scope: 'project', dir, legacyOnly: true } });
  assert.deepEqual(legacy.json.removed, [old]);
  const all = await call('POST', '/api/uninstall', { body: { scope: 'project', dir } });
  const decisions = await call('GET', `/api/decisions?repo=${encodeURIComponent(dir)}`);
  assert.equal(decisions.status, 200);
  assert.deepEqual([decisions.json.plans, decisions.json.decisions, decisions.json.conflicts], [[], [], []]);
  const noPlan = await call('POST', '/api/plans/approve', { body: { repo: dir, plan: 'nao-existe' } });
  assert.notEqual(noPlan.status, 200);
  const noText = await call('POST', '/api/memories/replace', { body: { repo: dir, id: 'x', title: '', body: '' } });
  assert.equal(noText.status, 400);
  const accuracy = await call('GET', `/api/accuracy?repo=${encodeURIComponent(dir)}`);
  assert.equal(accuracy.status, 200);
  assert.equal(accuracy.json.total.answered, 0);
  assert.deepEqual(accuracy.json.agents, []);
  // 8 skills + 5 subagentes do pack software
  assert.equal(all.json.removed.length, 13);
  const global = await call('POST', '/api/uninstall', { body: { scope: 'global' } });
  assert.equal(global.status, 200);
  const bad = await call('POST', '/api/uninstall', { body: { scope: 'project', dir: 'relativo' } });
  assert.equal(bad.status, 400);
});

test('captura: status, liga/desliga, hooks, importação, sessões e caixa de entrada pelo painel', async () => {
  const status = await call('GET', '/api/capture');
  assert.equal(status.json.settings.enabled, false);
  assert.equal(status.json.hooks[0].scope, 'global');
  assert.ok(status.json.hooks.some(h => h.location === project));
  assert.equal((await call('POST', '/api/capture/import', { body: { days: 7 } })).status, 409);
  assert.equal((await call('POST', '/api/capture/settings', { body: {} })).status, 400);
  assert.equal((await call('POST', '/api/capture/settings', { body: { enabled: true, excerpts: false } })).json.enabled, true);

  const hooks = await call('POST', '/api/capture/hooks', { body: { action: 'install', scope: 'project', dir: project } });
  assert.match(hooks.json.file, /settings\.local\.json$/);
  assert.equal((await call('GET', '/api/capture')).json.hooks.find(h => h.location === project).events.length, 8);
  assert.equal((await call('POST', '/api/capture/hooks', { body: { action: 'uninstall', scope: 'project', dir: project } })).json.removed, 8);
  assert.equal((await call('POST', '/api/capture/hooks', { body: { action: 'x', scope: 'global' } })).status, 400);
  assert.equal((await call('POST', '/api/capture/hooks', { body: { action: 'install', scope: 'project', dir: 'relativo' } })).status, 400);

  const imported = await call('POST', '/api/capture/import', { body: { days: 7 } });
  assert.ok(imported.json.events > 0);
  const sessions = await call('GET', '/api/capture/sessions?days=7');
  assert.ok(sessions.json.some(s => s.session === 'sessao-ativa' && s.counts['subagent.start'] === 1));

  const { runHook } = require('../dist/capture/adapters/claude-code');
  runHook(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'sessao-ativa', cwd: project, prompt: 'A partir de agora todo inimigo precisa de telegraph de ataque.' }));
  runHook(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'sessao-ativa', cwd: project, prompt: 'Decidimos que todo chefão tem duas fases de combate.' }));
  const inbox = await call('GET', '/api/capture/inbox');
  assert.equal(inbox.json.length, 2);
  assert.equal(inbox.json[0].projectExists, true);
  const [first, second] = inbox.json;
  const promoted = await call('POST', '/api/capture/inbox/promote', { body: { id: first.id, title: 'Telegraph em todo inimigo' } });
  assert.deepEqual([promoted.json.status, promoted.json.scope], ['proposed', 'repo']);
  const dup = await call('POST', '/api/capture/inbox/promote', { body: { id: second.id, title: 'Telegraph em todo inimigo', body: (await call('GET', `/api/memories?repo=${encodeURIComponent(project)}`)).json.memories.find(m => m.id === promoted.json.id).body } });
  assert.equal(dup.status, 409);
  const similar = await call('GET', '/api/capture/inbox');
  assert.ok(similar.json[0].similar.length >= 0);
  assert.equal((await call('POST', '/api/capture/inbox/discard', { body: { id: second.id } })).json.status, 'discarded');
  assert.equal((await call('GET', '/api/capture/inbox?all=1')).json.length, 2);
  assert.equal((await call('POST', '/api/capture/inbox/discard', { body: { id: 'x' } })).status, 400);

  const memories = await call('GET', `/api/memories?repo=${encodeURIComponent(project)}`);
  const captured = memories.json.memories.find(m => m.id === promoted.json.id);
  assert.match(captured.origin, /^capture:claude-code:sessao-ativa:/);
  await call('POST', '/api/memories/status', { body: { repo: project, id: captured.id, status: 'approved' } });
  const cli = (await call('GET', '/api/capture/sessions')).json.find(s => s.tool === 'agentwsmmga');
  assert.equal(cli.counts['memory.decided'], 1);
  await call('POST', '/api/capture/settings', { body: { enabled: false } });
});

test('recusa Host e Origin de fora (DNS rebinding e requisição forjada)', async () => {
  const host = await call('GET', '/api/meta', { headers: { host: `evil.com:${port}` } });
  assert.equal(host.status, 403);
  const origin = await call('POST', '/api/generate', { body: {}, headers: { origin: 'https://evil.com' } });
  assert.equal(origin.status, 403);
  const local = await call('GET', '/api/meta', { headers: { host: `localhost:${port}`, origin: `http://localhost:${port}` } });
  assert.equal(local.status, 200);
});

test('toda resposta impede iframe de outro site e adivinhação de tipo', async () => {
  const responses = [
    await call('GET', '/'),
    await call('GET', '/api/meta'),
    await call('GET', '/api/nao-existe'),
    await call('GET', '/api/meta', { headers: { host: 'evil.test' } })
  ];
  assert.deepEqual(responses.map(r => r.status), [200, 200, 404, 403]);
  for (const r of responses) {
    assert.equal(r.headers['content-security-policy'], "frame-ancestors 'none'");
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
  }
});

test('serve o front-end com fallback para index.html e sem sair da pasta', async () => {
  const js = await call('GET', '/assets/app.js');
  assert.match(js.type, /javascript/);
  assert.equal((await call('GET', '/memorias')).text, '<html>painel</html>');
  assert.equal((await call('GET', '/../../etc/passwd')).text, '<html>painel</html>');
  assert.equal((await call('GET', '/%2e%2e/%2e%2e/etc/passwd')).text, '<html>painel</html>');

  const empty = createApp({ home, claudeHome, staticDir: path.join(base, 'sem-build'), defaultProject: project, version: '0' });
  const emptyPort = await empty.listen(0);
  const res = await new Promise(resolve => http.get({ host: '127.0.0.1', port: emptyPort, path: '/', headers: { host: `127.0.0.1:${emptyPort}` } }, r => {
    let t = ''; r.on('data', c => (t += c)); r.on('end', () => resolve({ status: r.statusCode, t }));
  }));
  assert.equal(res.status, 404);
  assert.match(res.t, /build:web/);
  await empty.close();
});

test('agentwsmmga ui sobe o servidor, valida a porta e mostra a ajuda', async () => {
  const logs = [];
  const original = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  try {
    const started = await runUi(['--port', '0', '--no-open', '--repo', project]);
    assert.match(logs.join('\n'), /Painel do agentwsmmga rodando em http:\/\/127\.0\.0\.1:\d+/);
    await started.close();
    await runUi(['--help']);
    assert.match(logs.join('\n'), /--no-open/);
  } finally {
    console.log = original;
  }
  await assert.rejects(runUi(['--port', '99999']), /--port/);
});

test('buildTree: subagente sem skill vira raiz, sem meta usa o estado da sessão e worktree mostra alterações', () => {
  const { buildTree, describeToolUse } = require('../dist/server/activity');
  const ev = (kind, name, extra = {}) => ({ time: 't', sessionId: 's', project: 'p', kind, name, pack: 'games', ...extra });
  const tree = buildTree({ found: [ev('subagent', 'wsmmga-games-researcher')], runs: new Map(), sessionActive: true, now: 0, activeWindow: 1, withChanges: false });
  assert.equal(tree.length, 1);
  assert.equal(tree[0].status, 'trabalhando');

  const wt = tmp();
  require('child_process').execFileSync('git', ['init', '-q', wt]);
  fs.writeFileSync(path.join(wt, 'novo.txt'), 'x');
  const runs = new Map([['t1', { agentId: 'a1', finished: false, description: 'd', worktreePath: wt, worktreeBranch: 'b', mtime: 0 }]]);
  const parado = buildTree({ found: [ev('skill', 'agent-wsmmga-games-sprint'), ev('subagent', 'wsmmga-games-polish-implementer', { toolUseId: 't1' })], runs, sessionActive: false, now: 3_600_000, activeWindow: 1, withChanges: true });
  assert.equal(parado[0].status, 'concluido');
  assert.equal(parado[0].children[0].status, 'parado');
  assert.deepEqual(parado[0].children[0].worktree.changes, ['?? novo.txt']);

  assert.equal(describeToolUse({ name: 'Edit', input: { file_path: '/a/b/Cena.ts' } }), 'Edit · Cena.ts');
  assert.equal(describeToolUse({ name: 'Grep', input: { pattern: 'x'.repeat(80) } }).length, 'Grep · '.length + 60);
  assert.equal(describeToolUse({ name: 'TodoWrite', input: {} }), 'TodoWrite');
});

test('buildTree: skill antiga numa sessão ativa não conta como trabalhando', () => {
  const { buildTree } = require('../dist/server/activity');
  const old = { time: '2026-01-01T00:00:00.000Z', sessionId: 's', project: 'p', kind: 'skill', name: 'agent-wsmmga-software-db', pack: 'software' };
  const [node] = buildTree({ found: [old], runs: new Map(), sessionActive: true, now: Date.parse('2026-06-01T00:00:00.000Z'), activeWindow: 1, withChanges: false });
  assert.equal(node.status, 'concluido');
});

test('readActivity junta conversas avulsas do app num projeto só', async () => {
  const scratchHome = path.join(tmp(), '.claude');
  const scratch = path.join('/Users/x/Library/Application Support/Claude', 'scratch-workspaces', 'abc', 'scratch-1');
  const dir = path.join(scratchHome, 'projects', 'scratch');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 's1.jsonl'), JSON.stringify({ type: 'assistant', cwd: scratch, sessionId: 's1', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'agent-wsmmga-software-dev' } }] } }));
  const result = await readActivity({ claudeHome: scratchHome });
  assert.equal(result.sessions[0].project, 'app:avulsas');
  assert.equal(result.events[0].project, 'app:avulsas');
  assert.deepEqual(result.byProject.map(p => [p.name, p.sessions, p.events]), [['Conversas avulsas do app', 1, 1]]);
  assert.deepEqual(result.projects, []);
});

test('projectRoot junta a worktree ao projeto e summarizeProjects agrupa', () => {
  const { projectRoot, summarizeProjects } = require('../dist/server/activity');
  assert.equal(projectRoot(path.join('/p/jogo', '.claude', 'worktrees', 'agent-1', 'src')), '/p/jogo');
  assert.equal(projectRoot('/p/jogo'), '/p/jogo');
  const sessions = [
    { sessionId: 'a', project: '/p/a', active: false, lastActivity: '2026-12-16T10:00:00.000Z', tree: [] },
    { sessionId: 'b', project: '/p/b', active: false, lastActivity: '2026-12-16T11:00:00.000Z', tree: [] },
    { sessionId: 'c', project: '/p/a', active: true, lastActivity: '2026-12-16T09:00:00.000Z', tree: [{ status: 'trabalhando', children: [{ status: 'concluido', children: [] }] }] }
  ];
  const result = summarizeProjects(sessions, [{ project: '/p/b', pack: 'software' }, { project: '/p/b', pack: '' }]);
  assert.deepEqual(result.map(p => [p.name, p.sessions, p.activeSessions, p.working, p.events, p.lastActivity.slice(11, 13)]), [
    ['a', 2, 1, 1, 0, '10'],
    ['b', 1, 0, 0, 2, '11']
  ]);
  assert.deepEqual(result[1].packs, ['software']);
});
