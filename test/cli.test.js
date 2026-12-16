const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runMemory, runContext } = require('../dist/cli/memory-commands');
const { parseArgs, splitList } = require('../dist/cli/args');

let repoDir;
let out;
let originalLog;
let originalWrite;

beforeEach(() => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-cli-'));
  repoDir = path.join(base, 'repo');
  fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
  process.env.AGENTWSMMGA_HOME = path.join(base, 'home');
  out = [];
  originalLog = console.log;
  originalWrite = process.stdout.write;
  console.log = (...args) => out.push(args.join(' '));
  process.stdout.write = chunk => { out.push(String(chunk)); return true; };
});

afterEach(() => {
  console.log = originalLog;
  process.stdout.write = originalWrite;
});

const output = () => out.join('\n');
const memory = (...args) => runMemory([...args, '--repo', repoDir]);

function addAndGetId(...args) {
  out = [];
  memory('add', ...args);
  return /Memória registrada: (\S+)/.exec(output())[1];
}

test('parseArgs lê --chave valor, --chave=valor, booleanos e posicionais', () => {
  const parsed = parseArgs(['get', '--type', 'tuning', '--limit=3', '--global', 'extra'], ['global']);
  assert.deepEqual(parsed.positional, ['get', 'extra']);
  assert.deepEqual(parsed.flags, { type: 'tuning', limit: '3' });
  assert.ok(parsed.booleans.has('global'));
  assert.throws(() => parseArgs(['--type']), /precisa de um valor/);
  assert.deepEqual(splitList(' a, ,b '), ['a', 'b']);
});

test('memory add, get, list, search e status com os tipos de game', () => {
  const gd = addAndGetId('--type', 'game-design', '--title', 'Pilar exploração', '--body', 'Explorar é recompensado.', '--tags', 'pilar', '--agents', 'gd', '--source', 'design/pilares.md');
  assert.match(gd, /^gd-/);
  assert.match(output(), /Status: proposed/);

  const tun = addAndGetId('--type', 'tuning', '--status', 'approved', '--title', 'Custo da espada', '--body', '120 de ouro.', '--tags', 'economia');

  out = []; memory('get', gd);
  assert.match(output(), /Design do jogo/);
  assert.match(output(), /origem: design\/pilares\.md/);
  assert.match(output(), /personas: games-gd/);
  assert.match(output(), /pack: games/);

  out = []; memory('list', '--type', 'tuning');
  assert.match(output(), /Custo da espada/);
  assert.doesNotMatch(output(), /Pilar exploração/);

  out = []; memory('search', 'espada');
  assert.match(output(), new RegExp(tun));

  out = []; memory('search', 'inexistente');
  assert.match(output(), /Nenhuma memória encontrada/);

  out = []; memory('status', gd, 'rejected');
  assert.match(output(), /rejected/);
  out = []; memory('list');
  assert.doesNotMatch(output(), /Pilar exploração/);
  out = []; memory('list', '--include-inactive');
  assert.match(output(), /Pilar exploração/);

  out = []; memory('list', '--format', 'json');
  assert.equal(JSON.parse(output()).length, 1);
});

test('memory add --global e --supersedes', () => {
  const pref = addAndGetId('--type', 'preference', '--global', '--status', 'approved', '--title', 'Estilo pixel art', '--body', 'Arte em pixel art 16x16.');
  assert.match(pref, /^pref-/);
  const old = addAndGetId('--type', 'decision', '--status', 'approved', '--title', 'Engine Godot 3', '--body', 'Usar Godot 3.');
  const novo = addAndGetId('--type', 'decision', '--status', 'approved', '--title', 'Engine Godot 4', '--body', 'Migrar para Godot 4.', '--supersedes', old);
  out = []; memory('get', old);
  assert.match(output(), new RegExp(`substituída por: ${novo}`));
});

test('memory add lê o corpo de --body-file', () => {
  const file = path.join(repoDir, 'corpo.md');
  fs.writeFileSync(file, 'Core loop: explorar, coletar, melhorar.');
  const id = addAndGetId('--type', 'game-design', '--title', 'Core loop', '--body-file', file);
  out = []; memory('get', id, '--format', 'json');
  assert.equal(JSON.parse(output()).body, 'Core loop: explorar, coletar, melhorar.');
});

