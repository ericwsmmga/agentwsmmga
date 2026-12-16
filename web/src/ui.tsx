import type { ReactNode } from 'react';
import type { NodeStatus, SessionSummary, TreeNode } from './api';

export const PACK_COLOR: Record<string, string> = {
  software: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  games: 'bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/30',
  '': 'bg-zinc-500/15 text-zinc-300 ring-zinc-500/30'
};

export const NODE_STATUS: Record<NodeStatus, { label: string; dot: string; badge: string }> = {
  trabalhando: { label: 'trabalhando', dot: 'bg-emerald-400 animate-pulse', badge: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30' },
  parado: { label: 'parado', dot: 'bg-amber-400', badge: 'bg-amber-500/15 text-amber-300 ring-amber-500/30' },
  concluido: { label: 'concluído', dot: 'bg-zinc-500', badge: 'bg-zinc-500/15 text-zinc-400 ring-zinc-500/30' }
};

export function Badge({ children, className }: { children: ReactNode; className: string }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}>{children}</span>;
}

export function PackBadge({ pack, empty = 'compartilhada' }: { pack: string; empty?: string }) {
  return <Badge className={PACK_COLOR[pack] ?? PACK_COLOR['']}>{pack || empty}</Badge>;
}

export function StatusBadge({ status }: { status: NodeStatus }) {
  const s = NODE_STATUS[status];
  return <Badge className={s.badge}><span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${s.dot}`} />{s.label}</Badge>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 ${className}`}>{children}</div>;
}

export function when(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function shortPath(dir: string, home?: string) {
  if (dir === 'app:avulsas') return 'conversa avulsa do app';
  return home && dir.startsWith(home) ? '~' + dir.slice(home.length) : dir;
}

/** Nome curto do agente: tira o prefixo agent-wsmmga- / wsmmga-. */
export function shortName(name: string) {
  return name.replace(/^agent-wsmmga-/, '').replace(/^wsmmga-/, '');
}

export function sessionLabel(session: SessionSummary, home?: string) {
  return session.title || shortPath(session.project, home).split('/').pop() || session.sessionId.slice(0, 8);
}

export function CopyButton({ text }: { text: string }) {
  return (
    <button className="rounded px-1.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" title="Copiar"
      onClick={() => navigator.clipboard?.writeText(text)}>copiar</button>
  );
}

/** Detalhes de um nó: tarefa, última ação e worktree. Usado na árvore e na sala. */
export function NodeDetails({ node, home }: { node: TreeNode; home?: string }) {
  return (
    <div className="space-y-1 text-sm">
      {node.description && <p className="text-zinc-300">{node.description}</p>}
      {node.lastAction && (
        <p className="text-zinc-400">Última ação: <span className="font-mono text-zinc-200">{node.lastAction}</span>
          {node.lastActionAt && <span className="text-zinc-500"> · {when(node.lastActionAt)}</span>}</p>
      )}
      {node.worktree && (
        <div className="rounded-lg border border-violet-800/60 bg-violet-950/30 p-2">
          <p className="flex flex-wrap items-center gap-2 text-violet-200">
            <span>⎇ <span className="font-mono">{node.worktree.branch || 'worktree'}</span></span>
            {!node.worktree.exists && <span className="text-xs text-zinc-400">(pasta já removida)</span>}
          </p>
          <p className="flex items-center gap-1 font-mono text-xs text-zinc-400">
            <span className="truncate">{shortPath(node.worktree.path, home)}</span>
            <CopyButton text={node.worktree.path} />
          </p>
          {node.worktree.exists && (
            node.worktree.changes.length
              ? <ul className="mt-1 font-mono text-xs text-zinc-300">{node.worktree.changes.map(c => <li key={c}>{c}</li>)}</ul>
              : <p className="mt-1 text-xs text-zinc-500">Sem alterações pendentes (commitadas ou nenhuma).</p>
          )}
        </div>
      )}
    </div>
  );
}
