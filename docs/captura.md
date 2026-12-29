# Captura de sessões

A captura acompanha as sessões do Claude Code, grava **só metadados** num journal local e identifica **candidatos a memória** quando você deixa clara a intenção de registrar algo. Nada sai da máquina e nada é aprovado sozinho: o candidato só vira memória `proposed` quando você promove, e só vira `approved` quando você aprova.

Vem **desligada**. Para começar:

```bash
agentwsmmga capture on          # liga (só metadados)
agentwsmmga capture install     # instala os hooks no ~/.claude/settings.json
agentwsmmga capture import      # opcional: traz os últimos 7 dias dos logs
```

Abra uma nova sessão do Claude Code para os hooks carregarem. Tudo isso também dá para fazer no painel (`agentwsmmga ui`), pelo botão **Captura** no cabeçalho.

## Como funciona

```
Claude Code ─┬─ hooks oficiais ─► agentwsmmga capture hook ─┐
             └─ logs JSONL ─────► capture import ───────────┤
agentwsmmga memory add/status ─────────────────────────────┤  CaptureEvent v1
                                                            ▼
                         filtro de segredos ─► journal (~/.agentwsmmga/capture/sessions)
                                                            │
                                    extractors por regras (sem IA, locais)
                                                            ▼
                                caixa de entrada (~/.agentwsmmga/capture/inbox)
                                                            │ você promove
                                                            ▼
                                memória proposed no repositório ─► você aprova
```

- **Adapters por ferramenta, contrato único.** O do Claude Code tem duas entradas: os hooks (na hora) e os logs (histórico e sessões sem hook). O mesmo evento vindo das duas não duplica. Codex e Gemini entram depois, cada um com o próprio adapter.
- **Hooks que nunca atrapalham.** Rodam com `async: true` e `timeout: 10`, sempre saem com código 0 e não escrevem nada no stdout (no `UserPromptSubmit` e no `SessionStart`, o stdout viraria contexto do Claude). Usam caminhos absolutos do `node` e da CLI, porque o app desktop nem sempre tem o PATH do terminal. Quando o `node` vem de uma pasta com versão (ex.: `/opt/homebrew/Cellar/node/26.3.1/bin/node`), o hook usa o link estável que aponta pro mesmo binário (ex.: `/opt/homebrew/bin/node`), então um `brew upgrade node` não quebra a captura. Sem link estável (ex.: nvm), rode `agentwsmmga capture install` de novo depois de trocar de versão.
- **Journal fora do repositório**, um arquivo por sessão, com permissão `600`. Guarda referências ao log original (arquivo, linha, `uuid`), que nunca é alterado. Sessões sem eventos há mais de 30 dias são apagadas (`capture prune`, ou sozinho no início de cada sessão).

## O que é capturado

| Evento | Hook do Claude Code | Logs | Guarda |
| --- | --- | --- | --- |
| `session.start` / `session.end` | `SessionStart` / `SessionEnd` | primeira linha | origem (`startup`, `resume`, `compact`...) ou motivo do fim |
| `prompt.user` | `UserPromptSubmit` | mensagens do usuário | tamanho; trecho só com trechos ligados |
| `response.agent` | `Stop` | — | tamanho; trecho só com trechos ligados |
| `skill.invoke` | `PreToolUse` (`Skill`) ou comando digitado (`/agent-wsmmga-...`) no `UserPromptSubmit` | `tool_use` ou `<command-name>` | nome, pack e `via: comando` quando digitado (sem os argumentos) |
| `subagent.start` / `subagent.stop` | `PreToolUse` (`Agent`) / `SubagentStop` | `tool_use` | tipo, pack, descrição curta |
| `change.files` | `PostToolUse` (`Edit`, `Write`...) | `tool_use` | **só o caminho** do arquivo |
| `change.commit` | `PostToolUse` (`Bash` com `git commit`) | `tool_use` | assunto do commit |
| `context.compact` | `PreCompact` | `compact_boundary` | manual ou automática |
| `memory.proposed` / `memory.decided` | — | — | vêm da própria CLI e do painel |
| falhas | — | — | `~/.agentwsmmga/capture/errors.jsonl`, visíveis no painel |

Nunca são guardados: conteúdo de arquivos, saída de ferramentas, comandos inteiros.

## Candidatos a memória

Os extractors só olham **pedidos do usuário** e só reagem a intenção explícita:

