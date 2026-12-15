#!/usr/bin/env node
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// @ts-ignore - enquirer não publica tipos compatíveis com os imports nomeados
import { MultiSelect, Select, Input } from 'enquirer';
import { runContext, runMemory } from './cli/memory-commands';
import { PACKS, PACK_LABELS, Pack, SUBAGENTS, buildAgents, parsePacks, renderSkill, renderSubagent } from './personas';

export { buildAgents, parsePacks } from './personas';

type Environment = 'antigravity' | 'codex' | 'claude-code' | 'gemini';
type Scope = 'project' | 'global';

interface EnvironmentInfo {
  label: string;
  projectDir: string[];
  globalDir: string[];
  usage: string;
}

const ENVIRONMENTS: Record<Environment, EnvironmentInfo> = {
  'claude-code': {
    label: 'Claude Code (CLI, app desktop e extensão do VS Code)',
    projectDir: ['.claude', 'skills'],
    globalDir: ['.claude', 'skills'],
    usage: 'invoque com /agent-wsmmga-po (ou peça em linguagem natural; o Claude escolhe a skill pela descrição).'
  },
  gemini: {
    label: 'Gemini CLI / Gemini Code Assist (VS Code)',
    projectDir: ['.gemini', 'skills'],
    globalDir: ['.gemini', 'skills'],
    usage: 'liste com /skills list; o Gemini ativa a skill pela descrição (ex: "atue como agent-wsmmga-po").'
  },
  codex: {
    label: 'Codex (app ou extensão do VS Code)',
    projectDir: ['.agents', 'skills'],
    globalDir: ['.agents', 'skills'],
    usage: 'liste com /skills e invoque com $agent-wsmmga-po.'
  },
  antigravity: {
    label: 'Antigravity',
    projectDir: ['.agents', 'skills'],
    globalDir: ['.gemini', 'antigravity', 'skills'],
    usage: 'as skills seguem o formato SKILL.md e são ativadas pela descrição.'
  }
};

const ALL_ENVS = Object.keys(ENVIRONMENTS) as Environment[];

interface CliOptions {
  envs?: Environment[];
  scope?: Scope;
  packs?: Pack[];
  name?: string;
  tone?: string;
  dir?: string;
}

function printHelp() {
  console.log('\nUso: agentwsmmga [opções]\n');
  console.log('Opções:');
  console.log('  -h, --help             Mostra esta mensagem de ajuda');
  console.log('  -v, --version          Mostra a versão atual e verifica atualizações no GitHub');
  console.log(`  --env <lista>          Ambientes separados por vírgula: ${ALL_ENVS.join(', ')}`);
  console.log('  --scope <escopo>       project (pasta atual) ou global (diretório do usuário)');
  console.log(`  --pack <lista>         Packs de personas: ${PACKS.join(', ')} (padrão: software)`);
  console.log('  --name <nome>          Seu nome');
  console.log('  --tone <tom>           Tom de voz dos agentes');
  console.log('  --dir <caminho>        Pasta do projeto (padrão: pasta atual)\n');
  console.log('Packs:');
  console.log('  software   po, dev, db, review, qa, commit');
  console.log('  game       gd, systems, playtest + dev, review, qa, commit');
  console.log('             (no Claude Code, também gera os subagentes wsmmga-* em .claude/agents/)\n');
  console.log('Comandos de memória e contexto:');
  console.log('  agentwsmmga context --agent dev --goal "<objetivo>"   Monta o contexto reduzido de uma persona');
  console.log('  agentwsmmga memory add|search|list|get|status          Registra e consulta memórias');
  console.log('  (use --help em cada comando para ver as opções)\n');
  console.log('Descrição:');
  console.log('  Gera skills de agentes para Claude Code, Gemini, Codex e Antigravity.');
  console.log('  Sem argumentos, inicia o assistente interativo. Com --env, --name e --tone');
  console.log('  informados, roda sem perguntas (útil para scripts).\n');
}

