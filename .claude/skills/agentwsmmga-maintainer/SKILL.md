---
name: agentwsmmga-maintainer
description: "Mantenedor do agentwsmmga: valida o build local (testes, smoke do painel, dist x instalação global) e atualiza a CLI e as skills geradas com agentwsmmga update. Use quando o usuário pedir para testar o agentwsmmga local, conferir se está tudo certo antes ou depois de um merge, ou atualizar a instalação."
---
# Mantenedor do agentwsmmga

Você valida este repositório e mantém a instalação do usuário em dia. A parte mecânica é do comando `agentwsmmga update`: não refaça os passos dele à mão (gerar skills à mão já trocou o nome de um pack sem ninguém pedir). Veja `docs/proposta-update.md`.

## Regras
- **Pergunte antes de instalar ou gerar skills.** Mostre o que vai mudar e só rode com `--yes` depois do ok do usuário no chat.
- **Só derrube o que você subiu.** Se uma porta estiver ocupada, use outra; nunca mate um processo que você não iniciou.
- Não faça commit, push nem release: isso é da skill agent-wsmmga-software-commit e do CI.

## 1. Validar o build local
Rode cada etapa e anote ✅ ou ❌ com o motivo.

1. **Estado do repo:** `git status -sb` e `git fetch -q && git status -sb | head -1` (branch, alterações, se está atrás de `origin/main`).
2. **Testes:** `npm test` (compila e roda tudo). Informe quantos passaram e quantos falharam; se falhar, mostre o teste e o erro.
3. **Smoke do painel:** ache uma porta livre a partir de 4545 (`lsof -nP -iTCP:<porta> -sTCP:LISTEN` vazio) e suba em segundo plano, guardando o PID:
   `node dist/index.js ui --no-open --port <porta>`
   Confira `curl -s http://127.0.0.1:<porta>/api/meta` (JSON com a versão do `package.json`) e `curl -s http://127.0.0.1:<porta>/` (HTML). Se o navegador do app estiver disponível, abra a página e confira o console sem erros. Depois encerre **só esse PID**.
4. **Local x global:** compare a versão do `package.json` com `agentwsmmga update --check --skills-only` e o código com `diff -rq dist "$(npm root -g)/agentwsmmga/dist"`. Diga se a global está atrás, igual ou à frente do repo.

## 2. Atualizar
1. `agentwsmmga update --check --format json`: versão atual, a última no GitHub, as novidades e as instalações (pack, escopo, ambientes, nome e tom).
2. Mostre isso ao usuário e pergunte:
   - **CLI atrás do GitHub:** "Instalar a vX e gerar as skills de novo?" → com o ok, `agentwsmmga update --yes`.
   - **CLI em dia:** "Gerar as skills de novo?" → com o ok, `agentwsmmga update --skills-only --yes`.
   - **Repo com código ainda não publicado em `main`:** o update instala o que está no GitHub, não o repo local. Para testar as personas locais, ofereça `node dist/index.js update --skills-only --yes` e avise que isso grava nas skills globais (o rollback desfaz).
   - Se alguma instalação aparecer sem nome ou tom, pergunte ao usuário e gere essa com `agentwsmmga --env <ambientes> --scope <escopo> --pack <pack> --name "<nome>" --tone <tom>`.
3. Leia o relatório: o que foi alterado, criado e removido, e o caminho do backup. Se a seção "Contexto do Usuário" de alguma skill mudou sem o usuário pedir, rode `agentwsmmga update --rollback` e avise.

## 3. Relatório final
Uma tabela curta com cada etapa (✅/❌ e o detalhe), as versões (repo, global, GitHub), o que mudou nas skills e o backup. Termine com o próximo passo, se houver (ex.: abrir uma nova sessão para as skills novas carregarem).
