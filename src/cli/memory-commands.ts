import * as fs from 'fs';
import * as path from 'path';
import { buildContext, renderContextMarkdown, scoreMemories, tokenize } from '../context/engine';
import { PACKS, Pack, toPack } from '../packs';
import { recordMemoryEvent } from '../capture/journal';
import { RepoInfo, addMemory, findMemory, findSimilar, loadMemories, resolveRepo, setMemoryStatus, writeIndex } from '../memory/store';
import { findPlan } from '../plans/store';
import {
  MEMORY_STATUSES, MEMORY_TYPES, MemoryStatus, MemoryType,
  TYPE_LABELS, isMemoryStatus, isMemoryType, normalizeAgent
} from '../memory/types';
import { parseArgs, splitList } from './args';

function parseTypes(value: string | undefined): MemoryType[] | undefined {
  const list = splitList(value);
  if (!list.length) return undefined;
  const invalid = list.filter(t => !isMemoryType(t));
  if (invalid.length) throw new Error(`Tipo(s) inválido(s): ${invalid.join(', ')}. Use: ${MEMORY_TYPES.join(', ')}`);
  return list as MemoryType[];
}

function parseStatuses(value: string | undefined): MemoryStatus[] | undefined {
  const list = splitList(value);
  if (!list.length) return undefined;
  const invalid = list.filter(s => !isMemoryStatus(s));
  if (invalid.length) throw new Error(`Status inválido(s): ${invalid.join(', ')}. Use: ${MEMORY_STATUSES.join(', ')}`);
  return list as MemoryStatus[];
}

/** --pack <nome>: pack válido; --pack shared (ou compartilhada): sem pack. */
function parsePack(value: string | undefined): Pack | '' | undefined {
  if (value === undefined) return undefined;
  if (['shared', 'compartilhada', 'todos'].includes(value.trim().toLowerCase())) return '';
  const pack = toPack(value);
  if (!pack) throw new Error(`Pack inválido: ${value}. Use: ${PACKS.join(', ')} ou shared`);
  return pack;
}

function printWarnings(warnings: string[]) {
  for (const w of warnings) console.error(`aviso: ${w}`);
}

export function printContextHelp() {
  console.log(`
Uso: agentwsmmga context --agent <persona> [opções]

Monta um contexto reduzido e relevante para uma persona, a partir das memórias persistidas.

Opções:
  --agent <id>          Persona com o pack: software-dev, games-gd... (ou agent-wsmmga-<id>)
                        Cada persona só recebe memórias do próprio pack e as compartilhadas.
  --goal <texto>        Objetivo da tarefa; usado para buscar memórias relacionadas
  --type <lista>        Tipos necessários: ${MEMORY_TYPES.join(', ')}
                        (padrão: os tipos que a persona costuma precisar)
  --keywords <lista>    Palavras-chave extras, separadas por vírgula
  --repo <caminho>      Repositório (padrão: pasta atual)
  --pack <nome>         Força outro pack (${PACKS.join(', ')})
  --include-inactive    Inclui decisões rejeitadas e substituídas
  --limit <n>           Máximo de memórias
  --format <md|json>    Formato de saída (padrão: md)
`);
}

export function printMemoryHelp() {
  console.log(`
Uso: agentwsmmga memory <comando> [opções]

Comandos:
  add       Registra uma memória
            --type <${MEMORY_TYPES.join('|')}> --title <texto>
            --body <texto> | --body-file <arquivo>
            [--pack ${PACKS.join('|')}|shared] [--status proposed|approved] [--tags a,b]
            [--agents software-dev,games-gd] [--source <origem>] [--supersedes <id,...>] [--global]
            [--allow-duplicate]  (por padrão recusa conteúdo igual a uma memória ativa)
            [--auto] [--plan <id>]  decisão tomada sozinha pela persona, ligada a um plano (tags auto e plan:<id>)
            [--by <persona>]        persona que propôs (tag by:<persona>), para a taxa de acerto
            Sem --pack: game-design e tuning vão para o pack games; os outros tipos ficam compartilhados.
  search    Busca por palavras-chave: memory search <palavras> [--pack] [--type] [--status] [--include-inactive]
  list      Lista memórias: [--pack] [--type] [--status] [--include-inactive]
  index     Regera .agentwsmmga/INDEX.md (visão geral versionada, uma linha por memória)
  get       Mostra uma memória completa: memory get <id>
  status    Altera o status: memory status <id> <${MEMORY_STATUSES.join('|')}> [--by <id-substituto>]
  approve   Aprova em lote as propostas de um plano: memory approve --plan <id> (o ok da parada 1)

Opções comuns:
  --repo <caminho>      Repositório (padrão: pasta atual)
  --format <md|json>    Formato de saída (padrão: md)

As memórias do repositório ficam em .agentwsmmga/memory/ (versione junto com o código) e as globais em ~/.agentwsmmga/memory/.
`);
}