function parseArgs(args: string[]): CliOptions {
  const opts: CliOptions = {};
  const valueOf = (flag: string): string | undefined => {
    const eq = args.find(a => a.startsWith(flag + '='));
    if (eq) return eq.slice(flag.length + 1);
    const i = args.indexOf(flag);
    if (i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--')) return args[i + 1];
    return undefined;
  };

  const env = valueOf('--env');
  if (env !== undefined) {
    const list = env.split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
    const invalid = list.filter(e => !ALL_ENVS.includes(e as Environment));
    if (invalid.length) {
      throw new Error(`Ambiente(s) inválido(s): ${invalid.join(', ')}. Use: ${ALL_ENVS.join(', ')}`);
    }
    opts.envs = list as Environment[];
  }

  const scope = valueOf('--scope');
  if (scope !== undefined) {
    if (scope !== 'project' && scope !== 'global') {
      throw new Error('Escopo inválido. Use: project ou global');
    }
    opts.scope = scope;
  }

  const pack = valueOf('--pack');
  if (pack !== undefined) opts.packs = parsePacks(pack);

  opts.name = valueOf('--name');
  opts.tone = valueOf('--tone');
  opts.dir = valueOf('--dir');
  return opts;
}

async function checkVersion(version: string) {
  console.log('Versão atual: v' + version);
  console.log('\nVerificando atualizações no GitHub...');
  try {
    const response = await fetch('https://api.github.com/repos/ericwsmmga/agentwsmmga/releases/latest');
    if (response.ok) {
      const data: any = await response.json();
      if (data.tag_name && data.tag_name !== 'v' + version) {
        console.log('🚀 Nova versão disponível: ' + data.tag_name + '!');
        console.log('Para atualizar, rode: npm install -g https://codeload.github.com/ericwsmmga/agentwsmmga/tar.gz/refs/heads/main');
        console.log('Veja o changelog completo em: ' + data.html_url);
      } else {
        console.log('✅ Você já está usando a versão mais recente.');
      }
    } else {
      console.log('Não foi possível verificar atualizações automaticamente (repositório não encontrado ou privado).');
    }
  } catch {
    console.log('Erro ao verificar atualizações na rede.');
  }
}

async function ask(message: string, initial = ''): Promise<string> {
  const answer: string = await new Input({ message, initial }).run();
  return answer.trim();
}

async function main() {
  const args = process.argv.slice(2);
  const pkg = require('../package.json');

  if (args[0] === 'context') return runContext(args.slice(1));
  if (args[0] === 'memory') return runMemory(args.slice(1));

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  if (args.includes('--version') || args.includes('-v')) {
    await checkVersion(pkg.version);
    return;
  }

  const opts = parseArgs(args);
  const needsPrompt = !opts.envs || opts.name === undefined || opts.tone === undefined;

  if (needsPrompt && !process.stdin.isTTY) {
    console.error('Terminal não interativo. Informe --env, --name e --tone (veja --help).');
    process.exitCode = 1;
    return;
  }

  console.log('Bem-vindo ao gerador de Agentes agentwsmmga!\n');

  let selectedEnvs: Environment[];
  let scope: Scope;
  let packs: Pack[];
  let name: string;
  let tone: string;

  try {
    selectedEnvs = opts.envs ?? await new MultiSelect({
      name: 'environments',
      message: 'Qual(is) ambiente(s) você usa? (setas para navegar, espaço para selecionar, enter para confirmar)',
      choices: ALL_ENVS.map(env => ({ name: env, message: ENVIRONMENTS[env].label })),
      validate: (value: string[]) => value.length > 0 || 'Selecione pelo menos um ambiente com a barra de espaço.'
    }).run();

    packs = opts.packs ?? (opts.envs ? ['software'] : await new MultiSelect({
      name: 'packs',
      message: 'Quais packs de personas? (espaço para selecionar, enter para confirmar)',
      choices: PACKS.map(p => ({ name: p, message: PACK_LABELS[p] })),
      initial: ['software'],
      validate: (value: string[]) => value.length > 0 || 'Selecione pelo menos um pack com a barra de espaço.'
    }).run());

    scope = opts.scope ?? (opts.envs ? 'project' : await new Select({
      name: 'scope',
      message: 'Onde instalar as skills?',
      choices: [
        { name: 'project', message: `Neste projeto (${opts.dir ?? process.cwd()})` },
        { name: 'global', message: `Global, para todos os projetos (${os.homedir()})` }
      ]
    }).run()) as Scope;

    name = opts.name ?? await ask('Qual é o seu nome?');
    tone = opts.tone ?? await ask('Qual o tom de voz desejado para os agentes (ex: formal, descontraído, direto)?', 'direto');
  } catch {
    console.log('Cancelado.');
    process.exitCode = 1;
    return;
  }

  if (selectedEnvs.length === 0) {
    console.log('Nenhum ambiente selecionado. Saindo...');
    return;
  }

  name = name || 'Usuário';
  tone = tone || 'direto';

  const baseDir = scope === 'global' ? os.homedir() : path.resolve(opts.dir ?? process.cwd());
  const agents = buildAgents(name, tone, packs);

  // Alguns ambientes compartilham o mesmo diretório (ex.: Codex e Antigravity em .agents/skills).
  const skillRoots = new Map<string, Environment[]>();
  for (const env of selectedEnvs) {
    const info = ENVIRONMENTS[env];
    const root = path.join(baseDir, ...(scope === 'global' ? info.globalDir : info.projectDir));
    skillRoots.set(root, [...(skillRoots.get(root) ?? []), env]);
  }

  for (const skillRoot of skillRoots.keys()) {
    for (const agent of agents) {
      const targetDir = path.join(skillRoot, agent.id);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'SKILL.md'), renderSkill(agent), 'utf8');
    }
  }

  // Subagentes nativos só existem no Claude Code e só fazem sentido no pack game.
  let subagentsDir: string | undefined;
  if (selectedEnvs.includes('claude-code') && packs.includes('game')) {
    subagentsDir = path.join(baseDir, '.claude', 'agents');
    fs.mkdirSync(subagentsDir, { recursive: true });
    for (const sub of SUBAGENTS) {
      fs.writeFileSync(path.join(subagentsDir, `${sub.name}.md`), renderSubagent(sub), 'utf8');
    }
  }

  console.log(`\nPronto, ${name}! ${agents.length} skills de agentes foram geradas (${packs.join(' + ')}):`);
  console.log(`  ${agents.map(a => a.id).join(', ')}`);
  for (const [root, envs] of skillRoots) {
    for (const env of envs) {
      console.log(`- ${ENVIRONMENTS[env].label}: ${root}\n    ${ENVIRONMENTS[env].usage}`);
    }
  }
  if (subagentsDir) {
    console.log(`- Subagentes do Claude Code: ${subagentsDir}\n    ${SUBAGENTS.map(s => s.name).join(', ')}`);
  }
  console.log('\nSe as skills não aparecerem, reinicie a IDE ou abra uma nova sessão do agente.\n');
}

// Só executa a CLI quando chamado como comando; importar o módulo (ex.: nos testes) não dispara main().
if (require.main === module) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
