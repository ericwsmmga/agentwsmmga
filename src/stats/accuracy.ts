import { AGENT_PROFILES } from '../context/profiles';
import { RepoInfo, loadMemories } from '../memory/store';
import { normalizeAgent } from '../memory/types';
import { PlanStop, Verdict, listPlans } from '../plans/store';

/**
 * Taxa de acerto das personas no modo autônomo. Mede só as recomendações delas, por duas fontes versionadas:
 * - decisões automáticas (memórias com a tag `auto`): o usuário aprovou, rejeitou ou trocou o rumo depois (substituída);
 * - vereditos nas paradas (`plan verdict`): o primeiro de cada parada diz se o plano passou de primeira.
 * Acertou = aprovado sem refutação nem mudança de percurso.
 */

export interface DecisionTally {
  approved: number;
  rejected: number;
  /** Aprovada e depois substituída: o usuário mudou o rumo. */
  changed: number;
  /** Ainda sem resposta do usuário: fica fora do percentual. */
  pending: number;
}

export interface StopTally {
  approved: number;
  adjusted: number;
  rejected: number;
}

export interface AccuracyRow {
  agent: string;
  label: string;
  pack: string;
  decisions: DecisionTally;
  stops: StopTally;
  /** Itens com resposta do usuário (decisões decididas + primeiros vereditos). */
  answered: number;
  /** Aprovado sem mudança / respondido, de 0 a 1. null quando ainda não há resposta. */
  rate: number | null;
  decisionRate: number | null;
  stopRate: number | null;
}

export interface VerdictEntry {
  planId: string;
  title: string;
  agent: string;
  stop: PlanStop;
  result: Verdict;
  date: string;
  /** false quando é uma nova rodada na mesma parada (não conta no percentual). */
  first: boolean;
}

export interface AccuracyReport {
  total: AccuracyRow;
  agents: AccuracyRow[];
  plans: number;
  recent: VerdictEntry[];
}

const UNKNOWN = '';

function emptyRow(agent: string): AccuracyRow {
  const profile = AGENT_PROFILES[agent];
  return {
    agent,
    label: agent === UNKNOWN ? 'Sem persona' : profile?.label ?? agent,
    pack: profile?.pack ?? '',
    decisions: { approved: 0, rejected: 0, changed: 0, pending: 0 },
    stops: { approved: 0, adjusted: 0, rejected: 0 },
    answered: 0, rate: null, decisionRate: null, stopRate: null
  };
}

const ratio = (hit: number, total: number) => (total ? hit / total : null);

function finish(row: AccuracyRow): AccuracyRow {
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

export function computeAccuracy(repo: RepoInfo): AccuracyReport {
  const plans = listPlans(repo);
  const authorOf = new Map(plans.map(p => [p.id, p.author]));
  const rows = new Map<string, AccuracyRow>();
  const row = (agent: string) => {
    if (!rows.has(agent)) rows.set(agent, emptyRow(agent));
    return rows.get(agent)!;
  };

  for (const memory of loadMemories(repo).memories) {
    if (!memory.tags.includes('auto')) continue;
    const by = memory.tags.find(t => t.startsWith('by:'))?.slice(3);
    const planId = memory.tags.find(t => t.startsWith('plan:'))?.slice(5);
    const agent = by ? normalizeAgent(by) : (planId && authorOf.get(planId)) || UNKNOWN;
    const d = row(agent).decisions;
    if (memory.status === 'approved') d.approved++;
    else if (memory.status === 'rejected') d.rejected++;
    else if (memory.status === 'superseded') d.changed++;
    else d.pending++;
  }

  const recent: VerdictEntry[] = [];
  for (const plan of plans) {
    const seen = new Set<PlanStop>();
    for (const v of plan.verdicts) {
      const first = !seen.has(v.stop);
      seen.add(v.stop);
      const agent = plan.author || UNKNOWN;
      recent.push({ planId: plan.id, title: plan.title, agent, stop: v.stop, result: v.result, date: v.date, first });
      if (!first) continue;
      const s = row(agent).stops;
      if (v.result === 'aprovado') s.approved++;
      else if (v.result === 'ajustado') s.adjusted++;
      else s.rejected++;
    }
  }

  const agents = [...rows.values()].map(finish).sort((a, b) => b.answered - a.answered || a.label.localeCompare(b.label));
  const total = emptyRow('total');
  total.label = 'Todas as personas';
  for (const r of agents) {
    for (const k of Object.keys(total.decisions) as (keyof DecisionTally)[]) total.decisions[k] += r.decisions[k];
    for (const k of Object.keys(total.stops) as (keyof StopTally)[]) total.stops[k] += r.stops[k];
  }
  recent.sort((a, b) => b.date.localeCompare(a.date));
  return { total: finish(total), agents, plans: plans.length, recent: recent.slice(0, 20) };
}

export const percent = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`);

export function renderAccuracy(report: AccuracyReport): string {
  const t = report.total;
  if (!t.answered && !t.decisions.pending) {
    return 'Ainda não há recomendações avaliadas. As personas registram as decisões automáticas (memory add --auto) e o seu veredito em cada parada (plan verdict).';
  }
  const line = (r: AccuracyRow) =>
    `- ${r.label}: ${percent(r.rate)} de acerto (${r.answered} respondidas) · decisões ${r.decisions.approved} aprovadas, ${r.decisions.rejected} reprovadas, ${r.decisions.changed} mudança de rumo, ${r.decisions.pending} pendentes · paradas ${r.stops.approved} de primeira, ${r.stops.adjusted} ajustadas, ${r.stops.rejected} rejeitadas`;
  return [`# Taxa de acerto das personas (${report.plans} plano(s))`, '', line(t), '', '## Por persona', ...report.agents.map(line)].join('\n');
}
