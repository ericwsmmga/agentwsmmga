#!/usr/bin/env node
"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsePacks = exports.buildAgents = void 0;
const os = __importStar(require("os"));
// @ts-ignore - enquirer não publica tipos compatíveis com os imports nomeados
const enquirer_1 = require("enquirer");
const capture_commands_1 = require("./cli/capture-commands");
const memory_commands_1 = require("./cli/memory-commands");
const generate_1 = require("./generate");
const personas_1 = require("./personas");
const command_1 = require("./server/command");
const update_commands_1 = require("./cli/update-commands");
const plan_commands_1 = require("./cli/plan-commands");
const rule_commands_1 = require("./cli/rule-commands");
const stats_commands_1 = require("./cli/stats-commands");
var personas_2 = require("./personas");
Object.defineProperty(exports, "buildAgents", { enumerable: true, get: function () { return personas_2.buildAgents; } });
Object.defineProperty(exports, "parsePacks", { enumerable: true, get: function () { return personas_2.parsePacks; } });
function printHelp() {
    console.log('\nUso: agentwsmmga [opções]\n');
    console.log('Opções:');
    console.log('  -h, --help             Mostra esta mensagem de ajuda');
    console.log('  -v, --version          Mostra a versão atual e verifica atualizações no GitHub');
    console.log(`  --env <lista>          Ambientes separados por vírgula: ${generate_1.ALL_ENVS.join(', ')}`);
    console.log('  --scope <escopo>       project (pasta atual) ou global (diretório do usuário)');
    console.log(`  --pack <lista>         Packs de personas: ${personas_1.PACKS.join(', ')} (padrão: software)`);
    console.log('  --name <nome>          Seu nome');
    console.log('  --tone <tom>           Tom de voz dos agentes');
    console.log('  --dir <caminho>        Pasta do projeto (padrão: pasta atual)');
    console.log('  --clean                Reinstalação limpa: remove tudo do agentwsmmga no destino antes de gerar');
    console.log(`  --autonomia <modo>     ${personas_1.AUTONOMY_MODES.join(' ou ')} (padrão: autonoma). Autônomo: decidem pelo recomendado, se refutam e param só no plano e nos testes; guiado: perguntam a cada passo\n`);
    console.log('Packs:');
    console.log('  software   agent-wsmmga-software-{po, dev, db, security, devops, review, qa, commit}');
    console.log('             (no Claude Code, também gera os subagentes wsmmga-software-* em .claude/agents/)');
    console.log('  games      agent-wsmmga-games-{gd, systems, playtest, dev, review, qa, commit, art, anim, content,');
    console.log('             audio, ui, techart, sprint, audit, launch}');
    console.log('             (no Claude Code, também gera os subagentes wsmmga-games-* em .claude/agents/)\n');
    console.log('Comandos de memória e contexto:');
    console.log('  agentwsmmga context --agent software-dev --goal "<objetivo>"   Monta o contexto reduzido de uma persona');
    console.log('  agentwsmmga memory add|search|list|get|status|index           Registra e consulta memórias');
    console.log('  agentwsmmga ui [--port 4545]                                  Abre o painel local dos agentes');
    console.log('  agentwsmmga capture status|on|off|install|import|inbox        Captura de sessões (local, opt-in)');
    console.log('  agentwsmmga update [--check] [--skills-only] [--rollback]       Atualiza a CLI e gera as skills de novo');
    console.log('  agentwsmmga rule install|status|remove                        Regra do projeto para o Claude Code chamar o agente certo sozinho');
    console.log('  agentwsmmga plan new|list|get|phase|verdict                   Planos do modo autônomo (.agentwsmmga/plans/)');
    console.log('  agentwsmmga stats                                             Taxa de acerto das personas (aprovado, ajustado, rejeitado)');
    console.log('  (use --help em cada comando para ver as opções)\n');
    console.log('Descrição:');
    console.log('  Gera skills de agentes para Claude Code, Gemini, Codex e Antigravity.');
    console.log('  Sem argumentos, inicia o assistente interativo. Com --env, --name e --tone');
    console.log('  informados, roda sem perguntas (útil para scripts).\n');
}
function parseArgs(args) {
    const opts = {};
    const valueOf = (flag) => {
        const eq = args.find(a => a.startsWith(flag + '='));
        if (eq)
            return eq.slice(flag.length + 1);
        const i = args.indexOf(flag);
        if (i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--'))
            return args[i + 1];
        return undefined;
    };
    const env = valueOf('--env');
    if (env !== undefined) {
        const list = env.split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
        const invalid = list.filter(e => !(0, generate_1.isEnvironment)(e));
        if (invalid.length) {
            throw new Error(`Ambiente(s) inválido(s): ${invalid.join(', ')}. Use: ${generate_1.ALL_ENVS.join(', ')}`);
        }
        opts.envs = list;
    }
    const scope = valueOf('--scope');
    if (scope !== undefined) {
        if (scope !== 'project' && scope !== 'global') {
            throw new Error('Escopo inválido. Use: project ou global');
        }
        opts.scope = scope;
    }
    const pack = valueOf('--pack');
    if (pack !== undefined)
        opts.packs = (0, personas_1.parsePacks)(pack);
    opts.name = valueOf('--name');
    opts.tone = valueOf('--tone');
    opts.dir = valueOf('--dir');
    if (args.includes('--clean'))
        opts.clean = true;
    const autonomy = valueOf('--autonomia');
    if (autonomy !== undefined) {
        if (!(0, personas_1.isAutonomy)(autonomy))
            throw new Error(`Modo inválido: ${autonomy}. Use: ${personas_1.AUTONOMY_MODES.join(' ou ')}`);
        opts.autonomy = autonomy;
    }
    return opts;
}
async function checkVersion(version) {
    console.log('Versão atual: v' + version);
    console.log('\nVerificando atualizações no GitHub...');
    try {
        const response = await fetch('https://api.github.com/repos/ericwsmmga/agentwsmmga/releases/latest');
        if (response.ok) {
            const data = await response.json();
            if (data.tag_name && data.tag_name !== 'v' + version) {
                console.log('🚀 Nova versão disponível: ' + data.tag_name + '!');
                console.log('Para atualizar a CLI e as skills, rode: agentwsmmga update');
                console.log('Veja o changelog completo em: ' + data.html_url);
            }
            else {
                console.log('✅ Você já está usando a versão mais recente.');
            }
        }
        else {
            console.log('Não foi possível verificar atualizações automaticamente (repositório não encontrado ou privado).');
        }
    }
    catch {
        console.log('Erro ao verificar atualizações na rede.');
    }
}
async function ask(message, initial = '') {
    const answer = await new enquirer_1.Input({ message, initial }).run();
    return answer.trim();
}
async function main() {
    const args = process.argv.slice(2);
    const pkg = require('../package.json');
    if (args[0] === 'context')
        return (0, memory_commands_1.runContext)(args.slice(1));
    if (args[0] === 'memory')
        return (0, memory_commands_1.runMemory)(args.slice(1));
    if (args[0] === 'ui')
        return (0, command_1.runUi)(args.slice(1));
    if (args[0] === 'capture')
        return (0, capture_commands_1.runCapture)(args.slice(1));
    if (args[0] === 'update')
        return (0, update_commands_1.runUpdate)(args.slice(1), pkg.version);
    if (args[0] === 'plan')
        return (0, plan_commands_1.runPlan)(args.slice(1));
    if (args[0] === 'rule')
        return (0, rule_commands_1.runRule)(args.slice(1));
    if (args[0] === 'stats')
        return (0, stats_commands_1.runStats)(args.slice(1));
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
    let selectedEnvs;
    let scope;
    let packs;
    let name;
    let tone;
    let autonomy;
    try {
        selectedEnvs = opts.envs ?? await new enquirer_1.MultiSelect({
            name: 'environments',
            message: 'Qual(is) ambiente(s) você usa? (setas para navegar, espaço para selecionar, enter para confirmar)',
            choices: generate_1.ALL_ENVS.map(env => ({ name: env, message: generate_1.ENVIRONMENTS[env].label })),
            validate: (value) => value.length > 0 || 'Selecione pelo menos um ambiente com a barra de espaço.'
        }).run();
        packs = opts.packs ?? (opts.envs ? ['software'] : await new enquirer_1.MultiSelect({
            name: 'packs',
            message: 'Quais packs de personas? (espaço para selecionar, enter para confirmar)',
            choices: personas_1.PACKS.map(p => ({ name: p, message: personas_1.PACK_LABELS[p] })),
            initial: ['software'],
            validate: (value) => value.length > 0 || 'Selecione pelo menos um pack com a barra de espaço.'
        }).run());
        scope = opts.scope ?? (opts.envs ? 'project' : await new enquirer_1.Select({
            name: 'scope',
            message: 'Onde instalar as skills?',
            choices: [
                { name: 'project', message: `Neste projeto (${opts.dir ?? process.cwd()})` },
                { name: 'global', message: `Global, para todos os projetos (${os.homedir()})` }
            ]
        }).run());
        name = opts.name ?? await ask('Qual é o seu nome?');
        tone = opts.tone ?? await ask('Qual o tom de voz desejado para os agentes (ex: formal, descontraído, direto)?', 'direto');
        autonomy = opts.autonomy ?? (opts.envs ? 'autonoma' : await new enquirer_1.Select({
            name: 'autonomy',
            message: 'Como os agentes devem trabalhar?',
            choices: [
                { name: 'autonoma', message: 'Autônomo (recomendado): decidem pelo recomendado, se refutam e param só no plano e nos testes' },
                { name: 'guiada', message: 'Guiado: perguntam a cada decisão' }
            ]
        }).run());
    }
    catch {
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
    const result = (0, generate_1.generate)({ envs: selectedEnvs, scope, packs, name, tone, dir: opts.dir, clean: opts.clean, autonomy });
    console.log(`\nPronto, ${name}! ${result.agents.length} skills de agentes foram geradas (${packs.join(' + ')}, modo ${autonomy === 'guiada' ? 'guiado' : 'autônomo'}):`);
    for (const pack of packs) {
        const ids = result.agents.filter(a => a.id.startsWith(`agent-wsmmga-${pack}-`)).map(a => a.id);
        console.log(`  ${pack}: ${ids.join(', ')}`);
    }
    for (const [root, envs] of result.skillRoots) {
        for (const env of envs) {
            console.log(`- ${generate_1.ENVIRONMENTS[env].label}: ${root}\n    ${generate_1.ENVIRONMENTS[env].usage}`);
        }
    }
    if (result.subagentsDir) {
        console.log(`- Subagentes do Claude Code: ${result.subagentsDir}\n    ${result.subagents.join(', ')}`);
    }
    if (result.removed.length) {
        console.log(opts.clean
            ? `- Reinstalação limpa: ${result.removed.length} skill(s)/subagente(s) anteriores removidos antes de gerar.`
            : `- Removidos ${result.removed.length} arquivos com os nomes antigos (sem o pack no nome).`);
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
