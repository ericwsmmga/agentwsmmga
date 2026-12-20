const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runPlan } = require('../dist/cli/plan-commands');
const { runMemory } = require('../dist/cli/memory-commands');
const { createPlan, findPlan, listPlans, setPlanPhase } = require('../dist/plans/store');
const { resolveRepo, loadMemories } = require('../dist/memory/store');
const { computeAccuracy, renderAccuracy } = require('../dist/stats/accuracy');
const { runStats } = require('../dist/cli/stats-commands');
const { buildDecisionsView, approvePlanDecisions, replaceDecision } = require('../dist/decisions/view');

let repoDir;
let repo;
let out;
let originalLog;

beforeEach(() => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-plan-'));
  repoDir = path.join(base, 'repo');
  fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
  repo = resolveRepo(repoDir);
  process.env.AGENTWSMMGA_HOME = path.join(base, 'home');
  out = [];
  originalLog = console.log;
  console.log = (...args) => out.push(args.join(' '));
});

afterEach(() => {
  console.log = originalLog;
});

const output = () => out.join('\n');
const plan = (...args) => runPlan([...args, '--repo', repoDir]);
const memory = (...args) => runMemory([...args, '--repo', repoDir]);

test('plan new cria o arquivo com o esqueleto e plan list, get e phase o acompanham', () => {
  plan('new', '--title', 'Login com Google', '--pack', 'software');
  const id = /Plano criado: (\S+)/.exec(output())[1];
  const file = path.join(repoDir, '.agentwsmmga', 'plans', `${id}.md`);
  const text = fs.readFileSync(file, 'utf8');
  for (const section of ['## Pedido', '## Arquitetura', '## Decisões', '## Refutação', '## Pendências e divergências', '## Verificação']) {
    assert.ok(text.includes(section), section);
  }
  assert.match(text, /phase: "refinamento"/);

  out = [];
  plan('list');
  assert.match(output(), /Login com Google · Refinamento e refutação · software/);

  // A persona edita o corpo direto; mudar a fase não pode perder o que ela escreveu.
  fs.writeFileSync(file, text.replace('## Arquitetura', '## Arquitetura\nOAuth no backend.'));
  out = [];
  plan('phase', id.slice(0, 12), 'parada-1');
  assert.match(output(), /Parada 1: plano e arquitetura/);
  const after = findPlan(repo, id);
  assert.equal(after.phase, 'parada-1');
  assert.match(after.body, /OAuth no backend\./);

  out = [];
  plan('get', id, '--format', 'json');
  assert.equal(JSON.parse(output()).phase, 'parada-1');
});

test('plan valida pack, fase, título e id', () => {
  assert.throws(() => plan('new', '--title', 'X', '--pack', 'rpg'), /Pack inválido/);
  assert.throws(() => plan('new'), /Informe o assunto/);
  const p = createPlan(repo, 'Algo');
  assert.throws(() => plan('phase', p.id, 'voando'), /Uso: agentwsmmga plan phase/);
  assert.throws(() => setPlanPhase(repo, 'nao-existe', 'testes'), /Plano não encontrado/);
  assert.equal(listPlans(repo).length, 1);
});

test('decisões automáticas ligadas ao plano e aprovação em lote no ok da parada 1', () => {
  const p = createPlan(repo, 'Checkout');
  const outro = createPlan(repo, 'Outro');
  memory('add', '--type', 'decision', '--title', 'Stripe para pagamentos', '--body', 'Recomendado pelo Dev: SDK maduro.', '--auto', '--plan', p.id);
  memory('add', '--type', 'decision', '--title', 'Fila para webhooks', '--body', 'Evita perder eventos.', '--auto', '--plan', p.id);
  memory('add', '--type', 'decision', '--title', 'Decisão de outro plano', '--body', 'Não pode ser aprovada junto.', '--auto', '--plan', outro.id);

  const tagged = loadMemories(repo).memories.filter(m => m.tags.includes(`plan:${p.id}`));
  assert.equal(tagged.length, 2);
  assert.ok(tagged.every(m => m.tags.includes('auto') && m.status === 'proposed'));

  out = [];
  memory('approve', '--plan', p.id);
  assert.match(output(), /2 memória\(s\) do plano .* aprovada\(s\)/);
  const all = loadMemories(repo).memories;
  assert.ok(all.filter(m => m.tags.includes(`plan:${p.id}`)).every(m => m.status === 'approved'));
  assert.equal(all.find(m => m.title === 'Decisão de outro plano').status, 'proposed');

  out = [];
  memory('approve', '--plan', p.id);
  assert.match(output(), /Nenhuma proposta pendente/);
  assert.throws(() => memory('approve'), /Uso: agentwsmmga memory approve --plan/);
  assert.throws(() => memory('add', '--type', 'decision', '--title', 'X', '--body', 'Y', '--plan', 'nao-existe'), /Plano não encontrado/);
});

