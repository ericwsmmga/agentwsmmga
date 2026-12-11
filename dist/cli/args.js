"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseArgs = parseArgs;
exports.splitList = splitList;
/**
 * Parser de argumentos simples: `--chave valor`, `--chave=valor` e flags booleanas conhecidas.
 * Mantém o CLI sem dependências extras.
 */
function parseArgs(args, booleanFlags = []) {
    const result = { positional: [], flags: {}, booleans: new Set() };
    const booleans = new Set(booleanFlags);
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (!arg.startsWith('--')) {
            result.positional.push(arg);
            continue;
        }
        const eq = arg.indexOf('=');
        const key = arg.slice(2, eq > 0 ? eq : undefined);
        if (booleans.has(key)) {
            result.booleans.add(key);
        }
        else if (eq > 0) {
            result.flags[key] = arg.slice(eq + 1);
        }
        else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
            result.flags[key] = args[++i];
        }
        else {
            throw new Error(`A opção --${key} precisa de um valor.`);
        }
    }
    return result;
}
function splitList(value) {
    return (value ?? '').split(',').map(v => v.trim()).filter(Boolean);
}
