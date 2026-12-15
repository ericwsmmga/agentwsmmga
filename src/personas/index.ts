import { gameDevAddendum, gamePersonas } from './game';
import { Persona } from './shared';
import { softwarePersonas } from './software';

export { renderSkill, Persona } from './shared';
export { SUBAGENTS, renderSubagent } from './subagents';

export const PACKS = ['software', 'game'] as const;
export type Pack = typeof PACKS[number];

export const PACK_LABELS: Record<Pack, string> = {
  software: 'Software (PO, Dev, DB, Review, QA, Commit)',
  game: 'Game Development (Game Designer, Sistemas, Playtest + Dev, Review, QA, Commit)'
};

/** Personas do pack software que o pack game reaproveita. */
const GAME_REUSED = ['agent-wsmmga-dev', 'agent-wsmmga-review', 'agent-wsmmga-qa', 'agent-wsmmga-commit'];

export function parsePacks(value: string | undefined): Pack[] {
  if (value === undefined) return ['software'];
  const list = value.split(',').map(p => p.trim().toLowerCase()).filter(Boolean);
  const invalid = list.filter(p => !(PACKS as readonly string[]).includes(p));
  if (invalid.length || list.length === 0) {
    throw new Error(`Pack(s) inválido(s): ${invalid.join(', ') || '(vazio)'}. Use: ${PACKS.join(', ')}`);
  }
  return [...new Set(list)] as Pack[];
}

/**
 * Monta as personas dos packs escolhidos, sem duplicar as compartilhadas.
 * No pack game, o Dev recebe o parágrafo de implementação de jogo.
 */
export function buildAgents(name: string, tone: string, packs: Pack[] = ['software']): Persona[] {
  const software = softwarePersonas(name, tone);
  const hasGame = packs.includes('game');
  const withGameDev = (agent: Persona): Persona =>
    hasGame && agent.id === 'agent-wsmmga-dev' ? { ...agent, content: agent.content + gameDevAddendum() } : agent;

  const result: Persona[] = [];
  const add = (agent: Persona) => {
    if (!result.some(a => a.id === agent.id)) result.push(withGameDev(agent));
  };

  for (const pack of packs) {
    if (pack === 'software') software.forEach(add);
    if (pack === 'game') {
      gamePersonas(name, tone).forEach(add);
      software.filter(a => GAME_REUSED.includes(a.id)).forEach(add);
    }
  }
  return result;
}
