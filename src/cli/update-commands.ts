import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// @ts-ignore - enquirer não publica tipos compatíveis com os imports nomeados
import { Confirm, Input } from 'enquirer';
import {
  Installation, UpdateReport, changelogSince, compareVersions, envGroups, findInstallations, leftOutProjects, rollback, updateSkills
} from '../update/core';
import { readActivity } from '../server/activity';
import { parseArgs, splitList } from './args';

export const REPO = 'ericwsmmga/agentwsmmga';
/** Tarball da tag da versão aprovada: o main pode estar à frente da última versão publicada. */
export function tarballFor(version: string): string {
  return `https://codeload.github.com/${REPO}/tar.gz/refs/tags/v${version.replace(/^v/, '')}`;
}

export function printUpdateHelp() {
  console.log(`
Uso: agentwsmmga update [opções]

Atualiza a CLI pelo GitHub e gera as skills de novo, mantendo o nome, o tom, os packs e os ambientes
de cada instalação (lidos das próprias skills). Sempre pergunta antes e faz backup das skills.

Opções:
  --check               Só mostra a versão, as novidades e as instalações encontradas (não muda nada)
  --yes                 Não pergunta (para scripts e agentes que já pediram o ok ao usuário)
  --skills-only         Não atualiza a CLI; só gera as skills de novo com a versão atual
  --rollback            Volta as skills e os subagentes ao último backup
  --dir <pastas>        Projetos a incluir, separados por vírgula (padrão: a pasta atual; o global entra sempre)
  --format <md|json>    Formato de saída (padrão: md)

Backups: ${path.join('~', '.agentwsmmga', 'backups')} (os 5 mais recentes).
`);
}

export interface Latest {
  version: string;
  changelog?: string;
}

/** Versão do release do GitHub; só aceita x.y.z, porque ela vai para a URL e, no Windows, para o shell do npm. */
export function releaseVersion(data: any): string | undefined {
  const match = /^v?(\d+\.\d+\.\d+)$/.exec(String(data?.tag_name ?? ''));
  return match?.[1];
}

/**
 * Como chamar o npm. No Windows ele é npm.cmd, e o Node (desde 18.20/20.12) só roda .cmd com shell;
 * por isso os argumentos são só constantes e a versão validada por releaseVersion.
 */
export function npmInvocation(platform: NodeJS.Platform = process.platform): { command: string; shell: boolean } {
  return platform === 'win32' ? { command: 'npm.cmd', shell: true } : { command: 'npm', shell: false };
}

export async function fetchLatest(): Promise<Latest | undefined> {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
    if (!res.ok) return undefined;
    const version = releaseVersion(await res.json());
    if (!version) return undefined;
    let changelog: string | undefined;
    try {
      const raw = await fetch(`https://raw.githubusercontent.com/${REPO}/main/CHANGELOG.md`);
      if (raw.ok) changelog = await raw.text();
    } catch {
      // sem changelog: segue só com a versão
    }
    return { version, changelog };
  } catch {
    return undefined;
  }
}

async function confirm(message: string, yes: boolean): Promise<boolean> {
  if (yes) return true;
  if (!process.stdin.isTTY) return false;
  try {
    return await new Confirm({ message, initial: true }).run();
  } catch {
    return false;
  }
}

const tilde = (p: string) => p.startsWith(os.homedir()) ? '~' + p.slice(os.homedir().length) : p;

function describe(i: Installation): string {
  const where = i.scope === 'global' ? 'global' : `projeto ${tilde(i.location)}`;
  const who = (i.name && i.tone ? `${i.name}, tom ${i.tone}` : 'nome ou tom não encontrado') + `, modo ${i.autonomy === 'guiada' ? 'guiado' : 'autônomo'}`;
  return `${i.pack} · ${where} · ${envGroups(i, os.homedir()).join(', ')} · ${who}`;
}

/** Aviso das instalações de projeto que este update não vai tocar. */
function printLeftOut(leftOut: Installation[], out: (msg: string) => void) {
  if (!leftOut.length) return;
  const dirs = [...new Set(leftOut.map(i => i.location))];
  out(`\n⚠️  ${dirs.length} projeto(s) com skills do agentwsmmga ficaram de fora (o update só pega o global, a pasta atual e --dir):`);
  for (const d of dirs) out(`  - ${tilde(d)}`);
  out(`  Para incluir: agentwsmmga update --dir ${dirs.map(d => JSON.stringify(d)).join(',')}`);
}

