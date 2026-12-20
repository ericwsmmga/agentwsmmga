import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CaptureStatus, CapturedSession, GeneratePreset, InstalledAgent, Memory, Meta, Project, api } from './api';
import { CaptureChip, CapturedSessions, HookControls, InboxCard, useCapture } from './Capture';
import { AccuracyTab } from './Accuracy';
import { DecisionsTab } from './Decisions';
import { Room } from './Room';
import { SessionTrees } from './SessionTrees';
import { Badge, Card, PackBadge, shortPath, when } from './ui';

type Tab = 'atividade' | 'agentes' | 'memorias' | 'decisoes' | 'acerto' | 'gerar';

const TABS: { id: Tab; label: string }[] = [
  { id: 'atividade', label: 'Atividade' },
  { id: 'agentes', label: 'Agentes instalados' },
  { id: 'memorias', label: 'Memórias' },
  { id: 'decisoes', label: 'Decisões' },
  { id: 'acerto', label: 'Acerto' },
  { id: 'gerar', label: 'Gerar packs' }
];

const STATUS_COLOR: Record<string, string> = {
  approved: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  proposed: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  rejected: 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
  superseded: 'bg-zinc-500/15 text-zinc-400 ring-zinc-500/30'
};

const STATUS_LABEL: Record<string, string> = {
  approved: 'aprovada', proposed: 'proposta', rejected: 'rejeitada', superseded: 'substituída'
};

function ErrorBox({ error }: { error: string }) {
  return error ? <p className="rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-sm text-rose-200">{error}</p> : null;
}

/* ---------- Atividade ---------- */

