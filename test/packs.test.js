const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { buildAgents, parsePacks, renderSkill, renderReference, REFERENCE_MARKER, packOf } = require('../dist/personas');
const { generate, uninstall } = require('../dist/generate');
const { addMemory, loadMemories, resolveRepo, renderIndex } = require('../dist/memory/store');
const { normalizeAgent } = require('../dist/memory/types');
const { buildContext } = require('../dist/context/engine');
const { profileFor } = require('../dist/context/profiles');

const CLI = path.join(__dirname, '..', 'dist', 'index.js');
const FIXTURES = path.join(__dirname, 'fixtures', 'software');
const FIXTURES_GUIDED = path.join(__dirname, 'fixtures', 'software-guiada');
const ids = agents => agents.map(a => a.id);
const SOFT_SUBS = ['wsmmga-software-implementer.md', 'wsmmga-software-plan-critic.md', 'wsmmga-software-researcher.md', 'wsmmga-software-security-auditor.md', 'wsmmga-software-security-verifier.md', 'wsmmga-software-test-runner.md'];

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agentwsmmga-packs-'));
}

function runCli(args, home) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env: { ...process.env, AGENTWSMMGA_HOME: home ?? path.join(tmpDir(), 'home') }
  });
}

function newRepo() {
  const root = tmpDir();
  fs.mkdirSync(path.join(root, '.git'));
  return resolveRepo(root);
}

const SOFTWARE = ['po', 'dev', 'db', 'security', 'devops', 'review', 'qa', 'commit'].map(r => `agent-wsmmga-software-${r}`);
const GAMES = ['gd', 'systems', 'playtest', 'dev', 'review', 'qa', 'commit', 'art', 'anim', 'content', 'audio', 'ui', 'techart', 'sprint', 'audit', 'launch'].map(r => `agent-wsmmga-games-${r}`);

/* ---------- Packs e nomes ---------- */

test('pack software gera as 8 personas com o prefixo agent-wsmmga-software- e o texto da fixture', () => {
  const agents = buildAgents('Eric', 'direto', ['software']);
  assert.deepEqual(ids(agents), SOFTWARE);
  for (const agent of agents) {
    const expected = fs.readFileSync(path.join(FIXTURES, `${agent.id}.md`), 'utf8');
    assert.equal(renderSkill(agent), expected, `texto de ${agent.id} mudou`);
  }
});

test('no modo guiado, o texto é o de antes mais a linha do modo (fixture)', () => {
  for (const agent of buildAgents('Eric', 'direto', ['software'], 'guiada')) {
    const expected = fs.readFileSync(path.join(FIXTURES_GUIDED, `${agent.id}.md`), 'utf8');
    assert.equal(renderSkill(agent), expected, `texto guiado de ${agent.id} mudou`);
  }
});

test('modo autônomo: todas as personas decidem pelo recomendado, se refutam e têm um papel no fluxo', () => {
  for (const agent of buildAgents('Eric', 'direto', ['software', 'games'])) {
    const text = renderSkill(agent);
    assert.match(text, /- Modo: autônomo/, agent.id);
    assert.match(text, /\*\*Modo autônomo/, agent.id);
    assert.match(text, /Parada 1 \(plano e arquitetura\)/, agent.id);
    assert.match(text, /\*\*Refutação \(contraditório\):\*\*/, agent.id);
    assert.match(text, /Regra de evidência/, agent.id);
    assert.match(text, /\*\*Seu papel no fluxo:\*\*/, `${agent.id} sem papel no fluxo`);
    assert.match(text, /memory approve --plan/, agent.id);
    const short = agent.id.replace('agent-wsmmga-', '');
    assert.ok(text.includes(`--by ${short}`), `${agent.id} sem autoria nas decisões`);
    assert.match(text, /plan verdict <id> <parada-1\|parada-2> <aprovado\|ajustado\|rejeitado>/, agent.id);
    assert.doesNotMatch(text, /Diretiva de Transição|sugira nova conversa|oriente o usuário a encaminhar/, `${agent.id} ainda manda abrir conversa nova`);
  }
});

test('modo guiado: sem as regras do autônomo e com a Diretiva de Transição', () => {
  for (const agent of buildAgents('Eric', 'direto', ['software', 'games'], 'guiada')) {
    const text = renderSkill(agent);
    assert.match(text, /- Modo: guiado/, agent.id);
    assert.match(text, /Diretiva de Transição/, agent.id);
    assert.doesNotMatch(text, /Modo autônomo|Refutação \(contraditório\)|memory approve/, agent.id);
  }
});