- pedido para registrar: "lembra disso", "registra como decisão", "anota isso", "remember this";
- regra: "a regra é", "regra de negócio:", "a partir de agora", "daqui pra frente";
- decisão: "decidimos", "ficou decidido", "vamos usar", "we decided".

O tipo é sugerido pelas palavras da frase (regra de negócio, preferência, design de jogo; senão, decisão) e o pack é o da última skill chamada na sessão. Texto colado (`<pasted_content>`), comandos e lembretes do sistema são ignorados. Conteúdo repetido não vira candidato de novo.

Na caixa de entrada (aba **Memórias** do painel, ou `agentwsmmga capture inbox`), você edita título, texto, tipo e escopo, e **promove** ou **descarta**. Ao promover:

- a memória nasce `proposed`, com a tag `captura`, `source` legível e `origin: capture:<ferramenta>:<sessão>:<evento>`;
- vai para o repositório de origem; se ele não existe mais (ou é uma conversa avulsa do app), só pode ir para o global;
- conteúdo igual a uma memória ativa é recusado (dá para forçar), e memórias parecidas aparecem como aviso;
- **propostas capturadas ficam fora do `agentwsmmga context`** até você aprovar: trecho de conversa não vira instrução de agente sem o seu aval.

A deduplicação vale para todo o Memory Engine: `memory add` recusa conteúdo igual a uma memória ativa (`--allow-duplicate` força) e avisa quando há uma parecida.

## Privacidade e controle

- **Trechos desligados por padrão.** Com `agentwsmmga capture on --excerpts` (ou a caixa no painel), pedidos e respostas guardam até 500 caracteres, já filtrados.
- **Filtro de segredos** em todo texto antes de gravar: chaves de API (`sk-`, `ghp_`, `AKIA`, `xox`...), JWT, chaves privadas, URLs com senha, `Bearer`, pares `senha=`/`token:`, cartões, CPF e sequências longas com cara de chave aleatória.
- **Desligar:**
  - tudo: `agentwsmmga capture off` (os hooks ficam, mas não gravam);
  - num repositório: `agentwsmmga capture off --repo <pasta>` (cria `.agentwsmmga/capture.json`, que pode ir para o git);
  - por variável: `AGENTWSMMGA_CAPTURE=0` (ou `1` para forçar ligada).
- **Remover os hooks:** `agentwsmmga capture uninstall` tira só as entradas marcadas com `# agentwsmmga-capture`. A instalação faz merge preservando seus outros hooks e guarda backup em `settings.json.agentwsmmga-bak`; um `settings.json` ilegível nunca é sobrescrito.
- No escopo de projeto (`--scope project`), os hooks vão para `.claude/settings.local.json`, que é pessoal e fica fora do git.

## Comandos

```bash
agentwsmmga capture status                    # ligada?, hooks, journal, falhas
agentwsmmga capture on [--excerpts] | off [--repo <pasta>] | excerpts on|off
agentwsmmga capture install|uninstall [--scope global|project] [--dir <pasta>]
agentwsmmga capture import [--days 7] [--extract]
agentwsmmga capture sessions [--days 7] [--format json]
agentwsmmga capture inbox [--all] | promote <id> [--type --title --scope repo|global] | discard <id>
agentwsmmga capture prune
```

## No painel

- **Cabeçalho:** botão **Captura** com o estado, candidatos pendentes e falhas. Abre um menu para ligar e desligar, guardar trechos, instalar os hooks globais, importar os últimos 7 dias e ver as falhas.
- **Atividade (Profissional):** cada sessão mostra os contadores dos eventos (pedidos, skills, delegações, arquivos, commits, compactações ⚡), e a seção **Sessões capturadas** lista todas as sessões do journal com a linha do tempo de cada uma e a fonte de cada evento (hook ou transcript). No topo dela aparece quantos chats usaram agente, com filtro **Com agente** e **Sem agente**. Sessões sem nenhum pedido ficam fora da conta.
- **Memórias:** a **Caixa de entrada** no topo, e o selo **capturada** nas memórias que vieram dela.
- **Agentes instalados:** cada local mostra se os hooks da captura estão instalados, com botão para instalar ou remover.

## Ainda não

- Adapters do Codex e do Gemini: dependem de levantar o que cada um oferece localmente.
- Painel lateral de detalhes por agente e a compactação na sala em pixel art.