export function runContext(args: string[]) {
  const parsed = parseArgs(args, ['include-inactive', 'help']);
  if (parsed.booleans.has('help')) return printContextHelp();

  const agent = parsed.flags.agent;
  if (!agent) throw new Error('Informe a persona com --agent (ex: --agent dev). Veja: agentwsmmga context --help');

  const limit = parsed.flags.limit ? Number(parsed.flags.limit) : undefined;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) throw new Error('--limit deve ser um inteiro positivo.');

  const ctx = buildContext({
    agent,
    repo: resolveRepo(parsed.flags.repo),
    goal: parsed.flags.goal ?? parsed.positional.join(' '),
    types: parseTypes(parsed.flags.type),
    keywords: splitList(parsed.flags.keywords),
    includeInactive: parsed.booleans.has('include-inactive'),
    pack: parsePack(parsed.flags.pack),
    limit
  });

  printWarnings(ctx.warnings);
  if (parsed.flags.format === 'json') {
    console.log(JSON.stringify(ctx, null, 2));
  } else {
    process.stdout.write(renderContextMarkdown(ctx));
  }
}

function summaryLine(m: { id: string; type: MemoryType; status: MemoryStatus; title: string; scope: string; source: string; pack: string }) {
  const origin = m.source ? ` — origem: ${m.source}` : '';
  return `- [${m.status}] ${m.title} (${TYPE_LABELS[m.type]}, ${m.pack || 'compartilhada'}, ${m.scope}) \`${m.id}\`${origin}`;
}

/** Tags de uma decisão automática: auto e plan:<id> (o plano precisa existir). */
function planTags(repo: RepoInfo, tags: string[], auto: boolean, planId: string | undefined, by?: string): string[] {
  const out = [...tags];
  if (auto && !out.includes('auto')) out.push('auto');
  // Quem propôs a decisão: entra na taxa de acerto da persona (agentwsmmga stats).
  if (by) out.push(`by:${normalizeAgent(by)}`);
  if (planId) {
    const plan = findPlan(repo, planId);
    if (!plan) throw new Error(`Plano não encontrado: ${planId}. Crie com: agentwsmmga plan new --title "<assunto>"`);
    out.push(`plan:${plan.id}`);
  }
  return out;
}

