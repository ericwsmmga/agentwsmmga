import * as fs from 'fs';
import * as path from 'path';
import { Environment, Scope, baseDirFor, generate, referenceFiles, skillRootFor } from '../generate';
import { globalBaseDir } from '../memory/store';
import { Pack, toPack } from '../packs';
import { Autonomy, autonomyFromLabel } from '../personas';
import { installRule, readRule } from '../rule';
import { scanInstalled } from '../server/scan';

/** Uma instalação de um pack num destino: mesmo escopo, mesma pasta, mesmo pack. */
export interface Installation {
  scope: Scope;
  /** Diretório do usuário (global) ou pasta do projeto. */
  location: string;
  pack: Pack;
  envs: Environment[];
  /** Lidos do "Contexto do Usuário" das skills instaladas; vazios se não deu para ler. */
  name?: string;
  tone?: string;
  /** Modo lido das skills; undefined nas geradas antes dos modos (o update usa o padrão, autônomo). */
  autonomy?: Autonomy;
}

export interface UpdateReport {
  /** Pasta do backup; null quando nada mudou (o backup é descartado). */
  backup: string | null;
  installations: Installation[];
  /** Instalações puladas por falta de nome ou tom. */
  skipped: Installation[];
  changed: string[];
  created: string[];
  removed: string[];
  unchanged: number;
}

export const KEEP_BACKUPS = 5;

/** Lê nome e tom da seção "Contexto do Usuário" de uma skill gerada. */
export function readUserContext(content: string): { name?: string; tone?: string; autonomy?: Autonomy } {
  const name = /^- Nome: (.+)$/m.exec(content)?.[1].trim();
  const tone = /^- Tom de voz: (.+)$/m.exec(content)?.[1].trim();
  const autonomy = autonomyFromLabel(/^- Modo: (.+)$/m.exec(content)?.[1]);
  return { name: name || undefined, tone: tone || undefined, ...(autonomy ? { autonomy } : {}) };
}

function mostCommon(values: (string | undefined)[]): string | undefined {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | undefined;
  for (const [v, n] of counts) if (best === undefined || n > counts.get(best)!) best = v;
  return best;
}

