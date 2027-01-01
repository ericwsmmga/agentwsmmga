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
exports.runRule = runRule;
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const personas_1 = require("../personas");
const rule_1 = require("../rule");
const args_1 = require("./args");
function printRuleHelp() {
    console.log(`
Uso: agentwsmmga rule <install|status|remove> [opções]

Regra curta que faz o Claude Code chamar o agente certo sozinho neste projeto, sem você digitar o comando,
e ler e registrar as decisões do projeto em .agentwsmmga/ (sempre como proposta, até você aprovar).
Fica em .claude/rules/agentwsmmga.md; o CLAUDE.md e o AGENTS.md não são alterados.

  install --pack <lista>   Cria ou atualiza a regra (software, games ou os dois). Sem --pack, mantém os packs da regra atual
  status                   Mostra se a regra existe e se está em dia
  remove                   Apaga a regra (só a gerada pelo agentwsmmga)

Opções:
  --dir <caminho>          Pasta do projeto (padrão: pasta atual)

Vale só para o Claude Code. Abra uma nova conversa para a regra entrar.
`);
}
function projectDir(value) {
    const dir = path.resolve(value ?? process.cwd());
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
        throw new Error(`Pasta não encontrada: ${dir}`);
    // Em ~/.claude/rules a regra valeria para todos os projetos, com os packs errados em metade deles.
    if (fs.realpathSync(dir) === fs.realpathSync(os.homedir()))
        throw new Error('A regra é por projeto. Entre na pasta do projeto ou use --dir.');
    return dir;
}
function runRule(args) {
    const parsed = (0, args_1.parseArgs)(args, ['help']);
    const action = parsed.positional[0];
    if (parsed.booleans.has('help') || !action || action === 'help')
        return printRuleHelp();
    if (!['install', 'status', 'remove'].includes(action))
        throw new Error(`Ação desconhecida: ${action}. Use install, status ou remove.`);
    const dir = projectDir(parsed.flags.dir);
    const rule = (0, rule_1.readRule)(dir);
    if (action === 'status') {
        if (rule.state === 'ausente')
            console.log('Sem regra de uso automático neste projeto. Crie com: agentwsmmga rule install --pack software (ou games)');
        else if (rule.state === 'de-terceiros')
            console.log(`${rule.file} existe, mas não foi gerado pelo agentwsmmga.`);
        else
            console.log(`Regra ativa (${rule.packs.join(', ') || 'packs não identificados'}) · ${rule.current ? 'em dia' : 'desatualizada: rode agentwsmmga rule install'}\n${rule.file}`);
        return;
    }
    if (action === 'remove') {
        const removed = (0, rule_1.removeRule)(dir);
        console.log(removed ? `Regra apagada: ${removed}` : 'Nenhuma regra do agentwsmmga para apagar neste projeto.');
        return;
    }
    const packs = parsed.flags.pack !== undefined ? (0, personas_1.parsePacks)(parsed.flags.pack) : rule.packs;
    if (!packs.length)
        throw new Error('Diga o pack do projeto: --pack software, --pack games ou --pack software,games.');
    const changed = (0, rule_1.installRule)(dir, packs);
    console.log(changed
        ? `✅ Regra gravada (${packs.join(', ')}): ${rule.file}\nAbra uma nova conversa do Claude Code neste projeto para ela valer.`
        : `Nada mudou: a regra já está em dia (${packs.join(', ')}).`);
}
