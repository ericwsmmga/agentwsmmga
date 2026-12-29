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
exports.ALL_ENVS = exports.ENVIRONMENTS = void 0;
exports.isEnvironment = isEnvironment;
exports.baseDirFor = baseDirFor;
exports.skillRootFor = skillRootFor;
exports.referenceFiles = referenceFiles;
exports.uninstall = uninstall;
exports.subagentsFor = subagentsFor;
exports.generate = generate;
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const rule_1 = require("./rule");
const personas_1 = require("./personas");
exports.ENVIRONMENTS = {
    'claude-code': {
        label: 'Claude Code (CLI, app desktop e extensão do VS Code)',
        projectDir: ['.claude', 'skills'],
        globalDir: ['.claude', 'skills'],
        usage: 'invoque com /agent-wsmmga-software-po (ou peça em linguagem natural; o Claude escolhe a skill pela descrição).'
    },
    gemini: {
        label: 'Gemini CLI / Gemini Code Assist (VS Code)',
        projectDir: ['.gemini', 'skills'],
        globalDir: ['.gemini', 'skills'],
        usage: 'liste com /skills list; o Gemini ativa a skill pela descrição (ex: "atue como agent-wsmmga-software-po").'
    },
    codex: {
        label: 'Codex (app ou extensão do VS Code)',
        projectDir: ['.agents', 'skills'],
        globalDir: ['.agents', 'skills'],
        usage: 'liste com /skills e invoque com $agent-wsmmga-software-po.'
    },
    antigravity: {
        label: 'Antigravity',
        projectDir: ['.agents', 'skills'],
        globalDir: ['.gemini', 'antigravity', 'skills'],
        usage: 'as skills seguem o formato SKILL.md e são ativadas pela descrição.'
    }
};
exports.ALL_ENVS = Object.keys(exports.ENVIRONMENTS);
function isEnvironment(value) {
    return exports.ALL_ENVS.includes(value);
}
/** Pasta-base da instalação: o diretório do usuário no escopo global, ou a pasta do projeto. */
function baseDirFor(scope, dir, home = os.homedir()) {
    return scope === 'global' ? home : path.resolve(dir ?? process.cwd());
}
function skillRootFor(env, scope, baseDir) {
    const info = exports.ENVIRONMENTS[env];
    return path.join(baseDir, ...(scope === 'global' ? info.globalDir : info.projectDir));
}
const REFERENCES = 'references';
function isOurReference(file) {
    try {
        return fs.lstatSync(file).isFile() && fs.readFileSync(file, 'utf8').startsWith(personas_1.REFERENCE_MARKER);
    }
    catch {
        return false;
    }
}
/** Referências geradas pelo agentwsmmga numa pasta de skill (as do usuário, sem o marcador, ficam de fora). */
function referenceFiles(skillDir) {
    const dir = path.join(skillDir, REFERENCES);
    return listDir(dir).filter(e => e.endsWith('.md')).map(e => path.join(dir, e)).filter(isOurReference);
}
/** Grava as referências da persona e tira as geradas que não existem mais. Nunca toca em arquivo sem o marcador. */
function writeReferences(skillDir, agent) {
    const dir = path.join(skillDir, REFERENCES);
    const wanted = new Map((agent.references ?? []).map(ref => [path.join(dir, `${ref.name}.md`), (0, personas_1.renderReference)(ref)]));
    for (const file of referenceFiles(skillDir))
        if (!wanted.has(file))
            fs.rmSync(file);
    if (wanted.size)
        fs.mkdirSync(dir, { recursive: true });
    for (const [file, content] of wanted) {
        if (fs.existsSync(file) && !isOurReference(file))
            continue;
        fs.writeFileSync(file, content, 'utf8');
    }
    if (fs.existsSync(dir) && listDir(dir).length === 0)
        fs.rmdirSync(dir);
}
/** Só apaga uma pasta de skill se tudo nela foi gerado pelo agentwsmmga: o SKILL.md com o nome esperado e as referências com o marcador. */
function removeOurSkill(root, id, removed) {
    const dir = path.join(root, id);
    const file = path.join(dir, 'SKILL.md');
    try {
        const entries = fs.readdirSync(dir);
        if (!entries.includes('SKILL.md') || entries.some(e => e !== 'SKILL.md' && e !== REFERENCES))
            return;
        if (entries.includes(REFERENCES) && listDir(path.join(dir, REFERENCES)).length !== referenceFiles(dir).length)
            return;
        if (!fs.readFileSync(file, 'utf8').startsWith(`---\nname: ${id}\n`))
            return;
        fs.rmSync(dir, { recursive: true });
        removed.push(dir);
    }
    catch {
        // não existe ou não é nossa: deixa como está
    }
}
function removeOurSubagent(dir, name, removed) {
    const file = path.join(dir, `${name}.md`);
    try {
        if (!fs.readFileSync(file, 'utf8').startsWith(`---\nname: ${name}\n`))
            return;
        fs.rmSync(file);
        removed.push(file);
    }
    catch {
        // não existe
    }
}
function listDir(dir) {
    try {
        return fs.readdirSync(dir);
    }
    catch {
        return [];
    }
}
const OUR_SKILL = /^(agent-)?wsmmga-/;
/**
 * Remove as skills e subagentes do agentwsmmga de um destino (global ou um projeto), em TODAS as pastas
 * de ambiente, mesmo as que não estão sendo geradas agora. Só apaga o que tem a cara de gerado pelo
 * agentwsmmga: pastas com arquivos do usuário (além do SKILL.md e das referências geradas), ou com outro name no frontmatter, ficam onde estão.
 */
