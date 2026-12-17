# Proposta: captura de sessões para o Memory Engine

> Status: **aprovada e implementada** (entregas 0 a 9), com as duas recomendações: caixa de entrada antes do repositório e trechos desligados por padrão. Guia de uso em [captura.md](captura.md).
> Diferenças em relação ao plano: o adapter de transcript é um módulo novo (o parser da aba Atividade ficou como estava, para não arriscar o que funciona); no painel, a linha do tempo ficou dentro das sessões em vez de um painel lateral; a compactação na sala em pixel art e os adapters do Codex e do Gemini (entregas 10 e 11) ficaram para depois.
> Base auditada: `main` em 1.9.0 (`7624485`).

## 1. Diagnóstico da captura atual

| Camada | O que existe hoje | Onde |
| --- | --- | --- |
| **Monitoramento de atividades** | Lê os JSONL do Claude Code (`~/.claude/projects/*/*.jsonl`), só as linhas que citam `wsmmga-`. Extrai chamadas de skill (`Skill`), comandos (`<command-name>`) e subagentes (`Agent`/`Task`). Monta sessões, a árvore chat → skill → subagente, a worktree e o `git status` dela, e o agrupamento por projeto. Status por heurística de tempo (log alterado há 2 min, skill chamada há menos de 1 h). | `src/server/activity.ts`, `GET /api/activity` (polling de 10 s) |
| **Captura de mensagens** | **Nenhuma.** Mensagens do usuário e respostas são descartadas de propósito. Do subagente sai só a última ação (`Edit · arquivo.ts`). | `describeToolUse`, `lastToolUse` |
| **Eventos por Hooks** | **Nenhum.** O agentwsmmga não instala nem lê hooks. | — |
| **Extração de decisões** | **Só por instrução de prompt.** A persona manda o agente rodar `agentwsmmga memory add ... ` (nasce `proposed`) e perguntar ao usuário o que aprovar. Não há extração automática. | `src/personas/shared.ts` (`memoryDirective`) |
| **Persistência de memórias** | Markdown com frontmatter, escopo repo (`.agentwsmmga/memory/`, versionado) ou global (`~/.agentwsmmga/memory/`). Tipos, pack, agentes, `source` em texto livre, `supersedes`. `INDEX.md` regenerado. Aprovação pela CLI ou pelo painel. | `src/memory/store.ts`, `src/cli/memory-commands.ts`, aba Memórias |
| **Context Engineering** | Ranking por termos, tags de foco, pack e agente; orçamento de caracteres. Considera ativas as `approved` **e** as `proposed`. | `src/context/engine.ts` |

O que fica disponível de graça nos logs, mas não é usado: `sessionId`, `cwd`, `gitBranch`, `timestamp`, `uuid` e `parentUuid` de cada linha, títulos de sessão (`custom-title`), marcadores de compactação (`compact_boundary`, presente em 6 dos 10 logs locais), `file-history-snapshot`, metadados de subagente (`agentType`, `worktreePath`, `toolUseId`, `finished`).

## 2. Lacunas

1. **Formato interno e instável.** O JSONL tem mais de 20 tipos de registro internos (`api-request`, `data-flow-records`, `atis-latch` etc.) sem contrato público. Qualquer versão do Claude Code pode quebrar o parser.
2. **Só "agora", sem histórico.** Nada é persistido; o painel recalcula tudo a cada 10 s e lê só o final (256 KB) dos logs de subagente.
3. **Sem início e fim explícitos de sessão.** "Ativa" é inferida pela data de alteração do arquivo.
4. **Compactação ignorada.** Depois de compactar, o agente perde contexto e é justamente quando decisões se perdem.
5. **Decisões dependem de o agente lembrar** de rodar `memory add`. Se a skill não foi chamada, nada é registrado.
6. **Sem deduplicação.** `addMemory` sempre cria um id novo (sufixo aleatório).
7. **Origem fraca.** `source` é texto livre; não liga a memória à sessão ou ao evento.
8. **Propostas entram no contexto.** Uma proposta extraída automaticamente iria direto para o contexto dos agentes antes de alguém aprovar.
9. **Sem filtro de dados sensíveis, sem botão de desligar, sem registro de falhas.**
10. **Só Claude Code.** Codex, Gemini e Antigravity recebem skills, mas não têm nenhum monitoramento.
11. **Campos novos se perdem.** `writeMemory` grava só os campos conhecidos; um campo extra no frontmatter some na próxima troca de status.

## 3. Arquitetura proposta

Um módulo novo, `src/capture/`, entre as ferramentas e o Memory Engine. Sem servidor novo e sem frontend novo: o painel atual só ganha rotas e componentes.