/** Projetos vistos nos logs do Claude Code nos últimos 30 dias (os mesmos que o painel conhece). */
async function knownProjects(): Promise<string[]> {
  try {
    const claudeHome = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    return (await readActivity({ claudeHome, days: 30 })).projects;
  } catch {
    return [];
  }
}

function printReport(r: UpdateReport) {
  console.log(`\nSkills geradas de novo em ${r.installations.length} instalação(ões).`);
  const list = (title: string, files: string[]) => {
    if (!files.length) return;
    console.log(`${title} (${files.length}):`);
    for (const f of files) console.log(`  - ${tilde(f)}`);
  };
  list('Alteradas', r.changed);
  list('Criadas', r.created);
  list('Removidas (nomes antigos)', r.removed);
  console.log(`Sem mudança: ${r.unchanged}`);
  for (const s of r.skipped) console.log(`Pulada (sem nome ou tom; gere com --name e --tone): ${describe(s)}`);
  console.log(r.backup
    ? `Backup: ${tilde(r.backup)} (desfaça com: agentwsmmga update --rollback)`
    : 'Nada mudou, então nenhum backup foi guardado.');
  console.log('Se as skills não aparecerem, abra uma nova sessão do agente.');
}

/** Pergunta nome e tom que faltarem (só no terminal interativo). */
async function fillMissing(installs: Installation[], yes: boolean): Promise<void> {
  if (yes || !process.stdin.isTTY) return;
  for (const i of installs) {
    if (i.name && i.tone) continue;
    try {
      i.name ||= (await new Input({ message: `Nome para ${describe(i)}:` }).run()).trim() || undefined;
      i.tone ||= (await new Input({ message: `Tom de voz para ${describe(i)}:`, initial: 'direto' }).run()).trim() || undefined;
    } catch {
      return;
    }
  }
}

/** Caminho do index.js da instalação global, para rodar o código novo depois do npm install. */
export function installedBin(): string | undefined {
  const npm = npmInvocation();
  const res = spawnSync(npm.command, ['root', '-g'], { encoding: 'utf8', shell: npm.shell });
  if (res.status !== 0) return undefined;
  const bin = path.join(res.stdout.trim(), 'agentwsmmga', 'dist', 'index.js');
  return fs.existsSync(bin) ? bin : undefined;
}

type Stdio = 'inherit' | (number | 'inherit')[];

/** Rede, processos e caminho do binário: injetáveis para os testes. */
export interface UpdateDeps {
  fetchLatest: () => Promise<Latest | undefined>;
  run: (command: string, args: string[], stdio: Stdio, shell?: boolean) => { status: number | null };
  installedBin: () => string | undefined;
  knownProjects: () => Promise<string[]>;
  platform: NodeJS.Platform;
}

const defaultDeps: UpdateDeps = {
  fetchLatest,
  run: (command, args, stdio, shell = false) => spawnSync(command, args, { stdio, shell }),
  installedBin,
  knownProjects,
  platform: process.platform
};

