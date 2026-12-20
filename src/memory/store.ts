import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { parseFrontmatter, serializeFrontmatter } from './frontmatter';
import { Pack, toPack } from '../packs';
import {
  MEMORY_TYPES, Memory, MemoryScope, MemoryStatus, MemoryType, REPO_ONLY_TYPES, TYPE_LABELS,
  defaultPackFor, isMemoryStatus, isMemoryType, normalizeAgent, typePrefix
} from './types';

export const MEMORY_DIR = path.join('.agentwsmmga', 'memory');
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,120}$/;

export interface RepoInfo {
  /** Raiz do repositório (pasta com .git) ou a própria pasta, se não for um repositório git. */
  root: string;
  name: string;
  isGit: boolean;
}

/** Diretório global do usuário. AGENTWSMMGA_HOME permite sobrescrever (testes, ambientes isolados). */
export function globalBaseDir(): string {
  return process.env.AGENTWSMMGA_HOME || path.join(os.homedir(), '.agentwsmmga');
}

export function globalMemoryDir(): string {
  return path.join(globalBaseDir(), 'memory');
}

export function repoMemoryDir(repo: RepoInfo): string {
  return path.join(repo.root, MEMORY_DIR);
}

function remoteName(gitDir: string): string | undefined {
  try {
    const config = fs.readFileSync(path.join(gitDir, 'config'), 'utf8');
    const url = /\[remote "origin"\][^[]*?url\s*=\s*(\S+)/.exec(config)?.[1];
    const repo = url && /[:/]([^/:]+\/[^/]+?)(?:\.git)?$/.exec(url)?.[1];
    return repo || undefined;
  } catch {
    return undefined;
  }
}

/** Localiza a raiz do repositório subindo a partir de `start`, sem executar git. */
export function resolveRepo(start: string = process.cwd()): RepoInfo {
  const initial = path.resolve(start);
  let dir = initial;
  while (true) {
    const gitPath = path.join(dir, '.git');
    if (fs.existsSync(gitPath)) {
      const isDir = fs.statSync(gitPath).isDirectory();
      return { root: dir, name: (isDir && remoteName(gitPath)) || path.basename(dir), isGit: true };
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return { root: initial, name: path.basename(initial), isGit: false };
}

function asList(value: string | string[] | undefined): string[] {
  if (value === undefined || value === '') return [];
  return Array.isArray(value) ? value : value.split(',').map(v => v.trim()).filter(Boolean);
}

function asString(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value.join(', ') : (value ?? '');
}

export function parseMemoryFile(file: string, scope: MemoryScope): Memory {
  const parsed = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  if (!parsed) throw new Error('frontmatter ausente');
  const { data, body } = parsed;
  const id = asString(data.id) || path.basename(file, '.md');
  const type = asString(data.type);
  const status = asString(data.status) || 'proposed';
  if (!ID_PATTERN.test(id)) throw new Error(`id inválido "${id}"`);
  if (!isMemoryType(type)) throw new Error(`type inválido "${type}"`);
  if (!isMemoryStatus(status)) throw new Error(`status inválido "${status}"`);
  const rawPack = asString(data.pack);
  const pack = rawPack ? toPack(rawPack) : '';
  if (pack === undefined) throw new Error(`pack inválido "${rawPack}"`);

  return {
    id,
    type,
    status,
    title: asString(data.title) || id,
    tags: asList(data.tags).map(t => t.toLowerCase()),
    pack,
    agents: asList(data.agents).map(normalizeAgent),
    source: asString(data.source),
    origin: asString(data.origin),
    created: asString(data.created),
    updated: asString(data.updated) || asString(data.created),
    supersedes: asList(data.supersedes),
    supersededBy: asString(data.superseded_by),
    body,
    scope,
    file
  };
}

export interface LoadResult {
  memories: Memory[];
  warnings: string[];
}

function loadDir(dir: string, scope: MemoryScope, result: LoadResult) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir).sort()) {
    if (!entry.endsWith('.md')) continue;
    const file = path.join(dir, entry);
    try {
      result.memories.push(parseMemoryFile(file, scope));
    } catch (err) {
      result.warnings.push(`Memória ignorada (${file}): ${err instanceof Error ? err.message : err}`);
    }
  }
}

/**
 * Carrega as memórias do repositório e as globais e calcula o status efetivo:
 * uma memória citada em `supersedes` por outra memória aprovada passa a valer como "superseded",
 * mesmo que o próprio arquivo ainda diga outra coisa.
 */
