import { Pack } from '../packs';
import { MemoryType, normalizeAgent } from '../memory/types';

/**
 * O que cada persona precisa saber. Define quais tipos de memória entram por padrão,
 * quais temas recebem prioridade e o tamanho máximo do contexto entregue.
 */
export interface AgentProfile {
  id: string;
  label: string;
  /** Pack do agente: só recebe memórias desse pack ou compartilhadas. Vazio = todas. */
  pack: Pack | '';
  types: MemoryType[];
  focusTags: string[];
  limit: number;
  /** Orçamento aproximado de caracteres do contexto montado. */
  budget: number;
}

const SOFTWARE: AgentProfile[] = [
  { id: 'software-po', label: 'Product Owner', pack: 'software',
    types: ['business-rule', 'decision', 'preference'],
    focusTags: ['requisito', 'negocio', 'escopo', 'produto', 'usuario', 'regra'], limit: 8, budget: 4000 },
  { id: 'software-dev', label: 'Dev Senior', pack: 'software',
    types: ['decision', 'business-rule', 'repo-knowledge', 'preference'],
    focusTags: ['arquitetura', 'codigo', 'padrao', 'api', 'stack', 'teste', 'seguranca'], limit: 10, budget: 5000 },
  { id: 'software-db', label: 'Especialista DB', pack: 'software',
    types: ['decision', 'business-rule', 'repo-knowledge'],
    focusTags: ['banco', 'dados', 'schema', 'query', 'indice', 'migracao', 'persistencia'], limit: 8, budget: 4000 },
  { id: 'software-security', label: 'Segurança (AppSec)', pack: 'software',
    types: ['decision', 'business-rule', 'repo-knowledge'],
    focusTags: ['seguranca', 'autenticacao', 'autorizacao', 'segredo', 'dependencia', 'lgpd', 'dados'], limit: 8, budget: 4000 },
  { id: 'software-devops', label: 'DevOps e Plataforma', pack: 'software',
    types: ['decision', 'repo-knowledge', 'preference'],
    focusTags: ['ci', 'deploy', 'infra', 'ambiente', 'release', 'observabilidade', 'pipeline'], limit: 8, budget: 4000 },
  { id: 'software-review', label: 'Code Reviewer', pack: 'software',
    types: ['decision', 'business-rule', 'preference', 'repo-knowledge'],
    focusTags: ['padrao', 'seguranca', 'arquitetura', 'teste', 'revisao'], limit: 10, budget: 5000 },
  { id: 'software-qa', label: 'Analista QA', pack: 'software',
    types: ['business-rule', 'decision', 'repo-knowledge'],
    focusTags: ['teste', 'qualidade', 'regra', 'validacao', 'borda'], limit: 8, budget: 4000 },
  { id: 'software-commit', label: 'Especialista de Versionamento', pack: 'software',
    types: ['preference', 'repo-knowledge'],
    focusTags: ['git', 'branch', 'commit', 'release', 'versionamento', 'changelog'], limit: 6, budget: 2500 }
];

