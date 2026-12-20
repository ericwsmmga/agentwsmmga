const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runPlan } = require('../dist/cli/plan-commands');
const { runMemory } = require('../dist/cli/memory-commands');
const { createPlan, findPlan, listPlans, setPlanPhase } = require('../dist/plans/store');
const { resolveRepo, loadMemories } = require('../dist/memory/store');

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
