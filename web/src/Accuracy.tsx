import { useEffect, useState } from 'react';
import { AccuracyReport, AccuracyRow, Meta, Project, api } from './api';
import { Card, PackBadge, shortPath } from './ui';

// Cores de status (fixas): aprovado = bom, ajustado = atenção, rejeitado = crítico. Sempre com ícone e rótulo.
const OUTCOMES = [
  { key: 'approved', icon: '✅', label: 'Aprovado sem mudanças', color: '#0aac23' },
  { key: 'adjusted', icon: '✏️', label: 'Ajustado / mudança de rumo', color: '#fbb315' },
  { key: 'rejected', icon: '❌', label: 'Rejeitado / reprovado', color: '#dc3c3d' }
] as const;
type OutcomeKey = typeof OUTCOMES[number]['key'];

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

/** Decisões e paradas somadas por resultado: é o que a barra mostra. */
function outcomes(r: AccuracyRow): Record<OutcomeKey, number> {
  return {
    approved: r.decisions.approved + r.stops.approved,
    adjusted: r.decisions.changed + r.stops.adjusted,
    rejected: r.decisions.rejected + r.stops.rejected
  };
}

function SegmentedBar({ row }: { row: AccuracyRow }) {
  const o = outcomes(row);
  const total = o.approved + o.adjusted + o.rejected;
  if (!total) return <div className="h-2 rounded bg-zinc-800" title="Sem respostas ainda" />;
  return (
    <div className="flex h-2 gap-[2px]" role="img" aria-label={OUTCOMES.map(x => `${x.label}: ${o[x.key]}`).join(', ')}>
      {OUTCOMES.filter(x => o[x.key]).map(x => (
        <div key={x.key} className="h-2 rounded first:rounded-l last:rounded-r hover:opacity-80"
          style={{ width: `${(o[x.key] / total) * 100}%`, background: x.color }}
          title={`${x.icon} ${x.label}: ${o[x.key]} de ${total} (${Math.round((o[x.key] / total) * 100)}%)`} />
      ))}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <div className="text-xs uppercase tracking-wide text-zinc-400">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </Card>
  );
}

export function AccuracyTab({ meta, projects, project }: { meta: Meta; projects: Project[]; project: string }) {
  const [repo, setRepo] = useState(project && project !== 'app:avulsas' ? project : meta.defaultProject);
  const [report, setReport] = useState<AccuracyReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setReport(null);
    api.accuracy(repo).then(r => { setReport(r); setError(''); }).catch(e => setError(e.message));
  }, [repo]);

  const t = report?.total;
  const o = t ? outcomes(t) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="min-w-64 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm" value={repo} onChange={e => setRepo(e.target.value)}>
          {[...new Set([repo, meta.defaultProject, ...projects.map(p => p.dir)])].map(dir => (
            <option key={dir} value={dir}>{shortPath(dir, meta.home)}</option>
          ))}
        </select>
        <p className="text-xs text-zinc-500">Quanto das recomendações das personas você aceitou sem refutar nem mudar o percurso.</p>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!report && !error && <p className="text-sm text-zinc-400">Carregando…</p>}

      {t && o && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Taxa de acerto" value={pct(t.rate)} hint={`${t.answered} recomendações respondidas`} />
            <Tile label="Paradas aprovadas de primeira" value={pct(t.stopRate)} hint={`${t.stops.approved + t.stops.adjusted + t.stops.rejected} vereditos · ${report!.plans} planos`} />
            <Tile label="Decisões automáticas aprovadas" value={pct(t.decisionRate)} hint={`${t.decisions.pending} aguardando você`} />
            <Card>
              <div className="text-xs uppercase tracking-wide text-zinc-400">Resultado</div>
              <ul className="mt-2 space-y-1 text-sm">
                {OUTCOMES.map(x => (
                  <li key={x.key} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2"><span className="inline-block h-2 w-2 rounded-full" style={{ background: x.color }} />{x.icon} {x.label}</span>
                    <span className="tabular-nums text-zinc-300">{o[x.key]}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {!t.answered && !t.decisions.pending ? (
            <Card>
              <p className="text-sm text-zinc-300">Ainda não há recomendações avaliadas neste projeto.</p>
              <p className="mt-1 text-xs text-zinc-500">No modo autônomo, as personas registram as decisões que tomaram sozinhas (<code>memory add --auto</code>) e o seu veredito em cada parada (<code>plan verdict</code>). Os números aparecem aqui a partir da primeira parada.</p>
            </Card>
          ) : (
            <Card>
              <h2 className="mb-3 text-sm font-semibold">Por persona</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-zinc-400">
                  <tr>
                    <th className="pb-2 font-normal">Persona</th>
                    <th className="pb-2 font-normal">Acerto</th>
                    <th className="w-1/3 pb-2 font-normal">Respostas</th>
                    <th className="pb-2 text-right font-normal">Decisões ✅ / ❌ / ✏️ / ⏳</th>
                    <th className="pb-2 text-right font-normal">Paradas ✅ / ✏️ / ❌</th>
                  </tr>
                </thead>
                <tbody>
                  {report!.agents.map(r => (
                    <tr key={r.agent || 'sem'} className="border-t border-zinc-800">
                      <td className="py-2"><span className="mr-2">{r.label}</span>{r.pack && <PackBadge pack={r.pack} />}</td>
                      <td className="py-2 tabular-nums">{pct(r.rate)}</td>
                      <td className="py-2 pr-4"><SegmentedBar row={r} /></td>
                      <td className="py-2 text-right tabular-nums text-zinc-300">{r.decisions.approved} / {r.decisions.rejected} / {r.decisions.changed} / {r.decisions.pending}</td>
                      <td className="py-2 text-right tabular-nums text-zinc-300">{r.stops.approved} / {r.stops.adjusted} / {r.stops.rejected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {report!.recent.length > 0 && (
            <Card>
              <h2 className="mb-2 text-sm font-semibold">Últimos vereditos</h2>
              <ul className="space-y-1 text-sm">
                {report!.recent.map((v, i) => {
                  const x = OUTCOMES[v.result === 'aprovado' ? 0 : v.result === 'ajustado' ? 1 : 2];
                  return (
                    <li key={`${v.planId}-${i}`} className="flex flex-wrap items-center gap-2">
                      <span className="text-zinc-500 tabular-nums">{v.date}</span>
                      <span>{x.icon} {v.result}</span>
                      <span className="text-zinc-400">{v.stop}</span>
                      <span className="truncate">{v.title}</span>
                      {!v.first && <span className="text-xs text-zinc-500">(nova rodada, não conta)</span>}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
