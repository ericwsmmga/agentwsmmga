import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { parseFrontmatter, serializeFrontmatter } from '../memory/frontmatter';
import { RepoInfo, slugify } from '../memory/store';
import { Pack } from '../packs';

/**
 * Planos do modo autônomo: um arquivo por demanda em .agentwsmmga/plans/, versionado com o código.
 * As personas leem o plano ao receber a demanda e o atualizam ao entregar, em vez de depender do histórico da conversa.
 */
export const PLAN_DIR = path.join('.agentwsmmga', 'plans');

/** Fases na ordem em que a demanda passa. As duas paradas são os únicos pontos em que o usuário precisa entrar. */
export const PLAN_PHASES = ['refinamento', 'parada-1', 'implementacao', 'revisao', 'parada-2', 'testes', 'concluido'] as const;
export type PlanPhase = typeof PLAN_PHASES[number];

export const PHASE_LABELS: Record<PlanPhase, string> = {
  refinamento: 'Refinamento e refutação',
  'parada-1': 'Parada 1: plano e arquitetura',
  implementacao: 'Implementação',
  revisao: 'Revisão',
  'parada-2': 'Parada 2: seguir para os testes?',
  testes: 'Testes',
  concluido: 'Concluído'
};

/** As duas paradas em que o usuário dá o veredito sobre o que as personas decidiram sozinhas. */
export const PLAN_STOPS = ['parada-1', 'parada-2'] as const;
export type PlanStop = typeof PLAN_STOPS[number];

/**
 * Veredito do usuário numa parada. É a base da taxa de acerto das personas:
 * aprovado = ok sem refutação nem mudança; ajustado = aprovou mudando o percurso ou a estrutura; rejeitado = refazer.
 */
export const VERDICTS = ['aprovado', 'ajustado', 'rejeitado'] as const;
export type Verdict = typeof VERDICTS[number];

export const VERDICT_LABELS: Record<Verdict, string> = {
  aprovado: 'aprovado sem mudanças',
  ajustado: 'aprovado com ajustes',
  rejeitado: 'rejeitado'
};

export interface PlanVerdict {
  stop: PlanStop;
  result: Verdict;
  date: string;
}

export function isPlanStop(value: string): value is PlanStop {
  return (PLAN_STOPS as readonly string[]).includes(value);
}

export function isVerdict(value: string): value is Verdict {
  return (VERDICTS as readonly string[]).includes(value);
}

export function isPlanPhase(value: string): value is PlanPhase {
  return (PLAN_PHASES as readonly string[]).includes(value);
}

export interface Plan {
  id: string;
  title: string;
  /** Pack da demanda; vazio quando não foi informado. */
  pack: Pack | '';
  phase: PlanPhase;
  /** Persona que conduz o plano (software-dev, games-gd...): a dona das decisões automáticas dele. */
  author: string;
  /** Vereditos do usuário nas paradas, na ordem em que foram dados. */
  verdicts: PlanVerdict[];
  created: string;
  updated: string;
  body: string;
  file: string;
}

