"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PROFILE = exports.AGENT_PROFILES = void 0;
exports.profileFor = profileFor;
exports.AGENT_PROFILES = {
    po: {
        id: 'po',
        label: 'Product Owner',
        types: ['business-rule', 'decision', 'preference'],
        focusTags: ['requisito', 'negocio', 'escopo', 'produto', 'usuario', 'regra'],
        limit: 8,
        budget: 4000
    },
    dev: {
        id: 'dev',
        label: 'Dev Senior',
        types: ['decision', 'business-rule', 'repo-knowledge', 'preference'],
        focusTags: ['arquitetura', 'codigo', 'padrao', 'api', 'stack', 'teste', 'seguranca'],
        limit: 10,
        budget: 5000
    },
    db: {
        id: 'db',
        label: 'Especialista DB',
        types: ['decision', 'business-rule', 'repo-knowledge'],
        focusTags: ['banco', 'dados', 'schema', 'query', 'indice', 'migracao', 'persistencia'],
        limit: 8,
        budget: 4000
    },
    review: {
        id: 'review',
        label: 'Code Reviewer',
        types: ['decision', 'business-rule', 'preference', 'repo-knowledge'],
        focusTags: ['padrao', 'seguranca', 'arquitetura', 'teste', 'revisao'],
        limit: 10,
        budget: 5000
    },
    qa: {
        id: 'qa',
        label: 'Analista QA',
        types: ['business-rule', 'decision', 'repo-knowledge'],
        focusTags: ['teste', 'qualidade', 'regra', 'validacao', 'borda'],
        limit: 8,
        budget: 4000
    },
    commit: {
        id: 'commit',
        label: 'Especialista de Versionamento',
        types: ['preference', 'repo-knowledge'],
        focusTags: ['git', 'branch', 'commit', 'release', 'versionamento', 'changelog'],
        limit: 6,
        budget: 2500
    }
};
/** Perfil usado quando o agente informado não é uma das personas conhecidas. */
exports.DEFAULT_PROFILE = {
    id: 'generic',
    label: 'Agente',
    types: ['decision', 'business-rule', 'preference', 'repo-knowledge'],
    focusTags: [],
    limit: 8,
    budget: 4000
};
function profileFor(agent) {
    return exports.AGENT_PROFILES[agent] ?? { ...exports.DEFAULT_PROFILE, id: agent || exports.DEFAULT_PROFILE.id };
}
