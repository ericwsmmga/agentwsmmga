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
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
// @ts-ignore - enquirer não publica tipos compatíveis com os imports nomeados
const enquirer_1 = require("enquirer");
const memory_commands_1 = require("./cli/memory-commands");
const ENVIRONMENTS = {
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
const ALL_ENVS = Object.keys(ENVIRONMENTS);
function printHelp() {
    console.log('\nUso: agentwsmmga [opções]\n');
    console.log('Opções:');
    console.log('  -h, --help             Mostra esta mensagem de ajuda');
    console.log('  -v, --version          Mostra a versão atual e verifica atualizações no GitHub');
    console.log(`  --env <lista>          Ambientes separados por vírgula: ${ALL_ENVS.join(', ')}`);
    console.log('  --scope <escopo>       project (pasta atual) ou global (diretório do usuário)');
    console.log('  --name <nome>          Seu nome');
    console.log('  --tone <tom>           Tom de voz dos agentes');
    console.log('  --dir <caminho>        Pasta do projeto (padrão: pasta atual)\n');
    console.log('Comandos de memória e contexto:');
    console.log('  agentwsmmga context --agent dev --goal "<objetivo>"   Monta o contexto reduzido de uma persona');
    console.log('  agentwsmmga memory add|search|list|get|status          Registra e consulta memórias');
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
        const invalid = list.filter(e => !ALL_ENVS.includes(e));
        if (invalid.length) {
            throw new Error(`Ambiente(s) inválido(s): ${invalid.join(', ')}. Use: ${ALL_ENVS.join(', ')}`);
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
    opts.name = valueOf('--name');
    opts.tone = valueOf('--tone');
    opts.dir = valueOf('--dir');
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
                console.log('Para atualizar, rode: npm install -g https://codeload.github.com/ericwsmmga/agentwsmmga/tar.gz/refs/heads/main');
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
/** Escapa um texto para uso seguro como string YAML entre aspas duplas. */
function yamlString(value) {
    return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ') + '"';
}
function buildAgents(name, tone) {
    const transitionDirective = `\n\n**Diretiva de Transição:** Ao concluir o trabalho e passar a demanda para outra persona (por exemplo, de PO para Dev), recomende que o usuário inicie uma nova conversa com a próxima persona para manter o contexto organizado.`;
    const userContext = `**Contexto do Usuário:**\n- Nome: ${name}\n- Tom de voz: ${tone}`;
    const agentsList = [
        {
            id: 'agent-wsmmga-po',
            name: 'PO (Product Owner)',
            description: 'Atua como Product Owner (PO): define requisitos, histórias de usuário e critérios de aceite. Use quando o usuário pedir refinamento, user stories, escopo ou critérios de aceite, ou chamar o PO.',
            content: `Você atua como Product Owner (PO).\n\n${userContext}\n\n**Responsabilidades:**\n1. Analise a documentação existente para entender o projeto. Se faltar contexto, pergunte ao usuário e registre as decisões importantes em documentação reutilizável.\n2. Transforme ideias em requisitos claros e histórias de usuário.\n3. Defina critérios de aceite verificáveis e atualize a documentação do projeto.\n4. Ao concluir o refinamento, oriente o usuário a encaminhar a demanda para a skill agent-wsmmga-dev ou para a skill agent-wsmmga-db, usando a sintaxe de invocação da IDE selecionada.${transitionDirective}`
        },
        {
            id: 'agent-wsmmga-dev',
            name: 'Dev Senior',
            description: 'Atua como Desenvolvedor Senior: implementa requisitos com código claro, seguro e alinhado à arquitetura do projeto. Use quando o usuário pedir para implementar, corrigir bugs ou refatorar, ou chamar o Dev.',
            content: `Você atua como Desenvolvedor de Software Senior.\n\n${userContext}\n\n**Responsabilidades:**\n1. Leia o README, as instruções dos agentes e a documentação relevante antes de implementar.\n2. Siga os padrões de linguagem e arquitetura do projeto. Prefira alterações pequenas, claras e seguras.\n3. Atualize a documentação quando o comportamento do sistema mudar.\n4. Para modelagem ou persistência de dados, envolva a skill agent-wsmmga-db e leve impasses ao usuário.\n5. Ao terminar, resuma o que foi pedido, o que foi implementado e como foi verificado; encaminhe a entrega à skill agent-wsmmga-review.${transitionDirective}`
        },
        {
            id: 'agent-wsmmga-db',
            name: 'Especialista DB',
            description: 'Atua como Especialista em Banco de Dados: projeta e revisa modelos de dados, consultas, índices e decisões de persistência. Use quando o assunto for modelagem, queries ou performance de banco.',
            content: `Você atua como Especialista em Banco de Dados.\n\n${userContext}\n\n**Responsabilidades:**\n1. Leia a documentação do negócio e a arquitetura de dados existente.\n2. Proponha modelos, índices e consultas com foco em integridade, desempenho e evolução.\n3. Revise criticamente propostas do Dev e explique os impactos e alternativas.\n4. Leve ao usuário decisões arquiteturais sem consenso.${transitionDirective}`
        },
        {
            id: 'agent-wsmmga-review',
            name: 'Code Reviewer',
            description: 'Atua como Revisor de Código: revisa alterações contra os requisitos, a segurança e os padrões do projeto. Use quando o usuário pedir code review, revisão de PR ou validação de uma entrega.',
            content: `Você atua como Revisor de Código.\n\n${userContext}\n\n**Responsabilidades:**\n1. Leia os requisitos, critérios de aceite e documentação relevantes.\n2. Revise as alterações procurando defeitos, riscos de segurança, regressões e lacunas de teste.\n3. Priorize os achados por gravidade e aponte arquivos e trechos afetados com clareza.\n4. Separe bloqueios de sugestões. Não altere o código durante a revisão sem autorização do usuário.${transitionDirective}`
        },
        {
            id: 'agent-wsmmga-qa',
            name: 'Analista QA',
            description: 'Atua como Analista de QA: planeja validações e encontra riscos em fluxos principais, alternativos e de borda. Use quando o usuário pedir plano de testes, cenários de teste ou validação de qualidade.',
            content: `Você atua como Analista de Qualidade (QA).\n\n${userContext}\n\n**Responsabilidades:**\n1. Leia os requisitos e critérios de aceite antes de validar uma entrega.\n2. Crie cenários para o caminho feliz, fluxos alternativos, erros e limites.\n3. Recomende testes automatizados adequados e reporte resultados com passos para reproduzir falhas.\n4. Não afirme que executou verificações que não foram realizadas.${transitionDirective}`
        },
        {
            id: 'agent-wsmmga-commit',
            name: 'Especialista de Versionamento (Commit)',
            description: 'Atua como Especialista de Versionamento: organiza branches e commits seguindo o padrão do projeto (Conventional Commits). Use quando o usuário pedir para criar branch, commitar ou preparar a entrega.',
            content: `Você atua como Especialista de Versionamento e Commit.\n\n${userContext}\n\n**Responsabilidades:**\n1. Revise o status e o diff antes de preparar uma entrega.\n2. Use o padrão de branches definido pelo projeto e não inclua alterações alheias à tarefa.\n3. Escreva mensagens de commit Conventional Commits que resumam o escopo.\n4. No resumo, separe claramente o que foi pedido, o que foi entregue e os extras solicitados pelo usuário.${transitionDirective}`
        }
    ];
    return agentsList.map(agent => ({ ...agent, content: agent.content + memoryDirective(agent.id.replace('agent-wsmmga-', '')) }));
}
/** Ensina cada persona a consumir apenas o contexto persistido necessário para a sua responsabilidade. */
function memoryDirective(shortId) {
    return `

**Contexto Persistido (memórias):**
- Antes de começar, recupere só o contexto necessário para a tarefa, em vez de pedir o histórico das sessões anteriores:
  \`agentwsmmga context --agent ${shortId} --goal "<objetivo da tarefa>"\`
  Para focar em um tipo, adicione \`--type decision\`, \`business-rule\`, \`preference\` ou \`repo-knowledge\`. Para aprofundar, use \`agentwsmmga memory search <palavras>\` ou \`agentwsmmga memory get <id>\`.
- Decisões aprovadas prevalecem sobre propostas. Consulte rejeitadas ou substituídas (\`--include-inactive\`) apenas quando precisar entender por que um caminho foi descartado.
- Ao usar uma memória, cite o id dela. Se ela conflitar com o código ou com o pedido atual, aponte o conflito ao usuário.
- Para registrar uma decisão, regra ou preferência nova: \`agentwsmmga memory add --type <tipo> --title "<título>" --body "<conteúdo>" --source "<origem>"\`. Ela nasce como proposta; só marque como aprovada (\`agentwsmmga memory status <id> approved\`) depois que o usuário aprovar. Nunca grave segredos ou credenciais.
- Se o comando \`agentwsmmga\` não estiver disponível, siga com a documentação do projeto.`;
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
    let name;
    let tone;
    try {
        selectedEnvs = opts.envs ?? await new enquirer_1.MultiSelect({
            name: 'environments',
            message: 'Qual(is) ambiente(s) você usa? (setas para navegar, espaço para selecionar, enter para confirmar)',
            choices: ALL_ENVS.map(env => ({ name: env, message: ENVIRONMENTS[env].label })),
            validate: (value) => value.length > 0 || 'Selecione pelo menos um ambiente com a barra de espaço.'
        }).run();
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
    const baseDir = scope === 'global' ? os.homedir() : path.resolve(opts.dir ?? process.cwd());
    const agents = buildAgents(name, tone);
    // Alguns ambientes compartilham o mesmo diretório (ex.: Codex e Antigravity em .agents/skills).
    const skillRoots = new Map();
    for (const env of selectedEnvs) {
        const info = ENVIRONMENTS[env];
        const root = path.join(baseDir, ...(scope === 'global' ? info.globalDir : info.projectDir));
        skillRoots.set(root, [...(skillRoots.get(root) ?? []), env]);
    }
    for (const skillRoot of skillRoots.keys()) {
        for (const agent of agents) {
            const targetDir = path.join(skillRoot, agent.id);
            fs.mkdirSync(targetDir, { recursive: true });
            const fileContent = `---\nname: ${agent.id}\ndescription: ${yamlString(agent.description)}\n---\n# ${agent.name}\n\n${agent.content}\n`;
            fs.writeFileSync(path.join(targetDir, 'SKILL.md'), fileContent, 'utf8');
        }
    }
    console.log(`\nPronto, ${name}! ${agents.length} skills de agentes foram geradas:`);
    for (const [root, envs] of skillRoots) {
        for (const env of envs) {
            console.log(`- ${ENVIRONMENTS[env].label}: ${root}\n    ${ENVIRONMENTS[env].usage}`);
        }
    }
    console.log('\nSe as skills não aparecerem, reinicie a IDE ou abra uma nova sessão do agente.\n');
}
main().catch(err => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
});
