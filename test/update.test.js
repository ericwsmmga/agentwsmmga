const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { generate } = require('../dist/generate');
const {
  readUserContext, findInstallations, updateSkills, rollback, createBackup, listBackups, pruneBackups,
  compareVersions, changelogSince, envGroups, leftOutProjects
} = require('../dist/update/core');
const { runUpdate, tarballFor, releaseVersion, npmInvocation } = require('../dist/cli/update-commands');

/** Sem logs reais do Claude Code nos testes. */
const noLogs = { knownProjects: async () => [] };

let base;
let home;
let project;
let backups;
let originalHome;
let out;
let originalLog;
let originalError;
let errs;

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-update-'));
  home = path.join(base, 'home');
  project = path.join(base, 'projeto');
  backups = path.join(base, 'backups');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(project, { recursive: true });
  originalHome = process.env.HOME;
  process.env.AGENTWSMMGA_HOME = path.join(base, 'agentwsmmga');
  out = [];
  originalLog = console.log;
  console.log = (...args) => out.push(args.join(' '));
  errs = [];
  originalError = console.error;
  console.error = (...args) => errs.push(args.join(' '));
  process.exitCode = undefined;
});

afterEach(() => {
  console.log = originalLog;
  console.error = originalError;
  process.exitCode = undefined;
  process.env.HOME = originalHome;
  fs.rmSync(base, { recursive: true, force: true });
});

const skill = (root, id) => path.join(root, '.claude', 'skills', id, 'SKILL.md');
const read = f => fs.readFileSync(f, 'utf8');

/** Instalação parecida com a do usuário: games com "Eric", software com "Eric Marques", e um projeto no Codex. */
function seed() {
  generate({ envs: ['claude-code'], scope: 'global', packs: ['games'], name: 'Eric', tone: 'direto', home });
  generate({ envs: ['claude-code'], scope: 'global', packs: ['software'], name: 'Eric Marques', tone: 'direto', home });
  generate({ envs: ['codex'], scope: 'project', packs: ['software'], name: 'Ana', tone: 'formal', dir: project, home });
}

test('readUserContext lê nome e tom da skill gerada', () => {
  assert.deepEqual(readUserContext('**Contexto do Usuário:**\n- Nome: Eric Marques\n- Tom de voz: direto\n'), { name: 'Eric Marques', tone: 'direto' });
  assert.deepEqual(readUserContext('sem contexto'), { name: undefined, tone: undefined });
});

test('compareVersions e changelogSince', () => {
  assert.equal(compareVersions('v1.10.0', '1.9.3'), 1);
  assert.equal(compareVersions('1.10.1', '1.10.1'), 0);
  assert.equal(compareVersions('1.2.0', '1.10.0'), -1);
  const changelog = '## [1.10.1](x) (2026)\n\n* fix b\n\n# [1.10.0](x)\n\n* feat a\n\n# [1.9.0](x)\n\n* velho\n';
  const notes = changelogSince(changelog, '1.9.0');
  assert.match(notes, /fix b/);
  assert.match(notes, /feat a/);
  assert.doesNotMatch(notes, /velho/);
  assert.equal(changelogSince(changelog, '1.10.1'), '');
});

test('findInstallations agrupa por escopo, pasta e pack, cada um com o próprio nome e tom', () => {
  seed();
  const found = findInstallations(home, [project]);
  const by = (scope, pack) => found.find(i => i.scope === scope && i.pack === pack);
  assert.equal(found.length, 3);
  assert.equal(by('global', 'games').name, 'Eric');
  assert.equal(by('global', 'software').name, 'Eric Marques');
  assert.deepEqual(by('global', 'software').envs, ['claude-code']);
  const proj = by('project', 'software');
  assert.equal(proj.location, project);
  assert.equal(proj.name, 'Ana');
  assert.equal(proj.tone, 'formal');
  // Codex e Antigravity dividem .agents/skills no projeto.
  assert.ok(proj.envs.includes('codex'));
});

