const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { buildAgents, parsePacks, renderSkill } = require('../dist/personas');
const { addMemory, resolveRepo } = require('../dist/memory/store');
const { buildContext } = require('../dist/context/engine');

const CLI = path.join(__dirname, '..', 'dist', 'index.js');
const FIXTURES = path.join(__dirname, 'fixtures', 'software');
const ids = agents => agents.map(a => a.id.replace('agent-wsmmga-', ''));

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-packs-'));
}

function runCli(args, home) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env: { ...process.env, AGENTWSMMGA_HOME: home ?? path.join(tmpDir(), 'home') }
  });
}

test('pack software gera as 6 personas atuais com o texto inalterado', () => {
  const agents = buildAgents('Eric', 'direto', ['software']);
  assert.deepEqual(ids(agents), ['po', 'dev', 'db', 'review', 'qa', 'commit']);
  for (const agent of agents) {
    const expected = fs.readFileSync(path.join(FIXTURES, `${agent.id}.md`), 'utf8');
    assert.equal(renderSkill(agent), expected, `${agent.id} mudou de texto`);
  }
});

test('pack game gera gd, systems, playtest e reaproveita dev, review, qa e commit', () => {
  const agents = buildAgents('Eric', 'direto', ['game']);
  assert.deepEqual(ids(agents), ['gd', 'systems', 'playtest', 'dev', 'review', 'qa', 'commit']);
});

test('dev do pack game recebe o parágrafo de implementação de jogo', () => {
  const softwareDev = buildAgents('Eric', 'direto', ['software']).find(a => a.id === 'agent-wsmmga-dev');
  const gameDev = buildAgents('Eric', 'direto', ['game']).find(a => a.id === 'agent-wsmmga-dev');
  assert.ok(gameDev.content.length > softwareDev.content.length);
  assert.match(gameDev.content, /contrato de feature/i);
  assert.match(gameDev.content, /engine/i);
  assert.doesNotMatch(softwareDev.content, /contrato de feature/i);
});

test('os dois packs juntos não duplicam personas', () => {
  const list = ids(buildAgents('Eric', 'direto', ['software', 'game']));
  assert.equal(new Set(list).size, list.length);
  assert.deepEqual([...list].sort(), ['commit', 'db', 'dev', 'gd', 'playtest', 'po', 'qa', 'review', 'systems']);
});

test('parsePacks valida os valores e usa software como padrão', () => {
  assert.deepEqual(parsePacks(undefined), ['software']);
  assert.deepEqual(parsePacks('game, software'), ['game', 'software']);
  assert.throws(() => parsePacks('rpg'), /Pack\(s\) inválido\(s\): rpg/);
});

test('--pack inválido na CLI gera erro claro', () => {
  const result = runCli(['--env', 'claude-code', '--pack', 'rpg', '--name', 'Eric', '--tone', 'direto', '--dir', tmpDir()]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Pack\(s\) inválido\(s\): rpg\. Use: software, game/);
});

test('subagentes .claude/agents só são gerados com claude-code + game', () => {
  const gameClaude = tmpDir();
  assert.equal(runCli(['--env', 'claude-code', '--pack', 'game', '--name', 'Eric', '--tone', 'direto', '--dir', gameClaude]).status, 0);
  const agentsDir = path.join(gameClaude, '.claude', 'agents');
  assert.deepEqual(fs.readdirSync(agentsDir).sort(), [
    'wsmmga-design-critic.md', 'wsmmga-game-researcher.md', 'wsmmga-playtest-critic.md'
  ]);
  const researcher = fs.readFileSync(path.join(agentsDir, 'wsmmga-game-researcher.md'), 'utf8');
  assert.match(researcher, /^---\nname: wsmmga-game-researcher\n/);
  assert.match(researcher, /\ntools: Read, Grep, Glob, WebSearch, WebFetch\n/);
  assert.match(researcher, /\nmodel: haiku\n/);
  const critic = fs.readFileSync(path.join(agentsDir, 'wsmmga-design-critic.md'), 'utf8');
  assert.match(critic, /\ntools: Read, Grep, Glob\n/);
  assert.match(critic, /\nmodel: sonnet\n/);
  assert.ok(fs.existsSync(path.join(gameClaude, '.claude', 'skills', 'agent-wsmmga-gd', 'SKILL.md')));

  const softwareClaude = tmpDir();
  runCli(['--env', 'claude-code', '--pack', 'software', '--name', 'Eric', '--tone', 'direto', '--dir', softwareClaude]);
  assert.ok(!fs.existsSync(path.join(softwareClaude, '.claude', 'agents')));

  const gameGemini = tmpDir();
  runCli(['--env', 'gemini', '--pack', 'game', '--name', 'Eric', '--tone', 'direto', '--dir', gameGemini]);
  assert.ok(!fs.existsSync(path.join(gameGemini, '.claude', 'agents')));
  assert.ok(fs.existsSync(path.join(gameGemini, '.gemini', 'skills', 'agent-wsmmga-gd', 'SKILL.md')));
});

