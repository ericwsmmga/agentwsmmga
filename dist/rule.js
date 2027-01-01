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
exports.RULE_MARKER = void 0;
exports.ruleFile = ruleFile;
exports.renderRule = renderRule;
exports.readRule = readRule;
exports.installRule = installRule;
exports.removeRule = removeRule;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const packs_1 = require("./packs");
/**
 * Regra de uso automático: um arquivo só nosso em .claude/rules/, que o Claude Code carrega em toda conversa do projeto.
 * Fica fora do CLAUDE.md e do AGENTS.md para nunca editar um arquivo do usuário.
 */
exports.RULE_MARKER = '<!-- gerado pelo agentwsmmga (regra de uso automático): edições se perdem no próximo update -->';
function ruleFile(dir) {
    return path.join(path.resolve(dir), '.claude', 'rules', 'agentwsmmga.md');
}
const ROUTES = {
    software: [
        'Ideia nova, escopo, requisito ou critério de aceite: `agent-wsmmga-software-po`.',
        'Implementar, corrigir ou refatorar código: `agent-wsmmga-software-dev`.',
        'Só revisar código ou PR: `agent-wsmmga-software-review`. Só testar ou validar: `agent-wsmmga-software-qa`.',
        'Banco de dados: `agent-wsmmga-software-db`. Segurança: `agent-wsmmga-software-security`. CI, deploy ou infraestrutura: `agent-wsmmga-software-devops`.'
    ],
    games: [
        'Ideia nova, mecânica, regra ou GDD: `agent-wsmmga-games-gd`.',
        'Implementar, corrigir ou refatorar código do jogo: `agent-wsmmga-games-dev`.',
        'Só revisar código ou PR: `agent-wsmmga-games-review`. Só validar uma build: `agent-wsmmga-games-qa`. Avaliar a sensação de jogar: `agent-wsmmga-games-playtest`.',
        'Balanceamento: `agent-wsmmga-games-systems`. Visual: `agent-wsmmga-games-art`. Animação e efeitos: `agent-wsmmga-games-anim`. Som: `agent-wsmmga-games-audio`. HUD e menus: `agent-wsmmga-games-ui`. Publicação: `agent-wsmmga-games-launch`.'
    ]
};
const MEMORY_TYPES_BY_PACK = {
    software: ['decision', 'business-rule', 'preference', 'repo-knowledge'],
    games: ['decision', 'game-design', 'tuning', 'preference', 'repo-knowledge']
};
/** Decisões do projeto: vale com ou sem agente ativo, para a conversa sem persona também ler e registrar. */
function memorySection(packs) {
    const types = [...new Set(packs.flatMap(p => MEMORY_TYPES_BY_PACK[p]))].join('|');
    const pack = packs.length > 1 ? `<${packs.join('|')}>` : packs[0];
    return `## Decisões do projeto (com ou sem agente)

- Antes de trabalho no projeto, leia \`.agentwsmmga/INDEX.md\`, se existir, e abra com \`agentwsmmga memory get <id>\` só o que tocar na tarefa. Decisão aprovada vale como regra do projeto, e a marcada com [proposta] ainda não; se o pedido ou o código contrariar uma, avise antes de seguir. Pergunta rápida não precisa disso.
- Quando o usuário fechar uma decisão importante (arquitetura, stack, regra de negócio, padrão de código, critério, mecânica, número de balanceamento), registre na hora, sem esperar ele pedir:
  \`agentwsmmga memory add --pack ${pack} --type <${types}> --title "<título curto>" --body "<decisão e motivo, em até 5 linhas>" --source "conversa AAAA-MM-DD: <assunto>"\`
  Se ela substituir outra, acrescente \`--supersedes <id>\`.
- Não registre ideia solta, dúvida, detalhe de uma tarefa só nem o que o código já mostra. Nunca grave senha, chave ou dado pessoal.
- A decisão nasce como proposta. No fim da tarefa, liste as novas e pergunte quais aprovar (\`agentwsmmga memory status <id> approved\`); nunca aprove sem o ok do usuário.
- Inclua \`.agentwsmmga/\` no commit da tarefa. Se a skill ativa já tem instruções de memória, siga as dela, sem registrar duas vezes. Se o comando \`agentwsmmga\` não existir, siga sem ele.`;
}
const TITLES = { software: 'Software', games: 'Jogo' };
function renderRule(packs) {
    const ordered = packs_1.PACKS.filter(p => packs.includes(p));
    const routes = ordered.map(p => `${ordered.length > 1 ? `\n**${TITLES[p]}:**\n` : ''}${ROUTES[p].map(r => `- ${r}`).join('\n')}`).join('\n');
    return `${exports.RULE_MARKER}
<!-- packs: ${ordered.join(', ')} -->
# Uso automático dos agentes agentwsmmga

Quando o pedido do usuário for trabalho no projeto, chame a skill certa com a ferramenta Skill antes de começar, mesmo que o usuário não cite nenhum agente. Diga em uma linha qual você chamou.

${routes.trim()}

Responda direto, sem agente, quando for pergunta rápida, explicação, status, conversa ou um comando simples (rodar, abrir, commit, merge).

- Escolha uma skill só, a principal; ela chama as outras se precisar. Na dúvida entre ideia e código, comece pela de ideia.
- Ajuste pequeno e claro (um texto, uma cor, um bug localizado): a skill faz direto, sem plano nem paradas. O fluxo completo é para o que muda comportamento, dados ou arquitetura.
- Se a skill já está ativa nesta conversa para a mesma tarefa, continue com ela, sem chamar de novo.
- O que o usuário pedir na hora vale mais que esta regra: outro agente, ou nenhum.
- Se você é um subagente, ignore esta regra e faça só a sua tarefa.
- Se a skill não estiver instalada, siga normalmente e avise uma vez.

${memorySection(ordered)}
`;
}
function readRule(dir) {
    const file = ruleFile(dir);
    let content;
    try {
        if (!fs.lstatSync(file).isFile())
            return { file, state: 'de-terceiros', packs: [], current: false };
        content = fs.readFileSync(file, 'utf8');
    }
    catch (e) {
        if (e.code !== 'ENOENT')
            throw e;
        return { file, state: 'ausente', packs: [], current: false };
    }
    if (!content.startsWith(exports.RULE_MARKER))
        return { file, state: 'de-terceiros', packs: [], current: false };
    const listed = /^<!-- packs: (.*) -->$/m.exec(content)?.[1] ?? '';
    const packs = listed.split(',').map(p => (0, packs_1.toPack)(p)).filter((p) => !!p);
    return { file, state: 'nossa', packs, current: packs.length > 0 && content === renderRule(packs) };
}
/** Grava a regra; devolve false se já estava igual. Recusa um arquivo que não foi gerado aqui. */
function installRule(dir, packs) {
    if (!packs.length)
        throw new Error('Escolha pelo menos um pack.');
    const { file, state } = readRule(dir);
    if (state === 'de-terceiros')
        throw new Error(`${file} já existe e não foi gerado pelo agentwsmmga. Renomeie o arquivo e tente de novo.`);
    const content = renderRule(packs);
    if (state === 'nossa' && fs.readFileSync(file, 'utf8') === content)
        return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, 'utf8');
    return true;
}
/** Apaga a regra, só se for nossa. Devolve o caminho apagado. */
function removeRule(dir) {
    const { file, state } = readRule(dir);
    if (state !== 'nossa')
        return undefined;
    fs.rmSync(file);
    return file;
}
