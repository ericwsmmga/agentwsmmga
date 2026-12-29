import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { removeRule } from './rule';
import {
  Autonomy, LEGACY_SKILL_IDS, LEGACY_SUBAGENTS, Pack, Persona, REFERENCE_MARKER, SUBAGENTS, Subagent,
  buildAgents, packOf, renderReference, renderSkill, renderSubagent
} from './personas';

export type Environment = 'antigravity' | 'codex' | 'claude-code' | 'gemini';
export type Scope = 'project' | 'global';

export interface EnvironmentInfo {
  label: string;
  projectDir: string[];
  globalDir: string[];
  usage: string;
}

export const ENVIRONMENTS: Record<Environment, EnvironmentInfo> = {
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

export const ALL_ENVS = Object.keys(ENVIRONMENTS) as Environment[];

export function isEnvironment(value: string): value is Environment {
  return (ALL_ENVS as string[]).includes(value);
}

/** Pasta-base da instalação: o diretório do usuário no escopo global, ou a pasta do projeto. */
export function baseDirFor(scope: Scope, dir?: string, home: string = os.homedir()): string {
  return scope === 'global' ? home : path.resolve(dir ?? process.cwd());
}

export function skillRootFor(env: Environment, scope: Scope, baseDir: string): string {
  const info = ENVIRONMENTS[env];
  return path.join(baseDir, ...(scope === 'global' ? info.globalDir : info.projectDir));
}

export interface GenerateOptions {
  envs: Environment[];
  scope: Scope;
  packs: Pack[];
  name: string;
  tone: string;
  /** Pasta do projeto (escopo project). */
  dir?: string;
  /** Diretório do usuário (escopo global). Padrão: os.homedir(). */
  home?: string;
  /** Reinstalação limpa: remove tudo do agentwsmmga no destino antes de gerar. */
  clean?: boolean;
  /** Modo de trabalho das personas. Padrão: autônomo. */
  autonomy?: Autonomy;
}

export interface GenerateResult {
  agents: Persona[];
  /** Pasta de skills → ambientes que a usam (Codex e Antigravity podem compartilhar). */
  skillRoots: Map<string, Environment[]>;
  subagentsDir?: string;
  /** Subagentes gerados (só no Claude Code). */
  subagents: string[];
  /** Skills e subagentes removidos antes de gerar (nomes antigos, ou tudo na reinstalação limpa). */
  removed: string[];
}

const REFERENCES = 'references';

function isOurReference(file: string): boolean {
  try {
    return fs.lstatSync(file).isFile() && fs.readFileSync(file, 'utf8').startsWith(REFERENCE_MARKER);
  } catch {
    return false;
  }
}

/** Referências geradas pelo agentwsmmga numa pasta de skill (as do usuário, sem o marcador, ficam de fora). */
export function referenceFiles(skillDir: string): string[] {
  const dir = path.join(skillDir, REFERENCES);
  return listDir(dir).filter(e => e.endsWith('.md')).map(e => path.join(dir, e)).filter(isOurReference);
}

/** Grava as referências da persona e tira as geradas que não existem mais. Nunca toca em arquivo sem o marcador. */
function writeReferences(skillDir: string, agent: Persona) {
  const dir = path.join(skillDir, REFERENCES);
  const wanted = new Map((agent.references ?? []).map(ref => [path.join(dir, `${ref.name}.md`), renderReference(ref)]));
  for (const file of referenceFiles(skillDir)) if (!wanted.has(file)) fs.rmSync(file);
  if (wanted.size) fs.mkdirSync(dir, { recursive: true });
  for (const [file, content] of wanted) {
    if (fs.existsSync(file) && !isOurReference(file)) continue;
    fs.writeFileSync(file, content, 'utf8');
  }
  if (fs.existsSync(dir) && listDir(dir).length === 0) fs.rmdirSync(dir);
}

/** Só apaga uma pasta de skill se tudo nela foi gerado pelo agentwsmmga: o SKILL.md com o nome esperado e as referências com o marcador. */
function removeOurSkill(root: string, id: string, removed: string[]) {
  const dir = path.join(root, id);
  const file = path.join(dir, 'SKILL.md');
  try {
    const entries = fs.readdirSync(dir);
    if (!entries.includes('SKILL.md') || entries.some(e => e !== 'SKILL.md' && e !== REFERENCES)) return;
    if (entries.includes(REFERENCES) && listDir(path.join(dir, REFERENCES)).length !== referenceFiles(dir).length) return;
    if (!fs.readFileSync(file, 'utf8').startsWith(`---\nname: ${id}\n`)) return;
    fs.rmSync(dir, { recursive: true });
    removed.push(dir);
  } catch {
    // não existe ou não é nossa: deixa como está
  }
}

function removeOurSubagent(dir: string, name: string, removed: string[]) {
  const file = path.join(dir, `${name}.md`);
  try {
    if (!fs.readFileSync(file, 'utf8').startsWith(`---\nname: ${name}\n`)) return;
    fs.rmSync(file);
    removed.push(file);
  } catch {
    // não existe
  }
}

function listDir(dir: string): string[] {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

const OUR_SKILL = /^(agent-)?wsmmga-/;

export interface UninstallOptions {
  scope: Scope;
  dir?: string;
  home?: string;
  /** Só os nomes da versão anterior (sem o pack). */
  legacyOnly?: boolean;
  /** Mantém a regra de uso automático do projeto (na reinstalação limpa as skills voltam logo em seguida). */
  keepRule?: boolean;
}

/**
 * Remove as skills e subagentes do agentwsmmga de um destino (global ou um projeto), em TODAS as pastas
 * de ambiente, mesmo as que não estão sendo geradas agora. Só apaga o que tem a cara de gerado pelo
 * agentwsmmga: pastas com arquivos do usuário (além do SKILL.md e das referências geradas), ou com outro name no frontmatter, ficam onde estão.
 */
export function uninstall(options: UninstallOptions): string[] {
  const baseDir = baseDirFor(options.scope, options.dir, options.home);
  const removed: string[] = [];
  const roots = [...new Set(ALL_ENVS.map(env => skillRootFor(env, options.scope, baseDir)))];
  for (const root of roots) {
    const ids = options.legacyOnly ? LEGACY_SKILL_IDS : listDir(root).filter(e => OUR_SKILL.test(e));
    ids.forEach(id => removeOurSkill(root, id, removed));
  }
  const agentsDir = path.join(baseDir, '.claude', 'agents');
  const subs = options.legacyOnly
    ? LEGACY_SUBAGENTS
    : listDir(agentsDir).filter(e => e.startsWith('wsmmga-') && e.endsWith('.md')).map(e => e.replace(/\.md$/, ''));
  subs.forEach(name => removeOurSubagent(agentsDir, name, removed));
  // Sem as skills do projeto a regra perde o sentido; ela só existe no escopo de projeto.
  if (options.scope === 'project' && !options.legacyOnly && !options.keepRule) {
    const rule = removeRule(baseDir);
    if (rule) removed.push(rule);
  }
  return removed;
}

/** Subagentes dos packs escolhidos. */
export function subagentsFor(packs: Pack[]): Subagent[] {
  return SUBAGENTS.filter(sub => { const pack = packOf(sub.name); return !!pack && packs.includes(pack); });
}

/** Gera as skills (e os subagentes do Claude Code de cada pack) e remove os nomes da versão anterior. */
export function generate(options: GenerateOptions): GenerateResult {
  const { envs, scope, packs } = options;
  if (!envs.length) throw new Error('Selecione pelo menos um ambiente.');
  if (!packs.length) throw new Error('Selecione pelo menos um pack.');

  const baseDir = baseDirFor(scope, options.dir, options.home);
  const agents = buildAgents(options.name || 'Usuário', options.tone || 'direto', packs, options.autonomy ?? 'autonoma');
  // Nomes antigos saem de todas as pastas de ambiente do destino, não só das que estão sendo geradas.
  const removed = uninstall({ scope, dir: options.dir, home: options.home, legacyOnly: !options.clean, keepRule: true });

  const skillRoots = new Map<string, Environment[]>();
  for (const env of envs) {
    const root = skillRootFor(env, scope, baseDir);
    skillRoots.set(root, [...(skillRoots.get(root) ?? []), env]);
  }

  for (const root of skillRoots.keys()) {
    for (const agent of agents) {
      const targetDir = path.join(root, agent.id);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'SKILL.md'), renderSkill(agent), 'utf8');
      writeReferences(targetDir, agent);
    }
  }

  // Subagentes nativos só existem no Claude Code; cada pack gera os seus (wsmmga-<pack>-...).
  let subagentsDir: string | undefined;
  const subagents = subagentsFor(packs);
  if (envs.includes('claude-code') && subagents.length) {
    subagentsDir = path.join(baseDir, '.claude', 'agents');
    fs.mkdirSync(subagentsDir, { recursive: true });
    for (const sub of subagents) {
      fs.writeFileSync(path.join(subagentsDir, `${sub.name}.md`), renderSubagent(sub), 'utf8');
    }
  }

  return { agents, skillRoots, subagentsDir, subagents: subagents.map(sub => sub.name), removed };
}
