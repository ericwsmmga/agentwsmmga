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
exports.scanInstalled = scanInstalled;
exports.environmentLabels = environmentLabels;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const generate_1 = require("../generate");
const frontmatter_1 = require("../memory/frontmatter");
const packs_1 = require("../packs");
const personas_1 = require("../personas");
function readMeta(file) {
    try {
        const parsed = (0, frontmatter_1.parseFrontmatter)(fs.readFileSync(file, 'utf8'));
        if (!parsed)
            return undefined;
        const get = (k) => {
            const v = parsed.data[k];
            return Array.isArray(v) ? v.join(', ') : (v ?? '');
        };
        return { name: get('name'), description: get('description') };
    }
    catch {
        return undefined;
    }
}
const OURS = /^(agent-)?wsmmga-/;
function scanSkills(root, scope, location, env, into) {
    let entries;
    try {
        entries = fs.readdirSync(root);
    }
    catch {
        return;
    }
    for (const entry of entries) {
        if (!OURS.test(entry))
            continue;
        const file = path.join(root, entry, 'SKILL.md');
        const meta = readMeta(file);
        if (!meta)
            continue;
        const existing = into.get(file);
        if (existing) {
            if (!existing.envs.includes(env))
                existing.envs.push(env);
            continue;
        }
        into.set(file, {
            id: meta.name || entry,
            kind: 'skill',
            pack: (0, packs_1.packOf)(meta.name || entry) ?? '',
            description: meta.description,
            scope,
            location,
            envs: [env],
            file,
            legacy: personas_1.LEGACY_SKILL_IDS.includes(entry),
            updated: fs.statSync(file).mtime.toISOString()
        });
    }
}
function scanSubagents(dir, scope, location, into) {
    let entries;
    try {
        entries = fs.readdirSync(dir);
    }
    catch {
        return;
    }
    for (const entry of entries) {
        if (!entry.endsWith('.md') || !entry.startsWith('wsmmga-'))
            continue;
        const file = path.join(dir, entry);
        const meta = readMeta(file);
        if (!meta)
            continue;
        const id = meta.name || entry.replace(/\.md$/, '');
        into.set(file, {
            id,
            kind: 'subagent',
            pack: (0, packs_1.packOf)(id) ?? '',
            description: meta.description,
            scope,
            location,
            envs: ['claude-code'],
            file,
            legacy: personas_1.LEGACY_SUBAGENTS.includes(id),
            updated: fs.statSync(file).mtime.toISOString()
        });
    }
}
/** Lista as skills e subagentes do agentwsmmga instalados no escopo global e nos projetos informados. */
function scanInstalled(home, projects) {
    const found = new Map();
    // Compara pelo caminho real: a pasta home vista por um symlink (ex.: /var -> /private/var) não vira um projeto.
    const real = (p) => {
        try {
            return fs.realpathSync(p);
        }
        catch {
            return path.resolve(p);
        }
    };
    const realHome = real(home);
    const targets = [
        { scope: 'global', base: home },
        ...[...new Set(projects.map(p => path.resolve(p)))].filter(p => real(p) !== realHome).map(base => ({ scope: 'project', base }))
    ];
    for (const { scope, base } of targets) {
        for (const env of generate_1.ALL_ENVS)
            scanSkills((0, generate_1.skillRootFor)(env, scope, base), scope, base, env, found);
        scanSubagents(path.join(base, '.claude', 'agents'), scope, base, found);
    }
    return [...found.values()].sort((a, b) => a.scope.localeCompare(b.scope) || a.location.localeCompare(b.location) || a.id.localeCompare(b.id));
}
function environmentLabels() {
    return Object.fromEntries(generate_1.ALL_ENVS.map(e => [e, generate_1.ENVIRONMENTS[e].label]));
}
