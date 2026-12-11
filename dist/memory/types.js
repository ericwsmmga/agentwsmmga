"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TYPE_LABELS = exports.MEMORY_STATUSES = exports.MEMORY_TYPES = void 0;
exports.typePrefix = typePrefix;
exports.isMemoryType = isMemoryType;
exports.isMemoryStatus = isMemoryStatus;
exports.normalizeAgent = normalizeAgent;
exports.MEMORY_TYPES = ['decision', 'business-rule', 'preference', 'repo-knowledge'];
exports.MEMORY_STATUSES = ['approved', 'proposed', 'rejected', 'superseded'];
exports.TYPE_LABELS = {
    decision: 'Decisões arquiteturais',
    'business-rule': 'Regras de negócio',
    preference: 'Preferências',
    'repo-knowledge': 'Conhecimento do repositório'
};
const TYPE_PREFIX = {
    decision: 'dec',
    'business-rule': 'rule',
    preference: 'pref',
    'repo-knowledge': 'know'
};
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