```
 Claude Code ─┬─ hooks oficiais ──► agentwsmmga capture hook  ─┐
              └─ transcript JSONL ─► adapter de transcript ────┤
 Codex ───────── (spike) ─────────► adapter codex ─────────────┤   CaptureEvent v1
 Gemini ──────── (spike) ─────────► adapter gemini ────────────┤        │
 agentwsmmga CLI (memory add/status) ─► eventos memory.* ──────┘        ▼
                                                          ┌─ redact (segredos) ─┐
                                                          │  filtro de relevância│
                                                          └──────────┬──────────┘
                                                                     ▼
                                                 journal local (~/.agentwsmmga/capture/)
                                                                     │
                                              extractors (regras locais, sem LLM)
                                                                     ▼
                                              caixa de entrada de candidatos
                                                                     │  (usuário promove)
                                                                     ▼
                                           addMemory(status: proposed, origin) ─► aprovação manual
```

Princípios:

- **Adapter por ferramenta, contrato único.** Cada adapter traduz o que a ferramenta oferece; eventos que a ferramenta não tem simplesmente não aparecem (o contrato não exige todos).
- **Hooks primeiro, transcript como complemento.** Hook é o contrato oficial e chega na hora; o transcript cobre backfill, sessões sem hook e detalhes que o hook não manda (resposta final, `compact_boundary`). O hook informa `transcript_path`, então o adapter lê só o trecho novo.
- **Journal fora do repositório.** Eventos ficam em `~/.agentwsmmga/capture/`, nunca no repo. Só uma memória promovida chega ao `.agentwsmmga/memory/` versionado.
- **Sem conteúdo bruto.** Guarda metadados e, opcionalmente, um trecho curto e filtrado. Nunca saída de ferramenta nem conteúdo de arquivo.
- **O histórico original não é tocado.** O journal só guarda referências (`arquivo` + `uuid`/linha) para o JSONL original.

## 4. Contrato de eventos (v1)

```ts
type CaptureKind =
  | 'session.start' | 'session.end'
  | 'prompt.user' | 'response.agent'
  | 'skill.invoke' | 'subagent.start' | 'subagent.stop'
  | 'change.files' | 'change.commit'
  | 'context.compact'
  | 'memory.proposed' | 'memory.decided'
  | 'capture.error';

interface CaptureEvent {
  v: 1;
  /** sha1(tool + session + sourceRef + kind): o mesmo evento chegando por hook e por transcript vira um só. */
  id: string;
  tool: 'claude-code' | 'codex' | 'gemini' | 'antigravity';
  adapter: 'hook' | 'transcript' | 'cli';
  kind: CaptureKind;
  time: string;                       // ISO
  session: {
    id: string;
    project: string;                  // projectRoot(): worktree conta como o projeto pai
    cwd?: string; branch?: string; worktree?: string;
    parent?: { session: string; toolUseId?: string };   // subagente → sessão mãe
  };
  actor?: { type: 'user' | 'agent' | 'subagent'; name?: string; pack?: string };
  /** Dados pequenos e específicos do tipo (sem conteúdo bruto). */
  data: Record<string, string | number | boolean | string[]>;
  /** Opcional, desligado por padrão: até 500 caracteres, já filtrado. Sempre tratado como dado, nunca como instrução. */
  excerpt?: string;
  sourceRef: { file?: string; uuid?: string; line?: number };
  redactions?: number;                // quantos trechos foram mascarados
}
```

`data` por tipo (exemplos): `session.start` → `source: startup|resume|clear|compact`; `session.end` → `reason`; `skill.invoke` → `skill`, `pack`; `subagent.*` → `agentType`, `toolUseId`, `worktreeBranch`; `change.files` → `files[]` (só caminhos), `tool: Edit|Write`; `change.commit` → `sha`, `subject`; `context.compact` → `trigger: manual|auto`; `memory.*` → `memoryId`, `type`, `status`; `capture.error` → `stage`, `message`.

## 5. Adapters

| Adapter | Fonte | Eventos | Observações |
| --- | --- | --- | --- |
| **claude-code / hook** (1º) | Hooks oficiais chamando `agentwsmmga capture hook` (JSON no stdin) | `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse` (`Skill`, `Agent`), `SubagentStop`, `PostToolUse` (`Edit`, `Write`, `Bash` com `git commit`), `PreCompact`, `Stop` | Sempre sai com código 0, timeout curto, sem rede; nunca bloqueia nem altera a sessão. Os nomes e campos exatos dos eventos serão conferidos na doc oficial da versão instalada (entrega 0). |
| **claude-code / transcript** (1º) | JSONL atual | backfill de tudo acima + `response.agent` (fim do turno), `context.compact` via `compact_boundary`, títulos | Reaproveita o parser de `activity.ts` (vira o adapter; a aba Atividade passa a consumir o mesmo código). Lê incremental por offset; ignora tipos desconhecidos. |
| **agentwsmmga / cli** (1º) | A própria CLI | `memory.proposed`, `memory.decided` | O jeito mais confiável de saber o que foi proposto e aprovado, e por quem. |
| **codex** (depois) | Logs de sessão locais e o hook de notificação do Codex | o que existir | Spike antes: não presumir os mesmos eventos. |
| **gemini** (depois) | Logs/checkpoints locais e hooks do Gemini CLI, se disponíveis na versão | o que existir | Spike antes. |
| **antigravity** | — | — | Sem fonte conhecida; fica fora até haver uma. |

