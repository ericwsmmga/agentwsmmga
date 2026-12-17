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
exports.REPO_CAPTURE_FILE = void 0;
exports.globalConfigFile = globalConfigFile;
exports.readGlobalCapture = readGlobalCapture;
exports.writeGlobalCapture = writeGlobalCapture;
exports.writeRepoCapture = writeRepoCapture;
exports.resolveCapture = resolveCapture;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const store_1 = require("../memory/store");
const DEFAULTS = { enabled: false, excerpts: false, retentionDays: 30 };
exports.REPO_CAPTURE_FILE = path.join('.agentwsmmga', 'capture.json');
function globalConfigFile() {
    return path.join((0, store_1.globalBaseDir)(), 'config.json');
}
function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    catch {
        return undefined;
    }
}
function readGlobalCapture() {
    const raw = readJson(globalConfigFile())?.capture ?? {};
    return {
        enabled: raw.enabled === true,
        excerpts: raw.excerpts === true,
        retentionDays: Number.isInteger(raw.retentionDays) && raw.retentionDays > 0 ? raw.retentionDays : DEFAULTS.retentionDays
    };
}
function writeGlobalCapture(patch) {
    const file = globalConfigFile();
    const current = readJson(file) ?? {};
    const next = { ...readGlobalCapture(), ...patch };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ ...current, capture: next }, null, 2) + '\n', { mode: 0o600 });
    return next;
}
/** Sobe a partir da pasta até achar um .agentwsmmga/capture.json. */
function findRepoFile(dir) {
    let current = path.resolve(dir);
    while (true) {
        const file = path.join(current, exports.REPO_CAPTURE_FILE);
        if (fs.existsSync(file))
            return file;
        const parent = path.dirname(current);
        if (parent === current)
            return undefined;
        current = parent;
    }
}
function writeRepoCapture(root, patch) {
    const file = path.join(root, exports.REPO_CAPTURE_FILE);
    const current = readJson(file) ?? {};
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ ...current, ...patch }, null, 2) + '\n');
    return file;
}
/**
 * Configuração efetiva para uma pasta. Ordem: variável de ambiente, depois o arquivo do repositório
 * (que só pode desligar a captura ou mudar os trechos), depois a config global.
 */
function resolveCapture(cwd) {
    const global = readGlobalCapture();
    let result = { ...global, reason: global.enabled ? 'config global' : 'padrão' };
    const repoFile = cwd ? findRepoFile(cwd) : undefined;
    const repo = repoFile ? readJson(repoFile) : undefined;
    if (repo && typeof repo === 'object') {
        if (repo.enabled === false)
            result = { ...result, enabled: false, reason: 'repositório' };
        if (typeof repo.excerpts === 'boolean')
            result = { ...result, excerpts: repo.excerpts };
    }
    const env = (process.env.AGENTWSMMGA_CAPTURE ?? '').trim().toLowerCase();
    if (['0', 'off', 'false', 'no'].includes(env))
        result = { ...result, enabled: false, reason: 'variável AGENTWSMMGA_CAPTURE' };
    if (['1', 'on', 'true', 'yes'].includes(env))
        result = { ...result, enabled: true, reason: 'variável AGENTWSMMGA_CAPTURE' };
    return result;
}
