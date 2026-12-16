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
exports.printUiHelp = printUiHelp;
exports.runUi = runUi;
const child_process_1 = require("child_process");
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const args_1 = require("../cli/args");
const app_1 = require("./app");
function printUiHelp() {
    console.log(`
Uso: agentwsmmga ui [opções]

Abre o painel local (React) para ver os agentes instalados, a atividade recente
no Claude Code, as memórias de cada projeto e para gerar ou reinstalar packs.
O servidor escuta só em 127.0.0.1 e nada sai da sua máquina.

Opções:
  --port <n>     Porta (padrão: 4545; 0 escolhe uma livre)
  --repo <dir>   Projeto aberto por padrão (padrão: pasta atual)
  --no-open      Não abre o navegador
`);
}
function openBrowser(url) {
    const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
    const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
    try {
        (0, child_process_1.spawn)(command, args, { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();
    }
    catch {
        // sem navegador disponível: a URL já foi impressa
    }
}
async function runUi(args) {
    const parsed = (0, args_1.parseArgs)(args, ['no-open', 'help']);
    if (parsed.booleans.has('help'))
        return printUiHelp();
    const requested = parsed.flags.port === undefined ? 4545 : Number(parsed.flags.port);
    if (!Number.isInteger(requested) || requested < 0 || requested > 65535)
        throw new Error('--port deve ser um número entre 0 e 65535.');
    const app = (0, app_1.createApp)({
        home: os.homedir(),
        claudeHome: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
        staticDir: path.join(__dirname, '..', 'web'),
        defaultProject: path.resolve(parsed.flags.repo ?? process.cwd()),
        version: require('../../package.json').version
    });
    const port = await app.listen(requested);
    const url = `http://127.0.0.1:${port}`;
    console.log(`Painel do agentwsmmga rodando em ${url} (Ctrl+C para sair)`);
    if (!parsed.booleans.has('no-open'))
        openBrowser(url);
    return app;
}
