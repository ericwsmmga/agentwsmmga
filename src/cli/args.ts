export interface ParsedArgs {
  positional: string[];
  flags: Record<string, string>;
  booleans: Set<string>;
}

/**
 * Parser de argumentos simples: `--chave valor`, `--chave=valor` e flags booleanas conhecidas.
 * Mantém o CLI sem dependências extras.
 */
export function parseArgs(args: string[], booleanFlags: string[] = []): ParsedArgs {
  const result: ParsedArgs = { positional: [], flags: {}, booleans: new Set() };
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
    } else if (eq > 0) {
      result.flags[key] = arg.slice(eq + 1);
    } else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
      result.flags[key] = args[++i];
    } else {
      throw new Error(`A opção --${key} precisa de um valor.`);
    }
  }
  return result;
}

export function splitList(value: string | undefined): string[] {
  return (value ?? '').split(',').map(v => v.trim()).filter(Boolean);
}
