"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REPO_ONLY_TYPES = exports.TYPE_LABELS = exports.MEMORY_STATUSES = exports.MEMORY_TYPES = void 0;
exports.typePrefix = typePrefix;
exports.isMemoryType = isMemoryType;
exports.isMemoryStatus = isMemoryStatus;
exports.normalizeAgent = normalizeAgent;
exports.MEMORY_TYPES = ['decision', 'business-rule', 'preference', 'repo-knowledge', 'game-design', 'tuning'];
exports.MEMORY_STATUSES = ['approved', 'proposed', 'rejected', 'superseded'];
exports.TYPE_LABELS = {
    decision: 'Decisões arquiteturais',
    'business-rule': 'Regras de negócio',
    preference: 'Preferências',
    'repo-knowledge': 'Conhecimento do repositório',
    'game-design': 'Design do jogo',
    tuning: 'Tuning e balanceamento'
};
const TYPE_PREFIX = {
    decision: 'dec',
    'business-rule': 'rule',
    preference: 'pref',
    'repo-knowledge': 'know',
    'game-design': 'gd',
    tuning: 'tun'
};
/** Tipos que só fazem sentido dentro de um repositório: não podem ser gravados no escopo global. */
exports.REPO_ONLY_TYPES = ['repo-knowledge', 'tuning'];
function typePrefix(type) {
    return TYPE_PREFIX[type];
}
function isMemoryType(value) {
    return exports.MEMORY_TYPES.includes(value);
}
function isMemoryStatus(value) {
    return exports.MEMORY_STATUSES.includes(value);
}
/** Aceita "dev" ou "agent-wsmmga-dev" e devolve o id curto. */
function normalizeAgent(agent) {
    return agent.trim().toLowerCase().replace(/^agent-wsmmga-/, '');
}
