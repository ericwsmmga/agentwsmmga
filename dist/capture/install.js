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
exports.HOOK_EVENTS = exports.HOOK_MARKER = void 0;
exports.settingsFileFor = settingsFileFor;
exports.stableNodePath = stableNodePath;
exports.hookCommand = hookCommand;
exports.installHooks = installHooks;
exports.uninstallHooks = uninstallHooks;
exports.hooksStatus = hooksStatus;
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
/**
 * Instala os hooks da captura no Claude Code. Faz merge no settings preservando o que já existe,
 * guarda backup e marca as entradas como nossas para que a remoção só tire o que é do agentwsmmga.
 */
exports.HOOK_MARKER = '# agentwsmmga-capture';
/** Eventos do Claude Code que a captura escuta, com o matcher de ferramenta quando faz sentido. */
exports.HOOK_EVENTS = [
    { event: 'SessionStart' },
    { event: 'SessionEnd' },
    { event: 'UserPromptSubmit' },
    { event: 'PreToolUse', matcher: 'Skill|Agent|Task' },
    { event: 'PostToolUse', matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash' },
    { event: 'SubagentStop' },
    { event: 'PreCompact' },
    { event: 'Stop' }
];
/** Global: ~/.claude/settings.json. Projeto: .claude/settings.local.json (pessoal, fora do git). */
function settingsFileFor(scope, dir, home = os.homedir()) {
    return scope === 'global'
        ? path.join(home, '.claude', 'settings.json')
        : path.join(path.resolve(dir ?? process.cwd()), '.claude', 'settings.local.json');
}
function realpathOrNull(file) {
    try {
        return fs.realpathSync(file);
    }
    catch {
        return null;
    }
}
/**
 * Troca um node com versão no caminho (ex.: Homebrew `/opt/homebrew/Cellar/node/26.3.1/bin/node`)
 * por um link estável que aponta para o mesmo binário (ex.: `/opt/homebrew/bin/node`).
 * Assim um `brew upgrade node` não quebra os hooks. Sem link estável, devolve o caminho original.
 */
function stableNodePath(execPath = process.execPath, pathEnv = process.env.PATH ?? '') {
    const target = realpathOrNull(execPath);
    if (!target)
        return execPath;
    const name = path.basename(execPath);
    const candidates = [];
    const cellar = execPath.match(/^(.*)\/Cellar\/([^/]+)\/[^/]+\/bin\/[^/]+$/);
    if (cellar) {
        const [, prefix, pkg] = cellar;
        candidates.push(path.join(prefix, 'bin', name), path.join(prefix, 'opt', pkg, 'bin', name));
    }
    for (const dir of pathEnv.split(path.delimiter))
        if (dir && path.isAbsolute(dir))
            candidates.push(path.join(dir, name));
    for (const candidate of candidates) {
        if (candidate === execPath)
            continue;
        try {
            if (!fs.lstatSync(candidate).isSymbolicLink())
                continue;
        }
        catch {
            continue;
        }
        if (realpathOrNull(candidate) === target)
            return candidate;
    }
    return execPath;
}
/** Comando com caminhos absolutos: hooks do app desktop nem sempre têm o PATH do terminal. */
function hookCommand(node = stableNodePath(), cli = path.resolve(__dirname, '..', 'index.js')) {
    return `"${node}" "${cli}" capture hook ${exports.HOOK_MARKER}`;
}
function readSettings(file) {
    if (!fs.existsSync(file))
        return {};
    const text = fs.readFileSync(file, 'utf8');
    if (!text.trim())
        return {};
    try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
            throw new Error('não é um objeto');
        return parsed;
    }
    catch (err) {
        // Nunca sobrescreve um settings que não conseguimos ler: o usuário perderia a configuração.
        throw new Error(`Não consegui ler ${file} (${err instanceof Error ? err.message : err}). Corrija o JSON e tente de novo.`);
    }
}
const isOurs = (handler) => typeof handler?.command === 'string' && handler.command.includes(exports.HOOK_MARKER);
/** Tira os nossos handlers; grupos que ficarem vazios saem, eventos vazios também. */
function stripOurs(hooks) {
    let removed = 0;
    const next = {};
    for (const [event, groups] of Object.entries(hooks ?? {})) {
        if (!Array.isArray(groups)) {
            next[event] = groups;
            continue;
        }
        const kept = groups
            .map((group) => {
            if (!Array.isArray(group?.hooks))
                return group;
            const handlers = group.hooks.filter((h) => !(isOurs(h) && ++removed));
            return handlers.length ? { ...group, hooks: handlers } : undefined;
        })
            .filter(Boolean);
        if (kept.length)
            next[event] = kept;
    }
    return { hooks: next, removed };
}
function writeSettings(file, settings) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.agentwsmmga-tmp`;
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n');
    fs.renameSync(tmp, file);
}
function installHooks(options) {
    const file = settingsFileFor(options.scope, options.dir, options.home);
    const settings = readSettings(file);
    let backup;
    if (fs.existsSync(file)) {
        backup = `${file}.agentwsmmga-bak`;
        fs.copyFileSync(file, backup);
    }
    const { hooks } = stripOurs(settings.hooks);
    const command = options.command ?? hookCommand();
    for (const { event, matcher } of exports.HOOK_EVENTS) {
        // async: roda em segundo plano e nunca segura a sessão; timeout curto por garantia.
        const group = { ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command, async: true, timeout: 10 }] };
        hooks[event] = [...(hooks[event] ?? []), group];
    }
    writeSettings(file, { ...settings, hooks });
    return { file, events: exports.HOOK_EVENTS.map(h => h.event), backup };
}
function uninstallHooks(options) {
    const file = settingsFileFor(options.scope, options.dir, options.home);
    if (!fs.existsSync(file))
        return { file, removed: 0 };
    const settings = readSettings(file);
    const { hooks, removed } = stripOurs(settings.hooks);
    if (!removed)
        return { file, removed: 0 };
    const next = { ...settings };
    if (Object.keys(hooks).length)
        next.hooks = hooks;
    else
        delete next.hooks;
    writeSettings(file, next);
    return { file, removed };
}
function hooksStatus(options) {
    const file = settingsFileFor(options.scope, options.dir, options.home);
    const location = options.scope === 'global' ? (options.home ?? os.homedir()) : path.resolve(options.dir ?? process.cwd());
    try {
        const settings = readSettings(file);
        const events = Object.entries(settings.hooks ?? {})
            .filter(([, groups]) => Array.isArray(groups) && groups.some((g) => Array.isArray(g?.hooks) && g.hooks.some(isOurs)))
            .map(([event]) => event);
        return { scope: options.scope, location, file, events, disabled: settings.disableAllHooks === true };
    }
    catch (err) {
        return { scope: options.scope, location, file, events: [], disabled: false, error: err instanceof Error ? err.message : String(err) };
    }
}
