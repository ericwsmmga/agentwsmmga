import { spawn } from 'child_process';
import * as os from 'os';
import * as path from 'path';
import { parseArgs } from '../cli/args';
import { createApp } from './app';

export function printUiHelp() {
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

function openBrowser(url: string) {
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();
  } catch {
    // sem navegador disponível: a URL já foi impressa
  }
}

export async function runUi(args: string[]) {
  const parsed = parseArgs(args, ['no-open', 'help']);
  if (parsed.booleans.has('help')) return printUiHelp();

  const requested = parsed.flags.port === undefined ? 4545 : Number(parsed.flags.port);
  if (!Number.isInteger(requested) || requested < 0 || requested > 65535) throw new Error('--port deve ser um número entre 0 e 65535.');

  const app = createApp({
    home: os.homedir(),
    claudeHome: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
    staticDir: path.join(__dirname, '..', 'web'),
    defaultProject: path.resolve(parsed.flags.repo ?? process.cwd()),
    version: require('../../package.json').version
  });
  const port = await app.listen(requested);
  const url = `http://127.0.0.1:${port}`;
  console.log(`Painel do agentwsmmga rodando em ${url} (Ctrl+C para sair)`);
  if (!parsed.booleans.has('no-open')) openBrowser(url);
  return app;
}
