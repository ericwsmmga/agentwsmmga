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
exports.VERDICT_LABELS = exports.VERDICTS = exports.PLAN_STOPS = exports.PHASE_LABELS = exports.PLAN_PHASES = exports.PLAN_DIR = void 0;
exports.isPlanStop = isPlanStop;
exports.isVerdict = isVerdict;
exports.isPlanPhase = isPlanPhase;
exports.plansDir = plansDir;
exports.planTemplate = planTemplate;
exports.createPlan = createPlan;
exports.listPlans = listPlans;
exports.findPlan = findPlan;
exports.setPlanPhase = setPlanPhase;
exports.recordVerdict = recordVerdict;
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const frontmatter_1 = require("../memory/frontmatter");
const store_1 = require("../memory/store");
/**
 * Planos do modo autônomo: um arquivo por demanda em .agentwsmmga/plans/, versionado com o código.
 * As personas leem o plano ao receber a demanda e o atualizam ao entregar, em vez de depender do histórico da conversa.
 */
exports.PLAN_DIR = path.join('.agentwsmmga', 'plans');
/** Fases na ordem em que a demanda passa. As duas paradas são os únicos pontos em que o usuário precisa entrar. */
exports.PLAN_PHASES = ['refinamento', 'parada-1', 'implementacao', 'revisao', 'parada-2', 'testes', 'concluido'];
exports.PHASE_LABELS = {
    refinamento: 'Refinamento e refutação',
    'parada-1': 'Parada 1: plano e arquitetura',
    implementacao: 'Implementação',
    revisao: 'Revisão',
    'parada-2': 'Parada 2: seguir para os testes?',
    testes: 'Testes',
    concluido: 'Concluído'
};
/** As duas paradas em que o usuário dá o veredito sobre o que as personas decidiram sozinhas. */
exports.PLAN_STOPS = ['parada-1', 'parada-2'];
/**
 * Veredito do usuário numa parada. É a base da taxa de acerto das personas:
 * aprovado = ok sem refutação nem mudança; ajustado = aprovou mudando o percurso ou a estrutura; rejeitado = refazer.
 */