test('skills gd e playtest orientam o uso dos subagentes', () => {
  const agents = buildAgents('Eric', 'direto', ['game']);
  for (const id of ['agent-wsmmga-gd', 'agent-wsmmga-playtest']) {
    const content = agents.find(a => a.id === id).content;
    assert.match(content, /wsmmga-/, `${id} deve citar os subagentes`);
    assert.match(content, /outros ambientes/i, `${id} deve ter o caminho para ambientes sem subagentes`);
  }
});

test('sem --pack a CLI continua gerando só o pack software', () => {
  const dir = tmpDir();
  runCli(['--env', 'claude-code', '--name', 'Eric', '--tone', 'direto', '--dir', dir]);
  const skills = fs.readdirSync(path.join(dir, '.claude', 'skills')).sort();
  assert.deepEqual(skills, ['agent-wsmmga-commit', 'agent-wsmmga-db', 'agent-wsmmga-dev', 'agent-wsmmga-po', 'agent-wsmmga-qa', 'agent-wsmmga-review']);
});

let repo;
beforeEach(() => {
  const base = tmpDir();
  fs.mkdirSync(path.join(base, 'repo', '.git'), { recursive: true });
  process.env.AGENTWSMMGA_HOME = path.join(base, 'home');
  repo = resolveRepo(path.join(base, 'repo'));
});

test('addMemory aceita game-design e tuning com os prefixos gd e tun', () => {
  const gd = addMemory(repo, { type: 'game-design', title: 'Pilar: exploração', body: 'Explorar é recompensado.' });
  const tun = addMemory(repo, { type: 'tuning', title: 'Custo da espada', body: '120 de ouro.' });
  assert.match(gd.id, /^gd-/);
  assert.match(tun.id, /^tun-/);
});

test('tuning não pode ser global', () => {
  assert.throws(
    () => addMemory(repo, { type: 'tuning', scope: 'global', title: 'Curva de XP', body: 'xp = 100 * n^1.5' }),
    /global/
  );
});

test('contexto de systems traz tuning e não traz business-rule; dev não traz tuning', () => {
  const tun = addMemory(repo, { type: 'tuning', status: 'approved', title: 'Curva de economia de ouro', body: 'Ganho de ouro por fase.', tags: ['economia'] });
  const rule = addMemory(repo, { type: 'business-rule', status: 'approved', title: 'Economia de assinatura', body: 'Regra de cobrança da economia.', tags: ['economia'] });
  const gd = addMemory(repo, { type: 'game-design', status: 'approved', title: 'Economia guiada pelos pilares', body: 'Economia apoia a exploração.', tags: ['economia'] });

  const systems = buildContext({ agent: 'systems', repo, goal: 'balancear economia de ouro' }).items.map(i => i.id);
  assert.ok(systems.includes(tun.id));
  assert.ok(systems.includes(gd.id));
  assert.ok(!systems.includes(rule.id));

  const dev = buildContext({ agent: 'dev', repo, goal: 'implementar economia de ouro' }).items.map(i => i.id);
  assert.ok(!dev.includes(tun.id));
  assert.ok(dev.includes(gd.id), 'dev recebe game-design');

  const qa = buildContext({ agent: 'qa', repo, goal: 'testar economia' }).items.map(i => i.id);
  assert.ok(qa.includes(gd.id) && !qa.includes(tun.id));
});
