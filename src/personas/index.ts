import { gamesPersonas } from './games';
import { Autonomy, Persona } from './shared';
import { softwarePersonas } from './software';

export { renderSkill, renderReference, REFERENCE_MARKER, Persona, Reference, Autonomy, AUTONOMY_MODES, isAutonomy, autonomyFromLabel } from './shared';
export { SUBAGENTS, LEGACY_SUBAGENTS, Subagent, renderSubagent } from './subagents';

import { PACKS, Pack, toPack } from '../packs';

export { PACKS, Pack, packOf } from '../packs';

export const PACK_LABELS: Record<Pack, string> = {
  software: 'Software (PO, Dev, DB, Segurança, DevOps, Review, QA, Commit)',
  games: 'Games (Game Designer, Sistemas, Playtest, Dev, Review, QA, Commit, Arte, Animação, Conteúdo, Áudio, UI, Arte técnica e 3D, Sprint, Auditoria, Lançamento)'
};

/** Ids das skills da versão anterior (sem o pack no nome), removidos ao gerar de novo. */
export const LEGACY_SKILL_IDS = ['po', 'dev', 'db', 'review', 'qa', 'commit', 'gd', 'systems', 'playtest'].map(r => `agent-wsmmga-${r}`);

export function parsePacks(value: string | undefined): Pack[] {
  if (value === undefined) return ['software'];
  const raw = value.split(',').map(p => p.trim().toLowerCase()).filter(Boolean);
  const invalid = raw.filter(p => !toPack(p));
  const list = raw.map(p => toPack(p) ?? p);
  if (invalid.length || list.length === 0) {
    throw new Error(`Pack(s) inválido(s): ${invalid.join(', ') || '(vazio)'}. Use: ${PACKS.join(', ')}`);
  }
  return [...new Set(list)] as Pack[];
}

const PACK_PERSONAS: Record<Pack, (name: string, tone: string, autonomy: Autonomy) => Persona[]> = {
  software: softwarePersonas,
  games: gamesPersonas
};

/** Monta as personas dos packs escolhidos, na ordem pedida. */
export function buildAgents(name: string, tone: string, packs: Pack[] = ['software'], autonomy: Autonomy = 'autonoma'): Persona[] {
  return [...new Set(packs)].flatMap(pack => PACK_PERSONAS[pack](name, tone, autonomy));
}
