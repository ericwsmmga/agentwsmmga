import { useCallback, useEffect, useState } from 'react';
import { DecisionItem, DecisionsView, Meta, PlanSummary, Project, api } from './api';
import { Badge, Card, PackBadge, shortPath } from './ui';

const PHASES: { id: string; label: string }[] = [
  { id: 'refinamento', label: 'Refinamento' },
  { id: 'parada-1', label: '⏸ Parada 1' },
  { id: 'implementacao', label: 'Implementação' },
  { id: 'revisao', label: 'Revisão' },
  { id: 'parada-2', label: '⏸ Parada 2' },
  { id: 'testes', label: 'Testes' },
  { id: 'concluido', label: 'Concluído' }
];

const STATUS: Record<string, { label: string; className: string }> = {
  proposed: { label: '⏳ proposta', className: 'border-amber-700 text-amber-300' },
  approved: { label: '✅ aprovada', className: 'border-emerald-700 text-emerald-300' },
  rejected: { label: '❌ rejeitada', className: 'border-red-800 text-red-300' },
  superseded: { label: '↪ substituída', className: 'border-zinc-600 text-zinc-400' }
};

const VERDICT_ICON: Record<string, string> = { aprovado: '✅', ajustado: '✏️', rejeitado: '❌' };
const select = 'rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm';
const button = 'rounded-md border border-zinc-700 px-2 py-1 text-xs hover:bg-zinc-800 disabled:opacity-40';

function PhaseSteps({ phase }: { phase: string }) {
  const current = PHASES.findIndex(p => p.id === phase);
  return (
    <ol className="flex flex-wrap gap-1 text-xs" aria-label={`Fase atual: ${PHASES[current]?.label ?? phase}`}>
      {PHASES.map((p, i) => (
        <li key={p.id} className={`rounded px-2 py-0.5 ${i === current ? 'bg-zinc-100 font-medium text-zinc-900' : i < current ? 'bg-zinc-800 text-zinc-300' : 'border border-zinc-800 text-zinc-500'}`}>
          {i < current ? '✓ ' : ''}{p.label}
        </li>
      ))}
    </ol>
  );
}

function PlanCard({ plan, onApprove, onFilter }: { plan: PlanSummary; onApprove: () => void; onFilter: () => void }) {
  const [open, setOpen] = useState(false);
  const d = plan.decisions;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{plan.title}</h3>
            {plan.pack && <PackBadge pack={plan.pack} />}
            {plan.author && <span className="text-xs text-zinc-400">conduzido por {plan.author}</span>}
          </div>
          <div className="mt-0.5 text-xs text-zinc-500">{plan.id} · atualizado em {plan.updated}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={onFilter}>Ver decisões ({d.total})</button>
          <button className={button} disabled={!d.proposed} onClick={onApprove}
            title="O ok da parada 1: aprova todas as propostas deste plano">Aprovar {d.proposed} proposta(s)</button>
          <button className={button} onClick={() => setOpen(!open)}>{open ? 'Fechar plano' : 'Abrir plano'}</button>
        </div>
      </div>
      <div className="mt-3"><PhaseSteps phase={plan.phase} /></div>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-zinc-400">
        <span>Decisões: {d.approved} aprovadas · {d.proposed} propostas · {d.rejected} rejeitadas · {d.superseded} substituídas</span>
        {plan.verdicts.length > 0 && (
          <span>Vereditos: {plan.verdicts.map(v => `${VERDICT_ICON[v.result]} ${v.stop}`).join(' · ')}</span>
        )}
      </div>
      {open && <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded bg-zinc-950 p-3 text-xs text-zinc-300">{plan.body}</pre>}
    </Card>
  );
}

