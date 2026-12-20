"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runStats = runStats;
const store_1 = require("../memory/store");
const accuracy_1 = require("../stats/accuracy");
const args_1 = require("./args");
function runStats(args) {
    const parsed = (0, args_1.parseArgs)(args, ['help']);
    if (parsed.booleans.has('help') || parsed.positional[0] === 'help') {
        console.log(`
Uso: agentwsmmga stats [--repo <caminho>] [--format md|json]

Taxa de acerto das personas no modo autônomo: quanto das recomendações delas você aprovou sem mudar.
Fontes: decisões automáticas (memory add --auto) e seus vereditos nas paradas (plan verdict).
`);
        return;
    }
    const report = (0, accuracy_1.computeAccuracy)((0, store_1.resolveRepo)(parsed.flags.repo));
    console.log(parsed.flags.format === 'json' ? JSON.stringify(report, null, 2) : (0, accuracy_1.renderAccuracy)(report));
}
