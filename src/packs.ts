/**
 * Packs de personas. Cada pack é um time completo e independente, com skills
 * agent-wsmmga-<pack>-<papel> e memórias marcadas com o mesmo pack.
 * Para um pack novo (ex.: viagens): adicione o id aqui, o módulo em src/personas e os perfis em src/context/profiles.ts.
 */
export const PACKS = ['software', 'games'] as const;
export type Pack = typeof PACKS[number];

/** Nomes antigos aceitos por compatibilidade. */
export const PACK_ALIASES: Record<string, Pack> = { game: 'games' };

export function isPack(value: string): value is Pack {
  return (PACKS as readonly string[]).includes(value);
}

/** Normaliza um nome de pack (aceita aliases); devolve undefined se não existir. */
export function toPack(value: string): Pack | undefined {
  const v = value.trim().toLowerCase();
  const resolved = PACK_ALIASES[v] ?? v;
  return isPack(resolved) ? resolved : undefined;
}

/** Ids curtos da versão anterior (sem o pack) → id atual. */
export const LEGACY_AGENT_IDS: Record<string, string> = {
  po: 'software-po', dev: 'software-dev', db: 'software-db',
  review: 'software-review', qa: 'software-qa', commit: 'software-commit',
  gd: 'games-gd', systems: 'games-systems', playtest: 'games-playtest'
};

/** Pack de um agente ou skill: agent-wsmmga-games-dev, games-dev, wsmmga-games-researcher ou o id antigo agent-wsmmga-gd. */
export function packOf(id: string): Pack | undefined {
  const clean = id.trim().toLowerCase().replace(/^(?:agent-)?wsmmga-/, '');
  const current = LEGACY_AGENT_IDS[clean] ?? clean;
  const match = /^([a-z]+)-/.exec(current);
  return match && isPack(match[1]) ? match[1] : undefined;
}
