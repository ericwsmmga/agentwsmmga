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
exports.printCaptureHelp = printCaptureHelp;
exports.runCapture = runCapture;
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const claude_code_1 = require("../capture/adapters/claude-code");
const config_1 = require("../capture/config");
const inbox_1 = require("../capture/inbox");
const install_1 = require("../capture/install");
const journal_1 = require("../capture/journal");
const store_1 = require("../memory/store");
const args_1 = require("./args");
function printCaptureHelp() {
    console.log(`
Uso: agentwsmmga capture <comando> [opções]

Captura de sessões: acompanha as sessões do Claude Code (hooks oficiais e logs locais),
grava só metadados num journal local (${path.join('~', '.agentwsmmga', 'capture')}) e
identifica candidatos a memória. Nada sai da máquina e nada é aprovado sozinho.

Comandos:
  status                 Mostra se a captura está ligada, os hooks e o journal
  on [--excerpts]        Liga a captura (global); --excerpts também guarda trechos filtrados
  off [--repo <dir>]     Desliga (global) ou só num repositório (.agentwsmmga/capture.json)
  excerpts on|off        Liga ou desliga os trechos de mensagens
  install                Instala os hooks no Claude Code [--scope global|project] [--dir <pasta>]
  uninstall              Remove só os hooks do agentwsmmga [--scope global|project] [--dir <pasta>]
  import                 Importa sessões dos logs do Claude Code [--days 7] [--extract]
  sessions               Lista as sessões capturadas [--days 7] [--format json]
  inbox                  Lista os candidatos a memória pendentes [--all] [--format json]
  promote <id>           Promove um candidato a memória proposed [--type --title --scope repo|global]
  discard <id>           Descarta um candidato
  prune                  Apaga sessões mais antigas que a retenção
  hook                   Uso interno: chamado pelos hooks do Claude Code (JSON no stdin)

Também dá para desligar com a variável AGENTWSMMGA_CAPTURE=0.
`);
}
function readStdin() {
    if (process.stdin.isTTY)
        return '';
    try {
        return fs.readFileSync(0, 'utf8');
    }
    catch {
        return '';
    }
}
function scopeOf(value) {
    if (value === undefined || value === 'global')
        return 'global';
    if (value === 'project')
        return 'project';
    throw new Error('--scope deve ser global ou project.');
}
async function runCapture(args) {
    const [command, ...rest] = args;
    if (command === 'hook') {
        // Nunca escreve no stdout nem sai com erro: não pode atrapalhar a sessão.
        (0, claude_code_1.runHook)(readStdin());
        return;
    }
    const parsed = (0, args_1.parseArgs)(rest, ['excerpts', 'extract', 'all', 'allow-duplicate', 'help']);
    if (!command || command === 'help' || command === '--help' || parsed.booleans.has('help'))
        return printCaptureHelp();
    const json = parsed.flags.format === 'json';
    switch (command) {
        case 'status': {
            const cwd = process.cwd();
            const settings = (0, config_1.resolveCapture)(cwd);
            const hooks = [(0, install_1.hooksStatus)({ scope: 'global' }), (0, install_1.hooksStatus)({ scope: 'project', dir: (0, store_1.resolveRepo)(cwd).root })];
            const sessions = (0, journal_1.readSessions)({ days: 7 });
            const pending = (0, inbox_1.listCandidates)('pending');
            const errors = (0, journal_1.readErrors)(5);
            if (json)
                return console.log(JSON.stringify({ settings, hooks, sessions: sessions.length, pending: pending.length, errors }, null, 2));
            console.log(`Captura: ${settings.enabled ? 'ligada' : 'desligada'} (${settings.reason}) · trechos ${settings.excerpts ? 'ligados' : 'desligados'} · retenção ${settings.retentionDays} dias`);
            console.log(`Config: ${(0, config_1.globalConfigFile)()}\nJournal: ${(0, journal_1.captureDir)()}`);
            for (const h of hooks) {
                console.log(`Hooks ${h.scope === 'global' ? 'globais' : 'do projeto'} (${h.file}): ${h.error ? `erro: ${h.error}` : h.events.length ? h.events.join(', ') : 'não instalados'}${h.disabled ? ' · disableAllHooks ligado' : ''}`);
            }
            console.log(`Sessões capturadas (7 dias): ${sessions.length} · candidatos pendentes: ${pending.length}`);
            if (errors.length) {
                console.log('Falhas recentes:');
                errors.forEach(e => console.log(`  ${e.time} [${e.stage}] ${e.message}`));
            }
            return;
        }
        case 'on': {
            const next = (0, config_1.writeGlobalCapture)({ enabled: true, ...(parsed.booleans.has('excerpts') ? { excerpts: true } : {}) });
            console.log(`Captura ligada${next.excerpts ? ', com trechos filtrados' : ' (só metadados)'}.`);
            if (!(0, install_1.hooksStatus)({ scope: 'global' }).events.length)
                console.log('Para receber os eventos na hora, instale os hooks: agentwsmmga capture install');
            return;
        }
        case 'off': {
            if (parsed.flags.repo) {
                const file = (0, config_1.writeRepoCapture)((0, store_1.resolveRepo)(parsed.flags.repo).root, { enabled: false });
                return console.log(`Captura desligada neste repositório (${file}).`);
            }
            (0, config_1.writeGlobalCapture)({ enabled: false });
            return console.log('Captura desligada. Os hooks continuam instalados, mas não gravam nada (remova com: agentwsmmga capture uninstall).');
        }
        case 'excerpts': {
            const value = parsed.positional[0];
            if (value !== 'on' && value !== 'off')
                throw new Error('Uso: agentwsmmga capture excerpts on|off');
            (0, config_1.writeGlobalCapture)({ excerpts: value === 'on' });
            return console.log(`Trechos de mensagens ${value === 'on' ? 'ligados (filtrados, até 500 caracteres)' : 'desligados'}.`);
        }
        case 'install': {
            const result = (0, install_1.installHooks)({ scope: scopeOf(parsed.flags.scope), dir: parsed.flags.dir });
            console.log(`Hooks instalados em ${result.file}: ${result.events.join(', ')}.`);
            if (result.backup)
                console.log(`Backup do arquivo anterior: ${result.backup}`);
            if (!(0, config_1.readGlobalCapture)().enabled)
                console.log('A captura está desligada: ligue com "agentwsmmga capture on".');
            console.log('Abra uma nova sessão do Claude Code para carregar os hooks.');
            return;
        }
        case 'uninstall': {
            const result = (0, install_1.uninstallHooks)({ scope: scopeOf(parsed.flags.scope), dir: parsed.flags.dir });
            return console.log(result.removed ? `${result.removed} hook(s) do agentwsmmga removido(s) de ${result.file}.` : 'Nenhum hook do agentwsmmga encontrado.');
        }
        case 'import': {
            if (!(0, config_1.resolveCapture)().enabled)
                throw new Error('A captura está desligada. Ligue com "agentwsmmga capture on".');
            const days = Number(parsed.flags.days ?? 7);
            if (!Number.isInteger(days) || days < 1 || days > 90)
                throw new Error('--days deve ser um inteiro entre 1 e 90.');
            const result = await (0, claude_code_1.importTranscripts)({
                claudeHome: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
                days,
                extract: parsed.booleans.has('extract')
            });
            if (json)
                return console.log(JSON.stringify(result, null, 2));
            return console.log(`${result.files} log(s) lidos, ${result.sessions} sessão(ões), ${result.events} evento(s) novo(s)${result.skipped ? `, ${result.skipped} ignorada(s) (captura desligada no repositório)` : ''}${result.errors ? `, ${result.errors} falha(s)` : ''}.`);
        }
        case 'sessions': {
            const sessions = (0, journal_1.readSessions)({ days: Number(parsed.flags.days ?? 7) || 7, maxEvents: 0 });
            if (json)
                return console.log(JSON.stringify(sessions.map(({ events, ...s }) => s), null, 2));
            if (!sessions.length)
                return console.log('Nenhuma sessão capturada.');
            for (const s of sessions) {
                const counts = Object.entries(s.counts).map(([k, n]) => `${k} ${n}`).join(', ');
                console.log(`- ${s.title || s.session} (${s.tool}) · ${s.project || 'sem projeto'} · ${s.last}\n    ${counts}`);
            }
            return;
        }
        case 'inbox': {
            const list = (0, inbox_1.listCandidates)(parsed.booleans.has('all') ? undefined : 'pending');
            if (json)
                return console.log(JSON.stringify(list, null, 2));
            if (!list.length)
                return console.log('Nenhum candidato pendente.');
            for (const c of list) {
                console.log(`- [${c.status}] ${c.title} (${c.type}) \`${c.id}\`\n    ${c.reason} · ${c.project || 'sem projeto'} · ${c.origin.time.slice(0, 10)}\n    > ${c.body}`);
            }
            console.log('\nTrechos de conversa: revise antes de promover. Promover cria uma memória proposed; aprovar continua sendo com você.');
            return;
        }
        case 'promote': {
            const id = parsed.positional[0];
            if (!id)
                throw new Error('Uso: agentwsmmga capture promote <id> [--type --title --scope repo|global]');
            const scope = parsed.flags.scope;
            if (scope !== undefined && scope !== 'repo' && scope !== 'global')
                throw new Error('--scope deve ser repo ou global.');
            const { memory } = (0, inbox_1.promoteCandidate)(id, {
                type: parsed.flags.type,
                title: parsed.flags.title,
                scope: scope,
                allowDuplicate: parsed.booleans.has('allow-duplicate')
            });
            return console.log(`Memória proposta: ${memory.id} (${memory.file}). Aprove com: agentwsmmga memory status ${memory.id} approved`);
        }
        case 'discard': {
            const id = parsed.positional[0];
            if (!id)
                throw new Error('Uso: agentwsmmga capture discard <id>');
            (0, inbox_1.discardCandidate)(id);
            return console.log(`Candidato ${id} descartado.`);
        }
        case 'prune': {
            const removed = (0, journal_1.pruneJournal)((0, config_1.readGlobalCapture)().retentionDays);
            return console.log(`${removed} sessão(ões) antiga(s) removida(s) do journal.`);
        }
        default:
            throw new Error(`Comando desconhecido: capture ${command}. Veja: agentwsmmga capture --help`);
    }
}