test('plan verdict guarda o veredito de cada parada no plano, com a nota, e valida as entradas', () => {
  const p = createPlan(repo, 'Login', 'software', 'software-dev');
  plan('verdict', p.id, 'parada-1', 'ajustado', '--nota', 'trocar   a fila\npor Redis');
  plan('verdict', p.id, 'parada-1', 'aprovado');
  const saved = findPlan(repo, p.id);
  assert.equal(saved.author, 'software-dev');
  assert.deepEqual(saved.verdicts.map(v => `${v.stop}:${v.result}`), ['parada-1:ajustado', 'parada-1:aprovado']);
  assert.match(saved.body, /## Vereditos do usuário\n.*aprovado sem mudanças\n.*aprovado com ajustes · trocar a fila por Redis/);
  assert.match(output(), /Veredito registrado: .* parada-1 · aprovado com ajustes/);
  assert.throws(() => plan('verdict', p.id, 'parada-3', 'aprovado'), /Uso: agentwsmmga plan verdict/);
  assert.throws(() => plan('verdict', p.id, 'parada-1', 'talvez'), /Uso: agentwsmmga plan verdict/);
  assert.throws(() => plan('verdict', 'nao-existe', 'parada-1', 'aprovado'), /Plano não encontrado/);
  // --by aceita o nome da skill e grava o id curto.
  plan('new', '--title', 'Outro', '--by', 'agent-wsmmga-games-gd');
  assert.equal(listPlans(repo).find(x => x.title === 'Outro').author, 'games-gd');
});

test('taxa de acerto: decisões automáticas e o primeiro veredito de cada parada, por persona', () => {
  const login = createPlan(repo, 'Login', 'software', 'software-dev');
  const fila = createPlan(repo, 'Fila', 'software', 'software-dev');
  const add = (title, planId, by) => {
    const args = ['add', '--type', 'decision', '--title', title, '--body', 'x', '--auto', '--plan', planId, '--format', 'json'];
    if (by) args.push('--by', by);
    out = [];
    memory(...args);
    return JSON.parse(output()).id;
  };
  const a = add('PKCE', login.id);                         // sem --by: herda o autor do plano
  const b = add('Cookie httpOnly', login.id, 'agent-wsmmga-software-security');
  const c = add('Fila no Postgres', fila.id);
  add('Retry exponencial', fila.id, 'software-devops');      // pendente: fica fora do percentual
  memory('add', '--type', 'decision', '--title', 'Decisão do usuário', '--body', 'não é recomendação de persona');
  memory('status', a, 'approved');
  memory('status', b, 'rejected');
  memory('status', c, 'superseded');
  plan('verdict', login.id, 'parada-1', 'aprovado');
  plan('verdict', login.id, 'parada-2', 'aprovado');
  plan('verdict', fila.id, 'parada-1', 'ajustado');
  plan('verdict', fila.id, 'parada-1', 'aprovado');           // nova rodada: não conta

  const report = computeAccuracy(repo);
  const dev = report.agents.find(r => r.agent === 'software-dev');
  assert.deepEqual(dev.decisions, { approved: 1, rejected: 0, changed: 1, pending: 0 });
  assert.deepEqual(dev.stops, { approved: 2, adjusted: 1, rejected: 0 });
  assert.equal(dev.answered, 5);
  assert.equal(dev.rate, 3 / 5);
  assert.equal(dev.stopRate, 2 / 3);
  assert.equal(report.agents.find(r => r.agent === 'software-security').rate, 0);
  const ops = report.agents.find(r => r.agent === 'software-devops');
  assert.equal(ops.rate, null);
  assert.equal(ops.decisions.pending, 1);
  assert.equal(report.total.answered, 6);
  assert.equal(report.total.rate, 3 / 6);
  assert.equal(report.plans, 2);
  assert.equal(report.recent.filter(v => !v.first).length, 1);
  assert.match(renderAccuracy(report), /Dev Senior: 60% de acerto \(5 respondidas\)/);

  out = [];
  runStats(['--repo', repoDir, '--format', 'json']);
  assert.equal(JSON.parse(output()).total.answered, 6);
});

test('stats sem dados explica de onde vêm os números', () => {
  runStats(['--repo', repoDir]);
  assert.match(output(), /Ainda não há recomendações avaliadas/);
});

test('aba Decisões: planos com contagem, padrões por tema e conflito com padrão aprovado', () => {
  const addJson = (...args) => { out = []; memory('add', ...args, '--format', 'json'); return JSON.parse(output()).id; };
  const padrao = addJson('--pack', 'software', '--type', 'decision', '--title', 'Autenticação com sessão em cookie httpOnly',
    '--body', 'Sessão no servidor em cookie httpOnly; nada de token no localStorage.', '--tags', 'autenticacao');
  memory('status', padrao, 'approved');
  const regra = addJson('--pack', 'software', '--type', 'business-rule', '--title', 'Pedido só fecha pago', '--body', 'Webhook confirma.', '--tags', 'pagamento');
  memory('status', regra, 'approved');
  const p = createPlan(repo, 'Login', 'software', 'software-dev');
  const conflitante = addJson('--pack', 'software', '--type', 'decision', '--title', 'Guardar token de autenticação no localStorage',
    '--body', 'Token de sessão no localStorage do navegador.', '--tags', 'autenticacao', '--auto', '--plan', p.id);
  addJson('--pack', 'software', '--type', 'decision', '--title', 'Usar OAuth PKCE', '--body', 'Fluxo PKCE com o Google.', '--auto', '--plan', p.id, '--by', 'software-security');
  memory('add', '--type', 'repo-knowledge', '--title', 'Anotação solta', '--body', 'Não é decisão.');

  const view = buildDecisionsView(repo);
  assert.equal(view.plans.length, 1);
  assert.deepEqual(view.plans[0].decisions, { total: 2, proposed: 2, approved: 0, rejected: 0, superseded: 0 });
  assert.ok(!view.decisions.some(d => d.title === 'Anotação solta'));
  const conflict = view.decisions.find(d => d.id === conflitante);
  assert.equal(conflict.origin, 'auto');
  assert.equal(conflict.agent, 'software-dev');          // herdado do autor do plano
  assert.equal(conflict.agentLabel, 'Dev Senior');
  assert.deepEqual(conflict.tags, ['autenticacao']);      // sem auto, plan: e by:
  assert.equal(view.decisions.find(d => d.title === 'Usar OAuth PKCE').agent, 'software-security');
  assert.deepEqual(view.conflicts.map(c => [c.decision.id, c.standard.id]), [[conflitante, padrao]]);
  assert.deepEqual(view.standards.map(g => [g.theme, g.items.length]), [['autenticacao', 1], ['pagamento', 1]]);
  assert.equal(view.decisions.find(d => d.id === padrao).origin, 'usuario');
});

test('substituir pelo painel: a nova entra aprovada, a antiga vira substituída e conta como mudança de rumo', () => {
  const p = createPlan(repo, 'Login', 'software', 'software-dev');
  out = [];
  memory('add', '--type', 'decision', '--title', 'Token no localStorage', '--body', 'x', '--auto', '--plan', p.id, '--format', 'json');
  const old = JSON.parse(output()).id;
  const novo = replaceDecision(repo, old, 'Token em cookie httpOnly', 'Segue o padrão do projeto.');
  assert.equal(novo.status, 'approved');
  assert.deepEqual(novo.supersedes, [old]);
  assert.ok(novo.tags.includes(`plan:${p.id}`));
  assert.ok(!novo.tags.includes('auto'));
  const view = buildDecisionsView(repo);
  assert.equal(view.decisions.find(d => d.id === old).status, 'superseded');
  const mine = view.decisions.find(d => d.id === novo.id);
  assert.equal(mine.origin, 'usuario');
  assert.equal(mine.agent, '', 'decisão do usuário não herda a persona do plano');
  assert.deepEqual(computeAccuracy(repo).agents.find(r => r.agent === 'software-dev').decisions, { approved: 0, rejected: 0, changed: 1, pending: 0 });
  assert.throws(() => replaceDecision(repo, 'nao-existe', 'a', 'b'), /Memória não encontrada/);

  out = [];
  memory('add', '--type', 'decision', '--title', 'Outra', '--body', 'y', '--auto', '--plan', p.id);
  assert.equal(approvePlanDecisions(repo, p.id).approved.length, 1);
  assert.throws(() => approvePlanDecisions(repo, 'nao-existe'), /Plano não encontrado/);
});
