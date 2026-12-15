import { MemoryType } from '../memory/types';

/**
 * O que cada persona precisa saber. Define quais tipos de memória entram por padrão,
 * quais temas recebem prioridade e o tamanho máximo do contexto entregue.
 */
export interface AgentProfile {
  id: string;
  label: string;
  types: MemoryType[];
  focusTags: string[];
  limit: number;
  /** Orçamento aproximado de caracteres do contexto montado. */
  budget: number;
}

export const AGENT_PROFILES: Record<string, AgentProfile> = {
  po: {
    id: 'po',
    label: 'Product Owner',
    types: ['business-rule', 'decision', 'preference'],
    focusTags: ['requisito', 'negocio', 'escopo', 'produto', 'usuario', 'regra'],
    limit: 8,
    budget: 4000
  },
  dev: {
    id: 'dev',
    label: 'Dev Senior',
    types: ['decision', 'business-rule', 'repo-knowledge', 'preference', 'game-design'],
    focusTags: ['arquitetura', 'codigo', 'padrao', 'api', 'stack', 'teste', 'seguranca'],
    limit: 10,
    budget: 5000
  },
  db: {
    id: 'db',
    label: 'Especialista DB',
    types: ['decision', 'business-rule', 'repo-knowledge'],
    focusTags: ['banco', 'dados', 'schema', 'query', 'indice', 'migracao', 'persistencia'],
    limit: 8,
    budget: 4000
  },
  review: {
    id: 'review',
    label: 'Code Reviewer',
    types: ['decision', 'business-rule', 'preference', 'repo-knowledge'],
    focusTags: ['padrao', 'seguranca', 'arquitetura', 'teste', 'revisao'],
    limit: 10,
    budget: 5000
  },
  qa: {
    id: 'qa',
    label: 'Analista QA',
    types: ['business-rule', 'decision', 'repo-knowledge', 'game-design'],
    focusTags: ['teste', 'qualidade', 'regra', 'validacao', 'borda'],
    limit: 8,
    budget: 4000
  },
  commit: {
    id: 'commit',
    label: 'Especialista de Versionamento',
    types: ['preference', 'repo-knowledge'],
    focusTags: ['git', 'branch', 'commit', 'release', 'versionamento', 'changelog'],
    limit: 6,
    budget: 2500
  },
  // Pack game: perfis enxutos para economizar contexto. tuning fica só com quem balanceia.
  gd: {
    id: 'gd',
    label: 'Game Designer',
    types: ['game-design', 'decision', 'preference'],
    focusTags: ['pilar', 'loop', 'mecanica', 'jogador', 'progressao', 'nivel', 'narrativa'],
    limit: 8,
    budget: 4000
  },
  systems: {
    id: 'systems',
    label: 'Designer de Sistemas e Economia',
    types: ['tuning', 'game-design', 'decision'],
    focusTags: ['economia', 'balanceamento', 'curva', 'recurso', 'dificuldade', 'recompensa'],
    limit: 8,
    budget: 4000
  },
  playtest: {
    id: 'playtest',
    label: 'Playtest e Game Feel',
    types: ['game-design', 'tuning', 'repo-knowledge'],
    focusTags: ['feel', 'feedback', 'ritmo', 'input', 'confusao', 'diversao'],
    limit: 6,
    budget: 3000
  }
};

/** Perfil usado quando o agente informado não é uma das personas conhecidas. */
export const DEFAULT_PROFILE: AgentProfile = {
  id: 'generic',
  label: 'Agente',
  types: ['decision', 'business-rule', 'preference', 'repo-knowledge'],
  focusTags: [],
  limit: 8,
  budget: 4000
};

export function profileFor(agent: string): AgentProfile {
  return AGENT_PROFILES[agent] ?? { ...DEFAULT_PROFILE, id: agent || DEFAULT_PROFILE.id };
}
