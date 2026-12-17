import * as fs from 'fs';
import * as path from 'path';
import { ALL_ENVS, ENVIRONMENTS, Environment, Scope, skillRootFor } from '../generate';
import { parseFrontmatter } from '../memory/frontmatter';
import { packOf } from '../packs';
import { LEGACY_SKILL_IDS, LEGACY_SUBAGENTS } from '../personas';

export interface InstalledAgent {
  id: string;
  kind: 'skill' | 'subagent';
  /** Pack pelo nome; vazio nos nomes antigos (sem o pack). */
  pack: string;
  description: string;
  scope: Scope;
  /** Pasta do projeto (escopo project) ou diretório do usuário (global). */
  location: string;
  envs: Environment[];
  file: string;
  /** Nome da versão anterior: some na próxima geração. */
  legacy: boolean;
  updated: string;
}

function readMeta(file: string): { name: string; description: string } | undefined {
  try {
    const parsed = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    if (!parsed) return undefined;
    const get = (k: string) => {
      const v = parsed.data[k];
      return Array.isArray(v) ? v.join(', ') : (v ?? '');
    };
    return { name: get('name'), description: get('description') };
  } catch {
    return undefined;
  }
}

const OURS = /^(agent-)?wsmmga-/;

function scanSkills(root: string, scope: Scope, location: string, env: Environment, into: Map<string, InstalledAgent>) {
  let entries: string[];
  try {
    entries = fs.readdirSync(root);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!OURS.test(entry)) continue;
    const file = path.join(root, entry, 'SKILL.md');
    const meta = readMeta(file);
    if (!meta) continue;
    const existing = into.get(file);
    if (existing) {
      if (!existing.envs.includes(env)) existing.envs.push(env);
      continue;
    }
    into.set(file, {
      id: meta.name || entry,
      kind: 'skill',
      pack: packOf(meta.name || entry) ?? '',
      description: meta.description,
      scope,
      location,
      envs: [env],
      file,
      legacy: LEGACY_SKILL_IDS.includes(entry),
      updated: fs.statSync(file).mtime.toISOString()
    });
  }
}

function scanSubagents(dir: string, scope: Scope, location: string, into: Map<string, InstalledAgent>) {
  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.endsWith('.md') || !entry.startsWith('wsmmga-')) continue;
    const file = path.join(dir, entry);
    const meta = readMeta(file);
    if (!meta) continue;
    const id = meta.name || entry.replace(/\.md$/, '');
    into.set(file, {
      id,
      kind: 'subagent',
      pack: packOf(id) ?? '',
      description: meta.description,
      scope,
      location,
      envs: ['claude-code'],
      file,
      legacy: LEGACY_SUBAGENTS.includes(id),
      updated: fs.statSync(file).mtime.toISOString()
    });
  }
}

/** Lista as skills e subagentes do agentwsmmga instalados no escopo global e nos projetos informados. */
export function scanInstalled(home: string, projects: string[]): InstalledAgent[] {
  const found = new Map<string, InstalledAgent>();
  // Compara pelo caminho real: a pasta home vista por um symlink (ex.: /var -> /private/var) não vira um projeto.
  const real = (p: string) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const realHome = real(home);
  const targets: { scope: Scope; base: string }[] = [
    { scope: 'global', base: home },
    ...[...new Set(projects.map(p => path.resolve(p)))].filter(p => real(p) !== realHome).map(base => ({ scope: 'project' as Scope, base }))
  ];
  for (const { scope, base } of targets) {
    for (const env of ALL_ENVS) scanSkills(skillRootFor(env, scope, base), scope, base, env, found);
    scanSubagents(path.join(base, '.claude', 'agents'), scope, base, found);
  }
  return [...found.values()].sort((a, b) =>
    a.scope.localeCompare(b.scope) || a.location.localeCompare(b.location) || a.id.localeCompare(b.id));
}

export function environmentLabels(): Record<Environment, string> {
  return Object.fromEntries(ALL_ENVS.map(e => [e, ENVIRONMENTS[e].label])) as Record<Environment, string>;
}
