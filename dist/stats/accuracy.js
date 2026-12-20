"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.percent = void 0;
exports.computeAccuracy = computeAccuracy;
exports.renderAccuracy = renderAccuracy;
const profiles_1 = require("../context/profiles");
const store_1 = require("../memory/store");
const types_1 = require("../memory/types");
const store_2 = require("../plans/store");
const UNKNOWN = '';
function emptyRow(agent) {
    const profile = profiles_1.AGENT_PROFILES[agent];
    return {
        agent,
        label: agent === UNKNOWN ? 'Sem persona' : profile?.label ?? agent,
        pack: profile?.pack ?? '',
        decisions: { approved: 0, rejected: 0, changed: 0, pending: 0 },
        stops: { approved: 0, adjusted: 0, rejected: 0 },
        answered: 0, rate: null, decisionRate: null, stopRate: null
    };
}
const ratio = (hit, total) => (total ? hit / total : null);
function finish(row) {
    const d = row.decisions;
    const s = row.stops;
    const decided = d.approved + d.rejected + d.changed;
    const stops = s.approved + s.adjusted + s.rejected;
    return {
        ...row,
        answered: decided + stops,
        rate: ratio(d.approved + s.approved, decided + stops),
        decisionRate: ratio(d.approved, decided),
        stopRate: ratio(s.approved, stops)
    };
}
function computeAccuracy(repo) {
    const plans = (0, store_2.listPlans)(repo);
    const authorOf = new Map(plans.map(p => [p.id, p.author]));
    const rows = new Map();
    const row = (agent) => {
        if (!rows.has(agent))
            rows.set(agent, emptyRow(agent));
        return rows.get(agent);
    };
    for (const memory of (0, store_1.loadMemories)(repo).memories) {
        if (!memory.tags.includes('auto'))
            continue;
        const by = memory.tags.find(t => t.startsWith('by:'))?.slice(3);
        const planId = memory.tags.find(t => t.startsWith('plan:'))?.slice(5);
        const agent = by ? (0, types_1.normalizeAgent)(by) : (planId && authorOf.get(planId)) || UNKNOWN;
        const d = row(agent).decisions;
        if (memory.status === 'approved')
            d.approved++;
        else if (memory.status === 'rejected')
            d.rejected++;
        else if (memory.status === 'superseded')
            d.changed++;
        else
            d.pending++;
    }
    const recent = [];
    for (const plan of plans) {
        const seen = new Set();
        for (const v of plan.verdicts) {
            const first = !seen.has(v.stop);
            seen.add(v.stop);
            const agent = plan.author || UNKNOWN;
            recent.push({ planId: plan.id, title: plan.title, agent, stop: v.stop, result: v.result, date: v.date, first });
            if (!first)
                continue;
            const s = row(agent).stops;
            if (v.result === 'aprovado')
                s.approved++;
            else if (v.result === 'ajustado')
                s.adjusted++;
            else
                s.rejected++;
        }
    }
    const agents = [...rows.values()].map(finish).sort((a, b) => b.answered - a.answered || a.label.localeCompare(b.label));
    const total = emptyRow('total');
    total.label = 'Todas as personas';
    for (const r of agents) {
        for (const k of Object.keys(total.decisions))
            total.decisions[k] += r.decisions[k];
        for (const k of Object.keys(total.stops))
            total.stops[k] += r.stops[k];
    }
    recent.sort((a, b) => b.date.localeCompare(a.date));
    return { total: finish(total), agents, plans: plans.length, recent: recent.slice(0, 20) };
}
const percent = (value) => (value === null ? '—' : `${Math.round(value * 100)}%`);
exports.percent = percent;
function renderAccuracy(report) {
    const t = report.total;
    if (!t.answered && !t.decisions.pending) {
        return 'Ainda não há recomendações avaliadas. As personas registram as decisões automáticas (memory add --auto) e o seu veredito em cada parada (plan verdict).';
    }
    const line = (r) => `- ${r.label}: ${(0, exports.percent)(r.rate)} de acerto (${r.answered} respondidas) · decisões ${r.decisions.approved} aprovadas, ${r.decisions.rejected} reprovadas, ${r.decisions.changed} mudança de rumo, ${r.decisions.pending} pendentes · paradas ${r.stops.approved} de primeira, ${r.stops.adjusted} ajustadas, ${r.stops.rejected} rejeitadas`;
    return [`# Taxa de acerto das personas (${report.plans} plano(s))`, '', line(t), '', '## Por persona', ...report.agents.map(line)].join('\n');
}