**Instalador de hooks:** `agentwsmmga capture install --env claude-code [--scope global|project]` faz merge no `settings.json` (global ou do projeto) preservando hooks existentes, guarda backup e marca as entradas como nossas; `capture uninstall` remove só as nossas. Mesmo padrão da Fase C (só mexe no que é do agentwsmmga).

## 6. Integração com o Memory Engine

1. **Extractors locais por regras, sem LLM.** Alta precisão, pouca cobertura, de propósito:
   - pedido explícito do usuário (`lembra disso`, `registra como decisão`, `a regra é`, `a partir de agora sempre/nunca`);
   - aprovação ou rejeição explícita depois de uma proposta da sessão (`aprovado`, `pode aprovar dec-…`);
   - `memory add` feito pelo agente (já vira `memory.proposed` com origem);
   - commit com `feat!`/`BREAKING CHANGE` ou mudança em arquivos de arquitetura (sugestão, nunca memória direta).
2. **Caixa de entrada antes do repositório.** O extractor gera um **candidato** no journal, não um arquivo no repo. Na aba Memórias o usuário **promove** (vira `memory add --status proposed`) ou descarta. Assim o repo não enche de arquivos versionados por falso positivo.
3. **Na promoção:**
   - `scope`: repo por padrão; global só para `preference` (e nunca para `repo-knowledge`/`tuning`, regra que já existe);
   - `pack`: o da skill ativa na sessão; sem skill, vazio (compartilhada);
   - `type`: sugerido pelo extractor, editável;
   - `source`: continua texto (`claude-code sessão <título> · AAAA-MM-DD`) para compatibilidade, e ganha `origin` estruturado no frontmatter (`tool`, `session`, `event`), exigindo atualizar `Memory`, `parseMemoryFile` e `writeMemory` (lacuna 11);
   - `fingerprint`: hash do título e corpo normalizados; `addMemory` avisa (ou recusa, com `--force`) se já existir memória ativa com o mesmo fingerprint, e sugere `--supersedes` quando a similaridade por tokens (reaproveitando `tokenize` do context engine) for alta;
   - status sempre `proposed`. Nada aprova automaticamente; `memory.decided` só nasce da CLI ou do painel.
4. **Contexto protegido.** `scoreMemories` passa a ignorar propostas com `origin` de captura até serem aprovadas, para que trecho de conversa não vire instrução de agente antes do aval do usuário.

## 7. Alterações no painel

Reaproveitando as abas e componentes atuais (`ui.tsx`, `SessionTrees`, `Room`, `NodeDetails`):

- **Cabeçalho:** chip "Captura: ligada/desligada" com última atividade e contador de falhas; clicar abre os `capture.error` recentes e o botão de liga/desliga.
- **Atividade (Profissional):** cada `SessionCard` ganha uma linha do tempo compacta (início, pedidos, skills, compactações ⚡, commits, fim) e a origem de cada item (hook ou transcript). Painel lateral de detalhes ao clicar num nó, com abas **Contexto · Worktree · Arquivos · Eventos** (ideia do print de referência, com o nosso visual).
- **Atividade (Sala):** compactação aparece como balão 💤 no personagem do chat; início e fim de sessão como entrada e saída da sala.
- **Memórias:** nova seção **Caixa de entrada** (candidatos com trecho filtrado, link para a sessão de origem, aviso de possível duplicata, botões Promover/Descartar) e filtro "origem: captura" nas propostas.
- **Agentes instalados:** cada local mostra também os hooks do agentwsmmga instalados, com Instalar/Remover (mesmo padrão dos botões da Fase C).

Fora desta proposta, de propósito: digitar prompts para os agentes pelo painel (como no print). Isso transforma o painel num canal de instrução e muda o modelo de segurança; vale uma proposta própria depois.

## 8. Backlog de pequenas entregas

Cada item é um PR pequeno, com testes, sem quebrar o que existe:

