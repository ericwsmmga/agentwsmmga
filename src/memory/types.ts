import { LEGACY_AGENT_IDS, Pack } from '../packs';

export const MEMORY_TYPES = ['decision', 'business-rule', 'preference', 'repo-knowledge', 'game-design', 'tuning'] as const;
export type MemoryType = typeof MEMORY_TYPES[number];

export const MEMORY_STATUSES = ['approved', 'proposed', 'rejected', 'superseded'] as const;
export type MemoryStatus = typeof MEMORY_STATUSES[number];

/** Onde a memória está gravada: no repositório atual ou no diretório do usuário. */
export type MemoryScope = 'repo' | 'global';

export const TYPE_LABELS: Record<MemoryType, string> = {
  decision: 'Decisões arquiteturais',
  'business-rule': 'Regras de negócio',
  preference: 'Preferências',
  'repo-knowledge': 'Conhecimento do repositório',
  'game-design': 'Design do jogo',
  tuning: 'Tuning e balanceamento'
};

const TYPE_PREFIX: Record<MemoryType, string> = {
  decision: 'dec',
  'business-rule': 'rule',
  preference: 'pref',
  'repo-knowledge': 'know',
  'game-design': 'gd',
  tuning: 'tun'
};

/** Tipos que só fazem sentido dentro de um repositório: não podem ser gravados no escopo global. */
export const REPO_ONLY_TYPES: readonly MemoryType[] = ['repo-knowledge', 'tuning'];

export function typePrefix(type: MemoryType): string {
  return TYPE_PREFIX[type];
}

export interface Memory {
  id: string;
  type: MemoryType;
  /** Status gravado no arquivo. */
  status: MemoryStatus;
  title: string;
  tags: string[];
  /** Pack da memória (software, games...). Vazio = vale para todos os packs. */
  pack: Pack | '';
  /** Personas para as quais a memória é relevante (ids: software-dev, games-gd...). Vazio = todas do pack. */
  agents: string[];
  /** Origem da informação: arquivo, PR, issue, conversa. */
  source: string;
  /** Origem estruturada quando veio da captura de sessões: capture:<ferramenta>:<sessão>:<evento>. */
  origin: string;
  created: string;
  updated: string;
  supersedes: string[];
  supersededBy: string;
  body: string;
  /** Derivado da localização do arquivo, nunca gravado. */
  scope: MemoryScope;
  /** Caminho absoluto do arquivo da memória. */
  file: string;
}

export function isMemoryType(value: string): value is MemoryType {
  return (MEMORY_TYPES as readonly string[]).includes(value);
}

export function isMemoryStatus(value: string): value is MemoryStatus {
  return (MEMORY_STATUSES as readonly string[]).includes(value);
}

/**
 * Aceita "software-dev", "agent-wsmmga-software-dev" ou o id antigo "dev"
 * e devolve o id sem prefixo, já com o pack (software-dev).
 */
export function normalizeAgent(agent: string): string {
  const id = agent.trim().toLowerCase().replace(/^agent-wsmmga-/, '');
  return LEGACY_AGENT_IDS[id] ?? id;
}

/** Tipos que só existem no pack games: sem --pack, a memória já nasce nele. */
const TYPE_DEFAULT_PACK: Partial<Record<MemoryType, Pack>> = {
  'game-design': 'games',
  tuning: 'games'
};

export function defaultPackFor(type: MemoryType): Pack | '' {
  return TYPE_DEFAULT_PACK[type] ?? '';
}
