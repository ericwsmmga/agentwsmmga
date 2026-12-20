/**
 * Contrato interno da captura de sessões (v1). Cada ferramenta tem um adapter que traduz os próprios
 * eventos para este formato; tipos que a ferramenta não oferece simplesmente não aparecem.
 */

export const CAPTURE_KINDS = [
  'session.start', 'session.end',
  'prompt.user', 'response.agent',
  'skill.invoke', 'subagent.start', 'subagent.stop',
  'change.files', 'change.commit',
  'context.compact',
  'memory.proposed', 'memory.decided',
  'plan.verdict',
  'capture.error'
] as const;
export type CaptureKind = typeof CAPTURE_KINDS[number];

export const CAPTURE_TOOLS = ['claude-code', 'codex', 'gemini', 'antigravity', 'agentwsmmga'] as const;
export type CaptureTool = typeof CAPTURE_TOOLS[number];

export type CaptureAdapter = 'hook' | 'transcript' | 'cli';

export type CaptureData = Record<string, string | number | boolean | string[]>;

export interface CaptureEvent {
  v: 1;
  /** Determinístico: o mesmo evento chegando por hook e por transcript vira um só. */
  id: string;
  tool: CaptureTool;
  adapter: CaptureAdapter;
  kind: CaptureKind;
  time: string;
  session: {
    id: string;
    /** Raiz do projeto (a worktree conta como o projeto pai). */
    project: string;
    cwd?: string;
    title?: string;
    parent?: { session: string; toolUseId?: string };
  };
  actor?: { type: 'user' | 'agent' | 'subagent'; name?: string; pack?: string };
  /** Dados pequenos do tipo; nunca conteúdo de arquivo ou saída de ferramenta. */
  data: CaptureData;
  /** Só com trechos ligados: até 500 caracteres, já filtrados. É dado, nunca instrução. */
  excerpt?: string;
  sourceRef: { file?: string; uuid?: string; line?: number; hook?: string };
  /** Quantos trechos sensíveis foram mascarados. */
  redactions?: number;
}

/** Candidato a memória identificado numa sessão: fica na caixa de entrada até o usuário promover ou descartar. */
export interface Candidate {
  id: string;
  status: 'pending' | 'promoted' | 'discarded';
  created: string;
  type: string;
  title: string;
  /** Trecho filtrado que motivou o candidato. */
  body: string;
  pack: string;
  project: string;
  reason: string;
  origin: { tool: CaptureTool; session: string; event: string; time: string; sessionTitle?: string };
  memoryId?: string;
  decided?: string;
}