test('no games, o GD orquestra: dispara os subagentes num passo e passa pela checagem de integração', () => {
  const gd = renderSkill(buildAgents('Eric', 'direto', ['games']).find(a => a.id === 'agent-wsmmga-games-gd'));
  assert.match(gd, /Num único passo/);
  assert.match(gd, /wsmmga-games-integration-critic` para a checagem de integração/);
  assert.match(gd, /`agent-wsmmga-games-audio`, `agent-wsmmga-games-ui`/);
  assert.match(gd, /subagente não chama subagente/);
  assert.match(gd, /Você decide pelo recomendado/);
  assert.doesNotMatch(gd, /O usuário toma todas as decisões de design/);
});

test('pack games é um time completo com o prefixo agent-wsmmga-games-', () => {
  assert.deepEqual(ids(buildAgents('Eric', 'direto', ['games'])), GAMES);
});

test('os dois packs juntos geram 24 personas separadas, sem nomes repetidos', () => {
  const all = ids(buildAgents('Eric', 'direto', ['software', 'games']));
  assert.equal(all.length, 24);
  assert.equal(new Set(all).size, 24);
  assert.deepEqual(all, [...SOFTWARE, ...GAMES]);
});

test('cada persona só cita personas e comandos do próprio pack', () => {
  for (const [pack, other] of [['software', 'games'], ['games', 'software']]) {
    for (const agent of buildAgents('Eric', 'direto', [pack])) {
      const text = renderSkill(agent);
      assert.doesNotMatch(text, new RegExp(`agent-wsmmga-${other}-`), `${agent.id} cita o pack ${other}`);
      assert.doesNotMatch(text, /agent-wsmmga-(po|dev|db|review|qa|commit|gd|systems|playtest)\b/, `${agent.id} cita um id antigo`);
      assert.match(text, new RegExp(`--agent ${agent.id.replace('agent-wsmmga-', '')} `));
      assert.match(text, new RegExp(`memory add --pack ${pack} `));
    }
  }
});

test('dev de jogos implementa a partir do contrato de feature e roda o jogo antes de concluir', () => {
  const dev = buildAgents('Eric', 'direto', ['games']).find(a => a.id === 'agent-wsmmga-games-dev');
  assert.match(dev.content, /contrato de feature/);
  assert.match(dev.content, /engine/);
  assert.match(dev.content, /rodar o jogo/);
  const softwareDev = buildAgents('Eric', 'direto', ['software']).find(a => a.id === 'agent-wsmmga-software-dev');
  assert.doesNotMatch(softwareDev.content, /contrato de feature/);
});

test('skills gd e playtest orientam o uso dos subagentes wsmmga-games-*', () => {
  const agents = buildAgents('Eric', 'direto', ['games']);
  for (const id of ['agent-wsmmga-games-gd', 'agent-wsmmga-games-playtest']) {
    const content = agents.find(a => a.id === id).content;
    assert.match(content, /wsmmga-games-/);
    assert.match(content, /outros ambientes/i);
  }
});

test('as diretivas de memória pedem registro de decisões durante a conversa e versionamento', () => {
  const content = buildAgents('Eric', 'direto', ['software'])[0].content;
  assert.match(content, /Registre durante a conversa/);
  assert.match(content, /INDEX\.md/);
  assert.match(content, /versionadas com o código/);
  assert.match(content, /nunca aprove/i);
  assert.match(buildAgents('Eric', 'direto', ['software'], 'guiada')[0].content, /Nunca aprove sozinho/);
});

test('--autonomia guiada gera o modo guiado e um valor inválido é recusado', () => {
  const home = tmpDir();
  const ok = runCli(['--env', 'claude-code', '--scope', 'project', '--dir', home, '--name', 'Eric', '--tone', 'direto', '--autonomia', 'guiada']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /modo guiado/);
  assert.match(fs.readFileSync(path.join(home, '.claude', 'skills', 'agent-wsmmga-software-po', 'SKILL.md'), 'utf8'), /- Modo: guiado/);
  const bad = runCli(['--env', 'claude-code', '--scope', 'project', '--dir', home, '--name', 'Eric', '--tone', 'direto', '--autonomia', 'solto']);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Modo inválido: solto/);
});

test('parsePacks valida, aceita o alias game e usa software como padrão', () => {
  assert.deepEqual(parsePacks(undefined), ['software']);
  assert.deepEqual(parsePacks('games, software, games'), ['games', 'software']);
  assert.deepEqual(parsePacks('game'), ['games']);
  assert.throws(() => parsePacks('rpg'), /Pack\(s\) inválido\(s\): rpg/);
  assert.throws(() => parsePacks(' , '), /\(vazio\)/);
});

test('packOf reconhece nomes novos, antigos e de subagentes', () => {
  assert.equal(packOf('agent-wsmmga-games-dev'), 'games');
  assert.equal(packOf('wsmmga-games-researcher'), 'games');
  assert.equal(packOf('software-po'), 'software');
  assert.equal(packOf('agent-wsmmga-gd'), 'games');
  assert.equal(packOf('agent-wsmmga-dev'), 'software');
  assert.equal(packOf('outra-coisa'), undefined);
});

/* ---------- CLI e geração ---------- */

test('--pack inválido na CLI gera erro claro', () => {
  const result = runCli(['--env', 'claude-code', '--name', 'Eric', '--tone', 'direto', '--pack', 'rpg', '--dir', tmpDir()]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Pack\(s\) inválido\(s\): rpg\. Use: software, games/);
});

test('sem --pack a CLI gera só o pack software', () => {
  const dir = tmpDir();
  const result = runCli(['--env', 'claude-code', '--name', 'Eric', '--tone', 'direto', '--dir', dir]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.claude', 'skills')).sort(), [...SOFTWARE].sort());
  assert.match(result.stdout, /software: agent-wsmmga-software-po/);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.claude', 'agents')).sort(), SOFT_SUBS);
});

test('subagentes wsmmga-games-* só saem com claude-code + games, sem os do software', () => {
  const both = tmpDir();
  const result = runCli(['--env', 'claude-code', '--name', 'Eric', '--tone', 'direto', '--pack', 'games', '--dir', both]);
  assert.equal(result.status, 0, result.stderr);
  const agentsDir = path.join(both, '.claude', 'agents');
  assert.deepEqual(fs.readdirSync(agentsDir).sort(), [
    'wsmmga-games-asset-pipeline.md', 'wsmmga-games-asset-scout.md', 'wsmmga-games-audio-scout.md', 'wsmmga-games-content-ideator.md', 'wsmmga-games-design-critic.md',
    'wsmmga-games-integration-critic.md', 'wsmmga-games-integrity-auditor.md', 'wsmmga-games-playtest-critic.md', 'wsmmga-games-polish-implementer.md', 'wsmmga-games-researcher.md',
    'wsmmga-games-tech-auditor.md', 'wsmmga-games-visual-critic.md'
  ]);
  const implementer = fs.readFileSync(path.join(agentsDir, 'wsmmga-games-polish-implementer.md'), 'utf8');
  assert.match(implementer, /tools: Read, Grep, Glob, Edit, Write, Bash\nmodel: sonnet\nisolation: worktree\n---\n/);
  const scout = fs.readFileSync(path.join(agentsDir, 'wsmmga-games-asset-scout.md'), 'utf8');
  assert.match(scout, /tools: Read, Grep, Glob, WebSearch, WebFetch\nmodel: haiku\n---\n/);
  assert.match(scout, /Não baixe nada/);
  const researcher = fs.readFileSync(path.join(agentsDir, 'wsmmga-games-researcher.md'), 'utf8');
  assert.match(researcher, /^---\nname: wsmmga-games-researcher\n/);
  assert.match(researcher, /tools: Read, Grep, Glob, WebSearch, WebFetch\nmodel: haiku/);
  assert.match(fs.readFileSync(path.join(agentsDir, 'wsmmga-games-design-critic.md'), 'utf8'), /tools: Read, Grep, Glob\nmodel: sonnet/);

  const gemini = tmpDir();
  runCli(['--env', 'gemini', '--name', 'Eric', '--tone', 'direto', '--pack', 'games', '--dir', gemini]);
  assert.equal(fs.existsSync(path.join(gemini, '.claude', 'agents')), false);
  assert.equal(fs.readdirSync(path.join(gemini, '.gemini', 'skills')).length, 16);
});

test('gerar de novo remove só as skills e subagentes com os nomes antigos gerados pelo agentwsmmga', () => {
  const dir = tmpDir();
  const skills = path.join(dir, '.claude', 'skills');
  const agents = path.join(dir, '.claude', 'agents');
  const legacy = id => { fs.mkdirSync(path.join(skills, id), { recursive: true }); fs.writeFileSync(path.join(skills, id, 'SKILL.md'), `---\nname: ${id}\n---\n`); };
  legacy('agent-wsmmga-dev');
  legacy('agent-wsmmga-gd');
  // Pasta com o nome antigo mas com arquivo extra do usuário: não é apagada.
  legacy('agent-wsmmga-qa');
  fs.writeFileSync(path.join(skills, 'agent-wsmmga-qa', 'notas.md'), 'meu arquivo');
  fs.mkdirSync(agents, { recursive: true });
  fs.writeFileSync(path.join(agents, 'wsmmga-design-critic.md'), '---\nname: wsmmga-design-critic\n---\n');
  fs.writeFileSync(path.join(agents, 'meu-agente.md'), '---\nname: meu-agente\n---\n');

  const result = generate({ envs: ['claude-code'], scope: 'project', packs: ['games'], name: 'Eric', tone: 'direto', dir });
  assert.equal(result.removed.length, 3);
  assert.equal(fs.existsSync(path.join(skills, 'agent-wsmmga-dev')), false);
  assert.equal(fs.existsSync(path.join(skills, 'agent-wsmmga-gd')), false);
  assert.equal(fs.existsSync(path.join(skills, 'agent-wsmmga-qa', 'notas.md')), true);
  assert.equal(fs.existsSync(path.join(agents, 'wsmmga-design-critic.md')), false);
  assert.equal(fs.existsSync(path.join(agents, 'meu-agente.md')), true);
  assert.equal(fs.existsSync(path.join(skills, 'agent-wsmmga-games-gd', 'SKILL.md')), true);
});

test('nomes antigos saem de todas as pastas de ambiente do destino, mesmo as que não estão sendo geradas', () => {
  const dir = tmpDir();
  const codex = path.join(dir, '.agents', 'skills', 'agent-wsmmga-po');
  fs.mkdirSync(codex, { recursive: true });
  fs.writeFileSync(path.join(codex, 'SKILL.md'), '---\nname: agent-wsmmga-po\n---\n');
  const result = generate({ envs: ['claude-code'], scope: 'project', packs: ['software'], name: 'Eric', tone: 'direto', dir });
  assert.deepEqual(result.removed, [codex]);
  assert.equal(fs.existsSync(codex), false);
});

test('uninstall remove tudo do agentwsmmga do destino, e só o que foi gerado por ele', () => {
  const dir = tmpDir();
  generate({ envs: ['claude-code', 'codex', 'gemini'], scope: 'project', packs: ['software', 'games'], name: 'Eric', tone: 'direto', dir });
  const skills = path.join(dir, '.claude', 'skills');
  const agents = path.join(dir, '.claude', 'agents');
  // Itens do usuário: outra skill, skill nossa com arquivo extra e subagente com outro name.
  fs.mkdirSync(path.join(skills, 'minha-skill'));
  fs.writeFileSync(path.join(skills, 'minha-skill', 'SKILL.md'), '---\nname: minha-skill\n---\n');
  fs.writeFileSync(path.join(skills, 'agent-wsmmga-software-dev', 'notas.md'), 'meu');
  fs.writeFileSync(path.join(agents, 'wsmmga-meu.md'), '---\nname: outro-nome\n---\n');

  const legacyOnly = uninstall({ scope: 'project', dir, legacyOnly: true });
  assert.deepEqual(legacyOnly, []);

  const removed = uninstall({ scope: 'project', dir });
  // 24 skills x 3 pastas (claude, agents, gemini) - 1 com arquivo extra + 18 subagentes (12 games + 6 software)
  assert.equal(removed.length, 24 * 3 - 1 + 18);
  assert.deepEqual(fs.readdirSync(skills).sort(), ['agent-wsmmga-software-dev', 'minha-skill']);
  assert.deepEqual(fs.readdirSync(agents), ['wsmmga-meu.md']);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.agents', 'skills')), []);
  assert.deepEqual(uninstall({ scope: 'project', dir: tmpDir() }), []);
});

test('generate com clean reinstala do zero: tira o pack que não foi marcado', () => {
  const dir = tmpDir();
  generate({ envs: ['claude-code'], scope: 'project', packs: ['software', 'games'], name: 'Eric', tone: 'direto', dir });
  const result = generate({ envs: ['claude-code'], scope: 'project', packs: ['software'], name: 'Eric', tone: 'direto', dir, clean: true });
  assert.equal(result.removed.length, 24 + 18);
  const skills = fs.readdirSync(path.join(dir, '.claude', 'skills'));
  assert.equal(skills.length, 8);
  assert.ok(skills.every(s => s.startsWith('agent-wsmmga-software-')));
  assert.deepEqual(fs.readdirSync(path.join(dir, '.claude', 'agents')).sort(), ['wsmmga-software-implementer.md', 'wsmmga-software-plan-critic.md', 'wsmmga-software-researcher.md', 'wsmmga-software-security-auditor.md', 'wsmmga-software-security-verifier.md', 'wsmmga-software-test-runner.md']);

  const out = runCli(['--env', 'claude-code', '--name', 'Eric', '--tone', 'direto', '--pack', 'games', '--dir', dir, '--clean']);
  assert.match(out.stdout, /Reinstalação limpa: 14 skill/);
  assert.equal(fs.readdirSync(path.join(dir, '.claude', 'skills')).length, 16);
});

test('pack software gera os 6 subagentes wsmmga-software-* com o mínimo de ferramentas', () => {
  const dir = tmpDir();
  const result = generate({ envs: ['claude-code'], scope: 'project', packs: ['software'], name: 'Eric', tone: 'direto', dir });
  const agentsDir = path.join(dir, '.claude', 'agents');
  assert.deepEqual(fs.readdirSync(agentsDir).sort(), SOFT_SUBS);
  assert.deepEqual(result.subagents.sort(), SOFT_SUBS.map(f => f.replace(/\.md$/, '')));
  const read = name => fs.readFileSync(path.join(agentsDir, `${name}.md`), 'utf8');
  assert.match(read('wsmmga-software-plan-critic'), /tools: Read, Grep, Glob\nmodel: sonnet\n---/);
  assert.match(read('wsmmga-software-security-auditor'), /tools: Read, Grep, Glob, Bash\nmodel: sonnet\n---/);
  assert.match(read('wsmmga-software-security-auditor'), /Nunca copie o valor de um segredo/);
  assert.match(read('wsmmga-software-researcher'), /tools: Read, Grep, Glob, WebSearch, WebFetch\nmodel: haiku/);
  assert.match(read('wsmmga-software-test-runner'), /Nunca diga que passou sem ter rodado/);
  assert.match(read('wsmmga-software-implementer'), /isolation: worktree\n---/);
  // Ambientes sem subagentes nativos não ganham a pasta.
  const codex = tmpDir();
  assert.equal(generate({ envs: ['codex'], scope: 'project', packs: ['software'], name: 'E', tone: 'd', dir: codex }).subagentsDir, undefined);
  assert.equal(fs.existsSync(path.join(codex, '.claude', 'agents')), false);
});

test('Segurança e DevOps: papéis, limites e lugar no fluxo do Dev', () => {
  const byId = Object.fromEntries(buildAgents('Eric', 'direto', ['software']).map(a => [a.id, renderSkill(a)]));
  const sec = byId['agent-wsmmga-software-security'];
  assert.match(sec, /STRIDE/);
  assert.match(sec, /OWASP Top 10/);
  assert.match(sec, /LGPD/);
  assert.match(sec, /Crítica e alta bloqueiam a entrega/);
  assert.match(sec, /Nunca rode ataque contra sistema de terceiros ou de produção/);
  assert.match(sec, /wsmmga-software-security-auditor/);
  const ops = byId['agent-wsmmga-software-devops'];
  assert.match(ops, /CI\/CD/);
  assert.match(ops, /rollback/);
  assert.match(ops, /Nunca faça deploy, apague recurso ou mude infraestrutura real sem o ok explícito/);
  const dev = byId['agent-wsmmga-software-dev'];
  assert.match(dev, /Teste antes do código/);
  assert.match(dev, /Debugging sistemático/);
  assert.match(dev, /ao `agent-wsmmga-software-security` \(autenticação/);
  assert.match(dev, /ao `agent-wsmmga-software-devops` \(build/);
  assert.match(dev, /wsmmga-software-plan-critic/);
  assert.match(byId['agent-wsmmga-software-review'], /Segurança mínima em toda revisão/);
  assert.match(byId['agent-wsmmga-software-qa'], /Rode os testes, não só planeje/);
  assert.match(byId['agent-wsmmga-software-po'], /brainstorming curto/);
  assert.ok(profileFor('software-security'));
  assert.ok(profileFor('software-devops'));
});

test('games: Áudio, UI, Arte técnica e 3D e Lançamento, com licenças seguras e refutação', () => {
  const byId = Object.fromEntries(buildAgents('Eric', 'direto', ['games']).map(a => [a.id, renderSkill(a)]));
  const audio = byId['agent-wsmmga-games-audio'];
  assert.match(audio, /Mapa de áudio/);
  assert.match(audio, /wsmmga-games-audio-scout/);
  assert.match(audio, /desbloqueio de áudio do navegador/);
  assert.match(audio, /todo efeito visual de impacto tem som/);
  const ui = byId['agent-wsmmga-games-ui'];
  assert.match(ui, /HUD/);
  assert.match(ui, /44 px/);
  assert.match(ui, /cada regra nova aparece na tela/);
  const techart = byId['agent-wsmmga-games-techart'];
  assert.match(techart, /Kenney, Quaternius/);
  assert.match(techart, /TRELLIS\.2 \(licença MIT\)/);
  assert.match(techart, /Não use Meshy, Tripo nem Hunyuan3D/);
  assert.match(techart, /blender --background --python/);
  assert.match(techart, /wsmmga-games-asset-pipeline/);
  const launch = byId['agent-wsmmga-games-launch'];
  assert.match(launch, /POKI_CHECKLIST/);
  assert.match(launch, /Publicar ou enviar para a plataforma é sempre do usuário/);
  // Melhorias nas skills que já existiam.
  assert.match(byId['agent-wsmmga-games-anim'], /Animação 2D com esqueleto/);
  assert.match(byId['agent-wsmmga-games-anim'], /Animação vinda do 3D/);
  assert.match(byId['agent-wsmmga-games-art'], /modelos 3D CC0 da Quaternius/);
  assert.match(byId['agent-wsmmga-games-playtest'], /Playtest automático/);
  const audit = byId['agent-wsmmga-games-audit'];
  assert.match(audit, /wsmmga-games-integration-critic/);
  assert.match(audit, /Visual, Áudio, UI, Conteúdo/);
  for (const id of ['games-audio', 'games-ui', 'games-techart', 'games-launch']) assert.equal(profileFor(id).pack, 'games');
});

test('subagentes novos do games: integration-critic só lê, audio-scout não baixa, asset-pipeline roda isolado', () => {
  const dir = tmpDir();
  generate({ envs: ['claude-code'], scope: 'project', packs: ['games'], name: 'Eric', tone: 'direto', dir });
  const read = name => fs.readFileSync(path.join(dir, '.claude', 'agents', `${name}.md`), 'utf8');
  assert.match(read('wsmmga-games-integration-critic'), /tools: Read, Grep, Glob\nmodel: sonnet\n---/);
  assert.match(read('wsmmga-games-audio-scout'), /tools: Read, Grep, Glob, WebSearch, WebFetch\nmodel: haiku\n---/);
  assert.match(read('wsmmga-games-audio-scout'), /Não baixe nada/);
  const pipeline = read('wsmmga-games-asset-pipeline');
  assert.match(pipeline, /isolation: worktree\n---/);
  assert.match(pipeline, /não baixe nada e não instale nada/);
});

test('portão de segurança: referências ao lado da skill, citadas nela e só do próprio pack', () => {
  const dir = tmpDir();
  generate({ envs: ['claude-code', 'codex'], scope: 'project', packs: ['software', 'games'], name: 'Eric', tone: 'direto', dir });
  const expected = {
    'agent-wsmmga-software-security': ['cadeia-e-ci.md', 'confiabilidade.md', 'ia-e-agentes.md', 'incidente.md', 'portao.md', 'software.md'],
    'agent-wsmmga-games-qa': ['integridade.md']
  };
  for (const root of ['.claude', '.agents']) {
    for (const id of fs.readdirSync(path.join(dir, root, 'skills'))) {
      const refs = path.join(dir, root, 'skills', id, 'references');
      if (!expected[id]) { assert.equal(fs.existsSync(refs), false, id); continue; }
      assert.deepEqual(fs.readdirSync(refs).sort(), expected[id]);
      const skill = fs.readFileSync(path.join(refs, '..', 'SKILL.md'), 'utf8');
      const other = id.includes('-games-') ? 'software' : 'games';
      for (const f of expected[id]) {
        const text = fs.readFileSync(path.join(refs, f), 'utf8');
        assert.ok(skill.includes(f), `${id} não cita ${f}`);
        assert.ok(text.startsWith(REFERENCE_MARKER), f);
        assert.doesNotMatch(text, new RegExp(`wsmmga-${other}-|security-gate`), f);
      }
    }
  }
  const gate = fs.readFileSync(path.join(dir, '.claude', 'skills', 'agent-wsmmga-software-security', 'references', 'portao.md'), 'utf8');
  assert.match(gate, /NÃO SUBIR:/);
  assert.match(gate, /"Não verificado" nunca vira "ok"/);
  assert.equal((gate.match(/^\| \d+ \|/gm) ?? []).length, 12);
});

test('referências: gerar de novo atualiza as nossas, tira as antigas e nunca toca nas do usuário', () => {
  const dir = tmpDir();
  const opts = { envs: ['claude-code'], scope: 'project', packs: ['software'], name: 'Eric', tone: 'direto', dir };
  generate(opts);
  const skill = path.join(dir, '.claude', 'skills', 'agent-wsmmga-software-security');
  const ref = f => path.join(skill, 'references', f);
  fs.writeFileSync(ref('portao.md'), `${REFERENCE_MARKER}\nversão velha\n`);
  fs.writeFileSync(ref('extinta.md'), renderReference({ name: 'extinta', content: 'saiu' }));
  fs.writeFileSync(ref('minha.md'), 'do usuário');
  fs.writeFileSync(ref('software.md'), 'reescrita pelo usuário');
  generate(opts);
  assert.match(fs.readFileSync(ref('portao.md'), 'utf8'), /Piso mínimo|piso mínimo/);
  assert.equal(fs.existsSync(ref('extinta.md')), false);
  assert.equal(fs.readFileSync(ref('minha.md'), 'utf8'), 'do usuário');
  assert.equal(fs.readFileSync(ref('software.md'), 'utf8'), 'reescrita pelo usuário');
  // Com arquivo do usuário dentro, a remoção deixa a pasta inteira; sem ele, sai tudo.
  assert.ok(!uninstall({ scope: 'project', dir }).includes(skill));
  assert.equal(fs.existsSync(ref('minha.md')), true);
  fs.rmSync(ref('minha.md'));
  fs.rmSync(ref('software.md'));
  assert.ok(uninstall({ scope: 'project', dir }).includes(skill));
  assert.equal(fs.existsSync(skill), false);
});

test('descrição de subagente sai entre aspas: dois-pontos no texto não quebra o YAML', () => {
  const dir = tmpDir();
  generate({ envs: ['claude-code'], scope: 'project', packs: ['software', 'games'], name: 'Eric', tone: 'direto', dir });
  const agents = path.join(dir, '.claude', 'agents');
  for (const f of fs.readdirSync(agents)) assert.match(fs.readFileSync(path.join(agents, f), 'utf8'), /^description: ".*"$/m, f);
});

test('verifier só lê e tenta derrubar; integrity-auditor não opina sobre balanceamento', () => {
  const dir = tmpDir();
  generate({ envs: ['claude-code'], scope: 'project', packs: ['software', 'games'], name: 'Eric', tone: 'direto', dir });
  const read = name => fs.readFileSync(path.join(dir, '.claude', 'agents', `${name}.md`), 'utf8');
  assert.match(read('wsmmga-software-security-verifier'), /tools: Read, Grep, Glob\nmodel: sonnet\n---/);
  assert.match(read('wsmmga-software-security-verifier'), /CONFIRMADO[\s\S]*DESCARTADO[\s\S]*INCONCLUSIVO/);
  assert.match(read('wsmmga-software-security-auditor'), /agent-wsmmga-software-security/);
  assert.match(read('wsmmga-games-integrity-auditor'), /agent-wsmmga-games-qa/);
  assert.match(read('wsmmga-games-integrity-auditor'), /Balanceamento e diversão são do GD/);
});

test('generate no escopo global usa o home informado e valida as entradas', () => {
  const home = tmpDir();
  const result = generate({ envs: ['codex', 'antigravity'], scope: 'global', packs: ['software'], name: '', tone: '', home });
  assert.deepEqual([...result.skillRoots.keys()].sort(), [path.join(home, '.agents', 'skills'), path.join(home, '.gemini', 'antigravity', 'skills')].sort());
  assert.match(fs.readFileSync(path.join(home, '.agents', 'skills', 'agent-wsmmga-software-po', 'SKILL.md'), 'utf8'), /Nome: Usuário/);
  assert.throws(() => generate({ envs: [], scope: 'global', packs: ['software'], name: '', tone: '', home }), /ambiente/);
  assert.throws(() => generate({ envs: ['codex'], scope: 'global', packs: [], name: '', tone: '', home }), /pack/);
});

/* ---------- Memória e contexto por pack ---------- */

test('ids antigos de persona continuam aceitos e viram o id com pack', () => {
  assert.equal(normalizeAgent('dev'), 'software-dev');
  assert.equal(normalizeAgent('agent-wsmmga-gd'), 'games-gd');
  assert.equal(normalizeAgent('agent-wsmmga-games-qa'), 'games-qa');
  assert.equal(profileFor('systems').id, 'games-systems');
  assert.equal(profileFor('desconhecido').pack, '');
});

test('game-design e tuning nascem no pack games; outros tipos ficam compartilhados', () => {
  const repo = newRepo();
  const gd = addMemory(repo, { type: 'game-design', title: 'Pilar', body: 'Exploração.' });
  const tun = addMemory(repo, { type: 'tuning', title: 'Custo', body: '120.' });
  const dec = addMemory(repo, { type: 'decision', title: 'Stack', body: 'TypeScript.' });
  const forced = addMemory(repo, { type: 'decision', title: 'Engine Godot', body: 'Godot 4.', pack: 'games' });
  assert.match(gd.id, /^gd-/);
  assert.match(tun.id, /^tun-/);
  const byId = Object.fromEntries(loadMemories(repo).memories.map(m => [m.id, m.pack]));
  assert.deepEqual([byId[gd.id], byId[tun.id], byId[dec.id], byId[forced.id]], ['games', 'games', '', 'games']);
  assert.throws(() => addMemory(repo, { type: 'tuning', title: 'x', body: 'y', scope: 'global' }), /global/);
});

test('o contexto de cada persona só traz memórias do próprio pack e as compartilhadas', () => {
  const repo = newRepo();
  addMemory(repo, { type: 'decision', status: 'approved', title: 'Engine Godot 4', body: 'O jogo usa Godot 4 com GDScript.', tags: ['engine'], pack: 'games' });
  addMemory(repo, { type: 'decision', status: 'approved', title: 'API em NestJS', body: 'O backend usa NestJS.', tags: ['api'], pack: 'software' });
  addMemory(repo, { type: 'decision', status: 'approved', title: 'Commits em português', body: 'Mensagens em português.', tags: ['padrao'] });
  addMemory(repo, { type: 'tuning', status: 'approved', title: 'Curva de XP', body: 'xp = 100 * n^1.5', tags: ['curva'] });
  addMemory(repo, { type: 'business-rule', status: 'approved', title: 'Reembolso em 7 dias', body: 'Regra de reembolso.', tags: ['regra'] });

  const titles = agent => buildContext({ agent, repo, goal: '' }).items.map(i => i.title).sort();

  assert.deepEqual(titles('games-dev'), ['Commits em português', 'Engine Godot 4']);
  assert.deepEqual(titles('software-dev'), ['API em NestJS', 'Commits em português', 'Reembolso em 7 dias']);
  assert.deepEqual(titles('games-systems'), ['Commits em português', 'Curva de XP', 'Engine Godot 4']);
  assert.ok(!titles('games-qa').includes('Curva de XP'), 'qa de jogos não recebe tuning');
  // Id antigo continua funcionando e cai no pack software.
  assert.deepEqual(titles('dev'), titles('software-dev'));
  // --pack sobrescreve o pack do perfil.
  assert.ok(buildContext({ agent: 'software-dev', repo, goal: '', pack: 'games' }).items.some(i => i.title === 'Engine Godot 4'));
});

test('INDEX.md versionado é atualizado a cada memória, agrupado por pack e tipo', () => {
  const repo = newRepo();
  addMemory(repo, { type: 'decision', title: 'Stack', body: 'TypeScript.' });
  const gd = addMemory(repo, { type: 'game-design', status: 'approved', title: 'Pilar exploração', body: 'Explorar.' });
  const index = fs.readFileSync(path.join(repo.root, '.agentwsmmga', 'INDEX.md'), 'utf8');
  assert.equal(index, renderIndex(repo));
  assert.match(index, /## Compartilhadas \(todos os packs\)[\s\S]*\[proposta\] Stack/);
  assert.match(index, new RegExp(`## Pack games[\\s\\S]*### Design do jogo\\n- Pilar exploração — \`${gd.id}\``));
  assert.ok(index.indexOf('Compartilhadas') < index.indexOf('Pack games'));
});

test('memória com pack inválido no arquivo é ignorada com aviso', () => {
  const repo = newRepo();
  const dir = path.join(repo.root, '.agentwsmmga', 'memory');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'dec-x.md'), '---\nid: dec-x\ntype: decision\npack: viagens\n---\ncorpo');
  const { memories, warnings } = loadMemories(repo, { includeGlobal: false });
  assert.equal(memories.length, 0);
  assert.match(warnings[0], /pack inválido "viagens"/);
});

