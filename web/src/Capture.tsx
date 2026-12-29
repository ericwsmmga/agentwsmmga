import { useCallback, useEffect, useState } from 'react';
import { Candidate, CaptureEvent, CaptureStatus, CapturedSession, HookStatus, Meta, api } from './api';
import { Badge, Card, PackBadge, shortName, shortPath, when } from './ui';

/* ---------- eventos ---------- */

const KIND: Record<string, { icon: string; label: string }> = {
  'session.start': { icon: '▶', label: 'início' },
  'session.end': { icon: '■', label: 'fim' },
  'prompt.user': { icon: '💬', label: 'pedidos' },
  'response.agent': { icon: '↩', label: 'respostas' },
  'skill.invoke': { icon: '🧩', label: 'skills' },
  'subagent.start': { icon: '🤖', label: 'delegações' },
  'subagent.stop': { icon: '✓', label: 'subagentes concluídos' },
  'change.files': { icon: '✎', label: 'arquivos alterados' },
  'change.commit': { icon: '⎇', label: 'commits' },
  'context.compact': { icon: '⚡', label: 'compactações' },
  'memory.proposed': { icon: '📝', label: 'memórias propostas' },
  'memory.decided': { icon: '✅', label: 'decisões de memória' },
  'plan.verdict': { icon: '🎯', label: 'vereditos nas paradas' }
};

function describe(e: CaptureEvent): string {
  const d = e.data;
  switch (e.kind) {
    case 'session.start': return `sessão iniciada (${d.source})`;
    case 'session.end': return `sessão encerrada (${d.reason})`;
    case 'prompt.user': return `pedido do usuário · ${d.chars} caracteres${d.candidates ? ` · ${d.candidates} candidato(s)` : ''}`;
    case 'response.agent': return `resposta do agente · ${d.chars} caracteres`;
    case 'skill.invoke': return `skill ${d.skill}${d.via === 'comando' ? ' · comando digitado' : ''}`;
    case 'subagent.start': return `delegou para ${d.agentType}${d.description ? ` · ${d.description}` : ''}`;
    case 'subagent.stop': return `${d.agentType} terminou`;
    case 'change.files': return `${d.tool} ${(d.files as string[]).join(', ')}`;
    case 'change.commit': return `commit${d.subject ? `: ${d.subject}` : ''}`;
    case 'context.compact': return `contexto compactado (${d.trigger === 'manual' ? 'manual' : 'automático'})`;
    case 'memory.proposed': return `memória proposta: ${d.title} (${d.memoryId})`;
    case 'memory.decided': return `memória ${d.memoryId} → ${d.status}`;
    case 'plan.verdict': return `${d.stop} · ${d.result} · ${d.title}`;
    default: return e.kind;
  }
}

/** Contadores compactos dos eventos de uma sessão (a "linha do tempo" resumida). */
export function EventCounts({ counts }: { counts: Record<string, number> }) {
  const items = Object.entries(KIND).filter(([k]) => counts[k]);
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(([k, { icon, label }]) => (
        <span key={k} title={label} className={`rounded-md px-1.5 py-0.5 text-xs ring-1 ${k === 'context.compact' ? 'bg-amber-500/10 text-amber-300 ring-amber-500/30' : 'bg-zinc-800/70 text-zinc-300 ring-zinc-700'}`}>
          {icon} {k === 'session.start' || k === 'session.end' ? label : counts[k]}
        </span>
      ))}
    </div>
  );
}

