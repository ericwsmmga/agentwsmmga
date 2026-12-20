import { AGENT_PROFILES } from '../context/profiles';
import { RepoInfo, addMemory, findMemory, findSimilar, loadMemories, setMemoryStatus } from '../memory/store';
import { Memory, MemoryType, normalizeAgent } from '../memory/types';
import { Plan, findPlan, listPlans } from '../plans/store';

/**
 * Visão da aba Decisões do painel: os planos e as fases, as decisões (automáticas ou do usuário),
 * os padrões do projeto (o que já foi aprovado e vale como regra) e as decisões automáticas
 * pendentes que tratam do mesmo assunto de um padrão aprovado (possível conflito).
 */

/** Tipos que valem como regra do projeto quando aprovados. */
export const STANDARD_TYPES: MemoryType[] = ['decision', 'business-rule', 'preference', 'game-design'];

export interface DecisionItem {
  id: string;
  title: string;
  body: string;
  type: MemoryType;
  status: Memory['status'];
  pack: string;
  tags: string[];
  /** Decisão tomada sozinha por uma persona (tag auto) ou pelo usuário. */
  origin: 'auto' | 'usuario';
  /** Persona que propôs (tag by:<persona> ou autor do plano). Vazio quando não se sabe. */
  agent: string;
  agentLabel: string;
  planId: string;
  source: string;
  created: string;
  updated: string;
  supersededBy: string;
  file: string;
}

export interface PlanSummary {
  id: string;
  title: string;
  pack: string;
  phase: Plan['phase'];
  author: string;
  verdicts: Plan['verdicts'];
  created: string;
  updated: string;
  body: string;
  decisions: { total: number; proposed: number; approved: number; rejected: number; superseded: number };
}

export interface StandardGroup {
  theme: string;
  items: DecisionItem[];
}

export interface DecisionConflict {
  decision: DecisionItem;
  standard: DecisionItem;
  /** Semelhança de assunto (0 a 1): é um alerta para conferir, não uma prova de contradição. */
  score: number;
}

export interface DecisionsView {
  plans: PlanSummary[];
  decisions: DecisionItem[];
  standards: StandardGroup[];
  conflicts: DecisionConflict[];
}

const tagValue = (tags: string[], prefix: string) => tags.find(t => t.startsWith(prefix))?.slice(prefix.length) ?? '';

function toItem(memory: Memory, authorOf: Map<string, string>, root: string): DecisionItem {
  const planId = tagValue(memory.tags, 'plan:');
  const by = tagValue(memory.tags, 'by:');
  const auto = memory.tags.includes('auto');
  // Só decisão de persona tem autor; a do usuário não herda o autor do plano.
  const agent = by ? normalizeAgent(by) : (auto && planId && authorOf.get(planId)) || '';
  return {
    id: memory.id, title: memory.title, body: memory.body, type: memory.type, status: memory.status, pack: memory.pack,
    tags: memory.tags.filter(t => t !== 'auto' && !t.startsWith('plan:') && !t.startsWith('by:')),
    origin: auto ? 'auto' : 'usuario',
    agent, agentLabel: agent ? AGENT_PROFILES[agent]?.label ?? agent : '',
    planId, source: memory.source, created: memory.created, updated: memory.updated, supersededBy: memory.supersededBy,
    file: memory.scope === 'repo' && memory.file.startsWith(root) ? memory.file.slice(root.length + 1) : memory.file
  };
}

export function buildDecisionsView(repo: RepoInfo): DecisionsView {
  const plans = listPlans(repo);
  const authorOf = new Map(plans.map(p => [p.id, p.author]));
  const memories = loadMemories(repo).memories;
  const items = memories.map(m => toItem(m, authorOf, repo.root));

  // Decisões: tudo que é do tipo decisão ou que nasceu num plano ou de uma persona.
  const decisions = items
    .filter(i => i.type === 'decision' || i.origin === 'auto' || i.planId)
    .sort((a, b) => b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id));

  const standardsList = items.filter(i => i.status === 'approved' && STANDARD_TYPES.includes(i.type));
  const groups = new Map<string, DecisionItem[]>();
  for (const item of standardsList) {
    const theme = item.tags[0] ?? 'geral';
    groups.set(theme, [...(groups.get(theme) ?? []), item]);
  }
  const standards = [...groups.entries()]
    .map(([theme, list]) => ({ theme, items: list.sort((a, b) => a.title.localeCompare(b.title)) }))
    .sort((a, b) => b.items.length - a.items.length || a.theme.localeCompare(b.theme));

  // Conflitos: decisão automática ainda pendente que trata do mesmo assunto de um padrão aprovado do mesmo pack.
  const approved = memories.filter(m => m.status === 'approved' && STANDARD_TYPES.includes(m.type));
  const byId = new Map(items.map(i => [i.id, i]));
  const conflicts: DecisionConflict[] = [];
  for (const decision of decisions.filter(d => d.origin === 'auto' && d.status === 'proposed')) {
    const candidates = approved.filter(m => m.id !== decision.id && (!m.pack || !decision.pack || m.pack === decision.pack));
    const [best] = findSimilar(candidates, decision.title, decision.body, 0.25);
    if (best) conflicts.push({ decision, standard: byId.get(best.memory.id)!, score: Math.round(best.score * 100) / 100 });
  }

  const summaries: PlanSummary[] = plans.map(p => {
    const own = decisions.filter(d => d.planId === p.id);
    const count = (s: Memory['status']) => own.filter(d => d.status === s).length;
    return {
      id: p.id, title: p.title, pack: p.pack, phase: p.phase, author: p.author, verdicts: p.verdicts,
      created: p.created, updated: p.updated, body: p.body,
      decisions: { total: own.length, proposed: count('proposed'), approved: count('approved'), rejected: count('rejected'), superseded: count('superseded') }
    };
  });

  return { plans: summaries, decisions, standards, conflicts };
}

/** Aprova em lote as propostas de um plano: o ok da parada 1 (CLI e painel usam a mesma regra). */
export function approvePlanDecisions(repo: RepoInfo, planId: string): { plan: Plan; approved: Memory[] } {
  const plan = findPlan(repo, planId);
  if (!plan) throw new Error(`Plano não encontrado: ${planId}`);
  const tag = `plan:${plan.id}`;
  const approved = loadMemories(repo).memories
    .filter(m => m.status === 'proposed' && m.tags.includes(tag))
    .map(m => setMemoryStatus(repo, m.id, 'approved'));
  return { plan, approved };
}

/**
 * O usuário troca uma decisão pela dele: a nova nasce aprovada (quem decide é ele) e a antiga vira
 * substituída, o que conta como mudança de rumo na taxa de acerto da persona.
 */
export function replaceDecision(repo: RepoInfo, id: string, title: string, body: string): Memory {
  const old = findMemory(repo, id);
  if (!old) throw new Error(`Memória não encontrada: ${id}`);
  const planTag = old.tags.find(t => t.startsWith('plan:'));
  return addMemory(repo, {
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
