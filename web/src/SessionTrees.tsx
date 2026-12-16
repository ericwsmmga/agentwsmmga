import { useState } from 'react';
import type { SessionSummary, TreeNode } from './api';
import { Badge, Card, NodeDetails, NODE_STATUS, PackBadge, StatusBadge, sessionLabel, shortName, shortPath, when } from './ui';

const KIND_LABEL: Record<string, string> = { skill: 'skill', comando: 'comando', subagent: 'subagente' };

function NodeRow({ node, home, depth }: { node: TreeNode; home?: string; depth: number }) {
  const [open, setOpen] = useState(node.status !== 'concluido');
  const hasDetails = Boolean(node.description || node.lastAction || node.worktree);
  return (
    <li>
      <button className="flex w-full flex-wrap items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-zinc-800/60"
        style={{ paddingLeft: 8 + depth * 22 }} onClick={() => setOpen(!open)} disabled={!hasDetails}>
        <span className="text-zinc-600">{depth ? '└' : '•'}</span>
        <span className={`h-2 w-2 rounded-full ${NODE_STATUS[node.status].dot}`} />
        <span className="font-mono text-sm">{shortName(node.name)}</span>
        <Badge className="bg-zinc-800 text-zinc-300 ring-zinc-700">{KIND_LABEL[node.kind] ?? node.kind}</Badge>
        <PackBadge pack={node.pack} empty="—" />
        {node.worktree && <Badge className="bg-violet-500/15 text-violet-300 ring-violet-500/30">⎇ worktree</Badge>}
        {node.status !== 'concluido' && <StatusBadge status={node.status} />}
        <span className="ml-auto text-xs text-zinc-500">{when(node.time)}</span>
      </button>
      {open && hasDetails && <div className="pb-2 pr-2" style={{ paddingLeft: 40 + depth * 22 }}><NodeDetails node={node} home={home} /></div>}
      {node.children.length > 0 && (
        <ul>{node.children.map(c => <NodeRow key={c.id} node={c} home={home} depth={depth + 1} />)}</ul>
      )}
    </li>
  );
}

/** Visão profissional: cada sessão (chat) com as skills que chamou e os subagentes de cada skill. */
export function SessionTrees({ sessions, home }: { sessions: SessionSummary[]; home?: string }) {
  if (!sessions.length) return <p className="text-zinc-500">Nenhuma sessão usou o agentwsmmga no período.</p>;
  return (
    <div className="space-y-3">
      {sessions.map(s => (
        <Card key={s.sessionId} className="p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 px-2">
            <span className={`h-2.5 w-2.5 rounded-full ${s.active ? 'animate-pulse bg-emerald-400' : 'bg-zinc-600'}`} />
            <span className="font-medium">💬 {sessionLabel(s, home)}</span>
            <span className="text-xs text-zinc-500">{shortPath(s.project, home)} · {when(s.lastActivity)}</span>
            {s.active && s.lastAction && <span className="ml-auto truncate font-mono text-xs text-zinc-400">agora: {s.lastAction}</span>}
          </div>
          <ul>{s.tree.map(n => <NodeRow key={n.id} node={n} home={home} depth={0} />)}</ul>
        </Card>
      ))}
    </div>
  );
}
