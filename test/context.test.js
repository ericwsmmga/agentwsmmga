const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { addMemory, loadMemories, resolveRepo, setMemoryStatus, findMemory } = require('../dist/memory/store');
const { buildContext, renderContextMarkdown, tokenize } = require('../dist/context/engine');
const { parseFrontmatter, serializeFrontmatter } = require('../dist/memory/frontmatter');

let repo;

beforeEach(() => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-test-'));
  fs.mkdirSync(path.join(base, 'repo', '.git'), { recursive: true });
  fs.mkdirSync(path.join(base, 'repo', 'src'), { recursive: true });
  process.env.AGENTWSMMGA_HOME = path.join(base, 'home');
  repo = resolveRepo(path.join(base, 'repo', 'src'));
});

function seed() {
  const pg = addMemory(repo, {
    type: 'decision', status: 'approved', title: 'Usar PostgreSQL', body: 'Banco relacional com Prisma.',
    tags: ['banco'], agents: ['db', 'dev'], source: 'docs/adr/001.md'
  });
  const mongo = addMemory(repo, { type: 'decision', status: 'rejected', title: 'Usar MongoDB', body: 'Dados relacionais demais.', tags: ['banco'] });
  const rule = addMemory(repo, { type: 'business-rule', status: 'approved', title: 'Cancelamento em até 24h', body: 'Depois disso, só com o suporte.', tags: ['pedido'], source: 'Reunião' });
  const pref = addMemory(repo, { type: 'preference', status: 'approved', scope: 'global', title: 'Commits em português', body: 'Conventional Commits em português.', tags: ['git', 'commit'] });
  const proposal = addMemory(repo, { type: 'decision', status: 'proposed', title: 'Cache de pedidos no Redis', body: 'Cache de leitura para pedidos.', tags: ['cache'] });
  return { pg, mongo, rule, pref, proposal };
}

test('resolveRepo encontra a raiz git subindo a partir de uma subpasta', () => {
  assert.equal(path.basename(repo.root), 'repo');
  assert.equal(repo.isGit, true);
});

test('frontmatter faz ida e volta com aspas, vírgulas e listas', () => {
  const text = serializeFrontmatter({ title: 'Título "com" aspas, e vírgula', tags: ['a b', 'c,d'] }, 'Corpo');
  const parsed = parseFrontmatter(text);
  assert.equal(parsed.data.title, 'Título "com" aspas, e vírgula');
  assert.deepEqual(parsed.data.tags, ['a b', 'c,d']);
  assert.equal(parsed.body, 'Corpo');
});

test('memórias do repositório e globais são gravadas em locais separados', () => {
  const { pg, pref } = seed();
  assert.ok(pg.file.startsWith(path.join(repo.root, '.agentwsmmga', 'memory')));
  assert.ok(pref.file.startsWith(process.env.AGENTWSMMGA_HOME));
  assert.equal(loadMemories(repo).memories.length, 5);
});

test('conhecimento do repositório não pode ser global', () => {
  assert.throws(() => addMemory(repo, { type: 'repo-knowledge', scope: 'global', title: 'x', body: 'y' }));
});

test('tokenize remove acentos e stopwords', () => {
  assert.deepEqual(tokenize('Decisões de migração para o banco'), ['decisoes', 'migracao', 'banco']);
});

test('contexto do DB traz apenas tipos do perfil e ignora rejeitadas', () => {
  const { pg, mongo, pref } = seed();
  const ctx = buildContext({ agent: 'agent-wsmmga-db', repo, goal: 'modelar banco de pedidos' });
  const ids = ctx.items.map(i => i.id);
  assert.ok(ids.includes(pg.id));
  assert.ok(!ids.includes(mongo.id), 'rejeitada não deve entrar');
  assert.ok(!ids.includes(pref.id), 'DB não recebe preferências por padrão');
  assert.equal(ctx.items.find(i => i.id === pg.id).source, 'docs/adr/001.md');
});