test('memory valida entradas e mostra ajuda', () => {
  assert.throws(() => memory('add', '--type', 'lore'), /Informe --type/);
  assert.throws(() => memory('add', '--type', 'tuning', '--status', 'talvez', '--title', 'x', '--body', 'y'), /Status inválido/);
  assert.throws(() => memory('add', '--type', 'tuning', '--global', '--title', 'x', '--body', 'y'), /não pode ser global/);
  assert.throws(() => memory('list', '--type', 'lore'), /Tipo\(s\) inválido\(s\)/);
  assert.throws(() => memory('list', '--status', 'talvez'), /Status inválido/);
  assert.throws(() => memory('search'), /Informe palavras-chave/);
  assert.throws(() => memory('get'), /Informe o id/);
  assert.throws(() => memory('get', 'gd-nao-existe'), /não encontrada/);
  assert.throws(() => memory('status', 'x'), /Uso:/);
  assert.throws(() => memory('voar'), /Comando desconhecido/);

  out = []; runMemory([]);
  assert.match(output(), /game-design\|tuning/);
});

test('context monta o contexto do systems e valida a persona', () => {
  addAndGetId('--type', 'tuning', '--status', 'approved', '--title', 'Curva de ouro', '--body', 'Ouro por fase cresce 10%.', '--tags', 'economia');
  out = []; runContext(['--agent', 'systems', '--goal', 'balancear ouro', '--repo', repoDir]);
  assert.match(output(), /Sistemas, Economia e Balanceamento/);
  assert.match(output(), /Pack: games/);
  assert.match(output(), /Tuning e balanceamento/);
  assert.match(output(), /Curva de ouro/);

  out = []; runContext(['--agent', 'systems', '--goal', 'ouro', '--repo', repoDir, '--format', 'json']);
  assert.equal(JSON.parse(output()).items.length, 1);

  assert.throws(() => runContext(['--repo', repoDir]), /--agent/);
  assert.throws(() => runContext(['--agent', 'gd', '--limit', '0', '--repo', repoDir]), /--limit/);
  out = []; runContext(['--help']);
  assert.match(output(), /game-design/);
});

test('memory add/list/search filtram por --pack e memory index regera o índice', () => {
  addAndGetId('--type', 'decision', '--pack', 'games', '--title', 'Engine Godot', '--body', 'Godot 4.');
  addAndGetId('--type', 'decision', '--pack', 'software', '--title', 'API NestJS', '--body', 'NestJS.');
  addAndGetId('--type', 'decision', '--pack', 'shared', '--title', 'Commits em português', '--body', 'Padrão.');

  out = []; memory('list', '--pack', 'games');
  assert.match(output(), /Engine Godot \(Decisões arquiteturais, games, repo\)/);
  assert.match(output(), /Commits em português \(Decisões arquiteturais, compartilhada/);
  assert.doesNotMatch(output(), /API NestJS/);

  out = []; memory('list', '--pack', 'shared');
  assert.match(output(), /Commits em português/);
  assert.doesNotMatch(output(), /Engine Godot/);

  out = []; memory('search', 'godot nestjs', '--pack', 'software');
  assert.match(output(), /API NestJS/);
  assert.doesNotMatch(output(), /Engine Godot/);

  assert.throws(() => memory('add', '--type', 'decision', '--pack', 'viagens', '--title', 'x', '--body', 'y'), /Pack inválido: viagens/);

  fs.rmSync(path.join(repoDir, '.agentwsmmga', 'INDEX.md'));
  out = []; memory('index');
  assert.match(output(), /Índice atualizado/);
  assert.match(fs.readFileSync(path.join(repoDir, '.agentwsmmga', 'INDEX.md'), 'utf8'), /## Pack games/);

  out = []; runContext(['--agent', 'software-dev', '--pack', 'games', '--goal', 'engine', '--repo', repoDir]);
  assert.match(output(), /Engine Godot/);
  out = []; memory('--help');
  assert.match(output(), /index/);
});
