import * as fs from 'fs';
import * as path from 'path';
import { globalBaseDir } from '../memory/store';

export interface CaptureSettings {
  /** Captura ligada. Desligada por padrão. */
  enabled: boolean;
  /** Guarda trechos curtos (já filtrados) das mensagens. Desligado por padrão. */
  excerpts: boolean;
  /** Dias que o journal guarda os eventos. */
  retentionDays: number;
}

export interface ResolvedCapture extends CaptureSettings {
  /** De onde veio a decisão de ligar ou desligar. */
  reason: 'padrão' | 'config global' | 'repositório' | 'variável AGENTWSMMGA_CAPTURE';
}

const DEFAULTS: CaptureSettings = { enabled: false, excerpts: false, retentionDays: 30 };

export const REPO_CAPTURE_FILE = path.join('.agentwsmmga', 'capture.json');

export function globalConfigFile(): string {
  return path.join(globalBaseDir(), 'config.json');
}

function readJson(file: string): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

export function readGlobalCapture(): CaptureSettings {
  const raw = readJson(globalConfigFile())?.capture ?? {};
  return {
    enabled: raw.enabled === true,
    excerpts: raw.excerpts === true,
    retentionDays: Number.isInteger(raw.retentionDays) && raw.retentionDays > 0 ? raw.retentionDays : DEFAULTS.retentionDays
  };
}

export function writeGlobalCapture(patch: Partial<CaptureSettings>): CaptureSettings {
  const file = globalConfigFile();
  const current = readJson(file) ?? {};
  const next = { ...readGlobalCapture(), ...patch };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...current, capture: next }, null, 2) + '\n', { mode: 0o600 });
  return next;
}

/** Sobe a partir da pasta até achar um .agentwsmmga/capture.json. */
function findRepoFile(dir: string): string | undefined {
  let current = path.resolve(dir);
  while (true) {
    const file = path.join(current, REPO_CAPTURE_FILE);
    if (fs.existsSync(file)) return file;
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

export function writeRepoCapture(root: string, patch: { enabled?: boolean; excerpts?: boolean }) {
  const file = path.join(root, REPO_CAPTURE_FILE);
  const current = readJson(file) ?? {};
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...current, ...patch }, null, 2) + '\n');
  return file;
}

/**
 * Configuração efetiva para uma pasta. Ordem: variável de ambiente, depois o arquivo do repositório
 * (que só pode desligar a captura ou mudar os trechos), depois a config global.
 */
export function resolveCapture(cwd?: string): ResolvedCapture {
  const global = readGlobalCapture();
  let result: ResolvedCapture = { ...global, reason: global.enabled ? 'config global' : 'padrão' };

  const repoFile = cwd ? findRepoFile(cwd) : undefined;
  const repo = repoFile ? readJson(repoFile) : undefined;
  if (repo && typeof repo === 'object') {
    if (repo.enabled === false) result = { ...result, enabled: false, reason: 'repositório' };
    if (typeof repo.excerpts === 'boolean') result = { ...result, excerpts: repo.excerpts };
  }

  const env = (process.env.AGENTWSMMGA_CAPTURE ?? '').trim().toLowerCase();
  if (['0', 'off', 'false', 'no'].includes(env)) result = { ...result, enabled: false, reason: 'variável AGENTWSMMGA_CAPTURE' };
  if (['1', 'on', 'true', 'yes'].includes(env)) result = { ...result, enabled: true, reason: 'variável AGENTWSMMGA_CAPTURE' };
  return result;
}
