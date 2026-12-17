"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.readCandidate = readCandidate;
exports.addCandidates = addCandidates;
exports.listCandidates = listCandidates;
exports.discardCandidate = discardCandidate;
exports.promoteCandidate = promoteCandidate;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const store_1 = require("../memory/store");
const types_1 = require("../memory/types");
const packs_1 = require("../packs");
const journal_1 = require("./journal");
/**
 * Caixa de entrada: candidatos identificados nas sessões ficam aqui, fora do repositório, até o
 * usuário promover (vira memória `proposed`) ou descartar. Nada é aprovado automaticamente.
 */
function inboxDir() {
    return path.join((0, journal_1.captureDir)(), 'inbox');
}
function fileOf(id) {
    if (!/^[a-f0-9]{20}$/.test(id))
        throw new Error(`Candidato inválido: ${id}`);
    return path.join(inboxDir(), `${id}.json`);
}
function write(candidate) {
    fs.mkdirSync(inboxDir(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(fileOf(candidate.id), JSON.stringify(candidate, null, 2) + '\n', { mode: 0o600 });
}
function readCandidate(id) {
    const file = fileOf(id);
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    catch {
        throw new Error(`Candidato não encontrado: ${id}`);
    }
}
/** Cria candidatos a partir do que os extractors acharam num evento. Conteúdo repetido não entra de novo. */
function addCandidates(found, event, pack = '') {
    const created = [];
    for (const item of found) {
        const id = (0, journal_1.eventId)('candidate', event.session.project, item.fingerprint);
        if (fs.existsSync(fileOf(id)))
            continue;
        const candidate = {
            id,
            status: 'pending',
            created: new Date().toISOString(),
            type: item.type,
            title: item.title,
            body: item.body,
            pack,
            project: event.session.project,
            reason: item.reason,
            origin: { tool: event.tool, session: event.session.id, event: event.id, time: event.time, sessionTitle: event.session.title }
        };
        write(candidate);
        created.push(candidate);
    }
    return created;
}
function listCandidates(status) {
    let files;
    try {
        files = fs.readdirSync(inboxDir()).filter(f => f.endsWith('.json'));
    }
    catch {
        return [];
    }
    return files
        .map(f => {
        try {
            return JSON.parse(fs.readFileSync(path.join(inboxDir(), f), 'utf8'));
        }
        catch {
            return undefined;
        }
    })
        .filter((c) => !!c && (!status || c.status === status))
        .sort((a, b) => b.created.localeCompare(a.created));
}
function discardCandidate(id) {
    const candidate = readCandidate(id);
    if (candidate.status !== 'pending')
        throw new Error(`O candidato ${id} já foi ${candidate.status === 'promoted' ? 'promovido' : 'descartado'}.`);
    const next = { ...candidate, status: 'discarded', decided: new Date().toISOString() };
    write(next);
    return next;
}
/**
 * Promove um candidato a memória `proposed` no Memory Engine, com origem estruturada.
 * Projetos que não existem mais (ou conversas avulsas do app) só podem ir para o escopo global.
 */
function promoteCandidate(id, options = {}) {
    const candidate = readCandidate(id);
    if (candidate.status !== 'pending')
        throw new Error(`O candidato ${id} já foi ${candidate.status === 'promoted' ? 'promovido' : 'descartado'}.`);
    const type = options.type ?? candidate.type;
    if (!(0, types_1.isMemoryType)(type))
        throw new Error(`Tipo inválido: ${type}`);
    const pack = options.pack ?? candidate.pack;
    if (pack && !(0, packs_1.isPack)(pack))
        throw new Error(`Pack inválido: ${pack}`);
    const projectExists = path.isAbsolute(candidate.project) && fs.existsSync(candidate.project);
    const scope = options.scope ?? (projectExists ? 'repo' : 'global');
    if (scope === 'repo' && !projectExists)
        throw new Error('O projeto de origem não existe mais nesta máquina: promova como global.');
    if (scope === 'global' && types_1.REPO_ONLY_TYPES.includes(type))
        throw new Error(`O tipo ${type} só existe no escopo do repositório.`);
    const repo = (0, store_1.resolveRepo)(projectExists ? candidate.project : process.cwd());
    const date = candidate.origin.time.slice(0, 10);
    const memory = (0, store_1.addMemory)(repo, {
        type: type,
        title: options.title ?? candidate.title,
        body: options.body ?? candidate.body,
        status: 'proposed',
        pack: (pack || ''),
        tags: ['captura'],
        source: `conversa ${date} (${candidate.origin.tool}${candidate.origin.sessionTitle ? `: ${candidate.origin.sessionTitle}` : ''})`,
        origin: `capture:${candidate.origin.tool}:${candidate.origin.session}:${candidate.origin.event}`,
        scope,
        allowDuplicate: options.allowDuplicate
    });
    const next = { ...candidate, status: 'promoted', memoryId: memory.id, decided: new Date().toISOString() };
    write(next);
    (0, journal_1.recordMemoryEvent)('memory.proposed', memory, repo.root);
    return { candidate: next, memory };
}
