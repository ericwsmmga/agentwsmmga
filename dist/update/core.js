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
exports.KEEP_BACKUPS = void 0;
exports.readUserContext = readUserContext;
exports.findInstallations = findInstallations;
exports.envGroups = envGroups;
exports.leftOutProjects = leftOutProjects;
exports.backupsRoot = backupsRoot;
exports.createBackup = createBackup;
exports.listBackups = listBackups;
exports.pruneBackups = pruneBackups;
exports.updateSkills = updateSkills;
exports.rollback = rollback;
exports.compareVersions = compareVersions;
exports.changelogSince = changelogSince;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const generate_1 = require("../generate");
const store_1 = require("../memory/store");
const packs_1 = require("../packs");
const personas_1 = require("../personas");
const rule_1 = require("../rule");
const scan_1 = require("../server/scan");
exports.KEEP_BACKUPS = 5;
/** Lê nome e tom da seção "Contexto do Usuário" de uma skill gerada. */
function readUserContext(content) {
    const name = /^- Nome: (.+)$/m.exec(content)?.[1].trim();
    const tone = /^- Tom de voz: (.+)$/m.exec(content)?.[1].trim();
    const autonomy = (0, personas_1.autonomyFromLabel)(/^- Modo: (.+)$/m.exec(content)?.[1]);
    return { name: name || undefined, tone: tone || undefined, ...(autonomy ? { autonomy } : {}) };
}
function mostCommon(values) {
    const counts = new Map();
    for (const v of values)
        if (v)
            counts.set(v, (counts.get(v) ?? 0) + 1);
    let best;
    for (const [v, n] of counts)
        if (best === undefined || n > counts.get(best))
            best = v;
    return best;
}
function read(file) {
    try {
        return fs.readFileSync(file, 'utf8');
    }
    catch {
        return undefined;
    }
}
/**
 * Agrupa as skills instaladas (sem os nomes antigos) por escopo, pasta e pack. Cada grupo guarda o nome e o
 * tom que já estão nas skills dele, para gerar de novo sem misturar o nome de um pack no outro.
 */
function findInstallations(home, projects) {
    const groups = new Map();
    for (const agent of (0, scan_1.scanInstalled)(home, projects)) {
        const pack = agent.kind === 'skill' && !agent.legacy ? (0, packs_1.toPack)(agent.pack) : undefined;
        if (!pack)
            continue;
        const key = `${agent.scope}\0${agent.location}\0${pack}`;
        const group = groups.get(key) ?? { scope: agent.scope, location: agent.location, pack, envs: [], contexts: [] };
        for (const env of agent.envs)
            if (!group.envs.includes(env))
                group.envs.push(env);
        group.contexts.push(readUserContext(read(agent.file) ?? ''));
        groups.set(key, group);
    }
    return [...groups.values()].map(({ contexts, ...g }) => ({
        ...g,
        envs: [...g.envs].sort(),
        name: mostCommon(contexts.map(c => c.name)),
        tone: mostCommon(contexts.map(c => c.tone)),
        autonomy: mostCommon(contexts.map(c => c.autonomy))
    }));
}
/**
 * Ambientes de uma instalação agrupados pela pasta de skills: os que dividem a mesma pasta saem juntos
 * ("antigravity/codex" no projeto, onde os dois usam .agents/skills), porque não dá para saber qual deles foi escolhido.
 */
