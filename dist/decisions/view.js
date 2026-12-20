"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STANDARD_TYPES = void 0;
exports.buildDecisionsView = buildDecisionsView;
exports.approvePlanDecisions = approvePlanDecisions;
exports.replaceDecision = replaceDecision;
const profiles_1 = require("../context/profiles");
const store_1 = require("../memory/store");
const types_1 = require("../memory/types");
const store_2 = require("../plans/store");
/**
 * Visão da aba Decisões do painel: os planos e as fases, as decisões (automáticas ou do usuário),
 * os padrões do projeto (o que já foi aprovado e vale como regra) e as decisões automáticas
 * pendentes que tratam do mesmo assunto de um padrão aprovado (possível conflito).
 */
/** Tipos que valem como regra do projeto quando aprovados. */
exports.STANDARD_TYPES = ['decision', 'business-rule', 'preference', 'game-design'];
const tagValue = (tags, prefix) => tags.find(t => t.startsWith(prefix))?.slice(prefix.length) ?? '';
function toItem(memory, authorOf, root) {
    const planId = tagValue(memory.tags, 'plan:');
    const by = tagValue(memory.tags, 'by:');
    const auto = memory.tags.includes('auto');
    // Só decisão de persona tem autor; a do usuário não herda o autor do plano.
    const agent = by ? (0, types_1.normalizeAgent)(by) : (auto && planId && authorOf.get(planId)) || '';
    return {
        id: memory.id, title: memory.title, body: memory.body, type: memory.type, status: memory.status, pack: memory.pack,
        tags: memory.tags.filter(t => t !== 'auto' && !t.startsWith('plan:') && !t.startsWith('by:')),
        origin: auto ? 'auto' : 'usuario',
        agent, agentLabel: agent ? profiles_1.AGENT_PROFILES[agent]?.label ?? agent : '',
        planId, source: memory.source, created: memory.created, updated: memory.updated, supersededBy: memory.supersededBy,
        file: memory.scope === 'repo' && memory.file.startsWith(root) ? memory.file.slice(root.length + 1) : memory.file
    };
}
function buildDecisionsView(repo) {
    const plans = (0, store_2.listPlans)(repo);
    const authorOf = new Map(plans.map(p => [p.id, p.author]));
    const memories = (0, store_1.loadMemories)(repo).memories;
    const items = memories.map(m => toItem(m, authorOf, repo.root));
    // Decisões: tudo que é do tipo decisão ou que nasceu num plano ou de uma persona.
    const decisions = items
        .filter(i => i.type === 'decision' || i.origin === 'auto' || i.planId)
        .sort((a, b) => b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id));
    const standardsList = items.filter(i => i.status === 'approved' && exports.STANDARD_TYPES.includes(i.type));
    const groups = new Map();
    for (const item of standardsList) {
        const theme = item.tags[0] ?? 'geral';
        groups.set(theme, [...(groups.get(theme) ?? []), item]);
    }
    const standards = [...groups.entries()]
        .map(([theme, list]) => ({ theme, items: list.sort((a, b) => a.title.localeCompare(b.title)) }))
        .sort((a, b) => b.items.length - a.items.length || a.theme.localeCompare(b.theme));
    // Conflitos: decisão automática ainda pendente que trata do mesmo assunto de um padrão aprovado do mesmo pack.
    const approved = memories.filter(m => m.status === 'approved' && exports.STANDARD_TYPES.includes(m.type));
    const byId = new Map(items.map(i => [i.id, i]));
    const conflicts = [];
    for (const decision of decisions.filter(d => d.origin === 'auto' && d.status === 'proposed')) {
        const candidates = approved.filter(m => m.id !== decision.id && (!m.pack || !decision.pack || m.pack === decision.pack));
        const [best] = (0, store_1.findSimilar)(candidates, decision.title, decision.body, 0.25);
        if (best)
            conflicts.push({ decision, standard: byId.get(best.memory.id), score: Math.round(best.score * 100) / 100 });
    }
    const summaries = plans.map(p => {
        const own = decisions.filter(d => d.planId === p.id);
        const count = (s) => own.filter(d => d.status === s).length;
        return {
            id: p.id, title: p.title, pack: p.pack, phase: p.phase, author: p.author, verdicts: p.verdicts,
            created: p.created, updated: p.updated, body: p.body,
            decisions: { total: own.length, proposed: count('proposed'), approved: count('approved'), rejected: count('rejected'), superseded: count('superseded') }
        };
    });
    return { plans: summaries, decisions, standards, conflicts };
}
/** Aprova em lote as propostas de um plano: o ok da parada 1 (CLI e painel usam a mesma regra). */
function approvePlanDecisions(repo, planId) {
    const plan = (0, store_2.findPlan)(repo, planId);
    if (!plan)
        throw new Error(`Plano não encontrado: ${planId}`);
    const tag = `plan:${plan.id}`;
    const approved = (0, store_1.loadMemories)(repo).memories
        .filter(m => m.status === 'proposed' && m.tags.includes(tag))
        .map(m => (0, store_1.setMemoryStatus)(repo, m.id, 'approved'));
    return { plan, approved };
}
/**
 * O usuário troca uma decisão pela dele: a nova nasce aprovada (quem decide é ele) e a antiga vira
 * substituída, o que conta como mudança de rumo na taxa de acerto da persona.
 */
function replaceDecision(repo, id, title, body) {
    const old = (0, store_1.findMemory)(repo, id);
    if (!old)
        throw new Error(`Memória não encontrada: ${id}`);
    const planTag = old.tags.find(t => t.startsWith('plan:'));
    return (0, store_1.addMemory)(repo, {
        type: old.type,
        title,
        body,
        status: 'approved',
        pack: old.pack,
        tags: [...old.tags.filter(t => t !== 'auto' && !t.startsWith('by:') && !t.startsWith('plan:')), ...(planTag ? [planTag] : [])],
        agents: old.agents,
        source: `painel ${new Date().toISOString().slice(0, 10)}: substitui ${old.id}`,
        supersedes: [old.id],
        scope: old.scope
    });
}