test('arte, animação, conteúdo e sprint orientam o fluxo com subagentes e regras de licença', () => {
  const byId = Object.fromEntries(buildAgents('Eric', 'direto', ['games']).map(a => [a.id, a.content]));
  const art = byId['agent-wsmmga-games-art'];
  assert.match(art, /CC0/);
  assert.match(art, /docs\/ASSET_CREDITS\.md/);
  assert.match(art, /wsmmga-games-asset-scout/);
  assert.match(byId['agent-wsmmga-games-anim'], /agent-wsmmga-games-sprint/);
  assert.match(byId['agent-wsmmga-games-content'], /wsmmga-games-content-ideator/);
  const sprint = byId['agent-wsmmga-games-sprint'];
  for (const sub of ['visual-critic', 'asset-scout', 'content-ideator', 'polish-implementer']) {
    assert.match(sprint, new RegExp(`wsmmga-games-${sub}`));
  }
  for (const [id, content] of Object.entries(byId)) {
    assert.doesNotMatch(content, /agent-wsmmga-(?!games-)[a-z]+\b(?!-)/, `${id} cita persona sem o prefixo games-`);
  }
});

test('perfis de contexto das novas personas: só conteúdo recebe tuning', () => {
  assert.equal(profileFor('agent-wsmmga-games-art').id, 'games-art');
  assert.ok(profileFor('games-content').types.includes('tuning'));
  for (const id of ['games-art', 'games-anim', 'games-sprint']) {
    assert.ok(!profileFor(id).types.includes('tuning'), id);
  }
});