// Pack games: perfis enxutos para economizar contexto. tuning fica só com quem balanceia ou avalia o feel.
const GAMES: AgentProfile[] = [
  { id: 'games-gd', label: 'Game Designer', pack: 'games',
    types: ['game-design', 'decision', 'preference'],
    focusTags: ['pilar', 'loop', 'mecanica', 'jogador', 'progressao', 'nivel', 'narrativa'], limit: 8, budget: 4000 },
  { id: 'games-systems', label: 'Sistemas, Economia e Balanceamento', pack: 'games',
    types: ['tuning', 'game-design', 'decision'],
    focusTags: ['economia', 'balanceamento', 'curva', 'recurso', 'dificuldade', 'recompensa'], limit: 8, budget: 4000 },
  { id: 'games-playtest', label: 'Playtest e Game Feel', pack: 'games',
    types: ['game-design', 'tuning', 'repo-knowledge'],
    focusTags: ['feel', 'feedback', 'ritmo', 'input', 'confusao', 'diversao'], limit: 6, budget: 3000 },
  { id: 'games-dev', label: 'Dev de Jogos', pack: 'games',
    types: ['game-design', 'decision', 'repo-knowledge', 'preference'],
    focusTags: ['engine', 'arquitetura', 'codigo', 'padrao', 'cena', 'performance', 'teste'], limit: 10, budget: 5000 },
  { id: 'games-review', label: 'Code Reviewer de Jogos', pack: 'games',
    types: ['decision', 'game-design', 'preference', 'repo-knowledge'],
    focusTags: ['padrao', 'performance', 'arquitetura', 'teste', 'revisao'], limit: 10, budget: 5000 },
  { id: 'games-qa', label: 'QA de Jogos', pack: 'games',
    types: ['game-design', 'decision', 'repo-knowledge'],
    focusTags: ['teste', 'criterio', 'borda', 'exploit', 'validacao'], limit: 8, budget: 4000 },
  { id: 'games-commit', label: 'Versionamento de Jogos', pack: 'games',
    types: ['preference', 'repo-knowledge'],
    focusTags: ['git', 'branch', 'commit', 'release', 'lfs', 'build'], limit: 6, budget: 2500 },
  { id: 'games-art', label: 'Diretor de Arte', pack: 'games',
    types: ['game-design', 'decision', 'repo-knowledge', 'preference'],
    focusTags: ['arte', 'visual', 'paleta', 'asset', 'sprite', 'ui', 'licenca', 'estilo'], limit: 8, budget: 4000 },
  { id: 'games-anim', label: 'Animação, VFX e Juice', pack: 'games',
    types: ['game-design', 'decision', 'repo-knowledge'],
    focusTags: ['animacao', 'efeito', 'vfx', 'particula', 'juice', 'feedback', 'desempenho'], limit: 6, budget: 3000 },
  { id: 'games-audio', label: 'Áudio do Jogo', pack: 'games',
    types: ['game-design', 'decision', 'repo-knowledge'],
    focusTags: ['audio', 'som', 'musica', 'mixagem', 'feedback', 'licenca'], limit: 6, budget: 3000 },
  { id: 'games-ui', label: 'UI e UX de Jogo', pack: 'games',
    types: ['game-design', 'decision', 'preference'],
    focusTags: ['ui', 'hud', 'menu', 'tutorial', 'onboarding', 'acessibilidade', 'mobile'], limit: 6, budget: 3000 },
  { id: 'games-techart', label: 'Arte Técnica e 3D', pack: 'games',
    types: ['decision', 'repo-knowledge', 'game-design'],
    focusTags: ['3d', 'sprite', 'atlas', 'blender', 'shader', 'desempenho', 'licenca', 'asset'], limit: 6, budget: 3000 },
  { id: 'games-launch', label: 'Lançamento e Publicação', pack: 'games',
    types: ['decision', 'repo-knowledge', 'preference'],
    focusTags: ['lancamento', 'poki', 'build', 'publicacao', 'metrica', 'atualizacao'], limit: 6, budget: 3000 },
  { id: 'games-content', label: 'Designer de Conteúdo', pack: 'games',
    types: ['game-design', 'tuning', 'decision'],
    focusTags: ['conteudo', 'inimigo', 'arma', 'evento', 'mapa', 'progressao', 'desafio'], limit: 8, budget: 4000 },
  { id: 'games-sprint', label: 'Sprint de Polimento em Paralelo', pack: 'games',
    types: ['game-design', 'decision', 'preference'],
    focusTags: ['arte', 'animacao', 'conteudo', 'polimento', 'prioridade'], limit: 6, budget: 3000 },
  { id: 'games-audit', label: 'Auditor e Orquestrador de Melhorias', pack: 'games',
    types: ['game-design', 'decision', 'repo-knowledge', 'preference'],
    focusTags: ['auditoria', 'melhoria', 'prioridade', 'lancamento', 'qualidade', 'pendente'], limit: 8, budget: 4000 }
];

export const AGENT_PROFILES: Record<string, AgentProfile> = Object.fromEntries(
  [...SOFTWARE, ...GAMES].map(p => [p.id, p])
);

/** Perfil usado quando o agente informado não é uma das personas conhecidas. */
export const DEFAULT_PROFILE: AgentProfile = {
  id: 'generic',
  label: 'Agente',
  pack: '',
  types: ['decision', 'business-rule', 'preference', 'repo-knowledge'],
  focusTags: [],
  limit: 8,
  budget: 4000
};

/** Aceita o id atual (software-dev), o nome da skill ou o id antigo (dev). */
export function profileFor(agent: string): AgentProfile {
  const id = normalizeAgent(agent);
  return AGENT_PROFILES[id] ?? { ...DEFAULT_PROFILE, id: id || DEFAULT_PROFILE.id };
}