export function plansDir(repo: RepoInfo): string {
  return path.join(repo.root, PLAN_DIR);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Esqueleto do plano: as personas preenchem as seções ao longo do fluxo. */
export function planTemplate(title: string): string {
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

function parsePlan(file: string): Plan | undefined {
  const parsed = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  if (!parsed) return undefined;
  const get = (k: string) => {
    const v = parsed.data[k];
    return Array.isArray(v) ? v.join(', ') : (v ?? '');
  };
  const phase = get('phase');
  return {
    id: get('id') || path.basename(file, '.md'),
    title: get('title'),
    pack: get('pack') as Pack | '',
    phase: isPlanPhase(phase) ? phase : 'refinamento',
    author: get('author'),
    verdicts: parseVerdicts(parsed.data.verdicts),
    created: get('created'),
    updated: get('updated'),
    body: parsed.body,
    file
  };
}

function parseVerdicts(value: unknown): PlanVerdict[] {
  const items = Array.isArray(value) ? value : value ? [value] : [];
  return items.flatMap(item => {
    const [stop, result, date = ''] = String(item).split(':');
    return isPlanStop(stop) && isVerdict(result) ? [{ stop, result, date }] : [];
  });
}

function writePlan(plan: Plan) {
  const data: Record<string, string | string[]> = { id: plan.id, title: plan.title, pack: plan.pack, phase: plan.phase };
  if (plan.author) data.author = plan.author;
  if (plan.verdicts.length) data.verdicts = plan.verdicts.map(v => `${v.stop}:${v.result}:${v.date}`);
  data.created = plan.created;
  data.updated = plan.updated;
  fs.mkdirSync(path.dirname(plan.file), { recursive: true });
  fs.writeFileSync(plan.file, serializeFrontmatter(data, plan.body), 'utf8');
}

export function createPlan(repo: RepoInfo, title: string, pack: Pack | '' = '', author = ''): Plan {
  if (!title.trim()) throw new Error('Informe o assunto do plano (--title).');
  const date = today();
  const id = `${date.replace(/-/g, '')}-${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
  const plan: Plan = {
    id, title: title.trim(), pack, phase: 'refinamento', author, verdicts: [], created: date, updated: date,
    body: planTemplate(title.trim()), file: path.join(plansDir(repo), `${id}.md`)
  };
  writePlan(plan);
  return plan;
}

/** Planos do repositório, do mais recente para o mais antigo. */
export function listPlans(repo: RepoInfo): Plan[] {
  let entries: string[];
  try {
    entries = fs.readdirSync(plansDir(repo));
  } catch {
    return [];
  }
  return entries
    .filter(e => e.endsWith('.md'))
    .map(e => parsePlan(path.join(plansDir(repo), e)))
    .filter((p): p is Plan => !!p)
    .sort((a, b) => b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id));
}

/** Busca pelo id completo ou por um prefixo único. */
export function findPlan(repo: RepoInfo, id: string): Plan | undefined {
  const all = listPlans(repo);
  const exact = all.find(p => p.id === id);
  if (exact) return exact;
  const matches = all.filter(p => p.id.startsWith(id));
  if (matches.length > 1) throw new Error(`Mais de um plano começa com "${id}": ${matches.map(p => p.id).join(', ')}`);
  return matches[0];
}

export function setPlanPhase(repo: RepoInfo, id: string, phase: PlanPhase): Plan {
  const plan = findPlan(repo, id);
  if (!plan) throw new Error(`Plano não encontrado: ${id}`);
  // Relê o corpo atual: as personas editam o arquivo direto entre uma fase e outra.
  const updated = { ...plan, phase, updated: today() };
  writePlan(updated);
  return updated;
}

/**
 * Registra o veredito do usuário numa parada. A nota (o que ele mudou ou por que rejeitou) vai para a seção
 * "Vereditos do usuário" do plano; o primeiro veredito de cada parada é o que conta para a taxa de acerto.
 */
export function recordVerdict(repo: RepoInfo, id: string, stop: PlanStop, result: Verdict, note = ''): Plan {
  const plan = findPlan(repo, id);
  if (!plan) throw new Error(`Plano não encontrado: ${id}`);
  const date = today();
  const clean = note.replace(/\s+/g, ' ').trim().slice(0, 300);
  let body = plan.body;
  const heading = '## Vereditos do usuário';
  const line = `- ${date} · ${stop} · ${VERDICT_LABELS[result]}${clean ? ` · ${clean}` : ''}`;
  body = body.includes(heading) ? body.replace(heading, `${heading}\n${line}`) : `${body.trim()}\n\n${heading}\n${line}\n`;
  const updated: Plan = { ...plan, body, verdicts: [...plan.verdicts, { stop, result, date }], updated: date };
  writePlan(updated);
  return updated;
}
