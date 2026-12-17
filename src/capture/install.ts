import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * Instala os hooks da captura no Claude Code. Faz merge no settings preservando o que já existe,
 * guarda backup e marca as entradas como nossas para que a remoção só tire o que é do agentwsmmga.
 */

export const HOOK_MARKER = '# agentwsmmga-capture';

/** Eventos do Claude Code que a captura escuta, com o matcher de ferramenta quando faz sentido. */
export const HOOK_EVENTS: { event: string; matcher?: string }[] = [
  { event: 'SessionStart' },
  { event: 'SessionEnd' },
  { event: 'UserPromptSubmit' },
  { event: 'PreToolUse', matcher: 'Skill|Agent|Task' },
  { event: 'PostToolUse', matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash' },
  { event: 'SubagentStop' },
  { event: 'PreCompact' },
  { event: 'Stop' }
];

export type HookScope = 'global' | 'project';

/** Global: ~/.claude/settings.json. Projeto: .claude/settings.local.json (pessoal, fora do git). */
export function settingsFileFor(scope: HookScope, dir?: string, home: string = os.homedir()): string {
  return scope === 'global'
    ? path.join(home, '.claude', 'settings.json')
    : path.join(path.resolve(dir ?? process.cwd()), '.claude', 'settings.local.json');
}

function realpathOrNull(file: string): string | null {
  try {
    return fs.realpathSync(file);
  } catch {
    return null;
  }
}

/**
 * Troca um node com versão no caminho (ex.: Homebrew `/opt/homebrew/Cellar/node/26.3.1/bin/node`)
 * por um link estável que aponta para o mesmo binário (ex.: `/opt/homebrew/bin/node`).
 * Assim um `brew upgrade node` não quebra os hooks. Sem link estável, devolve o caminho original.
 */
export function stableNodePath(execPath: string = process.execPath, pathEnv: string = process.env.PATH ?? ''): string {
  const target = realpathOrNull(execPath);
  if (!target) return execPath;
  const name = path.basename(execPath);
  const candidates: string[] = [];
  const cellar = execPath.match(/^(.*)\/Cellar\/([^/]+)\/[^/]+\/bin\/[^/]+$/);
  if (cellar) {
    const [, prefix, pkg] = cellar;
    candidates.push(path.join(prefix, 'bin', name), path.join(prefix, 'opt', pkg, 'bin', name));
  }
  for (const dir of pathEnv.split(path.delimiter)) if (dir && path.isAbsolute(dir)) candidates.push(path.join(dir, name));
  for (const candidate of candidates) {
    if (candidate === execPath) continue;
    try {
      if (!fs.lstatSync(candidate).isSymbolicLink()) continue;
    } catch {
      continue;
    }
    if (realpathOrNull(candidate) === target) return candidate;
  }
  return execPath;
}

/** Comando com caminhos absolutos: hooks do app desktop nem sempre têm o PATH do terminal. */
export function hookCommand(node: string = stableNodePath(), cli: string = path.resolve(__dirname, '..', 'index.js')): string {
  return `"${node}" "${cli}" capture hook ${HOOK_MARKER}`;
}

function readSettings(file: string): any {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('não é um objeto');
    return parsed;
  } catch (err) {
    // Nunca sobrescreve um settings que não conseguimos ler: o usuário perderia a configuração.
    throw new Error(`Não consegui ler ${file} (${err instanceof Error ? err.message : err}). Corrija o JSON e tente de novo.`);
  }
}

const isOurs = (handler: any) => typeof handler?.command === 'string' && handler.command.includes(HOOK_MARKER);

/** Tira os nossos handlers; grupos que ficarem vazios saem, eventos vazios também. */
function stripOurs(hooks: any): { hooks: any; removed: number } {
  let removed = 0;
  const next: any = {};
  for (const [event, groups] of Object.entries(hooks ?? {})) {
    if (!Array.isArray(groups)) {
      next[event] = groups;
      continue;
    }
    const kept = groups
      .map((group: any) => {
        if (!Array.isArray(group?.hooks)) return group;
        const handlers = group.hooks.filter((h: any) => !(isOurs(h) && ++removed));
        return handlers.length ? { ...group, hooks: handlers } : undefined;
      })
      .filter(Boolean);
    if (kept.length) next[event] = kept;
  }
  return { hooks: next, removed };
}

function writeSettings(file: string, settings: any) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.agentwsmmga-tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

export interface HookOptions {
  scope: HookScope;
  dir?: string;
  home?: string;
  command?: string;
}

export function installHooks(options: HookOptions): { file: string; events: string[]; backup?: string } {
  const file = settingsFileFor(options.scope, options.dir, options.home);
  const settings = readSettings(file);
  let backup: string | undefined;
  if (fs.existsSync(file)) {
    backup = `${file}.agentwsmmga-bak`;
    fs.copyFileSync(file, backup);
  }
  const { hooks } = stripOurs(settings.hooks);
  const command = options.command ?? hookCommand();
  for (const { event, matcher } of HOOK_EVENTS) {
    // async: roda em segundo plano e nunca segura a sessão; timeout curto por garantia.
    const group = { ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command, async: true, timeout: 10 }] };
    hooks[event] = [...(hooks[event] ?? []), group];
  }
  writeSettings(file, { ...settings, hooks });
  return { file, events: HOOK_EVENTS.map(h => h.event), backup };
}

export function uninstallHooks(options: HookOptions): { file: string; removed: number } {
  const file = settingsFileFor(options.scope, options.dir, options.home);
  if (!fs.existsSync(file)) return { file, removed: 0 };
  const settings = readSettings(file);
  const { hooks, removed } = stripOurs(settings.hooks);
  if (!removed) return { file, removed: 0 };
  const next = { ...settings };
  if (Object.keys(hooks).length) next.hooks = hooks;
  else delete next.hooks;
  writeSettings(file, next);
  return { file, removed };
}

export interface HookStatus {
  scope: HookScope;
  location: string;
  file: string;
  /** Eventos com o nosso hook instalado. */
  events: string[];
  /** Hooks desligados no próprio settings (disableAllHooks). */
  disabled: boolean;
  error?: string;
}

export function hooksStatus(options: { scope: HookScope; dir?: string; home?: string }): HookStatus {
  const file = settingsFileFor(options.scope, options.dir, options.home);
  const location = options.scope === 'global' ? (options.home ?? os.homedir()) : path.resolve(options.dir ?? process.cwd());
  try {
    const settings = readSettings(file);
    const events = Object.entries(settings.hooks ?? {})
      .filter(([, groups]) => Array.isArray(groups) && groups.some((g: any) => Array.isArray(g?.hooks) && g.hooks.some(isOurs)))
      .map(([event]) => event);
    return { scope: options.scope, location, file, events, disabled: settings.disableAllHooks === true };
  } catch (err) {
    return { scope: options.scope, location, file, events: [], disabled: false, error: err instanceof Error ? err.message : String(err) };
  }
}