test('updateSkills mantém nome e tom de cada pack, mostra o diff e o rollback desfaz', () => {
  seed();
  const gd = skill(home, 'agent-wsmmga-games-gd');
  const dev = skill(home, 'agent-wsmmga-software-dev');
  const original = read(gd);
  // Simula uma versão anterior: texto diferente numa skill, uma skill faltando e um nome antigo.
  fs.writeFileSync(gd, original.replace('# ', '# Versão antiga · '));
  fs.rmSync(path.dirname(dev), { recursive: true });
  const legacy = skill(home, 'agent-wsmmga-dev');
  fs.mkdirSync(path.dirname(legacy), { recursive: true });
  fs.writeFileSync(legacy, '---\nname: agent-wsmmga-dev\ndescription: antiga\n---\nvelha\n');

  const report = updateSkills(home, findInstallations(home, [project]), backups);

  assert.equal(read(gd), original);
  assert.match(read(gd), /- Nome: Eric\n/);
  assert.match(read(dev), /- Nome: Eric Marques\n/);
  assert.ok(report.changed.includes(gd));
  assert.ok(report.created.includes(dev));
  assert.ok(report.removed.includes(legacy));
  assert.ok(report.unchanged > 0);
  assert.deepEqual(report.skipped, []);
  assert.ok(fs.existsSync(path.join(report.backup, 'manifest.json')));

  const undo = rollback(backups);
  assert.equal(undo.backup, report.backup);
  assert.match(read(gd), /Versão antiga/);
  assert.ok(!fs.existsSync(path.dirname(dev)), 'skill criada pelo update sai no rollback');
  assert.ok(fs.existsSync(legacy), 'nome antigo volta no rollback');
});

test('update de uma versão sem referências cria a pasta, e o rollback volta exatamente ao que era', () => {
  seed();
  const dir = path.join(home, '.claude', 'skills', 'agent-wsmmga-software-security');
  const refs = path.join(dir, 'references');
  fs.rmSync(refs, { recursive: true });
  const report = updateSkills(home, findInstallations(home, []), backups);
  assert.equal(report.created.filter(f => f.startsWith(refs)).length, 6);
  assert.equal(fs.readdirSync(refs).length, 6);

  rollback(backups);
  assert.equal(fs.existsSync(refs), false);
  assert.equal(fs.existsSync(path.join(dir, 'SKILL.md')), true);
});

test('referência alterada entra no backup e volta com o rollback', () => {
  seed();
  const file = path.join(home, '.claude', 'skills', 'agent-wsmmga-software-security', 'references', 'portao.md');
  const old = read(file).split('\n')[0] + '\nversão anterior\n';
  fs.writeFileSync(file, old);
  const report = updateSkills(home, findInstallations(home, []), backups);
  assert.deepEqual(report.changed, [file]);
  assert.notEqual(read(file), old);
  rollback(backups);
  assert.equal(read(file), old);
});

test('updateSkills pula a instalação sem nome ou tom', () => {
  seed();
  const installs = findInstallations(home, []).map(i => i.pack === 'games' ? { ...i, name: undefined } : i);
  const report = updateSkills(home, installs, backups);
  assert.equal(report.skipped.length, 1);
  assert.equal(report.skipped[0].pack, 'games');
});

test('backups guardam só os 5 mais recentes e rollback sem backup devolve undefined', () => {
  assert.equal(rollback(backups), undefined);
  for (let i = 0; i < 7; i++) createBackup([], backups, new Date(Date.UTC(2026, 0, 1, 0, 0, i)));
  pruneBackups(backups);
  const kept = listBackups(backups);
  assert.equal(kept.length, 5);
  assert.match(path.basename(kept[0]), /00-00-02/);
});

test('agentwsmmga update --check e --skills-only --yes sem rede', async () => {
  process.env.HOME = home;
  seed();
  const cwd = process.cwd();
  process.chdir(project);
  try {
    out = [];
    await runUpdate(['--check', '--skills-only', '--format', 'json'], '1.10.1', noLogs);
    const check = JSON.parse(out.join('\n'));
    assert.equal(check.current, '1.10.1');
    assert.equal(check.installations.length, 3);

    const gd = skill(home, 'agent-wsmmga-games-gd');
    fs.writeFileSync(gd, read(gd) + '\nlixo\n');
    out = [];
    await runUpdate(['--skills-only', '--yes', '--format', 'json'], '1.10.1', noLogs);
    const report = JSON.parse(out.join('\n'));
    assert.deepEqual(report.changed.map(f => fs.realpathSync(f)), [fs.realpathSync(gd)]);
    assert.doesNotMatch(read(gd), /lixo/);

    out = [];
    await runUpdate(['--rollback'], '1.10.1', noLogs);
    assert.match(out.join('\n'), /Backup restaurado/);
    assert.match(read(gd), /lixo/);
  } finally {
    process.chdir(cwd);
  }
});

