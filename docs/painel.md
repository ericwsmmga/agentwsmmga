# Painel local

```bash
agentwsmmga ui                 # abre http://127.0.0.1:4545 no navegador
agentwsmmga ui --port 0        # porta livre
agentwsmmga ui --repo ~/meu-jogo --no-open
```

Painel em React para ver e manipular os agentes da sua máquina. O servidor é o próprio `agentwsmmga` (só `node:http`, sem dependências novas) e serve o build que vem no pacote, em `dist/web`.

## Abas

| Aba | O que mostra | De onde vem |
| --- | --- | --- |
| Atividade | Chamadas de skills e subagentes do agentwsmmga, sessões rodando agora (log alterado nos últimos 2 minutos), mais usados, projeto de cada chamada | `~/.claude/projects/*/*.jsonl` (logs locais do Claude Code; use `CLAUDE_CONFIG_DIR` para outra pasta) |
| Agentes instalados | Skills e subagentes por pack, ambiente e escopo, com aviso de nomes antigos e botões de limpar, remover tudo e reinstalar | pastas de skills de cada ambiente, no global e nos projetos vistos nos logs |
| Memórias | Memórias de um projeto, com busca, filtros por pack e status, e botões de aprovar ou rejeitar | `.agentwsmmga/memory/` do projeto e `~/.agentwsmmga/memory/` |
| Gerar packs | Gera ou reinstala packs no global ou num projeto, com opção de reinstalação limpa | mesma lógica do `agentwsmmga --env ... --pack ...` |

Só a aba Atividade lê os logs do Claude Code, e só as linhas que citam `wsmmga-`. Nada é enviado para fora da máquina.

## Agentes instalados: limpar, remover e reinstalar

Cada local (Global ou um projeto) aparece num cartão próprio. Gerar de novo só mexe no destino que está sendo gerado: uma skill antiga instalada num projeto (por exemplo em `~/Development/.agents/skills`, do Codex ou do Antigravity) continua lá depois de regenerar o global. Por isso a aba tem:

- **Limpar nomes antigos:** aparece no aviso amarelo e remove só as skills e subagentes da versão anterior (sem o pack no nome), em todos os locais listados.
- **Remover tudo:** remove do local todas as skills e subagentes do agentwsmmga, em todos os ambientes. Pede confirmação.
- **Reinstalar:** abre a aba Gerar packs com o local, os ambientes e os packs que estão lá, e com a **reinstalação limpa** marcada. Ela remove tudo do agentwsmmga no destino e gera de novo só o que estiver marcado (igual a `agentwsmmga ... --clean`).

Só sai o que tem a cara de gerado pelo agentwsmmga: uma pasta de skill com outros arquivos além do `SKILL.md`, ou com outro `name` no frontmatter, fica onde está. Depois de reinstalar, abra uma nova sessão do agente para carregar as skills.

## Atividade: sala e visão profissional

No topo da aba fica a faixa de **projetos**: cada projeto que usou o agentwsmmga no período, com bolinha verde se tem sessão rodando, os packs usados e quantos agentes estão trabalhando. Escolha um para que os números, a sala e a árvore mostrem só ele; em "Todos os projetos" a visão profissional agrupa as sessões por projeto. A escolha fica salva no navegador, e a aba Memórias abre no projeto escolhido.

- Uma sessão aberta dentro de uma worktree (`<projeto>/.claude/worktrees/...`) conta como o próprio projeto.
- Conversas abertas fora de um projeto (pastas temporárias do app desktop) ficam juntas em **Conversas avulsas do app**.
- Todas as chamadas de uma sessão contam para o projeto dela.

A aba Atividade mostra cada conversa como uma árvore **chat → skill → subagente**, em duas visões (a escolha fica salva no navegador):

- **🕹 Sala:** um escritório isométrico em pixel art. Cada chat, skill e subagente é um personagem:
  - fone laranja: o chat (a conversa), na mesa do corredor central;
  - camisa azul ou roxa: skill de software ou de games, na ala do pack;
  - boné: subagente chamado pela skill; mesa roxa com `⎇` quando ele trabalha numa worktree própria.

  Quem está trabalhando digita, vai ao café ou ao quadro, e leva relatório (📋) para a mesa de quem o chamou; o chat visita as mesas de quem está rodando (💬). Quem terminou fica apagado; `…` é subagente parado sem terminar. Clique num personagem para ver o que ele está fazendo. O seletor limita a sala a quem está rodando agora, à última hora ou ao período todo. A sala mostra até 3 chats e 8 mesas por ala; o resto aparece só na visão profissional.
- **🗂 Profissional:** a mesma árvore em lista, com status, tarefa do subagente, última ação e a worktree (branch, caminho com botão de copiar e arquivos alterados, via `git status`).

De onde vem cada dado:

| Dado | Origem |
| --- | --- |
| Skills e subagentes chamados | chamadas `Skill` e `Agent` no log da sessão (`<sessão>.jsonl`) |
| Tarefa, worktree, branch e se terminou | `<sessão>/subagents/agent-<id>.meta.json`, gravado pelo Claude Code |
| Última ação | última ferramenta no log do subagente (`agent-<id>.jsonl`) ou da sessão, resumida (ex.: `Edit · GameScene.ts`) |
| Título da conversa | `<sessão>/custom-title.json`, quando o app deu um título |

Status: um subagente está **trabalhando** se não terminou e o log dele mudou nos últimos 10 minutos, e **parado** se não terminou e o log está parado há mais tempo. A skill mais recente de uma sessão ativa conta como trabalhando se foi chamada na última hora ou tem subagente rodando.

## Captura de sessões

O botão **Captura** no cabeçalho liga e desliga a captura, instala os hooks e mostra as falhas. Com ela ligada, a visão profissional da Atividade mostra os eventos de cada sessão, a aba Memórias ganha a **Caixa de entrada** e a aba Agentes mostra os hooks de cada local. Detalhes em [captura.md](captura.md).

## Segurança

- Escuta só em `127.0.0.1`.
- Recusa `Host` diferente de `127.0.0.1:<porta>` ou `localhost:<porta>`, contra DNS rebinding.
- Recusa `Origin` de outro site e exige `Content-Type: application/json` nas escritas, contra requisições forjadas por outras páginas abertas no navegador.
- Caminhos de projeto precisam ser absolutos e existir. O painel não cria pastas fora das de skills e memórias.
- Corpo das requisições limitado a 64 KB.

## Desenvolvimento

O front fica em `web/` (Vite + React + Tailwind), como pacote separado da CLI:

```bash
node dist/index.js ui --no-open     # API na porta 4545
cd web && npm install && npm run dev  # front com recarga; o Vite repassa /api
npm run build:web                    # gera dist/web (vai no pacote)
```

A API:

| Rota | Uso |
| --- | --- |
| `GET /api/meta` | versão, packs, ambientes, tipos e status |
| `GET /api/activity?days=7` | eventos e sessões |
| `GET /api/projects` | projetos conhecidos |
| `GET /api/agents` | skills e subagentes instalados |
| `GET /api/memories?repo=<dir>` | memórias do projeto |
| `POST /api/memories/status` | `{ repo, id, status }` |
| `POST /api/memories/index` | `{ repo }`: regera o INDEX.md |
| `POST /api/generate` | `{ envs, packs, scope, dir?, name, tone }` |