export function runMemory(args: string[]) {
  const [command, ...rest] = args;
  const parsed = parseArgs(rest, ['include-inactive', 'global', 'allow-duplicate', 'auto', 'help']);
  if (!command || command === 'help' || command === '--help' || parsed.booleans.has('help')) return printMemoryHelp();

  const repo = resolveRepo(parsed.flags.repo);
  const json = parsed.flags.format === 'json';

  switch (command) {
    case 'add': {
      const type = parsed.flags.type;
      if (!type || !isMemoryType(type)) throw new Error(`Informe --type: ${MEMORY_TYPES.join(', ')}`);
      const status = parsed.flags.status ?? 'proposed';
      if (!isMemoryStatus(status)) throw new Error(`Status inválido: ${status}`);
      const body = parsed.flags['body-file']
        ? fs.readFileSync(path.resolve(parsed.flags['body-file']), 'utf8')
        : (parsed.flags.body ?? '');
      const memory = addMemory(repo, {
        type,
        status,
        title: parsed.flags.title ?? '',
        body,
        tags: planTags(repo, splitList(parsed.flags.tags), parsed.booleans.has('auto'), parsed.flags.plan, parsed.flags.by),
        pack: parsePack(parsed.flags.pack),
        agents: splitList(parsed.flags.agents),
        source: parsed.flags.source,
        supersedes: splitList(parsed.flags.supersedes),
        scope: parsed.booleans.has('global') ? 'global' : 'repo',
        allowDuplicate: parsed.booleans.has('allow-duplicate')
      });
      recordMemoryEvent('memory.proposed', memory, repo.root);
      if (json) return console.log(JSON.stringify(memory, null, 2));
      console.log(`Memória registrada: ${memory.id}\nArquivo: ${memory.file}`);
      const similar = findSimilar(loadMemories(repo).memories.filter(m => m.id !== memory.id), memory.title, memory.body);
      if (similar.length) {
        console.log(`Atenção: parecida com ${similar.slice(0, 3).map(s => s.memory.id).join(', ')}. Se ela substitui alguma, registre de novo com --supersedes <id>.`);
      }
      if (memory.status === 'proposed') {
        console.log('Status: proposed. Depois da aprovação do usuário, rode: agentwsmmga memory status ' + memory.id + ' approved');
      }
      return;
    }

    case 'search': {
      const query = parsed.positional.join(' ') || parsed.flags.q || '';
      const terms = tokenize(query);
      if (!terms.length) throw new Error('Informe palavras-chave: agentwsmmga memory search <palavras>');
      const { memories, warnings } = loadMemories(repo);
      printWarnings(warnings);
      const results = scoreMemories(memories, terms, {
        types: parseTypes(parsed.flags.type),
        statuses: parseStatuses(parsed.flags.status),
        includeInactive: parsed.booleans.has('include-inactive'),
        pack: parsePack(parsed.flags.pack) || undefined,
        requireMatch: true
      }).filter(r => r.matchedTerms.length > 0);
      const limit = Number(parsed.flags.limit ?? 20);
      const top = results.slice(0, limit);
      if (json) return console.log(JSON.stringify(top.map(r => ({ ...r.memory, score: r.score, matchedTerms: r.matchedTerms })), null, 2));
      if (!top.length) return console.log('Nenhuma memória encontrada.');
      top.forEach(r => console.log(summaryLine(r.memory)));
      return;
    }

    case 'list': {
      const { memories, warnings } = loadMemories(repo);
      printWarnings(warnings);
      const types = parseTypes(parsed.flags.type);
      const statuses = parseStatuses(parsed.flags.status)
        ?? (parsed.booleans.has('include-inactive') ? undefined : ['approved', 'proposed'] as MemoryStatus[]);
      const pack = parsePack(parsed.flags.pack);
      const list = memories
        .filter(m => (!types || types.includes(m.type)) && (!statuses || statuses.includes(m.status)))
        .filter(m => pack === undefined || m.pack === pack || (pack !== '' && m.pack === ''))
        .sort((a, b) => b.updated.localeCompare(a.updated));
      if (json) return console.log(JSON.stringify(list, null, 2));
      if (!list.length) return console.log('Nenhuma memória registrada.');
      list.forEach(m => console.log(summaryLine(m)));
      return;
    }

    case 'get': {
      const id = parsed.positional[0];
      if (!id) throw new Error('Informe o id: agentwsmmga memory get <id>');
      const memory = findMemory(repo, id);
      if (!memory) throw new Error(`Memória não encontrada: ${id}`);
      if (json) return console.log(JSON.stringify(memory, null, 2));
      console.log(`# ${memory.title}\n`);
      console.log(`- id: ${memory.id}\n- tipo: ${TYPE_LABELS[memory.type]}\n- status: ${memory.status}\n- escopo: ${memory.scope}`);
      if (memory.source) console.log(`- origem: ${memory.source}`);
      console.log(`- pack: ${memory.pack || 'compartilhada'}`);
      if (memory.tags.length) console.log(`- tags: ${memory.tags.join(', ')}`);
      if (memory.agents.length) console.log(`- personas: ${memory.agents.join(', ')}`);
      if (memory.supersedes.length) console.log(`- substitui: ${memory.supersedes.join(', ')}`);
      if (memory.supersededBy) console.log(`- substituída por: ${memory.supersededBy}`);
      console.log(`- arquivo: ${memory.file}\n- atualizada: ${memory.updated}\n\n${memory.body}`);
      return;
    }

    case 'status': {
      const [id, status] = parsed.positional;
      if (!id || !status || !isMemoryStatus(status)) {
        throw new Error(`Uso: agentwsmmga memory status <id> <${MEMORY_STATUSES.join('|')}> [--by <id>]`);
      }
      const memory = setMemoryStatus(repo, id, status, parsed.flags.by);
      recordMemoryEvent('memory.decided', memory, repo.root);
      console.log(`Memória ${memory.id} agora está como ${memory.status}.`);
      return;
    }

    case 'approve': {
      const planId = parsed.flags.plan;
      if (!planId) throw new Error('Uso: agentwsmmga memory approve --plan <id>');
      const plan = findPlan(repo, planId);
      if (!plan) throw new Error(`Plano não encontrado: ${planId}`);
      const tag = `plan:${plan.id}`;
      const pending = loadMemories(repo).memories.filter(m => m.status === 'proposed' && m.tags.includes(tag));
      const approved = pending.map(m => {
        const memory = setMemoryStatus(repo, m.id, 'approved');
        recordMemoryEvent('memory.decided', memory, repo.root);
        return memory;
      });
      if (json) return console.log(JSON.stringify(approved, null, 2));
      if (!approved.length) return console.log(`Nenhuma proposta pendente no plano ${plan.id}.`);
      console.log(`${approved.length} memória(s) do plano ${plan.id} aprovada(s):`);
      for (const m of approved) console.log(`- ${m.title} \`${m.id}\``);
      return;
    }

    case 'index': {
      const file = writeIndex(repo);
      console.log(`Índice atualizado: ${file}`);
      return;
    }

    default:
      throw new Error(`Comando desconhecido: memory ${command}. Veja: agentwsmmga memory --help`);
  }
}