test('auditoria diagnostica em paralelo, pede autorização e entrega PR sem merge', () => {
  const audit = buildAgents('Eric', 'direto', ['games']).find(a => a.id === 'agent-wsmmga-games-audit').content;
  for (const sub of ['design-critic', 'playtest-critic', 'visual-critic', 'content-ideator', 'tech-auditor', 'polish-implementer']) {
    assert.match(audit, new RegExp(`wsmmga-games-${sub}`), sub);
  }
  assert.match(audit, /design\/audits\//);
  assert.match(audit, /Recomendado/);
  assert.match(audit, /abra o PR/);
  assert.match(audit, /Nunca faça merge/);
  assert.match(audit, /agentwsmmga context --agent games-audit/);
  assert.equal(profileFor('agent-wsmmga-games-audit').id, 'games-audit');
});

test('auditor técnico roda comandos mas não edita arquivos', () => {
  const dir = tmpDir();
  runCli(['--env', 'claude-code', '--name', 'Eric', '--tone', 'direto', '--pack', 'games', '--dir', dir]);
  const tech = fs.readFileSync(path.join(dir, '.claude', 'agents', 'wsmmga-games-tech-auditor.md'), 'utf8');
  assert.match(tech, /tools: Read, Grep, Glob, Bash\nmodel: sonnet\n---\n/);
  assert.match(tech, /Não edite/);
});
