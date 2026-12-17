import * as fs from 'fs';
import * as path from 'path';
import { addMemory, resolveRepo } from '../memory/store';
import { Memory, MemoryType, REPO_ONLY_TYPES, isMemoryType } from '../memory/types';
import { isPack } from '../packs';
import { Extracted } from './extract';
import { captureDir, eventId, recordMemoryEvent } from './journal';
import { Candidate, CaptureEvent } from './types';

/**
 * Caixa de entrada: candidatos identificados nas sessões ficam aqui, fora do repositório, até o
 * usuário promover (vira memória `proposed`) ou descartar. Nada é aprovado automaticamente.
 */

function inboxDir() {
  return path.join(captureDir(), 'inbox');
}

function fileOf(id: string) {
  if (!/^[a-f0-9]{20}$/.test(id)) throw new Error(`Candidato inválido: ${id}`);
  return path.join(inboxDir(), `${id}.json`);
}

function write(candidate: Candidate) {
  fs.mkdirSync(inboxDir(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(fileOf(candidate.id), JSON.stringify(candidate, null, 2) + '\n', { mode: 0o600 });
}

export function readCandidate(id: string): Candidate {
  const file = fileOf(id);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error(`Candidato não encontrado: ${id}`);
  }
}

/** Cria candidatos a partir do que os extractors acharam num evento. Conteúdo repetido não entra de novo. */
export function addCandidates(found: Extracted[], event: CaptureEvent, pack = ''): Candidate[] {
  const created: Candidate[] = [];
  for (const item of found) {
    const id = eventId('candidate', event.session.project, item.fingerprint);
    if (fs.existsSync(fileOf(id))) continue;
    const candidate: Candidate = {
      id,
      status: 'pending',
      created: new Date().toISOString(),
      type: item.type,
      title: item.title,
      body: item.body,
      pack,
      project: event.session.project,
      reason: item.reason,
      origin: { tool: event.tool, session: event.session.id, event: event.id, time: event.time, sessionTitle: event.session.title }
    };
    write(candidate);
    created.push(candidate);
  }
  return created;
}

export function listCandidates(status?: Candidate['status']): Candidate[] {
  let files: string[];
  try {
    files = fs.readdirSync(inboxDir()).filter(f => f.endsWith('.json'));
  } catch {
    return [];
  }
  return files
    .map(f => {
      try {
        return JSON.parse(fs.readFileSync(path.join(inboxDir(), f), 'utf8')) as Candidate;
      } catch {
        return undefined;
      }
    })
    .filter((c): c is Candidate => !!c && (!status || c.status === status))
    .sort((a, b) => b.created.localeCompare(a.created));
}

export function discardCandidate(id: string): Candidate {
  const candidate = readCandidate(id);
  if (candidate.status !== 'pending') throw new Error(`O candidato ${id} já foi ${candidate.status === 'promoted' ? 'promovido' : 'descartado'}.`);
  const next: Candidate = { ...candidate, status: 'discarded', decided: new Date().toISOString() };
  write(next);
  return next;
}

export interface PromoteOptions {
  type?: string;
  title?: string;
  body?: string;
  pack?: string;
  scope?: 'repo' | 'global';
  allowDuplicate?: boolean;
}

/**
 * Promove um candidato a memória `proposed` no Memory Engine, com origem estruturada.
 * Projetos que não existem mais (ou conversas avulsas do app) só podem ir para o escopo global.
 */
export function promoteCandidate(id: string, options: PromoteOptions = {}): { candidate: Candidate; memory: Memory } {
  const candidate = readCandidate(id);
  if (candidate.status !== 'pending') throw new Error(`O candidato ${id} já foi ${candidate.status === 'promoted' ? 'promovido' : 'descartado'}.`);
  const type = options.type ?? candidate.type;
  if (!isMemoryType(type)) throw new Error(`Tipo inválido: ${type}`);
  const pack = options.pack ?? candidate.pack;
  if (pack && !isPack(pack)) throw new Error(`Pack inválido: ${pack}`);

  const projectExists = path.isAbsolute(candidate.project) && fs.existsSync(candidate.project);
  const scope = options.scope ?? (projectExists ? 'repo' : 'global');
  if (scope === 'repo' && !projectExists) throw new Error('O projeto de origem não existe mais nesta máquina: promova como global.');
  if (scope === 'global' && REPO_ONLY_TYPES.includes(type as MemoryType)) throw new Error(`O tipo ${type} só existe no escopo do repositório.`);

  const repo = resolveRepo(projectExists ? candidate.project : process.cwd());
  const date = candidate.origin.time.slice(0, 10);
  const memory = addMemory(repo, {
    type: type as MemoryType,
    title: options.title ?? candidate.title,
    body: options.body ?? candidate.body,
    status: 'proposed',
    pack: (pack || '') as any,
    tags: ['captura'],
    source: `conversa ${date} (${candidate.origin.tool}${candidate.origin.sessionTitle ? `: ${candidate.origin.sessionTitle}` : ''})`,
    origin: `capture:${candidate.origin.tool}:${candidate.origin.session}:${candidate.origin.event}`,
    scope,
    allowDuplicate: options.allowDuplicate
  });
  const next: Candidate = { ...candidate, status: 'promoted', memoryId: memory.id, decided: new Date().toISOString() };
  write(next);
  recordMemoryEvent('memory.proposed', memory, repo.root);
  return { candidate: next, memory };
}