test('update que não muda nada não guarda backup nem empurra os antigos para fora', () => {
  seed();
  for (let i = 0; i < 5; i++) createBackup([], backups, new Date(Date.UTC(2026, 0, 1, 0, 0, i)));
  const before = listBackups(backups);
  const report = updateSkills(home, findInstallations(home, [project]), backups);
  assert.equal(report.backup, null);
  assert.deepEqual([report.changed, report.created, report.removed], [[], [], []]);
  assert.deepEqual(listBackups(backups), before);
});

/** Versão nova no GitHub, sem rede: fetch e processos simulados. */
function fakeDeps(calls, { installStatus = 0 } = {}) {
  return {
    fetchLatest: async () => ({ version: '1.11.0', changelog: '# [1.11.0](x)\n\n* feat nova\n\n## [1.10.1](x)\n\n* velho\n' }),
    run: (command, args, stdio) => {
      calls.push({ command, args, stdio });
      return { status: command === 'npm' ? installStatus : 0 };
    },
    installedBin: () => '/global/agentwsmmga/dist/index.js',
    knownProjects: async () => [],
    platform: 'darwin'
  };
}

test('update com versão nova instala a tag aprovada e gera as skills pelo binário novo', async () => {
  process.env.HOME = home;
  seed();
  const calls = [];
  out = [];
  await runUpdate(['--yes', '--format', 'json'], '1.10.1', fakeDeps(calls));
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].args, ['install', '-g', 'https://codeload.github.com/ericwsmmga/agentwsmmga/tar.gz/refs/tags/v1.11.0']);
  assert.deepEqual(calls[0].stdio, [0, 2, 2], 'no JSON, a saída do npm vai para o stderr');
  assert.equal(calls[1].command, process.execPath);
  assert.deepEqual(calls[1].args, ['/global/agentwsmmga/dist/index.js', 'update', '--skills-only', '--yes', '--format', 'json']);
  assert.equal(out.join(''), '', 'nada de texto no stdout antes do JSON do binário novo');
  assert.match(errs.join('\n'), /feat nova/);
  assert.doesNotMatch(errs.join('\n'), /velho/);
  assert.equal(tarballFor('v2.0.0'), 'https://codeload.github.com/ericwsmmga/agentwsmmga/tar.gz/refs/tags/v2.0.0');
});

test('update com versão nova sem --yes fora do terminal recusa em JSON e não instala', async () => {
  process.env.HOME = home;
  seed();
  const calls = [];
  out = [];
  await runUpdate(['--format', 'json'], '1.10.1', fakeDeps(calls));
  assert.deepEqual(calls, []);
  assert.equal(JSON.parse(out.join('\n')).ok, false);
  assert.equal(process.exitCode, 1);
});

test('instalação que falha devolve o comando para rodar à mão, sem gerar skills', async () => {
  process.env.HOME = home;
  seed();
  const calls = [];
  out = [];
  await runUpdate(['--yes', '--format', 'json'], '1.10.1', fakeDeps(calls, { installStatus: 1 }));
  assert.equal(calls.length, 1);
  const res = JSON.parse(out.join('\n'));
  assert.equal(res.ok, false);
  assert.match(res.message, /refs\/tags\/v1\.11\.0/);
  assert.equal(process.exitCode, 1);
});

test('envGroups junta os ambientes que dividem a mesma pasta de skills', () => {
  const proj = { scope: 'project', location: project, pack: 'software', envs: ['antigravity', 'claude-code', 'codex'] };
  assert.deepEqual(envGroups(proj, home).sort(), ['antigravity/codex', 'claude-code']);
  // No global, Codex (~/.agents) e Antigravity (~/.gemini/antigravity) ficam em pastas diferentes.
  const glob = { scope: 'global', location: home, pack: 'software', envs: ['antigravity', 'codex'] };
  assert.deepEqual(envGroups(glob, home).sort(), ['antigravity', 'codex']);
});

