"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEGACY_SKILL_IDS = exports.PACK_LABELS = exports.packOf = exports.PACKS = exports.renderSubagent = exports.LEGACY_SUBAGENTS = exports.SUBAGENTS = exports.autonomyFromLabel = exports.isAutonomy = exports.AUTONOMY_MODES = exports.REFERENCE_MARKER = exports.renderReference = exports.renderSkill = void 0;
exports.parsePacks = parsePacks;
exports.buildAgents = buildAgents;
const games_1 = require("./games");
const software_1 = require("./software");
var shared_1 = require("./shared");
Object.defineProperty(exports, "renderSkill", { enumerable: true, get: function () { return shared_1.renderSkill; } });
Object.defineProperty(exports, "renderReference", { enumerable: true, get: function () { return shared_1.renderReference; } });
Object.defineProperty(exports, "REFERENCE_MARKER", { enumerable: true, get: function () { return shared_1.REFERENCE_MARKER; } });
Object.defineProperty(exports, "AUTONOMY_MODES", { enumerable: true, get: function () { return shared_1.AUTONOMY_MODES; } });
Object.defineProperty(exports, "isAutonomy", { enumerable: true, get: function () { return shared_1.isAutonomy; } });
Object.defineProperty(exports, "autonomyFromLabel", { enumerable: true, get: function () { return shared_1.autonomyFromLabel; } });
var subagents_1 = require("./subagents");
Object.defineProperty(exports, "SUBAGENTS", { enumerable: true, get: function () { return subagents_1.SUBAGENTS; } });
Object.defineProperty(exports, "LEGACY_SUBAGENTS", { enumerable: true, get: function () { return subagents_1.LEGACY_SUBAGENTS; } });
Object.defineProperty(exports, "renderSubagent", { enumerable: true, get: function () { return subagents_1.renderSubagent; } });
const packs_1 = require("../packs");
var packs_2 = require("../packs");
Object.defineProperty(exports, "PACKS", { enumerable: true, get: function () { return packs_2.PACKS; } });
Object.defineProperty(exports, "packOf", { enumerable: true, get: function () { return packs_2.packOf; } });
exports.PACK_LABELS = {
    software: 'Software (PO, Dev, DB, Segurança, DevOps, Review, QA, Commit)',
    games: 'Games (Game Designer, Sistemas, Playtest, Dev, Review, QA, Commit, Arte, Animação, Conteúdo, Áudio, UI, Arte técnica e 3D, Sprint, Auditoria, Lançamento)'
};
/** Ids das skills da versão anterior (sem o pack no nome), removidos ao gerar de novo. */
exports.LEGACY_SKILL_IDS = ['po', 'dev', 'db', 'review', 'qa', 'commit', 'gd', 'systems', 'playtest'].map(r => `agent-wsmmga-${r}`);
function parsePacks(value) {
    if (value === undefined)
        return ['software'];
    const raw = value.split(',').map(p => p.trim().toLowerCase()).filter(Boolean);
    const invalid = raw.filter(p => !(0, packs_1.toPack)(p));
    const list = raw.map(p => (0, packs_1.toPack)(p) ?? p);
    if (invalid.length || list.length === 0) {
        throw new Error(`Pack(s) inválido(s): ${invalid.join(', ') || '(vazio)'}. Use: ${packs_1.PACKS.join(', ')}`);
    }
    return [...new Set(list)];
}
const PACK_PERSONAS = {
    software: software_1.softwarePersonas,
    games: games_1.gamesPersonas
};
/** Monta as personas dos packs escolhidos, na ordem pedida. */
function buildAgents(name, tone, packs = ['software'], autonomy = 'autonoma') {
    return [...new Set(packs)].flatMap(pack => PACK_PERSONAS[pack](name, tone, autonomy));
}
