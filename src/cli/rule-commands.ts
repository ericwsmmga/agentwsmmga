import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Pack, parsePacks } from '../personas';
import { installRule, readRule, removeRule } from '../rule';
import { parseArgs } from './args';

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

function projectDir(value: string | undefined): string {
  const dir = path.resolve(value ?? process.cwd());
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`Pasta não encontrada: ${dir}`);
  // Em ~/.claude/rules a regra valeria para todos os projetos, com os packs errados em metade deles.
  if (fs.realpathSync(dir) === fs.realpathSync(os.homedir())) throw new Error('A regra é por projeto. Entre na pasta do projeto ou use --dir.');
  return dir;
}

export function runRule(args: string[]) {
  const parsed = parseArgs(args, ['help']);
  const action = parsed.positional[0];
  if (parsed.booleans.has('help') || !action || action === 'help') return printRuleHelp();
  if (!['install', 'status', 'remove'].includes(action)) throw new Error(`Ação desconhecida: ${action}. Use install, status ou remove.`);
  const dir = projectDir(parsed.flags.dir);
  const rule = readRule(dir);

  if (action === 'status') {
    if (rule.state === 'ausente') console.log('Sem regra de uso automático neste projeto. Crie com: agentwsmmga rule install --pack software (ou games)');
    else if (rule.state === 'de-terceiros') console.log(`${rule.file} existe, mas não foi gerado pelo agentwsmmga.`);
    else console.log(`Regra ativa (${rule.packs.join(', ') || 'packs não identificados'}) · ${rule.current ? 'em dia' : 'desatualizada: rode agentwsmmga rule install'}\n${rule.file}`);
    return;
  }

  if (action === 'remove') {
    const removed = removeRule(dir);
    console.log(removed ? `Regra apagada: ${removed}` : 'Nenhuma regra do agentwsmmga para apagar neste projeto.');
    return;
  }

  const packs: Pack[] = parsed.flags.pack !== undefined ? parsePacks(parsed.flags.pack) : rule.packs;
  if (!packs.length) throw new Error('Diga o pack do projeto: --pack software, --pack games ou --pack software,games.');
  const changed = installRule(dir, packs);
  console.log(changed
    ? `✅ Regra gravada (${packs.join(', ')}): ${rule.file}\nAbra uma nova conversa do Claude Code neste projeto para ela valer.`
    : `Nada mudou: a regra já está em dia (${packs.join(', ')}).`);
}