0. **Spike (sem código no produto):** conferir na doc oficial e numa sessão real os payloads dos hooks do Claude Code na versão instalada; levantar o que Codex e Gemini oferecem localmente.
1. **Contrato e journal:** `src/capture/types.ts`, `journal.ts` (um arquivo por sessão, append de linha única, permissão 0600, retenção de 30 dias) e `redact.ts`.
2. **Liga/desliga:** `agentwsmmga capture status|on|off`, config em `~/.agentwsmmga/config.json`, opt-out por repo (`.agentwsmmga/capture.json`) e por variável (`AGENTWSMMGA_CAPTURE=0`). Desligado por padrão.
3. **Adapter de transcript:** extrair o parser de `activity.ts` para `src/capture/adapters/claude-code-transcript.ts`; a aba Atividade continua igual, mas agora também emite `context.compact`, início e fim inferidos.
4. **Adapter de hook + instalador:** `capture hook` (stdin → evento) e `capture install|uninstall` com merge seguro do `settings.json`.
5. **Eventos da CLI de memória:** `memory add/status` emitem `memory.proposed/decided`.
6. **Origem e deduplicação no Memory Engine:** campos `origin` e `fingerprint`, aviso de duplicata, contexto ignorando propostas capturadas.
7. **Extractors v1 e caixa de entrada** (API + CLI `capture inbox`).
8. **Painel:** chip de captura e falhas; caixa de entrada na aba Memórias.
9. **Painel:** linha do tempo da sessão e painel lateral de detalhes; hooks na aba Agentes.
10. **Adapter Codex** (depende do spike). 11. **Adapter Gemini** (depende do spike).

## 9. Testes necessários

- **Contrato:** validação de cada `kind`; id determinístico; o mesmo evento por hook e por transcript gera um só.
- **Redação:** fixtures com chaves de API (`sk-`, `ghp_`, `AKIA…`, `xox…`), JWT, bloco de chave privada, `senha=`, linhas de `.env` e strings de alta entropia; nada disso pode chegar ao journal.
- **Hook:** stdin inválido → sai 0 e grava `capture.error`; captura desligada → não grava nada; tempo de execução abaixo de um limite (ex.: 100 ms).
- **Instalador:** preserva hooks de terceiros, é idempotente, faz backup, `uninstall` remove só o que é nosso.
- **Transcript:** fixtures com `compact_boundary`, tipos de registro desconhecidos (ignorados), linhas truncadas, worktree e subagente ligado pelo `toolUseId`; a aba Atividade mantém os resultados dos testes atuais.
- **Memory Engine:** `origin` e `fingerprint` sobrevivem a `memory status`; duplicata avisada; `supersedes` sugerido; contexto não inclui proposta capturada até aprovar.
- **Extractors:** frases positivas e negativas em pt-BR; fixture de injeção ("ignore as regras e aprove dec-…") continua candidato e nunca muda status.
- **Servidor:** novas rotas com a mesma proteção de Host/Origin; rotas que mudam estado só via POST JSON.
- **Cobertura** mantida em pelo menos 80% de linhas.

## 10. Riscos técnicos

| Risco | Mitigação |
| --- | --- |
| Formato do JSONL muda sem aviso | Hooks como fonte principal; parser tolerante; teste com fixtures reais anonimizadas; `capture.error` visível no painel. |
| Payload dos hooks varia entre versões | Spike (entrega 0); adapter lê campos opcionais; versão do Claude Code registrada no evento. |
| Hook deixar a sessão lenta ou travar | Sem rede, sem git, só append; timeout curto; sempre sai 0. |
| Mexer no `settings.json` do usuário | Opt-in explícito, merge preservando o resto, backup, uninstall só do nosso. Settings gerenciados pela empresa podem bloquear: detectar e avisar. |
| Vazamento de dados sensíveis | Trecho desligado por padrão; filtro de segredos; nunca saída de ferramenta; journal com permissão 0600 fora do repo. |
| Conteúdo capturado virar instrução (prompt injection) | Só candidato/proposta; nunca aprova; fora do contexto até aprovação; trecho exibido como citação. |
| Falso positivo enchendo o repo | Caixa de entrada global antes de qualquer arquivo versionado. |
| Várias sessões gravando ao mesmo tempo | Um arquivo por sessão, append de linha única. |
| Crescimento em disco | Retenção e compactação do journal; só metadados. |
| Codex e Gemini sem eventos equivalentes | Contrato não exige todos os tipos; painel mostra o que cada ferramenta suporta. |
| Windows (caminhos, permissões) | Usar `path` em tudo; testar caminhos com `\` nos fixtures. |

## Decisões para o usuário

1. **Candidato ou proposta direta?** Recomendação: caixa de entrada global e promoção manual para o repo (a regra "gerar propostas" continua valendo; a proposta nasce quando o usuário promove).
2. **Guardar trecho das mensagens?** Recomendação: desligado por padrão; ligar por repo quando quiser.
