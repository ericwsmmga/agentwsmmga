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
| Agentes instalados | Skills e subagentes por pack, ambiente e escopo, com aviso de nomes antigos | pastas de skills de cada ambiente, no global e nos projetos vistos nos logs |
| Memórias | Memórias de um projeto, com busca, filtros por pack e status, e botões de aprovar ou rejeitar | `.agentwsmmga/memory/` do projeto e `~/.agentwsmmga/memory/` |
| Gerar packs | Gera ou reinstala packs no global ou num projeto | mesma lógica do `agentwsmmga --env ... --pack ...` |

Só a aba Atividade lê os logs do Claude Code, e só as linhas que citam `wsmmga-`. Nada é enviado para fora da máquina.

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
