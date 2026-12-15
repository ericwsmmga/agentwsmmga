"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PACK_LABELS = exports.PACKS = exports.renderSubagent = exports.SUBAGENTS = exports.renderSkill = void 0;
exports.parsePacks = parsePacks;
exports.buildAgents = buildAgents;
const game_1 = require("./game");
const software_1 = require("./software");
var shared_1 = require("./shared");
Object.defineProperty(exports, "renderSkill", { enumerable: true, get: function () { return shared_1.renderSkill; } });
var subagents_1 = require("./subagents");
Object.defineProperty(exports, "SUBAGENTS", { enumerable: true, get: function () { return subagents_1.SUBAGENTS; } });
Object.defineProperty(exports, "renderSubagent", { enumerable: true, get: function () { return subagents_1.renderSubagent; } });
exports.PACKS = ['software', 'game'];
exports.PACK_LABELS = {
    software: 'Software (PO, Dev, DB, Review, QA, Commit)',
    game: 'Game Development (Game Designer, Sistemas, Playtest + Dev, Review, QA, Commit)'
};
/** Personas do pack software que o pack game reaproveita. */
const GAME_REUSED = ['agent-wsmmga-dev', 'agent-wsmmga-review', 'agent-wsmmga-qa', 'agent-wsmmga-commit'];
function parsePacks(value) {
    if (value === undefined)
        return ['software'];
    const list = value.split(',').map(p => p.trim().toLowerCase()).filter(Boolean);
    const invalid = list.filter(p => !exports.PACKS.includes(p));
    if (invalid.length || list.length === 0) {
        throw new Error(`Pack(s) inválido(s): ${invalid.join(', ') || '(vazio)'}. Use: ${exports.PACKS.join(', ')}`);
    }
    return [...new Set(list)];
}
/**
 * Monta as personas dos packs escolhidos, sem duplicar as compartilhadas.
 * No pack game, o Dev recebe o parágrafo de implementação de jogo.
 */
function buildAgents(name, tone, packs = ['software']) {
    const software = (0, software_1.softwarePersonas)(name, tone);
    const hasGame = packs.includes('game');
    const withGameDev = (agent) => hasGame && agent.id === 'agent-wsmmga-dev' ? { ...agent, content: agent.content + (0, game_1.gameDevAddendum)() } : agent;
    const result = [];
    const add = (agent) => {
        if (!result.some(a => a.id === agent.id))
            result.push(withGameDev(agent));
    };
    for (const pack of packs) {
        if (pack === 'software')
            software.forEach(add);
        if (pack === 'game') {
            (0, game_1.gamePersonas)(name, tone).forEach(add);
            software.filter(a => GAME_REUSED.includes(a.id)).forEach(add);
        }
    }
    return result;
}