function envGroups(i, home) {
    const base = (0, generate_1.baseDirFor)(i.scope, i.location, home);
    const byRoot = new Map();
    for (const env of i.envs) {
        const root = (0, generate_1.skillRootFor)(env, i.scope, base);
        byRoot.set(root, [...(byRoot.get(root) ?? []), env]);
    }
    return [...byRoot.values()].map(envs => envs.sort().join('/'));
}
/** Instalações de projeto que existem nos projetos conhecidos mas ficaram fora da lista do update. */
function leftOutProjects(home, included, known) {
    const real = (p) => {
        try {
            return fs.realpathSync(p);
        }
        catch {
            return path.resolve(p);
        }
    };
    const inside = new Set(included.map(real));
    const others = [...new Set(known.map(real))].filter(p => !inside.has(p) && p !== real(home));
    return findInstallations(home, others).filter(i => i.scope === 'project');
}
/** Todos os arquivos do agentwsmmga (skills, referências e subagentes, nomes antigos inclusive) nas pastas informadas. */
function ourFiles(home, installs) {
    const projects = installs.filter(i => i.scope === 'project').map(i => i.location);
    const locations = new Set(installs.map(i => `${i.scope}\0${i.location}`));
    return (0, scan_1.scanInstalled)(home, projects)
        .filter(a => locations.has(`${a.scope}\0${a.location}`))
        .flatMap(a => a.kind === 'skill' ? [a.file, ...(0, generate_1.referenceFiles)(path.dirname(a.file))] : [a.file]);
}
function backupsRoot() {
    return path.join((0, store_1.globalBaseDir)(), 'backups');
}
function backupCopy(dir, file) {
    return path.join(dir, 'files', file.replace(/^[A-Za-z]:/, ''));
}
/** Copia os arquivos para ~/.agentwsmmga/backups/<data-hora>/. A limpeza dos antigos fica com pruneBackups. */
function createBackup(files, root = backupsRoot(), now = new Date()) {
    const base = path.join(root, now.toISOString().replace(/[:.]/g, '-'));
    let dir = base;
    for (let i = 2; fs.existsSync(dir); i++)
        dir = `${base}-${i}`;
    for (const file of files) {
        const target = backupCopy(dir, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(file, target);
    }
    const manifest = { createdAt: now.toISOString(), files, written: [] };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    return dir;
}
function listBackups(root = backupsRoot()) {
    try {
        return fs.readdirSync(root)
            .filter(e => fs.existsSync(path.join(root, e, 'manifest.json')))
            .sort()
            .map(e => path.join(root, e));
    }
    catch {
        return [];
    }
}
function pruneBackups(root = backupsRoot(), keep = exports.KEEP_BACKUPS) {
    const all = listBackups(root);
    for (const dir of all.slice(0, Math.max(0, all.length - keep)))
        fs.rmSync(dir, { recursive: true, force: true });
}
function readManifest(dir) {
    return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
}
/** Gera as skills de novo, um grupo por vez, com o nome e o tom de cada grupo; faz backup antes. */
function updateSkills(home, installs, backupRoot = backupsRoot(), ruleDirs = []) {
    const ready = installs.filter(i => i.name && i.tone);
    const skipped = installs.filter(i => !(i.name && i.tone));
    // A regra de uso automático acompanha a versão, mas só onde o usuário já a criou.
    const rules = [...new Set(ruleDirs)].map(dir => ({ dir, ...(0, rule_1.readRule)(dir) })).filter(r => r.state === 'nossa' && r.packs.length > 0);
    const ruleFiles = rules.map(r => r.file);
    const beforeFiles = [...ourFiles(home, ready), ...ruleFiles];
    const before = new Map(beforeFiles.map(f => [f, read(f)]));
    const backup = createBackup(beforeFiles, backupRoot);
    for (const i of ready) {
        (0, generate_1.generate)({
            envs: i.envs,
            scope: i.scope,
            packs: [i.pack],
            name: i.name,
            tone: i.tone,
            autonomy: i.autonomy,
            dir: i.scope === 'project' ? i.location : undefined,
            home
        });
    }
    for (const r of rules)
        (0, rule_1.installRule)(r.dir, r.packs);
    const afterFiles = [...ourFiles(home, ready), ...ruleFiles];
    const created = afterFiles.filter(f => !before.has(f));
    const removed = beforeFiles.filter(f => !fs.existsSync(f));
    const changed = afterFiles.filter(f => before.has(f) && before.get(f) !== read(f));
    const unchanged = afterFiles.length - created.length - changed.length;
    // Backup de um update que não mudou nada só empurraria os úteis para fora da fila dos 5.
    if (!changed.length && !created.length && !removed.length) {
        fs.rmSync(backup, { recursive: true, force: true });
        return { backup: null, installations: ready, skipped, changed, created, removed, unchanged };
    }
    const manifest = readManifest(backup);
    manifest.written = created;
    fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(manifest, null, 2));
    pruneBackups(backupRoot);
    return { backup, installations: ready, skipped, changed, created, removed, unchanged };
}
/** Volta as skills e os subagentes ao último backup: restaura o que havia e apaga o que o update criou. */
function rollback(root = backupsRoot()) {
    const dir = listBackups(root).pop();
    if (!dir)
        return undefined;
    const manifest = readManifest(dir);
    const keep = new Set(manifest.files);
    const removed = [];
    for (const file of manifest.written) {
        if (keep.has(file) || !fs.existsSync(file))
            continue;
        fs.rmSync(file);
        removed.push(file);
        // Pasta de skill (e a de referências) que ficou vazia sai junto; a de subagentes fica.
        const parent = path.dirname(file);
        const empty = (dir) => fs.existsSync(dir) && fs.readdirSync(dir).length === 0;
        if (path.basename(parent) === 'references') {
            if (empty(parent))
                fs.rmdirSync(parent);
            if (empty(path.dirname(parent)))
                fs.rmdirSync(path.dirname(parent));
        }
        else if (path.basename(file) === 'SKILL.md' && empty(parent)) {
            fs.rmdirSync(parent);
        }
    }
    const restored = [];
    for (const file of manifest.files) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.copyFileSync(backupCopy(dir, file), file);
        restored.push(file);
    }
    return { backup: dir, restored, removed };
}
/** Compara versões x.y.z (aceita o "v" na frente). */
function compareVersions(a, b) {
    const parts = (v) => v.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
    const [pa, pb] = [parts(a), parts(b)];
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (d)
            return Math.sign(d);
    }
    return 0;
}
/** Trechos do CHANGELOG das versões mais novas que a atual, na ordem do arquivo. */
function changelogSince(changelog, current) {
    const heading = /^#{1,2} \[?(\d+\.\d+\.\d+)\]?/;
    const out = [];
    let keep = false;
    for (const line of changelog.split('\n')) {
        const m = heading.exec(line);
        if (m)
            keep = compareVersions(m[1], current) > 0;
        if (keep)
            out.push(line);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
