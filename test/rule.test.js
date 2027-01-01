const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { generate, uninstall } = require('../dist/generate');
const { buildAgents } = require('../dist/personas');
const { RULE_MARKER, installRule, readRule, removeRule, renderRule, ruleFile } = require('../dist/rule');
const { findInstallations, rollback, updateSkills } = require('../dist/update/core');

let base, home, project;
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-rule-'));
  home = path.join(base, 'home');
  project = path.join(base, 'projeto');
  fs.mkdirSync(home);
  fs.mkdirSync(project);
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const read = f => fs.readFileSync(f, 'utf8');
const cli = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js'), 'rule', ...args],
  { encoding: 'utf8', cwd: project, env: { ...process.env, HOME: home, AGENTWSMMGA_HOME: path.join(base, 'dados') } });

test('a regra só cita skills que existem no pack escolhido', () => {
  for (const packs of [['software'], ['games'], ['games', 'software']]) {
    const ids = new Set(buildAgents('Ana', 'direto', packs, 'autonoma').map(a => a.id));
    const cited = renderRule(packs).match(/agent-wsmmga-[a-z-]+/g);
    assert.ok(cited.length >= 4);
    for (const id of cited) assert.ok(ids.has(id), `${id} não existe em ${packs}`);
  }
});

test('o comando de memória que a regra cita funciona e grava só uma proposta', () => {
  for (const packs of [['software'], ['games'], ['software', 'games']]) {
    const command = /`agentwsmmga (memory add [^`]+)`/.exec(renderRule(packs))[1];
    const pack = packs[packs.length - 1];
    const types = /--type <([^>]+)>/.exec(command)[1].split('|');
    for (const type of types) {
      const filled = command.replace(/--pack \S+/, `--pack ${pack}`).replace(/--type <[^>]+>/, `--type ${type}`)
        .replace('<título curto>', `Título ${packs} ${type}`).replace(/<decisão[^>]*>/, `Corpo ${packs} ${type}`);
      const args = [...filled.matchAll(/"([^"]*)"|(\S+)/g)].map(m => m[1] ?? m[2]);
      const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js'), ...args],
        { encoding: 'utf8', cwd: project, env: { ...process.env, HOME: home, AGENTWSMMGA_HOME: path.join(base, 'dados') } });
      assert.equal(run.status, 0, `${packs} ${type}: ${run.stderr}`);
    }
  }
  const files = fs.readdirSync(path.join(project, '.agentwsmmga', 'memory'), { recursive: true }).filter(f => String(f).endsWith('.md'));
  assert.ok(files.length >= 13);
  for (const f of files) assert.match(read(path.join(project, '.agentwsmmga', 'memory', String(f))), /status: "?proposed/);
  assert.ok(fs.existsSync(path.join(project, '.agentwsmmga', 'INDEX.md')));
});

test('installRule cria, é idempotente, troca de pack e não toca em CLAUDE.md nem AGENTS.md', () => {
  write(path.join(project, 'AGENTS.md'), 'minhas regras');
  assert.equal(readRule(project).state, 'ausente');
  assert.equal(installRule(project, ['games']), true);
  assert.equal(installRule(project, ['games']), false);
  assert.deepEqual(readRule(project).packs, ['games']);
  installRule(project, ['games', 'software']);
  assert.deepEqual(readRule(project).packs, ['software', 'games']);
  assert.equal(readRule(project).current, true);
  assert.equal(read(path.join(project, 'AGENTS.md')), 'minhas regras');
  assert.ok(!fs.existsSync(path.join(project, 'CLAUDE.md')));
});

test('arquivo do usuário ou symlink com o mesmo nome nunca é sobrescrito nem apagado', () => {
  write(ruleFile(project), 'regra minha');
  assert.throws(() => installRule(project, ['software']), /não foi gerado/);
  assert.equal(removeRule(project), undefined);
  assert.equal(read(ruleFile(project)), 'regra minha');

  const target = path.join(base, 'fora.md');
  write(target, renderRule(['software']));
  fs.rmSync(ruleFile(project));
  fs.symlinkSync(target, ruleFile(project));
  assert.throws(() => installRule(project, ['games']), /não foi gerado/);
  assert.equal(removeRule(project), undefined);
  assert.equal(read(target), renderRule(['software']));
});

test('update põe a regra em dia com backup, o rollback volta, e projeto sem regra continua sem', () => {
  generate({ envs: ['claude-code'], scope: 'global', packs: ['games'], name: 'Ana', tone: 'direto', home });
  const other = path.join(base, 'outro');
  fs.mkdirSync(other);
  const old = `${RULE_MARKER}\n<!-- packs: games -->\n# versão antiga\n`;
  write(ruleFile(project), old);
  const backups = path.join(base, 'backups');

  const report = updateSkills(home, findInstallations(home, []), backups, [project, project, other]);
  assert.deepEqual(report.changed, [ruleFile(project)]);
  assert.equal(readRule(project).current, true);
  assert.equal(readRule(other).state, 'ausente');
  rollback(backups);
  assert.equal(read(ruleFile(project)), old);
});

test('uninstall do projeto tira a regra; --clean e nomes antigos a mantêm', () => {
  const options = { envs: ['claude-code'], scope: 'project', packs: ['software'], name: 'Ana', tone: 'direto', dir: project };
  installRule(project, ['software']);
  generate({ ...options, clean: true });
  uninstall({ scope: 'project', dir: project, legacyOnly: true });
  assert.equal(readRule(project).state, 'nossa');
  assert.ok(uninstall({ scope: 'project', dir: project }).includes(ruleFile(project)));
  assert.equal(readRule(project).state, 'ausente');
});

test('CLI: rule pede o pack, instala, mostra o status, remove e recusa a pasta do usuário', () => {
  const missing = cli('install');
  assert.notEqual(missing.status, 0);
  assert.match(missing.stdout + missing.stderr, /--pack/);
  assert.match(cli('install', '--pack', 'game').stdout, /Regra gravada \(games\)/);
  assert.match(cli('install').stdout, /já está em dia/);
  assert.match(cli('status').stdout, /Regra ativa \(games\) · em dia/);
  assert.match(cli('remove').stdout, /Regra apagada/);
  assert.match(cli('status').stdout, /Sem regra/);
  assert.notEqual(cli('install', '--pack', 'software', '--dir', home).status, 0);
  assert.ok(!fs.existsSync(ruleFile(home)));
  assert.notEqual(cli('xyz').status, 0);
  assert.match(cli('--help').stdout, /rule <install\|status\|remove>/);
});