export function loadMemories(repo: RepoInfo, options: { includeGlobal?: boolean; includeRepo?: boolean } = {}): LoadResult {
  const result: LoadResult = { memories: [], warnings: [] };
  if (options.includeRepo !== false) loadDir(repoMemoryDir(repo), 'repo', result);
  if (options.includeGlobal !== false) loadDir(globalMemoryDir(), 'global', result);

  const byId = new Map(result.memories.map(m => [m.id, m]));
  for (const memory of result.memories) {
    if (memory.status !== 'approved') continue;
    for (const oldId of memory.supersedes) {
      const old = byId.get(oldId);
      if (old && old.status !== 'superseded') {
        old.status = 'superseded';
        old.supersededBy = old.supersededBy || memory.id;
      }
    }
  }
  return result;
}

export function findMemory(repo: RepoInfo, id: string): Memory | undefined {
  if (!ID_PATTERN.test(id)) throw new Error(`id inválido: ${id}`);
  return loadMemories(repo).memories.find(m => m.id === id);
}

export function slugify(text: string): string {
  return text
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 40).replace(/-+$/g, '') || 'memoria';
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function writeMemory(memory: Memory) {
  const data = {
    id: memory.id,
    type: memory.type,
    status: memory.status,
    title: memory.title,
    tags: memory.tags,
    pack: memory.pack,
    agents: memory.agents,
    source: memory.source,
    created: memory.created,
    updated: memory.updated,
    supersedes: memory.supersedes,
    superseded_by: memory.supersededBy,
    // Só grava quando existe, para não mexer nos arquivos antigos.
    ...(memory.origin ? { origin: memory.origin } : {})
  };
  fs.mkdirSync(path.dirname(memory.file), { recursive: true });
  fs.writeFileSync(memory.file, serializeFrontmatter(data, memory.body), 'utf8');
}

export interface NewMemory {
  type: MemoryType;
  title: string;
  body: string;
  status?: MemoryStatus;
  tags?: string[];
  /** Pack da memória. Padrão: games para game-design e tuning; vazio (compartilhada) para os demais. */
  pack?: Pack | '';
  agents?: string[];
  source?: string;
  supersedes?: string[];
  scope?: MemoryScope;
  /** Origem estruturada (captura de sessões). */
  origin?: string;
  /** Grava mesmo se já existir memória ativa com o mesmo conteúdo. */
  allowDuplicate?: boolean;
}

function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Impressão digital do conteúdo: mesmo título e corpo (ignorando acentos, caixa e pontuação) dão o mesmo valor. */
export function memoryFingerprint(title: string, body: string): string {
  return crypto.createHash('sha1').update(normalizeText(title) + '\n' + normalizeText(body)).digest('hex').slice(0, 16);
}

const ACTIVE_STATUSES: MemoryStatus[] = ['approved', 'proposed'];

function wordSet(text: string): Set<string> {
  return new Set(normalizeText(text).split(' ').filter(w => w.length > 2));
}

/** Memórias ativas parecidas (Jaccard das palavras do título + corpo), da mais parecida para a menos. */
export function findSimilar(memories: Memory[], title: string, body: string, threshold = 0.6): { memory: Memory; score: number }[] {
  const target = wordSet(`${title} ${body}`);
  if (!target.size) return [];
  return memories
    .filter(m => ACTIVE_STATUSES.includes(m.status))
    .map(memory => {
      const other = wordSet(`${memory.title} ${memory.body}`);
      const common = [...target].filter(w => other.has(w)).length;
      return { memory, score: common / (target.size + other.size - common || 1) };
    })
    .filter(r => r.score >= threshold)
    .sort((a, b) => b.score - a.score);
}

export class DuplicateMemoryError extends Error {
  constructor(public existing: Memory) {
    super(`Já existe uma memória ativa com o mesmo conteúdo: ${existing.id} (${existing.status}). Use --allow-duplicate para gravar mesmo assim.`);
  }
}

