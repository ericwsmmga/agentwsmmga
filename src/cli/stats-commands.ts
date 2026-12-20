import { resolveRepo } from '../memory/store';
import { computeAccuracy, renderAccuracy } from '../stats/accuracy';
import { parseArgs } from './args';

export function runStats(args: string[]) {
  const parsed = parseArgs(args, ['help']);
  if (parsed.booleans.has('help') || parsed.positional[0] === 'help') {
    console.log(`
Uso: agentwsmmga stats [--repo <caminho>] [--format md|json]

Taxa de acerto das personas no modo autônomo: quanto das recomendações delas você aprovou sem mudar.
Fontes: decisões automáticas (memory add --auto) e seus vereditos nas paradas (plan verdict).
`);
    return;
  }
  const report = computeAccuracy(resolveRepo(parsed.flags.repo));
  console.log(parsed.flags.format === 'json' ? JSON.stringify(report, null, 2) : renderAccuracy(report));
}