function DecisionRow({ item, conflict, onStatus, onReplace }: {
  item: DecisionItem; conflict?: DecisionItem; onStatus: (status: string) => void; onReplace: (title: string, body: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.body);
  const status = STATUS[item.status] ?? STATUS.proposed;
  const active = item.status === 'proposed' || item.status === 'approved';
  return (
    <li className={`border-t border-zinc-800 py-2 ${conflict ? 'border-l-2 border-l-amber-500 pl-3' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge className={status.className}>{status.label}</Badge>
        <button className="text-left font-medium hover:underline" onClick={() => setOpen(!open)}>{item.title}</button>
        <Badge className={item.origin === 'auto' ? 'border-sky-800 text-sky-300' : 'border-zinc-700 text-zinc-300'}>
          {item.origin === 'auto' ? '🤖 automática' : '👤 do usuário'}
        </Badge>
        {item.agentLabel && <span className="text-xs text-zinc-400">{item.agentLabel}</span>}
        {item.pack && <PackBadge pack={item.pack} />}
        <span className="ml-auto flex gap-1">
          {item.status !== 'approved' && item.status !== 'superseded' && <button className={button} onClick={() => onStatus('approved')}>Aprovar</button>}
          {item.status !== 'rejected' && item.status !== 'superseded' && <button className={button} onClick={() => onStatus('rejected')}>Rejeitar</button>}
          {active && <button className={button} onClick={() => { setEditing(!editing); setOpen(true); }}>Substituir</button>}
        </span>
      </div>
      {conflict && (
        <p className="mt-1 text-xs text-amber-300">⚠️ Mesmo assunto do padrão aprovado “{conflict.title}” ({conflict.id}). Confira se não contradiz antes de aprovar.</p>
      )}
      {open && (
        <div className="mt-2 space-y-1 text-sm">
          <p className="whitespace-pre-wrap text-zinc-300">{item.body}</p>
          <p className="text-xs text-zinc-500">
            {item.id} · {item.created}{item.planId && ` · plano ${item.planId}`}{item.source && ` · ${item.source}`}
            {item.supersededBy && ` · substituída por ${item.supersededBy}`}{item.tags.length > 0 && ` · #${item.tags.join(' #')}`}
          </p>
        </div>
      )}
      {editing && (
        <form className="mt-2 space-y-2" onSubmit={e => { e.preventDefault(); onReplace(title, body); setEditing(false); }}>
          <p className="text-xs text-zinc-400">A sua versão entra aprovada e esta vira substituída (conta como mudança de rumo na taxa de acerto).</p>
          <input className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" value={title} onChange={e => setTitle(e.target.value)} aria-label="Título da nova decisão" />
          <textarea className="h-24 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" value={body} onChange={e => setBody(e.target.value)} aria-label="Decisão e motivo" />
          <div className="flex gap-2">
            <button type="submit" className={button} disabled={!title.trim() || !body.trim()}>Salvar substituição</button>
            <button type="button" className={button} onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </form>
      )}
    </li>
  );
}