test('memória restrita a personas não vaza para outras', () => {
  const { pg } = seed();
  const ctx = buildContext({ agent: 'qa', repo, goal: 'banco', types: ['decision'] });
  assert.ok(!ctx.items.some(i => i.id === pg.id));
});

test('decisões aprovadas vêm antes de propostas', () => {
  seed();
  const ctx = buildContext({ agent: 'dev', repo, goal: 'banco cache pedidos', types: ['decision'] });
  const statuses = ctx.items.map(i => i.status);
  assert.equal(statuses[0], 'approved');
  assert.ok(statuses.indexOf('proposed') > statuses.indexOf('approved'));
});

test('com objetivo, memórias sem relação ficam de fora (exceto preferências)', () => {
  const { rule, pref } = seed();
  const ctx = buildContext({ agent: 'review', repo, goal: 'revisar cancelamento' });
  const ids = ctx.items.map(i => i.id);
  assert.ok(ids.includes(rule.id));
  assert.ok(ids.includes(pref.id));
  assert.ok(!ctx.items.some(i => i.title === 'Usar PostgreSQL'));
});

test('include-inactive permite consultar rejeitadas e substituídas', () => {
  const { pg, mongo } = seed();
  const novo = addMemory(repo, { type: 'decision', status: 'approved', title: 'Trocar Prisma por Drizzle', body: 'Banco continua PostgreSQL.', tags: ['banco'], supersedes: [pg.id] });
  const stored = findMemory(repo, pg.id);
  assert.equal(stored.status, 'superseded');
  assert.equal(stored.supersededBy, novo.id);

  const ativo = buildContext({ agent: 'dev', repo, goal: 'banco', types: ['decision'] });
  assert.ok(!ativo.items.some(i => i.id === pg.id));

  const historico = buildContext({ agent: 'dev', repo, goal: 'banco', types: ['decision'], includeInactive: true });
  const ids = historico.items.map(i => i.id);
  assert.ok(ids.includes(pg.id) && ids.includes(mongo.id));
});

test('proposta que substitui só tem efeito depois de aprovada', () => {
  const { pg } = seed();
  const proposta = addMemory(repo, { type: 'decision', status: 'proposed', title: 'Trocar banco', body: 'Avaliar.', supersedes: [pg.id] });
  assert.equal(findMemory(repo, pg.id).status, 'approved');
  setMemoryStatus(repo, proposta.id, 'approved');
  assert.equal(findMemory(repo, pg.id).status, 'superseded');
});

test('limite e orçamento reduzem o contexto e listam o que ficou de fora', () => {
  for (let i = 0; i < 6; i++) {
    addMemory(repo, { type: 'decision', status: 'approved', title: `Decisão de api ${i}`, body: 'api '.repeat(50), tags: ['api'] });
  }
  const ctx = buildContext({ agent: 'dev', repo, goal: 'api', limit: 3 });
  assert.equal(ctx.items.length, 3);
  assert.equal(ctx.omitted.length, 3);
});

test('markdown traz referência de origem e arquivo', () => {
  seed();
  const md = renderContextMarkdown(buildContext({ agent: 'po', repo, goal: 'cancelamento de pedido' }));
  assert.match(md, /origem: Reunião/);
  assert.match(md, /arquivo: `\.agentwsmmga\/memory\/rule-/);
});

test('arquivo inválido vira aviso, sem quebrar a carga', () => {
  seed();
  fs.writeFileSync(path.join(repo.root, '.agentwsmmga', 'memory', 'quebrado.md'), 'sem frontmatter');
  const result = loadMemories(repo);
  assert.equal(result.memories.length, 5);
  assert.equal(result.warnings.length, 1);
});

test('ids com path traversal são recusados', () => {
  assert.throws(() => findMemory(repo, '../../etc/passwd'));
});

test('o contexto avisa que memória proposta é informação, não regra', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-ctx-'));
  const text = renderContextMarkdown(buildContext({ agent: 'software-dev', repo: resolveRepo(root), goal: '' }));
  assert.match(text, /Proposta é informação, não regra/);
});
