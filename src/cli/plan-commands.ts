import { recordPlanVerdictEvent } from '../capture/journal';
import { resolveRepo } from '../memory/store';
import { normalizeAgent } from '../memory/types';
import { PACKS, toPack } from '../packs';
import {
  PHASE_LABELS, PLAN_PHASES, PLAN_STOPS, VERDICTS, VERDICT_LABELS,
  createPlan, findPlan, isPlanPhase, isPlanStop, isVerdict, listPlans, recordVerdict, setPlanPhase
} from '../plans/store';
import { parseArgs } from './args';

export function printPlanHelp() {
  console.log(`
Uso: agentwsmmga plan <comando> [opções]

Planos do modo autônomo: um arquivo por demanda em .agentwsmmga/plans/ (versionado com o código).
As personas leem o plano ao receber a demanda e o atualizam ao entregar.

Comandos:
  new       Cria um plano: plan new --title "<assunto>" [--pack ${PACKS.join('|')}] [--by <persona>]
  list      Lista os planos, do mais recente para o mais antigo
  get       Mostra um plano: plan get <id ou começo do id>
  phase     Muda a fase: plan phase <id> <fase>
            Fases: ${PLAN_PHASES.join(', ')}
  verdict   Registra a resposta do usuário numa parada: plan verdict <id> <${PLAN_STOPS.join('|')}> <${VERDICTS.join('|')}> [--nota "<o que mudou>"]
            aprovado = ok sem mudanças; ajustado = ok mudando o percurso; rejeitado = refazer.
            Alimenta a taxa de acerto das personas (agentwsmmga stats).

Opções comuns:
  --repo <caminho>      Repositório (padrão: pasta atual)
  --format <md|json>    Formato de saída (padrão: md)
`);
}

export function runPlan(args: string[]) {
  const [command, ...rest] = args;
  const parsed = parseArgs(rest, ['help']);
  if (!command || command === 'help' || command === '--help' || parsed.booleans.has('help')) return printPlanHelp();

  const repo = resolveRepo(parsed.flags.repo);
  const json = parsed.flags.format === 'json';

  switch (command) {
    case 'new': {
      const pack = parsed.flags.pack === undefined ? '' : toPack(parsed.flags.pack);
      if (pack === undefined) throw new Error(`Pack inválido: ${parsed.flags.pack}. Use: ${PACKS.join(', ')}`);
      const plan = createPlan(repo, parsed.flags.title ?? '', pack, parsed.flags.by ? normalizeAgent(parsed.flags.by) : '');
      if (json) return console.log(JSON.stringify(plan, null, 2));
      console.log(`Plano criado: ${plan.id}\nArquivo: ${plan.file}\nFase: ${PHASE_LABELS[plan.phase]}`);
      return;
    }

    case 'list': {
      const plans = listPlans(repo);
      if (json) return console.log(JSON.stringify(plans.map(({ body, ...p }) => p), null, 2));
      if (!plans.length) return console.log('Nenhum plano ainda. Crie com: agentwsmmga plan new --title "<assunto>"');
      for (const p of plans) console.log(`- ${p.id} · ${p.title} · ${PHASE_LABELS[p.phase]}${p.pack ? ` · ${p.pack}` : ''} · ${p.updated}`);
      return;
    }

    case 'get': {
      const id = parsed.positional[0];
      if (!id) throw new Error('Uso: agentwsmmga plan get <id>');
      const plan = findPlan(repo, id);
      if (!plan) throw new Error(`Plano não encontrado: ${id}`);
      if (json) return console.log(JSON.stringify(plan, null, 2));
      console.log(`# ${plan.id}\n- fase: ${PHASE_LABELS[plan.phase]}\n- pack: ${plan.pack || '(não informado)'}\n- arquivo: ${plan.file}\n- atualizado: ${plan.updated}\n\n${plan.body}`);
      return;
    }

    case 'phase': {
      const [id, phase] = parsed.positional;
      if (!id || !phase || !isPlanPhase(phase)) throw new Error(`Uso: agentwsmmga plan phase <id> <${PLAN_PHASES.join('|')}>`);
      const plan = setPlanPhase(repo, id, phase);
      if (json) return console.log(JSON.stringify(plan, null, 2));
      console.log(`Plano ${plan.id} agora está em: ${PHASE_LABELS[plan.phase]}`);
      return;
    }

    case 'verdict': {
      const [id, stop, result] = parsed.positional;
      if (!id || !stop || !result || !isPlanStop(stop) || !isVerdict(result)) {
        throw new Error(`Uso: agentwsmmga plan verdict <id> <${PLAN_STOPS.join('|')}> <${VERDICTS.join('|')}> [--nota "<o que mudou>"]`);
      }
      const plan = recordVerdict(repo, id, stop, result, parsed.flags.nota ?? '');
      recordPlanVerdictEvent(plan, stop, result, repo.root);
      if (json) return console.log(JSON.stringify(plan, null, 2));
      console.log(`Veredito registrado: ${plan.id} · ${stop} · ${VERDICT_LABELS[result]}`);
      return;
    }

    default:
      throw new Error(`Comando desconhecido: plan ${command}. Veja: agentwsmmga plan --help`);
  }
}
