"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEGACY_AGENT_IDS = exports.PACK_ALIASES = exports.PACKS = void 0;
exports.isPack = isPack;
exports.toPack = toPack;
exports.packOf = packOf;
/**
 * Packs de personas. Cada pack é um time completo e independente, com skills
 * agent-wsmmga-<pack>-<papel> e memórias marcadas com o mesmo pack.
 * Para um pack novo (ex.: viagens): adicione o id aqui, o módulo em src/personas e os perfis em src/context/profiles.ts.
 */
exports.PACKS = ['software', 'games'];
/** Nomes antigos aceitos por compatibilidade. */
exports.PACK_ALIASES = { game: 'games' };
function isPack(value) {
    return exports.PACKS.includes(value);
}
/** Normaliza um nome de pack (aceita aliases); devolve undefined se não existir. */
function toPack(value) {
    const v = value.trim().toLowerCase();
    const resolved = exports.PACK_ALIASES[v] ?? v;
    return isPack(resolved) ? resolved : undefined;
}
/** Ids curtos da versão anterior (sem o pack) → id atual. */
exports.LEGACY_AGENT_IDS = {
    po: 'software-po', dev: 'software-dev', db: 'software-db',
    review: 'software-review', qa: 'software-qa', commit: 'software-commit',
    gd: 'games-gd', systems: 'games-systems', playtest: 'games-playtest'
};
/** Pack de um agente ou skill: agent-wsmmga-games-dev, games-dev, wsmmga-games-researcher ou o id antigo agent-wsmmga-gd. */
function packOf(id) {
    const clean = id.trim().toLowerCase().replace(/^(?:agent-)?wsmmga-/, '');
    const current = exports.LEGACY_AGENT_IDS[clean] ?? clean;
    const match = /^([a-z]+)-/.exec(current);
    return match && isPack(match[1]) ? match[1] : undefined;
}