export function addMemory(repo: RepoInfo, input: NewMemory): Memory {
  if (!input.title.trim()) throw new Error('Informe um título (--title).');
  if (!input.body.trim()) throw new Error('Informe o conteúdo da memória (--body ou --body-file).');
  if (REPO_ONLY_TYPES.includes(input.type) && input.scope === 'global') {
    throw new Error(`O tipo ${input.type} (${TYPE_LABELS[input.type]}) é específico do repositório e não pode ser global.`);
  }

  const scope = input.scope ?? 'repo';
  const dir = scope === 'global' ? globalMemoryDir() : repoMemoryDir(repo);
  const date = today();
  const id = `${typePrefix(input.type)}-${date.replace(/-/g, '')}-${slugify(input.title)}-${crypto.randomBytes(2).toString('hex')}`;
  const status = input.status ?? 'proposed';

  const supersedes = input.supersedes ?? [];
  const existing = loadMemories(repo).memories;
  if (!input.allowDuplicate) {
    const fingerprint = memoryFingerprint(input.title, input.body);
    const twin = existing.find(m => ACTIVE_STATUSES.includes(m.status) && memoryFingerprint(m.title, m.body) === fingerprint);
    if (twin) throw new DuplicateMemoryError(twin);
  }
  for (const oldId of supersedes) {
    if (!existing.some(m => m.id === oldId)) throw new Error(`Memória a substituir não encontrada: ${oldId}`);
  }

  const memory: Memory = {
    id,
    type: input.type,
    status,
    title: input.title.trim(),
    tags: (input.tags ?? []).map(t => t.toLowerCase()),
    pack: input.pack ?? defaultPackFor(input.type),
    agents: (input.agents ?? []).map(normalizeAgent),
    source: input.source?.trim() ?? '',
    origin: input.origin?.trim() ?? '',
    created: date,
    updated: date,
    supersedes,
    supersededBy: '',
    body: input.body.trim(),
    scope,
    file: path.join(dir, `${id}.md`)
  };
  writeMemory(memory);

  // Só uma memória aprovada substitui de fato a anterior; uma proposta apenas a referencia.
  if (status === 'approved') {
    for (const old of existing.filter(m => supersedes.includes(m.id))) {
      writeMemory({ ...old, status: 'superseded', supersededBy: id, updated: date });
    }
  }
  if (scope === 'repo') writeIndex(repo);
  return memory;
}

export function setMemoryStatus(repo: RepoInfo, id: string, status: MemoryStatus, supersededBy?: string): Memory {
  const all = loadMemories(repo).memories;
  const memory = all.find(m => m.id === id);
  if (!memory) throw new Error(`Memória não encontrada: ${id}`);
  if (supersededBy && !all.some(m => m.id === supersededBy)) {
    throw new Error(`Memória substituta não encontrada: ${supersededBy}`);
  }
  // Relê o arquivo para gravar o status declarado, não o status efetivo calculado no carregamento.
  const stored = parseMemoryFile(memory.file, memory.scope);
  const updated: Memory = {
    ...stored,
    status,
    supersededBy: status === 'superseded' ? (supersededBy ?? stored.supersededBy) : '',
    updated: today()
  };
  writeMemory(updated);

  if (status === 'approved') {
    for (const oldId of updated.supersedes) {
      const old = all.find(m => m.id === oldId);
      if (old) {
        const oldStored = parseMemoryFile(old.file, old.scope);
        writeMemory({ ...oldStored, status: 'superseded', supersededBy: id, updated: today() });
      }
    }
  }
  if (updated.scope === 'repo') writeIndex(repo);
  return updated;
}

export const INDEX_FILE = path.join('.agentwsmmga', 'INDEX.md');

const STATUS_ORDER: MemoryStatus[] = ['approved', 'proposed'];

/**
 * Índice versionado das memórias ativas do repositório: uma linha por memória, agrupada por pack e tipo.
 * Serve de visão geral barata (poucos tokens) antes de buscar o detalhe com `memory get`.
 */
export function renderIndex(repo: RepoInfo): string {
  const active = loadMemories(repo, { includeGlobal: false }).memories
    .filter(m => STATUS_ORDER.includes(m.status))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || b.updated.localeCompare(a.updated));

  const lines = [
    `# Memórias de ${repo.name}`,
    '',
    '> Gerado pelo agentwsmmga a cada `memory add` e `memory status`. Não edite à mão; detalhe com `agentwsmmga memory get <id>`.',
    ''
  ];
  if (!active.length) lines.push('Nenhuma memória ativa.', '');

  const packs = [...new Set(active.map(m => m.pack))].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
  for (const pack of packs) {
    lines.push(`## ${pack ? `Pack ${pack}` : 'Compartilhadas (todos os packs)'}`, '');
    for (const type of MEMORY_TYPES) {
      const group = active.filter(m => m.pack === pack && m.type === type);
      if (!group.length) continue;
      lines.push(`### ${TYPE_LABELS[type]}`);
      for (const m of group) {
        lines.push(`- ${m.status === 'proposed' ? '[proposta] ' : ''}${m.title} — \`${m.id}\``);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function writeIndex(repo: RepoInfo): string {
  const file = path.join(repo.root, INDEX_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, renderIndex(repo), 'utf8');
  return file;
}