/** Faixa de projetos: escolhe qual projeto a aba mostra. Vazio = todos. */
function ProjectPicker({ data, value, onChange, home }: { data: Activity; value: string; onChange: (p: string) => void; home: string }) {
  const chip = (selected: boolean) => `flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${selected ? 'border-zinc-300 bg-zinc-100 text-zinc-900' : 'border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:border-zinc-600'}`;
  return (
    <div className="flex flex-wrap gap-2">
      <button className={chip(!value)} onClick={() => onChange('')}>
        <span className="font-medium">Todos os projetos</span>
        <span className={!value ? 'text-zinc-600' : 'text-zinc-500'}>{data.byProject.length}</span>
      </button>
      {data.byProject.map(p => {
        const selected = value === p.project;
        return (
          <button key={p.project} className={chip(selected)} onClick={() => onChange(p.project)} title={shortPath(p.project, home)}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${p.activeSessions ? 'animate-pulse bg-emerald-400' : 'bg-zinc-600'}`} />
            <span className="truncate font-medium">{p.name}</span>
            {p.packs.map(pack => <PackBadge key={pack} pack={pack} />)}
            <span className={`whitespace-nowrap text-xs ${selected ? 'text-zinc-600' : 'text-zinc-500'}`}>
              {p.working ? `${p.working} trabalhando · ` : ''}{p.sessions} sessão(ões)
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ActivityTab({ meta, project, setProject }: { meta: Meta; project: string; setProject: (p: string) => void }) {
  const [days, setDays] = useState(7);
  const [raw, setData] = useState<Activity | null>(null);
  const [captured, setCaptured] = useState<CapturedSession[]>([]);
  const [error, setError] = useState('');
  const [view, setView] = useState<'sala' | 'profissional'>(() => (localStorage.getItem('wsmmga-view') === 'profissional' ? 'profissional' : 'sala'));
  const [roomScope, setRoomScope] = useState<'agora' | 'hora' | 'periodo'>('hora');

  const changeView = (next: 'sala' | 'profissional') => {
    setView(next);
    localStorage.setItem('wsmmga-view', next);
  };

  const load = useCallback(() => {
    api.activity(days).then(d => { setData(d); setError(''); }).catch(e => setError(e.message));
    api.captureSessions(days).then(setCaptured).catch(() => setCaptured([]));
  }, [days]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [load]);

  // Projeto salvo que não aparece no período escolhido: volta para todos.
  useEffect(() => {
    if (raw && project && !raw.byProject.some(p => p.project === project)) setProject('');
  }, [raw, project, setProject]);

  // Tudo abaixo do seletor olha só o projeto escolhido.
  const data = useMemo(() => raw && (project ? {
    ...raw,
    events: raw.events.filter(e => e.project === project),
    sessions: raw.sessions.filter(s => s.project === project)
  } : raw), [raw, project]);

  const ranking = useMemo(() => {
    const count = new Map<string, number>();
    data?.events.forEach(e => count.set(e.name, (count.get(e.name) ?? 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);

  const active = data?.sessions.filter(s => s.active) ?? [];
  const roomSessions = useMemo(() => {
    const all = data?.sessions ?? [];
    if (roomScope === 'agora') return all.filter(s => s.active);
    if (roomScope === 'hora') return all.filter(s => s.active || Date.now() - new Date(s.lastActivity).getTime() < 3_600_000);
    return all;
  }, [data, roomScope]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-400">
        <span>Lido dos logs locais do Claude Code; atualiza a cada 10 s.</span>
        <select className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100" value={days} onChange={e => setDays(Number(e.target.value))}>
          {[1, 7, 30].map(d => <option key={d} value={d}>últimos {d} dia(s)</option>)}
        </select>
        {raw && <span>{raw.scannedFiles} sessões verificadas</span>}
      </div>
      <ErrorBox error={error} />
      {raw && <ProjectPicker data={raw} value={project} onChange={setProject} home={meta.home} />}

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-sm text-zinc-400">Rodando agora</p>
          <p className="mt-1 text-3xl font-semibold">{active.length}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {active.map(s => (
              <li key={s.sessionId} className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                <span className="truncate">{shortPath(s.project, meta.home)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <p className="text-sm text-zinc-400">Chamadas no período</p>
          <p className="mt-1 text-3xl font-semibold">{data?.events.length ?? '…'}</p>
          <p className="mt-2 text-sm text-zinc-400">{data?.sessions.length ?? 0} sessões usaram o agentwsmmga{project ? ' neste projeto' : ''}</p>
        </Card>
        <Card>
          <p className="text-sm text-zinc-400">Mais usados</p>
          <ul className="mt-2 space-y-1 text-sm">
            {ranking.slice(0, 5).map(([name, n]) => (
              <li key={name} className="flex justify-between gap-2"><span className="truncate font-mono">{name}</span><span className="text-zinc-400">{n}</span></li>
            ))}
            {!ranking.length && <li className="text-zinc-500">Nenhuma chamada ainda.</li>}
          </ul>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg bg-zinc-900 p-1">
          {(['sala', 'profissional'] as const).map(v => (
            <button key={v} onClick={() => changeView(v)}
              className={`rounded-md px-3 py-1 text-sm ${view === v ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-300 hover:bg-zinc-800'}`}>
              {v === 'sala' ? '🕹 Sala' : '🗂 Profissional'}
            </button>
          ))}
        </div>
        {view === 'sala' && (
          <select className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm" value={roomScope} onChange={e => setRoomScope(e.target.value as typeof roomScope)}>
            <option value="agora">só quem está rodando agora</option>
            <option value="hora">rodando ou na última hora</option>
            <option value="periodo">todo o período</option>
          </select>
        )}
        <span className="text-sm text-zinc-500">Chat → skill → subagente, com a worktree de cada um.</span>
      </div>

      {data && view === 'sala' && <Room sessions={roomSessions} home={meta.home} title={project ? raw?.byProject.find(p => p.project === project)?.name : 'Todos os projetos'} />}
      {data && view === 'profissional' && (
        <SessionTrees sessions={data.sessions} home={meta.home} groupByProject={!project}
          captured={new Map(captured.map(c => [c.session, c]))} />
      )}
      {view === 'profissional' && <CapturedSessions sessions={captured.filter(c => !project || c.project === project)} home={meta.home} />}

      {view === 'profissional' && <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-800 text-zinc-400">
            <tr><th className="p-3">Quando</th><th className="p-3">Agente</th><th className="p-3">Tipo</th><th className="p-3">Pack</th><th className="p-3">Projeto</th></tr>
          </thead>
          <tbody>
            {data?.events.slice(0, 200).map((e, i) => (
              <tr key={`${e.sessionId}-${e.time}-${i}`} className="border-b border-zinc-800/60 last:border-0">
                <td className="whitespace-nowrap p-3 text-zinc-400">{when(e.time)}</td>
                <td className="whitespace-nowrap p-3 font-mono">{e.name}</td>
                <td className="p-3">{e.kind}</td>
                <td className="p-3"><PackBadge pack={e.pack} empty="—" /></td>
                <td className="p-3 text-zinc-400">{shortPath(e.project, meta.home)}</td>
              </tr>
            ))}
            {data && !data.events.length && <tr><td className="p-3 text-zinc-500" colSpan={5}>Nenhuma skill ou subagente do agentwsmmga foi chamado no período.</td></tr>}
          </tbody>
        </table>
      </Card>}
    </div>
  );
}

/* ---------- Agentes instalados ---------- */

interface AgentGroup {
  key: string;
  label: string;
  scope: 'global' | 'project';
  location: string;
  list: InstalledAgent[];
}

function AgentsTab({ meta, onReinstall, capture, reloadCapture }: {
  meta: Meta; onReinstall: (preset: GeneratePreset) => void; capture: CaptureStatus | null; reloadCapture: () => void;
}) {
  const [agents, setAgents] = useState<InstalledAgent[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [pack, setPack] = useState('todos');

  const load = useCallback(() => { api.agents().then(setAgents).catch(e => setError(e.message)); }, []);
  useEffect(load, [load]);

  const allGroups = useMemo(() => {
    const map = new Map<string, AgentGroup>();
    agents?.forEach(a => {
      const key = `${a.scope}:${a.location}`;
      const group = map.get(key) ?? {
        key, scope: a.scope, location: a.location, list: [],
        label: a.scope === 'global' ? 'Global (todos os projetos)' : shortPath(a.location, meta.home)
      };
      group.list.push(a);
      map.set(key, group);
    });
    return [...map.values()];
  }, [agents, meta.home]);

  const groups = allGroups
    .map(g => ({ ...g, list: g.list.filter(a => pack === 'todos' || a.pack === pack) }))
    .filter(g => g.list.length);

  const legacyGroups = allGroups.filter(g => g.list.some(a => a.legacy));
  const legacy = agents?.filter(a => a.legacy).length ?? 0;

  const target = (g: AgentGroup) => ({ scope: g.scope, dir: g.scope === 'project' ? g.location : undefined });

  const run = (id: string, action: () => Promise<number>, done: (n: number) => string) => {
    setBusy(id); setError(''); setNotice('');
    action().then(n => setNotice(done(n))).catch(e => setError(e.message)).finally(() => { setBusy(''); load(); });
  };

  const cleanLegacy = () => run('legacy',
    async () => (await Promise.all(legacyGroups.map(g => api.uninstall({ ...target(g), legacyOnly: true })))).reduce((n, r) => n + r.removed.length, 0),
    n => `${n} item(ns) com nome antigo removido(s).`);

  const removeAll = (g: AgentGroup) => {
    if (!confirm(`Remover todas as skills e subagentes do agentwsmmga de "${g.label}"?\n\nSó sai o que foi gerado pelo agentwsmmga. Dá para gerar de novo depois na aba “Gerar packs”.`)) return;
    run(g.key, async () => (await api.uninstall(target(g))).removed.length, n => `${n} item(ns) removido(s) de ${g.label}.`);
  };

  const reinstall = (g: AgentGroup) => {
    const current = g.list.filter(a => !a.legacy);
    const envs = [...new Set(g.list.filter(a => a.kind === 'skill').flatMap(a => a.envs))];
    const packs = [...new Set(current.map(a => a.pack).filter(Boolean))];
    onReinstall({
      scope: g.scope,
      dir: g.location,
      envs: envs.length ? envs : ['claude-code'],
      packs: packs.length ? packs : ['software'],
      clean: true
    });
  };

  const button = 'rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-40';

  const hookOf = (g: AgentGroup) => capture?.hooks.find(h => h.scope === g.scope && (g.scope === 'global' || h.location === g.location));
  const hookAction = (g: AgentGroup, action: 'install' | 'uninstall') => {
    setBusy(`hooks:${g.key}`); setError(''); setNotice('');
    api.captureHooks({ action, ...target(g) })
      .then(r => setNotice(`${action === 'install' ? 'Hooks da captura instalados em' : 'Hooks da captura removidos de'} ${r.file}. Abra uma nova sessão do Claude Code.`))
      .catch(e => setError(e.message))
      .finally(() => { setBusy(''); reloadCapture(); });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {['todos', ...meta.packs.map(p => p.id)].map(p => (
          <button key={p} onClick={() => setPack(p)}
            className={`rounded-full px-3 py-1 text-sm ${pack === p ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>{p}</button>
        ))}
      </div>
      <ErrorBox error={error} />
      {notice && <p className="rounded-lg border border-emerald-800 bg-emerald-950/40 p-3 text-sm text-emerald-200">{notice}</p>}
      {legacy > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-800 bg-amber-950/40 p-3 text-sm text-amber-200">
          <p>
            {legacy} item(ns) com o nome antigo (sem o pack) em: {legacyGroups.map(g => g.label).join(', ')}.
            {' '}Gerar de novo só limpa o destino gerado, então dá para limpar aqui direto.
          </p>
          <button disabled={!!busy} onClick={cleanLegacy} className={`${button} bg-amber-300 text-amber-950 hover:bg-amber-200`}>
            {busy === 'legacy' ? 'Limpando…' : 'Limpar nomes antigos'}
          </button>
        </div>
      )}
      {agents && !groups.length && <p className="text-zinc-500">Nenhum agente do agentwsmmga encontrado.</p>}
      {groups.map(g => (
        <Card key={g.key}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">{g.label}</h3>
            <div className="flex gap-2">
              <button disabled={!!busy} onClick={() => reinstall(g)} title="Abre “Gerar packs” com este destino e a reinstalação limpa marcada"
                className={`${button} bg-zinc-100 text-zinc-900 hover:bg-white`}>Reinstalar</button>
              <button disabled={!!busy} onClick={() => removeAll(g)}
                className={`${button} bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25`}>
                {busy === g.key ? 'Removendo…' : 'Remover tudo'}
              </button>
            </div>
          </div>
          {g.list.some(a => a.envs.includes('claude-code')) && (
            <HookControls hook={hookOf(g)} busy={!!busy} onAction={action => hookAction(g, action)} />
          )}
          <div className="grid gap-2 md:grid-cols-2">
            {g.list.map(a => (
              <div key={a.file} className={`rounded-lg border p-3 ${a.legacy ? 'border-amber-800/60' : 'border-zinc-800'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm">{a.id}</span>
                  <PackBadge pack={a.pack} empty="sem pack" />
                  <Badge className="bg-zinc-800 text-zinc-300 ring-zinc-700">{a.kind === 'skill' ? 'skill' : 'subagente'}</Badge>
                  {a.legacy && <Badge className="bg-amber-500/15 text-amber-300 ring-amber-500/30">nome antigo</Badge>}
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-zinc-400">{a.description}</p>
                <p className="mt-2 text-xs text-zinc-500">{a.envs.join(', ')} · {when(a.updated)}</p>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

/* ---------- Memórias ---------- */

function MemoriesTab({ meta, projects, project, onInboxChange }: { meta: Meta; projects: Project[]; project: string; onInboxChange: () => void }) {
  const [repo, setRepo] = useState(project && project !== 'app:avulsas' ? project : meta.defaultProject);
  const [memories, setMemories] = useState<Memory[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [pack, setPack] = useState('todos');
  const [status, setStatus] = useState('ativas');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    api.memories(repo).then(r => { setMemories(r.memories); setError(r.warnings.join(' · ')); }).catch(e => { setMemories([]); setError(e.message); });
  }, [repo]);
  useEffect(load, [load]);

  const changeStatus = (id: string, next: string) => {
    api.setStatus(repo, id, next).then(load).catch(e => setError(e.message));
  };

  const filtered = (memories ?? []).filter(m => {
    if (pack !== 'todos' && m.pack !== (pack === 'compartilhada' ? '' : pack)) return false;
    if (status === 'ativas' && !['approved', 'proposed'].includes(m.status)) return false;
    if (status !== 'ativas' && status !== 'todas' && m.status !== status) return false;
    const q = query.trim().toLowerCase();
    return !q || `${m.title} ${m.body} ${m.tags.join(' ')}`.toLowerCase().includes(q);
  });

  const typeLabel = Object.fromEntries(meta.types.map(t => [t.id, t.label]));
  const proposed = memories?.filter(m => m.status === 'proposed').length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <select className="min-w-64 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" value={repo} onChange={e => setRepo(e.target.value)}>
          {[...new Set([repo, meta.defaultProject, ...projects.map(p => p.dir)])].map(dir => (
            <option key={dir} value={dir}>{shortPath(dir, meta.home)}{projects.find(p => p.dir === dir)?.hasMemory ? ' • com memórias' : ''}</option>
          ))}
        </select>
        <input className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm" placeholder="Buscar por título, conteúdo ou tag"
          value={query} onChange={e => setQuery(e.target.value)} />
        <select className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" value={pack} onChange={e => setPack(e.target.value)}>
          {['todos', ...meta.packs.map(p => p.id), 'compartilhada'].map(p => <option key={p}>{p}</option>)}
        </select>
        <select className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" value={status} onChange={e => setStatus(e.target.value)}>
          {['ativas', 'todas', ...meta.statuses].map(s => <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>)}
        </select>
      </div>
      <ErrorBox error={error} />
      <InboxCard meta={meta} onChange={() => { load(); onInboxChange(); }} />
      {proposed > 0 && <p className="text-sm text-amber-300">{proposed} proposta(s) aguardando sua decisão.</p>}

      <div className="space-y-2">
        {filtered.map(m => (
          <Card key={m.id} className="p-3">
            <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === m.id ? null : m.id)}>
              <Badge className={STATUS_COLOR[m.status]}>{STATUS_LABEL[m.status]}</Badge>
              <PackBadge pack={m.pack} />
              <span className="font-medium">{m.title}</span>
              {m.origin?.startsWith('capture:') && <Badge className="bg-sky-500/15 text-sky-300 ring-sky-500/30" >capturada</Badge>}
              <span className="text-xs text-zinc-500">{typeLabel[m.type]} · {m.scope} · {m.updated}</span>
            </button>
            {open === m.id && (
              <div className="mt-3 space-y-2 border-t border-zinc-800 pt-3 text-sm">
                <p className="whitespace-pre-wrap text-zinc-300">{m.body}</p>
                <p className="text-xs text-zinc-500">
                  <span className="font-mono">{m.id}</span> · {m.file}{m.source && ` · origem: ${m.source}`}{m.tags.length > 0 && ` · tags: ${m.tags.join(', ')}`}
                </p>
                <div className="flex gap-2">
                  {m.status !== 'approved' && <button className="rounded-md bg-emerald-600 px-3 py-1 text-white hover:bg-emerald-500" onClick={() => changeStatus(m.id, 'approved')}>Aprovar</button>}
                  {m.status !== 'rejected' && <button className="rounded-md bg-zinc-800 px-3 py-1 hover:bg-zinc-700" onClick={() => changeStatus(m.id, 'rejected')}>Rejeitar</button>}
                </div>
              </div>
            )}
          </Card>
        ))}
        {memories && !filtered.length && <p className="text-zinc-500">Nenhuma memória com esses filtros.</p>}
      </div>
    </div>
  );
}

/* ---------- Gerar packs ---------- */

function GenerateTab({ meta, projects, preset }: { meta: Meta; projects: Project[]; preset?: GeneratePreset }) {
  const [envs, setEnvs] = useState<string[]>(preset?.envs ?? ['claude-code']);
  const [packs, setPacks] = useState<string[]>(preset?.packs ?? ['software']);
  const [scope, setScope] = useState<'global' | 'project'>(preset?.scope ?? 'global');
  const [dir, setDir] = useState(preset?.scope === 'project' ? preset.dir : meta.defaultProject);
  const [clean, setClean] = useState(preset?.clean ?? false);
  const [name, setName] = useState('');
  const [tone, setTone] = useState('direto');
  const [autonomy, setAutonomy] = useState<'autonoma' | 'guiada'>('autonoma');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter(v => v !== value) : [...list, value];

  const submit = () => {
    setBusy(true); setError(''); setResult('');
    if (clean && !confirm('Reinstalação limpa: remove todas as skills e subagentes do agentwsmmga desse destino (em todos os ambientes) e gera de novo só o que está marcado. Continuar?')) {
      setBusy(false);
      return;
    }
    const removedText = (n: number) => !n ? '' : clean ? `${n} item(ns) anterior(es) removido(s) antes. ` : `${n} arquivo(s) com nome antigo removido(s). `;
    api.generate({ envs, packs, scope, dir: scope === 'project' ? dir : undefined, name, tone, clean, autonomy })
      .then(r => setResult(`${removedText(r.removed.length)}${r.agents.length} skills geradas em ${r.skillRoots.join(', ')}${r.subagentsDir ? ` + subagentes em ${r.subagentsDir}` : ''}. Abra uma nova sessão do agente para carregar.`))
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
  };

  const check = 'h-4 w-4 accent-zinc-100';

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="space-y-4">
        <fieldset>
          <legend className="mb-2 text-sm text-zinc-400">Packs</legend>
          {meta.packs.map(p => (
            <label key={p.id} className="flex items-start gap-2 py-1">
              <input type="checkbox" className={check} checked={packs.includes(p.id)} onChange={() => setPacks(toggle(packs, p.id))} />
              <span><span className="font-medium">{p.id}</span> <span className="text-sm text-zinc-400">{p.label}</span></span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm text-zinc-400">Ambientes</legend>
          {meta.envs.map(e => (
            <label key={e.id} className="flex items-center gap-2 py-1">
              <input type="checkbox" className={check} checked={envs.includes(e.id)} onChange={() => setEnvs(toggle(envs, e.id))} />
              <span className="text-sm">{e.label}</span>
            </label>
          ))}
        </fieldset>
      </Card>
      <Card className="space-y-4">
        <fieldset className="space-y-1">
          <legend className="mb-2 text-sm text-zinc-400">Onde instalar</legend>
          <label className="flex items-center gap-2"><input type="radio" checked={scope === 'global'} onChange={() => setScope('global')} /> Global ({shortPath(meta.home, meta.home) || '~'})</label>
          <label className="flex items-center gap-2"><input type="radio" checked={scope === 'project'} onChange={() => setScope('project')} /> Num projeto</label>
          {scope === 'project' && (
            <select className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" value={dir} onChange={e => setDir(e.target.value)}>
              {[...new Set([meta.defaultProject, ...(preset?.scope === 'project' ? [preset.dir] : []), ...projects.map(p => p.dir)])].map(d => <option key={d} value={d}>{shortPath(d, meta.home)}</option>)}
            </select>
          )}
        </fieldset>
        <label className="block text-sm text-zinc-400">Seu nome
          <input className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-100" value={name} onChange={e => setName(e.target.value)} />
        </label>
        <label className="block text-sm text-zinc-400">Tom de voz
          <input className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-100" value={tone} onChange={e => setTone(e.target.value)} />
        </label>
        <fieldset className="space-y-1 text-sm">
          <legend className="mb-2 text-zinc-400">Como os agentes trabalham</legend>
          <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={autonomy === 'autonoma'} onChange={() => setAutonomy('autonoma')} />
            <span><span className="font-medium">Autônomo</span> <span className="text-zinc-400">(recomendado) decidem pelo recomendado, se refutam entre si e param só no plano e nos testes</span></span></label>
          <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={autonomy === 'guiada'} onChange={() => setAutonomy('guiada')} />
            <span><span className="font-medium">Guiado</span> <span className="text-zinc-400">perguntam a cada decisão e pedem uma conversa nova a cada troca de persona</span></span></label>
        </fieldset>
        <label className="flex items-start gap-2 rounded-lg border border-zinc-800 p-3 text-sm">
          <input type="checkbox" className={`${check} mt-0.5`} checked={clean} onChange={() => setClean(!clean)} />
          <span>
            <span className="font-medium">Reinstalação limpa</span>
            <span className="block text-zinc-400">Remove tudo do agentwsmmga nesse destino (todos os ambientes, nomes antigos e novos) antes de gerar.</span>
          </span>
        </label>
        <button disabled={busy || !envs.length || !packs.length} onClick={submit}
          className="w-full rounded-md bg-zinc-100 py-2 font-medium text-zinc-900 hover:bg-white disabled:opacity-40">
          {busy ? 'Gerando…' : clean ? 'Reinstalar do zero' : 'Gerar skills'}
        </button>
        {result && <p className="rounded-lg border border-emerald-800 bg-emerald-950/40 p-3 text-sm text-emerald-200">{result}</p>}
        <ErrorBox error={error} />
      </Card>
    </div>
  );
}

/* ---------- App ---------- */

export function App() {
  const [tab, setTab] = useState<Tab>('atividade');
  const [project, setProjectState] = useState(() => localStorage.getItem('wsmmga-project') ?? '');
  const setProject = (next: string) => {
    setProjectState(next);
    localStorage.setItem('wsmmga-project', next);
  };
  const [preset, setPreset] = useState<GeneratePreset>();
  const capture = useCapture();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.meta().then(setMeta).catch(e => setError(e.message));
    api.projects().then(setProjects).catch(() => undefined);
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">agentwsmmga</h1>
          <p className="text-sm text-zinc-400">Painel local dos agentes {meta && `· v${meta.version}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <CaptureChip status={capture.status} reload={capture.reload} onInbox={() => { setPreset(undefined); setTab('memorias'); }} />
        <nav className="flex flex-wrap gap-1 rounded-lg bg-zinc-900 p-1">
          {TABS.map(t => (
            <button key={t.id} onClick={() => { setPreset(undefined); setTab(t.id); }}
              className={`rounded-md px-3 py-1.5 text-sm ${tab === t.id ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-300 hover:bg-zinc-800'}`}>{t.label}</button>
          ))}
        </nav>
        </div>
      </header>
      <ErrorBox error={error} />
      {meta && tab === 'atividade' && <ActivityTab meta={meta} project={project} setProject={setProject} />}
      {meta && tab === 'agentes' && <AgentsTab meta={meta} capture={capture.status} reloadCapture={capture.reload} onReinstall={p => { setPreset(p); setTab('gerar'); }} />}
      {meta && tab === 'memorias' && <MemoriesTab meta={meta} projects={projects} project={project} onInboxChange={capture.reload} />}
      {meta && tab === 'decisoes' && <DecisionsTab meta={meta} projects={projects} project={project} />}
      {meta && tab === 'acerto' && <AccuracyTab meta={meta} projects={projects} project={project} />}
      {meta && tab === 'gerar' && <GenerateTab key={preset ? `${preset.scope}:${preset.dir}` : 'novo'} meta={meta} projects={projects} preset={preset} />}
    </div>
  );
}