function uninstall(options) {
    const baseDir = baseDirFor(options.scope, options.dir, options.home);
    const removed = [];
    const roots = [...new Set(exports.ALL_ENVS.map(env => skillRootFor(env, options.scope, baseDir)))];
    for (const root of roots) {
        const ids = options.legacyOnly ? personas_1.LEGACY_SKILL_IDS : listDir(root).filter(e => OUR_SKILL.test(e));
        ids.forEach(id => removeOurSkill(root, id, removed));
    }
    const agentsDir = path.join(baseDir, '.claude', 'agents');
    const subs = options.legacyOnly
        ? personas_1.LEGACY_SUBAGENTS
        : listDir(agentsDir).filter(e => e.startsWith('wsmmga-') && e.endsWith('.md')).map(e => e.replace(/\.md$/, ''));
    subs.forEach(name => removeOurSubagent(agentsDir, name, removed));
    // Sem as skills do projeto a regra perde o sentido; ela só existe no escopo de projeto.
    if (options.scope === 'project' && !options.legacyOnly && !options.keepRule) {
        const rule = (0, rule_1.removeRule)(baseDir);
        if (rule)
            removed.push(rule);
    }
    return removed;
}
/** Subagentes dos packs escolhidos. */
function subagentsFor(packs) {
    return personas_1.SUBAGENTS.filter(sub => { const pack = (0, personas_1.packOf)(sub.name); return !!pack && packs.includes(pack); });
}
/** Gera as skills (e os subagentes do Claude Code de cada pack) e remove os nomes da versão anterior. */
function generate(options) {
    const { envs, scope, packs } = options;
    if (!envs.length)
        throw new Error('Selecione pelo menos um ambiente.');
    if (!packs.length)
        throw new Error('Selecione pelo menos um pack.');
    const baseDir = baseDirFor(scope, options.dir, options.home);
    const agents = (0, personas_1.buildAgents)(options.name || 'Usuário', options.tone || 'direto', packs, options.autonomy ?? 'autonoma');
    // Nomes antigos saem de todas as pastas de ambiente do destino, não só das que estão sendo geradas.
    const removed = uninstall({ scope, dir: options.dir, home: options.home, legacyOnly: !options.clean, keepRule: true });
    const skillRoots = new Map();
    for (const env of envs) {
        const root = skillRootFor(env, scope, baseDir);
        skillRoots.set(root, [...(skillRoots.get(root) ?? []), env]);
    }
    for (const root of skillRoots.keys()) {
        for (const agent of agents) {
            const targetDir = path.join(root, agent.id);
            fs.mkdirSync(targetDir, { recursive: true });
            fs.writeFileSync(path.join(targetDir, 'SKILL.md'), (0, personas_1.renderSkill)(agent), 'utf8');
            writeReferences(targetDir, agent);
        }
    }
    // Subagentes nativos só existem no Claude Code; cada pack gera os seus (wsmmga-<pack>-...).
    let subagentsDir;
    const subagents = subagentsFor(packs);
    if (envs.includes('claude-code') && subagents.length) {
        subagentsDir = path.join(baseDir, '.claude', 'agents');
        fs.mkdirSync(subagentsDir, { recursive: true });
        for (const sub of subagents) {
            fs.writeFileSync(path.join(subagentsDir, `${sub.name}.md`), (0, personas_1.renderSubagent)(sub), 'utf8');
        }
    }
    return { agents, skillRoots, subagentsDir, subagents: subagents.map(sub => sub.name), removed };
}