export function DecisionsTab({ meta, projects, project }: { meta: Meta; projects: Project[]; project: string }) {
  const [repo, setRepo] = useState(project && project !== 'app:avulsas' ? project : meta.defaultProject);
  const [view, setView] = useState<DecisionsView | null>(null);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState('todos');
  const [agent, setAgent] = useState('todas');
  const [pack, setPack] = useState('todos');
  const [origin, setOrigin] = useState('todas');
  const [status, setStatus] = useState('ativas');

  const load = useCallback(() => {
    api.decisions(repo).then(v => { setView(v); setError(''); }).catch(e => setError(e.message));
  }, [repo]);
  useEffect(() => { setView(null); load(); }, [load]);

  const act = (p: Promise<unknown>) => p.then(load).catch(e => setError(e.message));
  const conflictOf = new Map((view?.conflicts ?? []).map(c => [c.decision.id, c.standard]));
  const agents = [...new Map((view?.decisions ?? []).filter(d => d.agent).map(d => [d.agent, d.agentLabel])).entries()];

  const filtered = (view?.decisions ?? []).filter(d =>
    (plan === 'todos' || d.planId === plan) &&
    (agent === 'todas' || d.agent === agent) &&
    (pack === 'todos' || d.pack === (pack === 'compartilhada' ? '' : pack)) &&
    (origin === 'todas' || d.origin === origin) &&
    (status === 'todas' || (status === 'ativas' ? ['proposed', 'approved'].includes(d.status) : d.status === status))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <select className={`${select} min-w-64`} value={repo} onChange={e => setRepo(e.target.value)}>
          {[...new Set([repo, meta.defaultProject, ...projects.map(p => p.dir)])].map(dir => (
            <option key={dir} value={dir}>{shortPath(dir, meta.home)}</option>
          ))}
        </select>
        <p className="text-xs text-zinc-500">O que as personas decidiram sozinhas, em que fase está cada plano e os padrões que já valem no projeto.</p>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!view && !error && <p className="text-sm text-zinc-400">Carregando…</p>}

      {view && (
        <>
          {view.conflicts.length > 0 && (
            <Card className="border-amber-700!">
              <h2 className="text-sm font-semibold text-amber-300">⚠️ {view.conflicts.length} decisão(ões) automática(s) no mesmo assunto de um padrão aprovado</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {view.conflicts.map(c => (
                  <li key={c.decision.id}>
                    <span className="font-medium">{c.decision.title}</span>
                    <span className="text-zinc-400"> × padrão </span>
                    <span className="font-medium">{c.standard.title}</span>
                    <span className="text-xs text-zinc-500"> ({Math.round(c.score * 100)}% de semelhança)</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-zinc-500">A semelhança aponta o mesmo assunto, não prova contradição: confira, então aprove, rejeite ou substitua.</p>
            </Card>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Planos <span className="text-sm font-normal text-zinc-500">({view.plans.length})</span></h2>
            {!view.plans.length && <Card><p className="text-sm text-zinc-400">Nenhum plano ainda. No modo autônomo, as personas criam um por demanda (<code>agentwsmmga plan new</code>).</p></Card>}
            {view.plans.map(p => (
              <PlanCard key={p.id} plan={p}
                onApprove={() => act(api.approvePlan(repo, p.id))}
                onFilter={() => { setPlan(p.id); setStatus('todas'); document.getElementById('decisoes')?.scrollIntoView({ behavior: 'smooth' }); }} />
            ))}
          </section>

          <section id="decisoes" className="space-y-3">
            <h2 className="text-lg font-semibold">Decisões <span className="text-sm font-normal text-zinc-500">({filtered.length} de {view.decisions.length})</span></h2>
            <div className="flex flex-wrap gap-2">
              <select className={select} value={plan} onChange={e => setPlan(e.target.value)} aria-label="Plano">
                <option value="todos">Todos os planos</option>
                {view.plans.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
              <select className={select} value={agent} onChange={e => setAgent(e.target.value)} aria-label="Persona">
                <option value="todas">Todas as personas</option>
                {agents.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              <select className={select} value={pack} onChange={e => setPack(e.target.value)} aria-label="Pack">
                <option value="todos">Todos os packs</option>
                {meta.packs.map(p => <option key={p.id} value={p.id}>{p.id}</option>)}
                <option value="compartilhada">compartilhada</option>
              </select>
              <select className={select} value={origin} onChange={e => setOrigin(e.target.value)} aria-label="Origem">
                <option value="todas">Automáticas e do usuário</option>
                <option value="auto">🤖 Só automáticas</option>
                <option value="usuario">👤 Só do usuário</option>
              </select>
              <select className={select} value={status} onChange={e => setStatus(e.target.value)} aria-label="Status">
                <option value="ativas">Ativas (propostas e aprovadas)</option>
                <option value="proposed">Só propostas</option>
                <option value="approved">Só aprovadas</option>
                <option value="rejected">Só rejeitadas</option>
                <option value="superseded">Só substituídas</option>
                <option value="todas">Todas</option>
              </select>
            </div>
            <Card>
              {filtered.length ? (
                <ul>
                  {filtered.map(d => (
                    <DecisionRow key={d.id} item={d} conflict={conflictOf.get(d.id)}
                      onStatus={s => act(api.setStatus(repo, d.id, s))}
                      onReplace={(title, body) => act(api.replaceDecision(repo, d.id, title, body))} />
                  ))}
                </ul>
              ) : <p className="text-sm text-zinc-400">Nenhuma decisão com esses filtros.</p>}
            </Card>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Padrões do projeto</h2>
            <p className="text-xs text-zinc-500">Decisões, regras de negócio, preferências e design aprovados: valem como regra para todas as personas.</p>
            {!view.standards.length && <Card><p className="text-sm text-zinc-400">Nenhum padrão aprovado ainda.</p></Card>}
            <div className="grid gap-3 md:grid-cols-2">
              {view.standards.map(g => (
                <Card key={g.theme}>
                  <h3 className="mb-2 text-sm font-semibold">#{g.theme} <span className="font-normal text-zinc-500">({g.items.length})</span></h3>
                  <ul className="space-y-2 text-sm">
                    {g.items.map(i => (
                      <li key={i.id}>
                        <div className="flex flex-wrap items-center gap-2"><span>{i.title}</span>{i.pack && <PackBadge pack={i.pack} />}</div>
                        <div className="text-xs text-zinc-500">desde {i.created}{i.source ? ` · ${i.source}` : ''}{i.origin === 'auto' ? ` · proposta por ${i.agentLabel || 'persona'}` : ''}</div>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