function read(file: string): string | undefined {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * Agrupa as skills instaladas (sem os nomes antigos) por escopo, pasta e pack. Cada grupo guarda o nome e o
 * tom que já estão nas skills dele, para gerar de novo sem misturar o nome de um pack no outro.
 */
export function findInstallations(home: string, projects: string[]): Installation[] {
  const groups = new Map<string, Installation & { contexts: { name?: string; tone?: string; autonomy?: Autonomy }[] }>();
  for (const agent of scanInstalled(home, projects)) {
    const pack = agent.kind === 'skill' && !agent.legacy ? toPack(agent.pack) : undefined;
    if (!pack) continue;
    const key = `${agent.scope}\0${agent.location}\0${pack}`;
    const group = groups.get(key) ?? { scope: agent.scope, location: agent.location, pack, envs: [], contexts: [] };
    for (const env of agent.envs) if (!group.envs.includes(env)) group.envs.push(env);
    group.contexts.push(readUserContext(read(agent.file) ?? ''));
    groups.set(key, group);
  }
  return [...groups.values()].map(({ contexts, ...g }) => ({
    ...g,
    envs: [...g.envs].sort(),
    name: mostCommon(contexts.map(c => c.name)),
    tone: mostCommon(contexts.map(c => c.tone)),
    autonomy: mostCommon(contexts.map(c => c.autonomy)) as Autonomy | undefined
  }));
}

/**
 * Ambientes de uma instalação agrupados pela pasta de skills: os que dividem a mesma pasta saem juntos
 * ("antigravity/codex" no projeto, onde os dois usam .agents/skills), porque não dá para saber qual deles foi escolhido.
 */
export function envGroups(i: Installation, home: string): string[] {
  const base = baseDirFor(i.scope, i.location, home);
  const byRoot = new Map<string, Environment[]>();
  for (const env of i.envs) {
    const root = skillRootFor(env, i.scope, base);
    byRoot.set(root, [...(byRoot.get(root) ?? []), env]);
  }
  return [...byRoot.values()].map(envs => envs.sort().join('/'));
}

/** Instalações de projeto que existem nos projetos conhecidos mas ficaram fora da lista do update. */
export function leftOutProjects(home: string, included: string[], known: string[]): Installation[] {
  const real = (p: string) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const inside = new Set(included.map(real));
  const others = [...new Set(known.map(real))].filter(p => !inside.has(p) && p !== real(home));
  return findInstallations(home, others).filter(i => i.scope === 'project');
}

/** Todos os arquivos do agentwsmmga (skills, referências e subagentes, nomes antigos inclusive) nas pastas informadas. */
function ourFiles(home: string, installs: Installation[]): string[] {
  const projects = installs.filter(i => i.scope === 'project').map(i => i.location);
  const locations = new Set(installs.map(i => `${i.scope}\0${i.location}`));
  return scanInstalled(home, projects)
    .filter(a => locations.has(`${a.scope}\0${a.location}`))
    .flatMap(a => a.kind === 'skill' ? [a.file, ...referenceFiles(path.dirname(a.file))] : [a.file]);
}

export function backupsRoot(): string {
  return path.join(globalBaseDir(), 'backups');
}

interface Manifest {
  createdAt: string;
  /** Arquivos copiados para o backup (caminho original). */
  files: string[];
  /** Arquivos que o update criou e que não existiam antes: o rollback apaga. */
  written: string[];
}

function backupCopy(dir: string, file: string): string {
  return path.join(dir, 'files', file.replace(/^[A-Za-z]:/, ''));
}

/** Copia os arquivos para ~/.agentwsmmga/backups/<data-hora>/. A limpeza dos antigos fica com pruneBackups. */
export function createBackup(files: string[], root = backupsRoot(), now = new Date()): string {
  const base = path.join(root, now.toISOString().replace(/[:.]/g, '-'));
  let dir = base;
  for (let i = 2; fs.existsSync(dir); i++) dir = `${base}-${i}`;
  for (const file of files) {
    const target = backupCopy(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
  }
  const manifest: Manifest = { createdAt: now.toISOString(), files, written: [] };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return dir;
}

export function listBackups(root = backupsRoot()): string[] {
  try {
    return fs.readdirSync(root)
      .filter(e => fs.existsSync(path.join(root, e, 'manifest.json')))
      .sort()
      .map(e => path.join(root, e));
  } catch {
    return [];
  }
}

export function pruneBackups(root = backupsRoot(), keep = KEEP_BACKUPS) {
  const all = listBackups(root);
  for (const dir of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(dir, { recursive: true, force: true });
}

function readManifest(dir: string): Manifest {
  return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
}

/** Gera as skills de novo, um grupo por vez, com o nome e o tom de cada grupo; faz backup antes. */
export function updateSkills(home: string, installs: Installation[], backupRoot = backupsRoot(), ruleDirs: string[] = []): UpdateReport {
  const ready = installs.filter(i => i.name && i.tone);
  const skipped = installs.filter(i => !(i.name && i.tone));

  // A regra de uso automático acompanha a versão, mas só onde o usuário já a criou.
  const rules = [...new Set(ruleDirs)].map(dir => ({ dir, ...readRule(dir) })).filter(r => r.state === 'nossa' && r.packs.length > 0);
  const ruleFiles = rules.map(r => r.file);

  const beforeFiles = [...ourFiles(home, ready), ...ruleFiles];
  const before = new Map(beforeFiles.map(f => [f, read(f)]));
  const backup = createBackup(beforeFiles, backupRoot);

  for (const i of ready) {
    generate({
      envs: i.envs,
      scope: i.scope,
      packs: [i.pack],
      name: i.name!,
      tone: i.tone!,
      autonomy: i.autonomy,
      dir: i.scope === 'project' ? i.location : undefined,
      home
    });
  }

  for (const r of rules) installRule(r.dir, r.packs);

  const afterFiles = [...ourFiles(home, ready), ...ruleFiles];
  const created = afterFiles.filter(f => !before.has(f));
  const removed = beforeFiles.filter(f => !fs.existsSync(f));
  const changed = afterFiles.filter(f => before.has(f) && before.get(f) !== read(f));
  const unchanged = afterFiles.length - created.length - changed.length;

  // Backup de um update que não mudou nada só empurraria os úteis para fora da fila dos 5.
  if (!changed.length && !created.length && !removed.length) {
    fs.rmSync(backup, { recursive: true, force: true });
    return { backup: null, installations: ready, skipped, changed, created, removed, unchanged };
  }
  const manifest = readManifest(backup);
  manifest.written = created;
  fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify(manifest, null, 2));
  pruneBackups(backupRoot);

  return { backup, installations: ready, skipped, changed, created, removed, unchanged };
}

export interface RollbackResult {
  backup: string;
  restored: string[];
  removed: string[];
}

/** Volta as skills e os subagentes ao último backup: restaura o que havia e apaga o que o update criou. */
export function rollback(root = backupsRoot()): RollbackResult | undefined {
  const dir = listBackups(root).pop();
  if (!dir) return undefined;
  const manifest = readManifest(dir);
  const keep = new Set(manifest.files);
  const removed: string[] = [];
  for (const file of manifest.written) {
    if (keep.has(file) || !fs.existsSync(file)) continue;
    fs.rmSync(file);
    removed.push(file);
    // Pasta de skill (e a de referências) que ficou vazia sai junto; a de subagentes fica.
    const parent = path.dirname(file);
    const empty = (dir: string) => fs.existsSync(dir) && fs.readdirSync(dir).length === 0;
    if (path.basename(parent) === 'references') {
      if (empty(parent)) fs.rmdirSync(parent);
      if (empty(path.dirname(parent))) fs.rmdirSync(path.dirname(parent));
    } else if (path.basename(file) === 'SKILL.md' && empty(parent)) {
      fs.rmdirSync(parent);
    }
  }
  const restored: string[] = [];
  for (const file of manifest.files) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(backupCopy(dir, file), file);
    restored.push(file);
  }
  return { backup: dir, restored, removed };
}

/** Compara versões x.y.z (aceita o "v" na frente). */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const [pa, pb] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** Trechos do CHANGELOG das versões mais novas que a atual, na ordem do arquivo. */
export function changelogSince(changelog: string, current: string): string {
  const heading = /^#{1,2} \[?(\d+\.\d+\.\d+)\]?/;
  const out: string[] = [];
  let keep = false;
  for (const line of changelog.split('\n')) {
    const m = heading.exec(line);
    if (m) keep = compareVersions(m[1], current) > 0;
    if (keep) out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