test('leftOutProjects aponta projetos conhecidos com skills que o update não vai tocar', () => {
  seed();
  const outro = path.join(base, 'outro');
  const semSkills = path.join(base, 'vazio');
  fs.mkdirSync(semSkills);
  generate({ envs: ['claude-code'], scope: 'project', packs: ['games'], name: 'Eric', tone: 'direto', dir: outro, home });
  const left = leftOutProjects(home, [project], [project, outro, semSkills, home, path.join(base, 'sumiu')]);
  assert.deepEqual(left.map(i => fs.realpathSync(i.location)), [fs.realpathSync(outro)]);
  assert.equal(left[0].pack, 'games');
  assert.deepEqual(leftOutProjects(home, [project, outro], [outro]), []);
});

test('update avisa os projetos que ficaram de fora, no texto e no JSON do --check', async () => {
  process.env.HOME = home;
  seed();
  const outro = path.join(base, 'outro');
  generate({ envs: ['claude-code'], scope: 'project', packs: ['software'], name: 'Eric', tone: 'direto', dir: outro, home });
  const cwd = process.cwd();
  process.chdir(home);
  try {
    const deps = { knownProjects: async () => [outro] };
    out = [];
    await runUpdate(['--check', '--skills-only', '--format', 'json'], '1.11.0', deps);
    const check = JSON.parse(out.join('\n'));
    assert.equal(check.leftOut.length, 1);
    assert.ok(check.installations.every(i => i.scope === 'global'));

    out = [];
    await runUpdate(['--check', '--skills-only'], '1.11.0', deps);
    assert.match(out.join('\n'), /1 projeto\(s\) com skills do agentwsmmga ficaram de fora/);
    assert.match(out.join('\n'), /--dir "/);
  } finally {
    process.chdir(cwd);
  }
});

test('Windows usa npm.cmd com shell, e só versões x.y.z chegam até ele', async () => {
  assert.deepEqual(npmInvocation('win32'), { command: 'npm.cmd', shell: true });
  assert.deepEqual(npmInvocation('darwin'), { command: 'npm', shell: false });
  assert.equal(releaseVersion({ tag_name: 'v1.11.0' }), '1.11.0');
  assert.equal(releaseVersion({ tag_name: '1.2.3' }), '1.2.3');
  for (const bad of ['v1.11.0 & calc', 'v1.11', 'latest', undefined]) assert.equal(releaseVersion({ tag_name: bad }), undefined);

  process.env.HOME = home;
  seed();
  const calls = [];
  out = [];
  const deps = {
    fetchLatest: async () => ({ version: '1.12.0' }),
    run: (command, args, stdio, shell) => { calls.push({ command, shell }); return { status: 0 }; },
    installedBin: () => 'C:\\npm\\agentwsmmga\\dist\\index.js',
    knownProjects: async () => [],
    platform: 'win32'
  };
  await runUpdate(['--yes', '--format', 'json'], '1.11.0', deps);
  assert.deepEqual(calls[0], { command: 'npm.cmd', shell: true });
  assert.equal(calls[1].command, process.execPath);
  assert.ok(!calls[1].shell, 'o binário novo roda sem shell');
});

test('update mantém o modo guiado de quem escolheu e leva as skills antigas (sem modo) para o autônomo', () => {
  generate({ envs: ['claude-code'], scope: 'global', packs: ['games'], name: 'Eric', tone: 'direto', home, autonomy: 'guiada' });
  generate({ envs: ['claude-code'], scope: 'global', packs: ['software'], name: 'Eric', tone: 'direto', home });
  // Skill gerada antes dos modos: sem a linha "- Modo:".
  const po = skill(home, 'agent-wsmmga-software-po');
  fs.writeFileSync(po, read(po).replace(/\n- Modo: autônomo/, ''));
  assert.equal(readUserContext(read(po)).autonomy, undefined);

  const found = findInstallations(home, []);
  assert.equal(found.find(i => i.pack === 'games').autonomy, 'guiada');
  updateSkills(home, found, backups);
  assert.match(read(skill(home, 'agent-wsmmga-games-gd')), /- Modo: guiado/);
  assert.match(read(po), /- Modo: autônomo/);
});