export async function runUpdate(args: string[], currentVersion: string, overrides: Partial<UpdateDeps> = {}) {
  const deps = { ...defaultDeps, ...overrides };
  const parsed = parseArgs(args, ['check', 'yes', 'skills-only', 'rollback', 'help']);
  if (parsed.booleans.has('help')) return printUpdateHelp();
  const json = parsed.flags.format === 'json';
  const yes = parsed.booleans.has('yes');
  const home = os.homedir();
  const projects = [process.cwd(), ...splitList(parsed.flags.dir)].map(p => path.resolve(p));

  if (parsed.booleans.has('rollback')) {
    const result = rollback();
    if (json) return console.log(JSON.stringify(result ?? null, null, 2));
    if (!result) {
      console.log('Nenhum backup encontrado.');
      process.exitCode = 1;
      return;
    }
    console.log(`Backup restaurado: ${tilde(result.backup)}`);
    console.log(`Restaurados: ${result.restored.length} · removidos (criados pelo update): ${result.removed.length}`);
    console.log(`A versão da CLI não muda. Para voltar a uma versão: npm install -g https://codeload.github.com/${REPO}/tar.gz/refs/tags/v<versão>`);
    return;
  }

  /** Recusa sem mudar nada; no JSON, a resposta continua sendo JSON. */
  const refuse = (message: string) => {
    const full = process.stdin.isTTY ? message : `${message} Terminal não interativo: confirme com --yes.`;
    if (json) console.log(JSON.stringify({ ok: false, message: full }, null, 2));
    else console.log(full);
    process.exitCode = 1;
  };

  const installs = findInstallations(home, projects);
  const leftOut = leftOutProjects(home, projects, await deps.knownProjects());
  const skillsOnly = parsed.booleans.has('skills-only');
  const latest = skillsOnly ? undefined : await deps.fetchLatest();
  const behind = !!latest && compareVersions(latest.version, currentVersion) > 0;
  const notes = behind && latest?.changelog ? changelogSince(latest.changelog, currentVersion) : '';

  if (parsed.booleans.has('check')) {
    if (json) {
      return console.log(JSON.stringify({
        current: currentVersion, latest: latest?.version ?? null, behind, notes, installations: installs, leftOut
      }, null, 2));
    }
    console.log(`Versão instalada: v${currentVersion}`);
    if (!skillsOnly) console.log(latest ? `Última no GitHub: v${latest.version}${behind ? ' (atualização disponível)' : ' (em dia)'}` : 'Não foi possível consultar o GitHub.');
    if (notes) console.log(`\nNovidades:\n${notes}`);
    console.log(installs.length ? '\nInstalações encontradas:' : '\nNenhuma skill do agentwsmmga encontrada.');
    installs.forEach(i => console.log(`  - ${describe(i)}`));
    printLeftOut(leftOut, console.log);
    return;
  }

  if (!skillsOnly) {
    // No JSON, só a resposta final vai para o stdout; avisos e a saída do npm vão para o stderr.
    const info = json ? console.error : console.log;
    if (!latest) {
      info('Não foi possível consultar o GitHub; seguindo só com as skills da versão atual.');
    } else if (behind) {
      info(`Versão instalada: v${currentVersion} · nova: v${latest.version}`);
      if (notes) info(`\nNovidades:\n${notes}\n`);
      if (!await confirm(`Instalar a v${latest.version} e gerar as skills de novo?`, yes)) {
        refuse('Nada foi alterado.');
        return;
      }
      const tarball = tarballFor(latest.version);
      const npm = npmInvocation(deps.platform);
      const install = deps.run(npm.command, ['install', '-g', tarball], json ? [0, 2, 2] : 'inherit', npm.shell);
      if (install.status !== 0) {
        const message = `A instalação falhou. Rode você mesmo: npm install -g ${tarball}`;
        if (json) console.log(JSON.stringify({ ok: false, message }, null, 2));
        else console.error(`\n${message}`);
        process.exitCode = 1;
        return;
      }
      // O processo atual ainda tem as personas antigas: as skills saem do binário recém-instalado.
      const bin = deps.installedBin();
      const rest = ['update', '--skills-only', '--yes', ...(parsed.flags.dir ? ['--dir', parsed.flags.dir] : []), ...(json ? ['--format', 'json'] : [])];
      const run = bin ? deps.run(process.execPath, [bin, ...rest], 'inherit') : deps.run('agentwsmmga', rest, 'inherit');
      if (run.status !== 0) process.exitCode = run.status ?? 1;
      return;
    } else {
      info(`✅ A CLI já está na versão mais recente (v${currentVersion}).`);
    }
  }

  if (!installs.length) {
    printLeftOut(leftOut, json ? console.error : console.log);
    if (json) return console.log(JSON.stringify(null));
    console.log('Nenhuma skill do agentwsmmga encontrada para gerar de novo. Gere com: agentwsmmga');
    return;
  }

  if (!json) {
    console.log('\nInstalações encontradas:');
    installs.forEach(i => console.log(`  - ${describe(i)}`));
  }
  printLeftOut(leftOut, json ? console.error : console.log);
  if (!await confirm('Gerar as skills de novo com a versão atual (com backup antes)?', yes)) {
    refuse('Nada foi alterado.');
    return;
  }
  await fillMissing(installs, yes);
  const report = updateSkills(home, installs, undefined, projects);
  if (json) return console.log(JSON.stringify(report, null, 2));
  printReport(report);
}
