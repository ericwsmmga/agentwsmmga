import { resolveRepo } from '../memory/store';
import { PACKS, toPack } from '../packs';
import { PHASE_LABELS, PLAN_PHASES, createPlan, findPlan, isPlanPhase, listPlans, setPlanPhase } from '../plans/store';
import { parseArgs } from './args';

export function printPlanHelp() {
  console.log(`
Uso: agentwsmmga plan <comando> [opções]

Planos do modo autônomo: um arquivo por demanda em .agentwsmmga/plans/ (versionado com o código).
As personas leem o plano ao receber a demanda e o atualizam ao entregar.

Comandos:
  new       Cria um plano: plan new --title "<assunto>" [--pack ${PACKS.join('|')}]
  list      Lista os planos, do mais recente para o mais antigo
  get       Mostra um plano: plan get <id ou começo do id>
  phase     Muda a fase: plan phase <id> <fase>
            Fases: ${PLAN_PHASES.join(', ')}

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
      const plan = createPlan(repo, parsed.flags.title ?? '', pack);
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

    default:
      throw new Error(`Comando desconhecido: plan ${command}. Veja: agentwsmmga plan --help`);
  }
}