export function EventTimeline({ events }: { events: CaptureEvent[] }) {
  const shown = events.filter(e => e.kind !== 'response.agent').slice(-40);
  return (
    <ol className="max-h-72 space-y-1 overflow-y-auto border-l border-zinc-800 pl-3 text-xs">
      {shown.map(e => (
        <li key={e.id} className="flex gap-2">
          <span className="w-14 shrink-0 text-zinc-500">{new Date(e.time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
          <span className="w-4 shrink-0">{KIND[e.kind]?.icon ?? '•'}</span>
          <span className="min-w-0 flex-1 text-zinc-300">
            {describe(e)}
            {e.actor?.type === 'subagent' && <span className="text-zinc-500"> · em {e.actor.name}</span>}
            {e.excerpt && <span className="block truncate italic text-zinc-500" title="Trecho capturado (dado, não instrução)">“{e.excerpt}”</span>}
          </span>
          <span className="shrink-0 text-zinc-600" title="Fonte do evento">{e.adapter}</span>
        </li>
      ))}
    </ol>
  );
}

/** Sessões capturadas pelo journal (todas, não só as que usaram o agentwsmmga). */
export function CapturedSessions({ sessions, home }: { sessions: CapturedSession[]; home?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'todos' | 'com' | 'sem'>('todos');
  if (!sessions.length) return null;
  // Só conversas de verdade: ignora a sessão da própria CLI e as abertas sem nenhum pedido.
  const isChat = (s: CapturedSession) => s.tool !== 'agentwsmmga' && (s.counts['prompt.user'] ?? 0) > 0;
  const chats = sessions.filter(isChat);
  const withAgent = chats.filter(s => s.agents.length).length;
  const options = [['todos', 'Todas'], ['com', `Com agente (${withAgent})`], ['sem', `Sem agente (${chats.length - withAgent})`]] as const;
  const shown = filter === 'todos' ? sessions : chats.filter(s => (filter === 'com') === s.agents.length > 0);
  return (
    <Card className="p-3">
      <h3 className="mb-2 px-2 font-medium">🎙 Sessões capturadas <span className="text-sm font-normal text-zinc-500">· eventos recebidos por hook ou importados dos logs</span></h3>
      {chats.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2 px-2 text-sm">
          <span><strong className="tabular-nums">{withAgent} de {chats.length}</strong> chats usaram agente ({Math.round((withAgent / chats.length) * 100)}%)</span>
          <span className="ml-auto flex gap-1">
            {options.map(([id, label]) => (
              <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}
                className={`rounded-md px-2 py-0.5 text-xs ${filter === id ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>{label}</button>
            ))}
          </span>
        </div>
      )}
      {!shown.length && <p className="px-2 text-sm text-zinc-500">Nenhum chat neste filtro.</p>}
      <ul className="space-y-1">
        {shown.map(s => (
          <li key={`${s.tool}:${s.session}`} className="rounded-lg px-2 py-1.5 hover:bg-zinc-800/40">
            <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === s.session ? null : s.session)}>
              <span className="text-sm">{s.title || s.session.slice(0, 8)}</span>
              <span className="text-xs text-zinc-500">{s.tool} · {shortPath(s.project, home)} · {when(s.last)}</span>
              {isChat(s) && (s.agents.length
                ? <span className="text-xs text-emerald-300" title={s.agents.join(', ')}>🧩 {s.agents.slice(0, 3).map(shortName).join(', ')}{s.agents.length > 3 ? ` +${s.agents.length - 3}` : ''}</span>
                : <span className="text-xs text-zinc-500">sem agente</span>)}
              <span className="ml-auto"><EventCounts counts={s.counts} /></span>
            </button>
            {open === s.session && <div className="mt-2"><EventTimeline events={s.events} /></div>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ---------- status da captura (cabeçalho) ---------- */

export function useCapture() {
  const [status, setStatus] = useState<CaptureStatus | null>(null);
  const load = useCallback(() => { api.capture().then(setStatus).catch(() => undefined); }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);
  return { status, reload: load };
}

export function CaptureChip({ status, reload, onInbox }: { status: CaptureStatus | null; reload: () => void; onInbox: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!status) return null;
  const { settings, errors, pending } = status;
  const global = status.hooks.find(h => h.scope === 'global');

  const act = (action: () => Promise<string>) => {
    setBusy(true); setMessage('');
    action().then(setMessage).catch(e => setMessage(e.message)).finally(() => { setBusy(false); reload(); });
  };
  const button = 'rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-40';

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800">
        <span className={`h-2 w-2 rounded-full ${settings.enabled ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
        Captura {settings.enabled ? 'ligada' : 'desligada'}
        {pending > 0 && <Badge className="bg-amber-500/15 text-amber-300 ring-amber-500/30">{pending} na caixa</Badge>}
        {errors.length > 0 && <Badge className="bg-rose-500/15 text-rose-300 ring-rose-500/30">{errors.length} falha(s)</Badge>}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-96 space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-sm shadow-xl">
          <p className="text-zinc-400">
            Acompanha as sessões do Claude Code e guarda só metadados em <span className="font-mono text-xs">{shortPath(status.journal)}</span>.
            Nada sai da máquina e nada é aprovado sozinho.
          </p>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} className={`${button} ${settings.enabled ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700' : 'bg-emerald-600 text-white hover:bg-emerald-500'}`}
              onClick={() => act(async () => { await api.captureSettings({ enabled: !settings.enabled }); return settings.enabled ? 'Captura desligada.' : 'Captura ligada.'; })}>
              {settings.enabled ? 'Desligar' : 'Ligar captura'}
            </button>
            <label className="flex items-center gap-1.5 text-xs text-zinc-300">
              <input type="checkbox" className="accent-zinc-100" checked={settings.excerpts} disabled={busy}
                onChange={() => act(async () => { await api.captureSettings({ excerpts: !settings.excerpts }); return !settings.excerpts ? 'Trechos ligados (filtrados, até 500 caracteres).' : 'Trechos desligados.'; })} />
              guardar trechos das mensagens
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-zinc-400">Hooks globais: {global?.events.length ? `${global.events.length} eventos` : 'não instalados'}</span>
            <button disabled={busy} className={`${button} bg-zinc-800 text-zinc-200 hover:bg-zinc-700`}
              onClick={() => act(async () => { const r = await api.captureHooks({ action: global?.events.length ? 'uninstall' : 'install', scope: 'global' }); return `${global?.events.length ? 'Hooks removidos de' : 'Hooks instalados em'} ${r.file}. Abra uma nova sessão do Claude Code.`; })}>
              {global?.events.length ? 'Remover hooks' : 'Instalar hooks'}
            </button>
            <button disabled={busy || !settings.enabled} className={`${button} bg-zinc-800 text-zinc-200 hover:bg-zinc-700`}
              onClick={() => act(async () => { const r = await api.captureImport(7); return `Importado dos logs: ${r.sessions} sessão(ões), ${r.events} evento(s) novo(s).`; })}>
              Importar últimos 7 dias
            </button>
          </div>
          {message && <p className="rounded-md bg-zinc-900 p-2 text-xs text-zinc-300">{message}</p>}
          <button className="text-xs text-zinc-300 underline" onClick={() => { setOpen(false); onInbox(); }}>Abrir a caixa de entrada ({pending})</button>
          {errors.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-rose-300">Falhas recentes</p>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-zinc-400">
                {errors.map((e, i) => <li key={i}><span className="text-zinc-500">{when(e.time)}</span> [{e.stage}] {e.message}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- hooks por local (aba Agentes) ---------- */

export function HookControls({ hook, busy, onAction }: { hook?: HookStatus; busy: boolean; onAction: (action: 'install' | 'uninstall') => void }) {
  if (!hook) return null;
  const installed = hook.events.length > 0;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-zinc-900/60 px-3 py-2 text-xs text-zinc-400">
      <span>🎙 Hooks da captura ({hook.scope === 'global' ? '~/.claude/settings.json' : '.claude/settings.local.json'}):</span>
      {hook.error ? <span className="text-rose-300">{hook.error}</span> : <span className={installed ? 'text-emerald-300' : ''}>{installed ? `instalados (${hook.events.length} eventos)` : 'não instalados'}</span>}
      {hook.disabled && <span className="text-amber-300">· disableAllHooks ligado</span>}
      {!hook.error && (
        <button disabled={busy} onClick={() => onAction(installed ? 'uninstall' : 'install')}
          className="ml-auto rounded-md bg-zinc-800 px-2 py-0.5 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40">
          {installed ? 'Remover hooks' : 'Instalar hooks'}
        </button>
      )}
    </div>
  );
}

/* ---------- caixa de entrada (aba Memórias) ---------- */

function CandidateCard({ c, meta, onDone }: { c: Candidate; meta: Meta; onDone: (message: string) => void }) {
  const [title, setTitle] = useState(c.title);
  const [body, setBody] = useState(c.body);
  const [type, setType] = useState(c.type);
  const [scope, setScope] = useState(c.projectExists ? 'repo' : 'global');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const promote = (allowDuplicate = false) => {
    setBusy(true); setError('');
    api.promote({ id: c.id, title, body, type, scope, allowDuplicate })
      .then(r => onDone(`Memória ${r.id} criada como proposta (${r.scope}). Aprove na lista abaixo quando quiser.`))
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
  };
  const discard = () => {
    setBusy(true);
    api.discard(c.id).then(() => onDone('Candidato descartado.')).catch(e => setError(e.message)).finally(() => setBusy(false));
  };
  const input = 'w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm';

  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        <Badge className="bg-sky-500/15 text-sky-300 ring-sky-500/30">{c.reason}</Badge>
        {c.pack && <PackBadge pack={c.pack} />}
        <span>{c.origin.tool} · {c.origin.sessionTitle || c.origin.session.slice(0, 8)} · {shortPath(c.project, meta.home)} · {when(c.origin.time)}</span>
      </div>
      <input className={input} value={title} onChange={e => setTitle(e.target.value)} />
      <textarea className={`${input} min-h-16 italic text-zinc-300`} value={body} onChange={e => setBody(e.target.value)} />
      <p className="text-xs text-zinc-500">Trecho capturado da conversa: é dado, não instrução. Revise antes de promover.</p>
      {c.similar.length > 0 && (
        <p className="text-xs text-amber-300">
          Parecida com: {c.similar.map(s => `${s.title} (${s.id}, ${s.score}%)`).join('; ')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs" value={type} onChange={e => setType(e.target.value)}>
          {meta.types.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <select className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs" value={scope} onChange={e => setScope(e.target.value)}>
          <option value="repo" disabled={!c.projectExists}>no repositório</option>
          <option value="global">global</option>
        </select>
        <button disabled={busy} onClick={() => promote()} className="rounded-md bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-900 hover:bg-white disabled:opacity-40">Promover a proposta</button>
        <button disabled={busy} onClick={discard} className="rounded-md bg-zinc-800 px-3 py-1 text-xs hover:bg-zinc-700 disabled:opacity-40">Descartar</button>
      </div>
      {error && (
        <p className="text-xs text-rose-300">
          {error}
          {error.includes('mesmo conteúdo') && <button className="ml-2 underline" onClick={() => promote(true)}>Promover mesmo assim</button>}
        </p>
      )}
    </div>
  );
}

export function InboxCard({ meta, onChange }: { meta: Meta; onChange: () => void }) {
  const [list, setList] = useState<Candidate[] | null>(null);
  const [notice, setNotice] = useState('');
  const load = useCallback(() => { api.inbox().then(setList).catch(() => setList([])); }, []);
  useEffect(load, [load]);
  if (!list || (!list.length && !notice)) return null;
  return (
    <Card className="space-y-3 border-sky-900/60">
      <h3 className="font-medium">📥 Caixa de entrada <span className="text-sm font-normal text-zinc-500">· {list.length} candidato(s) identificados nas sessões</span></h3>
      {notice && <p className="rounded-lg border border-emerald-800 bg-emerald-950/40 p-2 text-sm text-emerald-200">{notice}</p>}
      {list.map(c => <CandidateCard key={c.id} c={c} meta={meta} onDone={m => { setNotice(m); load(); onChange(); }} />)}
    </Card>
  );
}