exports.VERDICTS = ['aprovado', 'ajustado', 'rejeitado'];
exports.VERDICT_LABELS = {
    aprovado: 'aprovado sem mudanças',
    ajustado: 'aprovado com ajustes',
    rejeitado: 'rejeitado'
};
function isPlanStop(value) {
    return exports.PLAN_STOPS.includes(value);
}
function isVerdict(value) {
    return exports.VERDICTS.includes(value);
}
function isPlanPhase(value) {
    return exports.PLAN_PHASES.includes(value);
}
function plansDir(repo) {
    return path.join(repo.root, exports.PLAN_DIR);
}
function today() {
    return new Date().toISOString().slice(0, 10);
}
/** Esqueleto do plano: as personas preenchem as seções ao longo do fluxo. */
function planTemplate(title) {
    return `# ${title}

## Pedido
<!-- O que o usuário pediu, com as palavras dele. -->

## Requisitos e critérios de aceite
<!-- PO (ou GD): critérios verificáveis, o que fica de fora. -->

## Arquitetura
<!-- Dev: componentes, dados, fluxos, arquivos que mudam. -->

## Decisões
| Decisão | Por quê | Alternativa descartada | Quem recomendou | Memória |
| --- | --- | --- | --- | --- |

## Refutação
| Rodada | Quem questionou | Objeção (gravidade) | Resposta e evidência | Resultado |
| --- | --- | --- | --- | --- |

## Pendências e divergências
<!-- O que só o usuário decide (dados apagados, dependência nova, asset, segredo, regra aprovada) e o que ficou sem consenso, com os dois lados. -->

## Tarefas
- [ ]

## Verificação
<!-- Comandos rodados e a saída, review, testes. -->
`;
}
function parsePlan(file) {
    const parsed = (0, frontmatter_1.parseFrontmatter)(fs.readFileSync(file, 'utf8'));
    if (!parsed)
        return undefined;
    const get = (k) => {
        const v = parsed.data[k];
        return Array.isArray(v) ? v.join(', ') : (v ?? '');
    };
    const phase = get('phase');
    return {
        id: get('id') || path.basename(file, '.md'),
        title: get('title'),
        pack: get('pack'),
        phase: isPlanPhase(phase) ? phase : 'refinamento',
        author: get('author'),
        verdicts: parseVerdicts(parsed.data.verdicts),
        created: get('created'),
        updated: get('updated'),
        body: parsed.body,
        file
    };
}
function parseVerdicts(value) {
    const items = Array.isArray(value) ? value : value ? [value] : [];
    return items.flatMap(item => {
        const [stop, result, date = ''] = String(item).split(':');
        return isPlanStop(stop) && isVerdict(result) ? [{ stop, result, date }] : [];
    });
}
function writePlan(plan) {
    const data = { id: plan.id, title: plan.title, pack: plan.pack, phase: plan.phase };
    if (plan.author)
        data.author = plan.author;
    if (plan.verdicts.length)
        data.verdicts = plan.verdicts.map(v => `${v.stop}:${v.result}:${v.date}`);
    data.created = plan.created;
    data.updated = plan.updated;
    fs.mkdirSync(path.dirname(plan.file), { recursive: true });
    fs.writeFileSync(plan.file, (0, frontmatter_1.serializeFrontmatter)(data, plan.body), 'utf8');
}
function createPlan(repo, title, pack = '', author = '') {
    if (!title.trim())
        throw new Error('Informe o assunto do plano (--title).');
    const date = today();
    const id = `${date.replace(/-/g, '')}-${(0, store_1.slugify)(title)}-${crypto.randomBytes(2).toString('hex')}`;
    const plan = {
        id, title: title.trim(), pack, phase: 'refinamento', author, verdicts: [], created: date, updated: date,
        body: planTemplate(title.trim()), file: path.join(plansDir(repo), `${id}.md`)
    };
    writePlan(plan);
    return plan;
}
/** Planos do repositório, do mais recente para o mais antigo. */
function listPlans(repo) {
    let entries;
    try {
        entries = fs.readdirSync(plansDir(repo));
    }
    catch {
        return [];
    }
    return entries
        .filter(e => e.endsWith('.md'))
        .map(e => parsePlan(path.join(plansDir(repo), e)))
        .filter((p) => !!p)
        .sort((a, b) => b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id));
}
/** Busca pelo id completo ou por um prefixo único. */
function findPlan(repo, id) {
    const all = listPlans(repo);
    const exact = all.find(p => p.id === id);
    if (exact)
        return exact;
    const matches = all.filter(p => p.id.startsWith(id));
    if (matches.length > 1)
        throw new Error(`Mais de um plano começa com "${id}": ${matches.map(p => p.id).join(', ')}`);
    return matches[0];
}
function setPlanPhase(repo, id, phase) {
    const plan = findPlan(repo, id);
    if (!plan)
        throw new Error(`Plano não encontrado: ${id}`);
    // Relê o corpo atual: as personas editam o arquivo direto entre uma fase e outra.
    const updated = { ...plan, phase, updated: today() };
    writePlan(updated);
    return updated;
}
/**
 * Registra o veredito do usuário numa parada. A nota (o que ele mudou ou por que rejeitou) vai para a seção
 * "Vereditos do usuário" do plano; o primeiro veredito de cada parada é o que conta para a taxa de acerto.
 */
function recordVerdict(repo, id, stop, result, note = '') {
    const plan = findPlan(repo, id);
    if (!plan)
        throw new Error(`Plano não encontrado: ${id}`);
    const date = today();
    const clean = note.replace(/\s+/g, ' ').trim().slice(0, 300);
    let body = plan.body;
    const heading = '## Vereditos do usuário';
    const line = `- ${date} · ${stop} · ${exports.VERDICT_LABELS[result]}${clean ? ` · ${clean}` : ''}`;
    body = body.includes(heading) ? body.replace(heading, `${heading}\n${line}`) : `${body.trim()}\n\n${heading}\n${line}\n`;
    const updated = { ...plan, body, verdicts: [...plan.verdicts, { stop, result, date }], updated: date };
    writePlan(updated);
    return updated;
}
